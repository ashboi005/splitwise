/** Runs the real app against a throwaway database next to the development one. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { createAuth } from "@splitwise/auth";
import { groupDebts, netBalances, type OpInput, type SyncResponse } from "@splitwise/core";
import { createDb } from "@splitwise/db";
import { runMigrations } from "@splitwise/db/migrate";
import { sql } from "drizzle-orm";

import { createApp } from "../src/app";
import { renameUserInGroups } from "../src/groups";

const ADMIN_URL =
  process.env.TEST_ADMIN_URL ?? "postgresql://splitwise:splitwise@localhost:5434/splitwise";
const TEST_DB = "splitwise_test";
const ORIGIN = "http://localhost:3001";
const uuid = () => crypto.randomUUID();

const admin = createDb({ DATABASE_URL: ADMIN_URL });
let db: ReturnType<typeof createDb>;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  await admin.execute(sql.raw(`drop database if exists ${TEST_DB} with (force)`));
  await admin.execute(sql.raw(`create database ${TEST_DB}`));
  const url = new URL(ADMIN_URL);
  url.pathname = `/${TEST_DB}`;
  db = createDb({ DATABASE_URL: url.toString() });
  await runMigrations(
    db,
    fileURLToPath(new URL("../../../packages/db/src/migrations", import.meta.url)),
  );
  const env = {
    BETTER_AUTH_URL: ORIGIN,
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
  };
  const auth = createAuth(env, db, (user) => renameUserInGroups(db, user));
  app = createApp({ db, auth, google: false });
});
afterAll(async () => {
  await db.$client.end();
  await admin.execute(sql.raw(`drop database if exists ${TEST_DB} with (force)`));
  await admin.$client.end();
});

class Person {
  cookie = "";
  userId = "";
  constructor(readonly name: string) {}

  static async signUp(name: string) {
    const person = new Person(name);
    const username = `${name.replace(" ", "")}_${uuid().slice(0, 6)}`.toLowerCase();
    const email = `${username}@example.com`;
    const response = await person.send("/auth/sign-up/email", {
      name,
      email,
      username,
      password: "correct horse",
    });
    expect(response.status).toBe(200);
    person.cookie = response.headers.get("set-cookie")!.split(";")[0]!;
    person.userId = ((await response.json()) as { user: { id: string } }).user.id;
    return Object.assign(person, { email, username });
  }

  send(path: string, body?: unknown) {
    return app.handle(
      new Request(`${ORIGIN}/api${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie: this.cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  }

  async sync(ops: unknown[] = [], known = {}) {
    const response = await this.send("/sync", { userId: this.userId, ops, known });
    expect(response.status).toBe(200);
    return (await response.json()) as SyncResponse;
  }
}

const op = (input: OpInput) => ({ ...input, id: uuid(), at: new Date().toISOString() });
const dinner = (groupId: string, paidBy: string, members: string[], amount = 10000) =>
  op({
    type: "expense.save",
    groupId,
    expense: {
      id: uuid(),
      description: "Dinner",
      amount,
      date: "2026-01-02",
      category: "food",
      notes: "",
      paid: { [paidBy]: amount },
      split: { mode: "equal", members },
    },
  });

async function trip() {
  const asha = await Person.signUp("Asha");
  const groupId = uuid();
  const [me, guest] = [uuid(), uuid()];
  const { groups } = await asha.sync([
    op({
      type: "group.create",
      groupId,
      name: "Goa",
      groupType: "trip",
      simplify: false,
      memberId: me,
    }),
    op({ type: "member.add", groupId, memberId: guest, name: "Zoya" }),
  ]);
  return { asha, groupId, me, guest, code: groups[0]!.inviteCode! };
}

describe("accounts", () => {
  test("sign in works with either email or username", async () => {
    const asha = await Person.signUp("Asha");
    const password = "correct horse";
    const byEmail = await asha.send("/auth/sign-in/email", { email: asha.email, password });
    const byName = await asha.send("/auth/sign-in/username", { username: asha.username, password });
    expect([byEmail.status, byName.status]).toEqual([200, 200]);
    const wrong = await asha.send("/auth/sign-in/email", { email: asha.email, password: "nope" });
    expect(wrong.status).toBe(401);
  });

  test("signed-out requests are refused", async () => {
    const nobody = new Person("Nobody");
    expect((await nobody.send("/sync", { ops: [], known: {} })).status).toBe(401);
    expect((await nobody.send("/invites/ABCDEFGH")).status).toBe(401);
  });
});

describe("sync", () => {
  test("stores an expense and reads back exactly what was saved", async () => {
    const { asha, groupId, me, guest } = await trip();
    const expense = dinner(groupId, me, [me, guest], 10001);
    const { results, groups } = await asha.sync([expense]);
    expect(results).toEqual([{ id: expense.id, ok: true }]);
    const saved = groups[0]!.expenses[0]!;
    expect(saved).toMatchObject({ amount: 10001, date: "2026-01-02", paid: { [me]: 10001 } });
    expect(saved.owed[me]! + saved.owed[guest]!).toBe(10001);
    expect(saved.createdAt).toBe(expense.at);
  });

  test("replaying a queue after a lost response changes nothing", async () => {
    const { asha, groupId, me, guest } = await trip();
    const queue = [dinner(groupId, me, [me, guest]), dinner(groupId, me, [me, guest])];
    const first = await asha.sync(queue);
    const second = await asha.sync(queue);
    expect(second.results.every((result) => result.ok)).toBe(true);
    expect(second.groups[0]).toEqual(first.groups[0]!);
  });

  test("the same queue sent twice at once is applied once", async () => {
    const { asha, groupId, me, guest } = await trip();
    const queue = Array.from({ length: 5 }, () => dinner(groupId, me, [me, guest]));
    await Promise.all([asha.sync(queue), asha.sync(queue), asha.sync(queue)]);
    const { groups } = await asha.sync();
    expect(groups[0]!.expenses).toHaveLength(5);
    expect(netBalances(groups[0]!.expenses)[me]).toBe(25000);
  });

  test("only sends groups that changed", async () => {
    const { asha, groupId, me, guest } = await trip();
    const { groups } = await asha.sync();
    const known = { [groupId]: groups[0]!.rev };
    const quiet = await asha.sync([], known);
    expect(quiet).toEqual({ results: [], groups: [], groupIds: [groupId] });
    expect((await asha.sync([dinner(groupId, me, [guest])], known)).groups).toHaveLength(1);
  });

  test("one bad change does not block the ones after it", async () => {
    const { asha, groupId, me, guest } = await trip();
    const good = dinner(groupId, me, [me, guest]);
    const tooShort = dinner(groupId, me, [me, guest]);
    if ("expense" in tooShort) tooShort.expense.paid = { [me]: 1 };
    const { results, groups } = await asha.sync([{ id: "junk" }, tooShort, good]);
    expect(results.map((result) => result.ok)).toEqual([false, false, true]);
    expect(groups[0]!.expenses).toHaveLength(1);
  });

  test("an outsider can neither read nor write, even by reusing ids", async () => {
    const { asha, groupId, me, guest } = await trip();
    const expense = dinner(groupId, me, [me, guest]);
    await asha.sync([expense]);

    const mallory = await trip();
    const direct = await mallory.asha.sync([dinner(groupId, me, [me])]);
    expect(direct.results[0]).toMatchObject({ ok: false, error: "You are not in this group" });
    expect(direct.groupIds).not.toContain(groupId);

    // Same expense id, but aimed at Mallory's own group.
    const hijack = dinner(mallory.groupId, mallory.me, [mallory.me], 1);
    if ("expense" in hijack && "expense" in expense) hijack.expense.id = expense.expense.id;
    expect((await mallory.asha.sync([hijack])).results[0]!.ok).toBe(false);
    expect((await asha.sync()).groups[0]!.expenses[0]!.amount).toBe(10000);
  });

  test("a queue is refused when a different account is signed in", async () => {
    const [asha, ravi] = [await Person.signUp("Asha"), await Person.signUp("Ravi")];
    const mixed = await ravi.send("/sync", { userId: asha.userId, ops: [], known: {} });
    expect(mixed.status).toBe(401);
  });

  test("a deleted group disappears for everyone", async () => {
    const { asha, groupId } = await trip();
    const { groupIds } = await asha.sync([op({ type: "group.delete", groupId })]);
    expect(groupIds).toEqual([]);
  });
});

describe("invites", () => {
  test("taking over a guest moves their balance to the new account", async () => {
    const { asha, groupId, me, guest, code } = await trip();
    await asha.sync([dinner(groupId, me, [me, guest])]);
    const zoya = await Person.signUp("Zoya K");

    const preview = await (await zoya.send(`/invites/${code.toLowerCase()}`)).json();
    expect(preview).toMatchObject({ name: "Goa", guests: [{ id: guest, name: "Zoya" }] });
    const join = await zoya.send(`/invites/${code}/join`, { claimId: guest });
    expect(await join.json()).toEqual({ groupId });

    const { groups } = await zoya.sync();
    expect(groups[0]!.members.map((member) => member.name)).toEqual(["Asha", "Zoya K"]);
    expect(groupDebts(groups[0]!)).toEqual([{ from: guest, to: me, amount: 5000 }]);

    const late = await Person.signUp("Late");
    const taken = await late.send(`/invites/${code}/join`, { claimId: guest });
    expect(taken.status).toBe(422);
  });

  test("joining twice, or leaving and coming back, keeps one membership", async () => {
    const { groupId, code } = await trip();
    const ravi = await Person.signUp("Ravi");
    await ravi.send(`/invites/${code}/join`, { claimId: null });
    await ravi.send(`/invites/${code}/join`, { claimId: null });
    let group = (await ravi.sync()).groups[0]!;
    const mine = group.members.filter((member) => member.name === "Ravi");
    expect(mine).toHaveLength(1);

    await ravi.sync([op({ type: "member.remove", groupId, memberId: mine[0]!.id })]);
    expect((await ravi.sync()).groupIds).toEqual([]);
    await ravi.send(`/invites/${code}/join`, { claimId: null });
    group = (await ravi.sync()).groups[0]!;
    expect(group.members.filter((member) => member.name === "Ravi")).toEqual(mine);
  });

  test("resetting the link kills the old one, and only members can do it", async () => {
    const { asha, groupId, code } = await trip();
    const ravi = await Person.signUp("Ravi");
    expect((await ravi.send(`/groups/${groupId}/invite`, {})).status).toBe(422);
    const { inviteCode } = (await (await asha.send(`/groups/${groupId}/invite`, {})).json()) as {
      inviteCode: string;
    };
    expect((await ravi.send(`/invites/${code}`)).status).toBe(422);
    expect((await ravi.send(`/invites/${inviteCode}`)).status).toBe(200);
  });
});

test("changing your name updates it in your groups", async () => {
  const { asha } = await trip();
  await asha.send("/auth/update-user", { name: "Asha Rao" });
  expect((await asha.sync()).groups[0]!.members[0]!.name).toBe("Asha Rao");
});

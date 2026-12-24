import { describe, expect, test } from "bun:test";

import {
  applyOp,
  type Group,
  netBalances,
  type Op,
  type OpInput,
  opSchema,
  peopleBalances,
} from "../src";

const uuid = () => crypto.randomUUID();
const asha = { userId: "user-asha", name: "Asha" };
const ravi = { userId: "user-ravi", name: "Ravi" };
const groupId = uuid();
const [A, R, Z] = [uuid(), uuid(), uuid()] as const;
let clock = 0;

const op = (input: OpInput): Op =>
  opSchema.parse({ ...input, id: uuid(), at: new Date(1_750_000_000_000 + clock++).toISOString() });
const run = (group: Group | undefined, input: OpInput, actor = asha) =>
  applyOp(group, op(input), actor) as Group;

function newGroup(): Group {
  const type = "group.create" as const;
  let group = run(undefined, {
    type,
    groupId,
    name: "Goa",
    groupType: "trip",
    simplify: false,
    memberId: A,
  });
  group = run(group, { type: "member.add", groupId, memberId: Z, name: "Zoya" });
  return { ...group, members: [...group.members, { id: R, ...ravi, removedAt: null }] };
}
const dinner = (id: string, amount = 900, members: string[] = [A, R, Z]) => ({
  type: "expense.save" as const,
  groupId,
  expense: {
    id,
    description: "Dinner",
    amount,
    date: "2026-01-02",
    category: "food" as const,
    notes: "",
    paid: { [A]: amount },
    split: { mode: "equal" as const, members },
  },
});

describe("applyOp", () => {
  test("adding, editing, deleting and restoring an expense keeps balances right", () => {
    const id = uuid();
    let group = run(newGroup(), dinner(id));
    expect(netBalances(group.expenses)).toEqual({ [A]: 600, [R]: -300, [Z]: -300 });

    group = run(group, dinner(id, 600), ravi);
    expect(group.expenses).toHaveLength(1);
    expect(group.expenses[0]!.createdBy).toBe(A);
    expect(group.activity[0]).toMatchObject({ type: "expense.edited", detail: "₹9 to ₹6" });

    group = run(group, { type: "expense.delete", groupId, expenseId: id });
    expect(netBalances(group.expenses)).toEqual({});
    expect(() => run(group, dinner(id))).toThrow("was deleted");

    group = run(group, { type: "expense.restore", groupId, expenseId: id });
    expect(netBalances(group.expenses)).toEqual({ [A]: 400, [R]: -200, [Z]: -200 });
  });

  test("payments settle a balance", () => {
    let group = run(newGroup(), dinner(uuid(), 600, [A, R]));
    const payment = { id: uuid(), from: R, to: A, amount: 300, date: "2026-01-03", notes: "" };
    group = run(group, { type: "payment.save", groupId, payment }, ravi);
    expect(Object.values(netBalances(group.expenses))).toEqual([0, 0]);
    const toSelf = { ...payment, id: uuid(), to: R };
    expect(() => run(group, { type: "payment.save", groupId, payment: toSelf })).toThrow();
  });

  test("the amounts paid must add up", () => {
    const bad = dinner(uuid());
    bad.expense.paid = { [A]: 800 };
    expect(() => run(newGroup(), bad)).toThrow("₹1 short of");
  });

  test("strangers cannot change a group or be put on an expense", () => {
    const group = newGroup();
    const stranger = { userId: "nobody", name: "X" };
    expect(() => run(group, dinner(uuid()), stranger)).toThrow("You are not in this group");
    expect(() => run(group, dinner(uuid(), 900, [A, uuid()]))).toThrow("not in the group");
  });

  test("people can only leave once settled, and then stay on old expenses only", () => {
    const id = uuid();
    let group = run(newGroup(), dinner(id, 600, [A, R]));
    const leave = { type: "member.remove" as const, groupId, memberId: R };
    expect(() => run(group, leave, ravi)).toThrow("You still owe ₹3. Settle up first.");
    const payment = { id: uuid(), from: R, to: A, amount: 300, date: "2026-01-03", notes: "" };
    group = run(group, { type: "payment.save", groupId, payment });
    group = run(group, leave, ravi);
    expect(() => run(group, dinner(uuid()), ravi)).toThrow("You are not in this group");
    expect(() => run(group, dinner(uuid()))).toThrow("Ravi is no longer in the group");
    expect(() => run(group, dinner(id, 800, [A, R]))).not.toThrow();
  });

  test("only the creator can delete the group", () => {
    const group = newGroup();
    expect(() => run(group, { type: "group.delete", groupId }, ravi)).toThrow("Only the person");
    expect(applyOp(group, op({ type: "group.delete", groupId }), asha)).toBeNull();
  });

  test("never changes the group it was given", () => {
    const group = newGroup();
    const before = structuredClone(group);
    run(group, dinner(uuid()));
    run(group, { type: "group.update", groupId, name: "Goa 2", simplify: true });
    expect(group).toEqual(before);
  });
});

test("peopleBalances adds up one person across groups", () => {
  const first = run(newGroup(), dinner(uuid(), 600, [A, R]));
  const second = { ...run(newGroup(), dinner(uuid(), 1000, [A, R])), id: uuid() };
  const people = peopleBalances([first, second], asha.userId);
  expect(people[0]).toMatchObject({ key: ravi.userId, amount: 800 });
  expect(peopleBalances([first, second], ravi.userId)[0]).toMatchObject({ amount: -800 });
});

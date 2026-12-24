import type { Activity, Comment, Expense, Group } from "@splitwise/core";
import type { Database } from "@splitwise/db";
import * as t from "@splitwise/db/schema/index";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Tx;

/** The app shows recent activity, not a full audit trail. Older rows stay in the database. */
const ACTIVITY_LIMIT = 100;

// 8 characters with no look-alikes (0/O, 1/I/L), so a code can be read out loud.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newInviteCode(): string {
  let code = "";
  while (code.length < 8) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0]!;
    // Skip the uneven tail of the byte range so every character is equally likely.
    if (byte < 256 - (256 % CODE_ALPHABET.length))
      code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  }
  return code;
}

/** Takes the group's row lock, so changes to one group run one at a time. */
export async function lockGroup(tx: Tx, groupId: string): Promise<Group | undefined> {
  const [row] = await tx
    .select({ id: t.groups.id })
    .from(t.groups)
    .where(and(eq(t.groups.id, groupId), isNull(t.groups.deletedAt)))
    .for("update");
  return row && (await loadGroup(tx, row.id));
}

export async function loadGroup(db: Executor, groupId: string): Promise<Group | undefined> {
  // The group row (and its rev) is read first: if a change lands midway, the client ends up with
  // an old rev and simply fetches the group again next time.
  const [group] = await db.select().from(t.groups).where(eq(t.groups.id, groupId));
  if (!group || group.deletedAt) return undefined;

  const [members, expenses, shares, comments, activity] = await inOrder(
    () =>
      db
        .select()
        .from(t.members)
        .where(eq(t.members.groupId, groupId))
        .orderBy(asc(t.members.createdAt), asc(t.members.id)),
    () => db.select().from(t.expenses).where(eq(t.expenses.groupId, groupId)),
    () =>
      db
        .select({
          expenseId: t.expenseShares.expenseId,
          memberId: t.expenseShares.memberId,
          paid: t.expenseShares.paid,
          owed: t.expenseShares.owed,
        })
        .from(t.expenseShares)
        .innerJoin(t.expenses, eq(t.expenses.id, t.expenseShares.expenseId))
        .where(eq(t.expenses.groupId, groupId)),
    () =>
      db
        .select({
          id: t.comments.id,
          expenseId: t.comments.expenseId,
          memberId: t.comments.memberId,
          text: t.comments.text,
          at: t.comments.at,
        })
        .from(t.comments)
        .innerJoin(t.expenses, eq(t.expenses.id, t.comments.expenseId))
        .where(eq(t.expenses.groupId, groupId))
        .orderBy(asc(t.comments.at), asc(t.comments.id)),
    () =>
      db
        .select()
        .from(t.activity)
        .where(eq(t.activity.groupId, groupId))
        .orderBy(desc(t.activity.at), desc(t.activity.id))
        .limit(ACTIVITY_LIMIT),
  );

  const paid = new Map<string, Record<string, number>>();
  const owed = new Map<string, Record<string, number>>();
  const add = (
    map: Map<string, Record<string, number>>,
    expenseId: string,
    memberId: string,
    value: number,
  ) => {
    if (value === 0) return;
    const record = map.get(expenseId) ?? {};
    record[memberId] = value;
    map.set(expenseId, record);
  };
  for (const share of shares) {
    add(paid, share.expenseId, share.memberId, share.paid);
    add(owed, share.expenseId, share.memberId, share.owed);
  }
  const commentsByExpense = new Map<string, Comment[]>();
  for (const { expenseId, at, ...comment } of comments) {
    const list = commentsByExpense.get(expenseId) ?? [];
    list.push({ ...comment, at: at.toISOString() });
    commentsByExpense.set(expenseId, list);
  }

  return {
    id: group.id,
    name: group.name,
    type: group.type,
    simplify: group.simplify,
    inviteCode: group.inviteCode,
    createdBy: group.createdBy,
    createdAt: group.createdAt.toISOString(),
    rev: group.rev,
    members: members.map((member) => ({
      id: member.id,
      userId: member.userId,
      name: member.name,
      removedAt: member.removedAt?.toISOString() ?? null,
    })),
    expenses: expenses.map(
      ({ groupId: _, createdAt, updatedAt, deletedAt, ...expense }): Expense => ({
        ...expense,
        paid: paid.get(expense.id) ?? {},
        owed: owed.get(expense.id) ?? {},
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        deletedAt: deletedAt?.toISOString() ?? null,
        comments: commentsByExpense.get(expense.id) ?? [],
      }),
    ),
    activity: activity.map(({ groupId: _, at, ...entry }): Activity => ({
      ...entry,
      at: at.toISOString(),
    })),
  };
}

/**
 * Stores the difference between two versions of a group. The rules in @splitwise/core never
 * mutate, so anything that is still the same object did not change.
 *
 * New rows are plain inserts: reusing an id that belongs to another group hits the primary key
 * and fails instead of overwriting someone else's data.
 */
export async function saveGroup(tx: Tx, before: Group | undefined, after: Group): Promise<void> {
  const columns = {
    name: after.name,
    type: after.type,
    simplify: after.simplify,
    rev: after.rev,
  };
  if (before) {
    await tx.update(t.groups).set(columns).where(eq(t.groups.id, after.id));
  } else {
    await tx.insert(t.groups).values({
      ...columns,
      id: after.id,
      inviteCode: newInviteCode(),
      createdBy: after.createdBy,
      createdAt: new Date(after.createdAt),
    });
  }

  const oldMembers = new Map(before?.members.map((member) => [member.id, member]));
  for (const member of after.members) {
    const old = oldMembers.get(member.id);
    if (old === member) continue;
    const values = {
      userId: member.userId,
      name: member.name,
      removedAt: member.removedAt ? new Date(member.removedAt) : null,
    };
    if (old) await tx.update(t.members).set(values).where(eq(t.members.id, member.id));
    else await tx.insert(t.members).values({ ...values, id: member.id, groupId: after.id });
  }

  const oldExpenses = new Map(before?.expenses.map((expense) => [expense.id, expense]));
  for (const expense of after.expenses) {
    const old = oldExpenses.get(expense.id);
    if (old !== expense) await saveExpense(tx, after.id, old, expense);
  }

  const seen = new Set(before?.activity.map((entry) => entry.id));
  const fresh = after.activity.filter((entry) => !seen.has(entry.id));
  if (fresh.length > 0) {
    await tx
      .insert(t.activity)
      .values(fresh.map((entry) => ({ ...entry, groupId: after.id, at: new Date(entry.at) })));
  }
}

async function saveExpense(tx: Tx, groupId: string, old: Expense | undefined, expense: Expense) {
  const values = {
    kind: expense.kind,
    description: expense.description,
    amount: expense.amount,
    date: expense.date,
    category: expense.category,
    notes: expense.notes,
    split: expense.split,
    updatedAt: new Date(expense.updatedAt),
    deletedAt: expense.deletedAt ? new Date(expense.deletedAt) : null,
  };
  if (old) {
    await tx.update(t.expenses).set(values).where(eq(t.expenses.id, expense.id));
  } else {
    await tx.insert(t.expenses).values({
      ...values,
      id: expense.id,
      groupId,
      createdBy: expense.createdBy,
      createdAt: new Date(expense.createdAt),
    });
  }

  if (old?.paid !== expense.paid || old?.owed !== expense.owed) {
    if (old) await tx.delete(t.expenseShares).where(eq(t.expenseShares.expenseId, expense.id));
    const ids = new Set([...Object.keys(expense.paid), ...Object.keys(expense.owed)]);
    await tx.insert(t.expenseShares).values(
      [...ids].map((memberId) => ({
        expenseId: expense.id,
        memberId,
        paid: expense.paid[memberId] ?? 0,
        owed: expense.owed[memberId] ?? 0,
      })),
    );
  }

  const seen = new Set(old?.comments.map((comment) => comment.id));
  const fresh = expense.comments.filter((comment) => !seen.has(comment.id));
  if (fresh.length > 0) {
    await tx
      .insert(t.comments)
      .values(
        fresh.map((comment) => ({ ...comment, expenseId: expense.id, at: new Date(comment.at) })),
      );
  }
}

/** Current rev of every group the person is an active member of. */
export async function groupRevs(db: Executor, userId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ id: t.groups.id, rev: t.groups.rev })
    .from(t.members)
    .innerJoin(t.groups, eq(t.groups.id, t.members.groupId))
    .where(
      and(eq(t.members.userId, userId), isNull(t.members.removedAt), isNull(t.groups.deletedAt)),
    );
  return Object.fromEntries(rows.map((row) => [row.id, row.rev]));
}

export async function renameUserInGroups(db: Database, user: { id: string; name: string }) {
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(t.members)
      .set({ name: user.name })
      .where(and(eq(t.members.userId, user.id), sql`${t.members.name} <> ${user.name}`))
      .returning({ groupId: t.members.groupId });
    if (changed.length === 0) return;
    await tx
      .update(t.groups)
      .set({ rev: sql`${t.groups.rev} + 1` })
      .where(
        inArray(
          t.groups.id,
          changed.map((row) => row.groupId),
        ),
      );
  });
}

/** One query at a time: a transaction has a single connection, which cannot run them together. */
async function inOrder<T extends readonly (() => PromiseLike<unknown>)[]>(
  ...queries: T
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const results: unknown[] = [];
  for (const query of queries) results.push(await query());
  return results as { [K in keyof T]: Awaited<ReturnType<T[K]>> };
}

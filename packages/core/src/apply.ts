import { netBalances } from "./balances";
import type {
  Activity,
  ActivityType,
  Expense,
  ExpenseInput,
  Group,
  Member,
  Op,
  PaymentInput,
} from "./model";
import { formatINR, sumValues } from "./money";
import { computeOwed, RuleError } from "./split";

export type Actor = { userId: string; name: string };

/**
 * Applies one change to a group and returns the new group, or null once it is deleted.
 * Throws RuleError when the change is not allowed.
 *
 * The server runs this to decide what to store, and the client runs it over its last synced copy
 * to show queued changes straight away. Same code, so both always reach the same numbers.
 */
export function applyOp(group: Group | undefined, op: Op, actor: Actor): Group | null {
  if (op.type === "group.create") {
    if (group) throw new RuleError("This group already exists");
    return createGroup(op, actor);
  }
  if (!group) throw new RuleError("This group no longer exists");
  const me = group.members.find((member) => member.userId === actor.userId && !member.removedAt);
  if (!me) throw new RuleError("You are not in this group");

  const next: Group = { ...group, rev: group.rev + 1 };
  const log = (
    type: ActivityType,
    subject: string,
    extra: Partial<Pick<Activity, "expenseId" | "detail">> = {},
  ) => {
    const entry = { id: op.id, at: op.at, memberId: me.id, type, subject };
    next.activity = [{ ...entry, expenseId: null, detail: null, ...extra }, ...next.activity];
  };

  switch (op.type) {
    case "group.update": {
      if (op.name !== undefined && op.name !== group.name) {
        next.name = op.name;
        log("group.renamed", op.name, { detail: group.name });
      }
      if (op.groupType !== undefined) next.type = op.groupType;
      if (op.simplify !== undefined && op.simplify !== group.simplify) {
        next.simplify = op.simplify;
        // One op makes at most one activity entry; a rename already says something changed.
        if (next.name === group.name) log(op.simplify ? "simplify.on" : "simplify.off", group.name);
      }
      return next;
    }

    case "group.delete": {
      const creatorIsHere = group.members.some(
        (member) => member.userId === group.createdBy && !member.removedAt,
      );
      if (creatorIsHere && group.createdBy !== actor.userId) {
        throw new RuleError("Only the person who created the group can delete it");
      }
      return null;
    }

    case "member.add": {
      if (group.members.some((member) => member.id === op.memberId)) {
        throw new RuleError("This person is already in the group");
      }
      assertNameIsFree(group, op.name);
      next.members = [
        ...group.members,
        { id: op.memberId, userId: null, name: op.name, removedAt: null },
      ];
      log("member.added", op.name);
      return next;
    }

    case "member.rename": {
      const member = findMember(group, op.memberId);
      if (member.userId) throw new RuleError(`${member.name} manages their own name`);
      assertNameIsFree(group, op.name, member.id);
      next.members = replace(group.members, { ...member, name: op.name });
      return next;
    }

    case "member.remove": {
      const member = findMember(group, op.memberId);
      if (member.removedAt) return next;
      const balance = netBalances(group.expenses)[member.id] ?? 0;
      if (balance !== 0) {
        const who = member.id === me.id ? "You still" : `${member.name} still`;
        const verb = member.id === me.id ? ["are owed", "owe"] : ["is owed", "owes"];
        throw new RuleError(
          `${who} ${balance > 0 ? verb[0] : verb[1]} ${formatINR(balance)}. Settle up first.`,
        );
      }
      next.members = replace(group.members, { ...member, removedAt: op.at });
      log(member.id === me.id ? "member.left" : "member.removed", member.name);
      return next;
    }

    case "expense.save": {
      const previous = findForSave(group, op.expense.id, "expense");
      const expense = buildExpense(group, op.expense, previous, me.id, op.at);
      next.expenses = upsert(group.expenses, expense);
      log(previous ? "expense.edited" : "expense.added", expense.description, {
        expenseId: expense.id,
        detail: amountChange(previous, expense),
      });
      return next;
    }

    case "payment.save": {
      const previous = findForSave(group, op.payment.id, "payment");
      const payment = buildPayment(group, op.payment, previous, me.id, op.at);
      next.expenses = upsert(group.expenses, payment);
      log(previous ? "expense.edited" : "expense.added", payment.description, {
        expenseId: payment.id,
        detail: amountChange(previous, payment),
      });
      return next;
    }

    case "expense.delete":
    case "expense.restore": {
      const expense = findExpense(group, op.expenseId);
      const deleting = op.type === "expense.delete";
      // Two people deleting the same expense offline should not be an error for the second.
      if (Boolean(expense.deletedAt) === deleting) return next;
      next.expenses = replace(group.expenses, {
        ...expense,
        deletedAt: deleting ? op.at : null,
        updatedAt: op.at,
      });
      log(deleting ? "expense.deleted" : "expense.restored", expense.description, {
        expenseId: expense.id,
        detail: formatINR(expense.amount),
      });
      return next;
    }

    case "comment.add": {
      const expense = findExpense(group, op.expenseId);
      const comment = { id: op.commentId, memberId: me.id, text: op.text, at: op.at };
      next.expenses = replace(group.expenses, {
        ...expense,
        comments: [...expense.comments, comment],
      });
      log("comment.added", expense.description, { expenseId: expense.id, detail: op.text });
      return next;
    }
  }
}

function createGroup(op: Extract<Op, { type: "group.create" }>, actor: Actor): Group {
  return {
    id: op.groupId,
    name: op.name,
    type: op.groupType,
    simplify: op.simplify,
    inviteCode: null,
    createdBy: actor.userId,
    createdAt: op.at,
    rev: 1,
    members: [{ id: op.memberId, userId: actor.userId, name: actor.name, removedAt: null }],
    expenses: [],
    activity: [
      {
        id: op.id,
        at: op.at,
        memberId: op.memberId,
        type: "group.created",
        subject: op.name,
        expenseId: null,
        detail: null,
      },
    ],
  };
}

function buildExpense(
  group: Group,
  input: ExpenseInput,
  previous: Expense | undefined,
  createdBy: string,
  at: string,
): Expense {
  const paidGap = input.amount - sumValues(input.paid);
  if (paidGap !== 0) {
    throw new RuleError(
      `The payments are ${formatINR(paidGap)} ${paidGap > 0 ? "short of" : "over"} the total`,
    );
  }
  const owed = computeOwed(input.amount, input.split, input.id);
  assertMembers(group, [...Object.keys(input.paid), ...Object.keys(owed)], previous);
  return {
    ...input,
    kind: "expense",
    owed,
    createdBy: previous?.createdBy ?? createdBy,
    createdAt: previous?.createdAt ?? at,
    updatedAt: at,
    deletedAt: null,
    comments: previous?.comments ?? [],
  };
}

function buildPayment(
  group: Group,
  input: PaymentInput,
  previous: Expense | undefined,
  createdBy: string,
  at: string,
): Expense {
  if (input.from === input.to) throw new RuleError("Pick two different people");
  assertMembers(group, [input.from, input.to], previous);
  return {
    id: input.id,
    kind: "payment",
    description: "Payment",
    amount: input.amount,
    date: input.date,
    category: "general",
    notes: input.notes,
    split: null,
    paid: { [input.from]: input.amount },
    owed: { [input.to]: input.amount },
    createdBy: previous?.createdBy ?? createdBy,
    createdAt: previous?.createdAt ?? at,
    updatedAt: at,
    deletedAt: null,
    comments: previous?.comments ?? [],
  };
}

/** People who left can stay on an expense they were already part of, but not join a new one. */
function assertMembers(group: Group, ids: string[], previous: Expense | undefined) {
  for (const id of ids) {
    const member = group.members.find((candidate) => candidate.id === id);
    if (!member) throw new RuleError("Someone in this expense is not in the group");
    const wasInvolved = previous && (id in previous.paid || id in previous.owed);
    if (member.removedAt && !wasInvolved) {
      throw new RuleError(`${member.name} is no longer in the group`);
    }
  }
}

function assertNameIsFree(group: Group, name: string, exceptId?: string) {
  const wanted = name.toLowerCase();
  const taken = group.members.some(
    (member) =>
      member.id !== exceptId && !member.removedAt && member.name.toLowerCase() === wanted,
  );
  if (taken) throw new RuleError(`There is already a ${name} in this group`);
}

function findMember(group: Group, id: string): Member {
  const member = group.members.find((candidate) => candidate.id === id);
  if (!member) throw new RuleError("This person is not in the group");
  return member;
}

function findExpense(group: Group, id: string): Expense {
  const expense = group.expenses.find((candidate) => candidate.id === id);
  if (!expense) throw new RuleError("This expense no longer exists");
  return expense;
}

function findForSave(group: Group, id: string, kind: Expense["kind"]): Expense | undefined {
  const previous = group.expenses.find((candidate) => candidate.id === id);
  if (previous && previous.kind !== kind) throw new RuleError("This is a different kind of entry");
  if (previous?.deletedAt) {
    throw new RuleError(`"${previous.description}" was deleted. Restore it to make changes.`);
  }
  return previous;
}

function amountChange(previous: Expense | undefined, next: Expense): string {
  return previous && previous.amount !== next.amount
    ? `${formatINR(previous.amount)} to ${formatINR(next.amount)}`
    : formatINR(next.amount);
}

function replace<T extends { id: string }>(items: readonly T[], next: T): T[] {
  return items.map((item) => (item.id === next.id ? next : item));
}

function upsert<T extends { id: string }>(items: readonly T[], next: T): T[] {
  return items.some((item) => item.id === next.id) ? replace(items, next) : [...items, next];
}

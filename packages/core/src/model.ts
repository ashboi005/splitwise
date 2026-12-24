import { z } from "zod";

import { MAX_AMOUNT } from "./money";

// Postgres text columns reject NUL, so it is never valid input.
const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((value) => !value.includes("\0"), "Contains an invalid character");

const id = z.uuid();
const positivePaise = z.int().min(1).max(MAX_AMOUNT);
const paise = z.int().min(0).max(MAX_AMOUNT);
const perMember = <T extends z.ZodType<number>>(value: T) => z.record(id, value);

export const GROUP_TYPES = ["trip", "home", "couple", "other"] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

export const CATEGORIES = [
  "general",
  "food",
  "groceries",
  "drinks",
  "transport",
  "fuel",
  "flights",
  "stay",
  "activities",
  "shopping",
  "rent",
  "utilities",
  "health",
  "gifts",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** What the person typed. Kept as-is so an expense can be reopened and edited the same way. */
export const splitSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("equal"), members: z.array(id).min(1) }),
  z.object({ mode: z.literal("exact"), amounts: perMember(paise) }),
  /** Hundredths of a percent: 33.33% is 3333. Must total 10000. */
  z.object({ mode: z.literal("percent"), percents: perMember(z.int().min(0).max(10_000)) }),
  /** Hundredths of a share, so 1.5 shares is 150. */
  z.object({ mode: z.literal("shares"), shares: perMember(z.int().min(0).max(1_000_000)) }),
  /** Split equally, after some people pay a bit extra. */
  z.object({
    mode: z.literal("adjust"),
    members: z.array(id).min(1),
    extras: perMember(paise),
  }),
  /** A bill. Tax, tip and discounts (total minus items) follow what each person ordered. */
  z.object({
    mode: z.literal("items"),
    items: z
      .array(z.object({ name: text(0, 80), amount: positivePaise, members: z.array(id).min(1) }))
      .min(1)
      .max(100),
  }),
]);
export type Split = z.infer<typeof splitSchema>;
export type SplitMode = Split["mode"];

export const expenseInputSchema = z.object({
  id,
  description: text(1, 120),
  amount: positivePaise,
  date: z.iso.date(),
  category: z.enum(CATEGORIES),
  notes: text(0, 1000),
  paid: perMember(positivePaise),
  split: splitSchema,
});
export type ExpenseInput = z.infer<typeof expenseInputSchema>;

export const paymentInputSchema = z.object({
  id,
  from: id,
  to: id,
  amount: positivePaise,
  date: z.iso.date(),
  notes: text(0, 1000),
});
export type PaymentInput = z.infer<typeof paymentInputSchema>;

/**
 * Every change to a group is one of these. The client queues them while offline and the server
 * applies each at most once, keyed by `id`.
 */
const base = { id, at: z.iso.datetime(), groupId: id };
export const opSchema = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("group.create"),
    name: text(1, 60),
    groupType: z.enum(GROUP_TYPES),
    simplify: z.boolean(),
    memberId: id,
  }),
  z.object({
    ...base,
    type: z.literal("group.update"),
    name: text(1, 60).optional(),
    groupType: z.enum(GROUP_TYPES).optional(),
    simplify: z.boolean().optional(),
  }),
  z.object({ ...base, type: z.literal("group.delete") }),
  z.object({ ...base, type: z.literal("member.add"), memberId: id, name: text(1, 60) }),
  z.object({ ...base, type: z.literal("member.rename"), memberId: id, name: text(1, 60) }),
  z.object({ ...base, type: z.literal("member.remove"), memberId: id }),
  z.object({ ...base, type: z.literal("expense.save"), expense: expenseInputSchema }),
  z.object({ ...base, type: z.literal("payment.save"), payment: paymentInputSchema }),
  z.object({ ...base, type: z.literal("expense.delete"), expenseId: id }),
  z.object({ ...base, type: z.literal("expense.restore"), expenseId: id }),
  z.object({
    ...base,
    type: z.literal("comment.add"),
    expenseId: id,
    commentId: id,
    text: text(1, 1000),
  }),
]);
export type Op = z.infer<typeof opSchema>;
/** An op before the client stamps it with an id and time. */
export type OpInput = Op extends infer T ? (T extends Op ? Omit<T, "id" | "at"> : never) : never;

export type Member = {
  id: string;
  /** Null for someone added by name who has not joined with an account yet. */
  userId: string | null;
  name: string;
  removedAt: string | null;
};

export type Comment = { id: string; memberId: string; text: string; at: string };

export type Expense = {
  id: string;
  kind: "expense" | "payment";
  description: string;
  amount: number;
  date: string;
  category: Category;
  notes: string;
  /** Null for payments. */
  split: Split | null;
  paid: Record<string, number>;
  owed: Record<string, number>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  comments: Comment[];
};

export const ACTIVITY_TYPES = [
  "group.created",
  "group.renamed",
  "simplify.on",
  "simplify.off",
  "member.added",
  "member.joined",
  "member.left",
  "member.removed",
  "expense.added",
  "expense.edited",
  "expense.deleted",
  "expense.restored",
  "comment.added",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type Activity = {
  id: string;
  at: string;
  memberId: string;
  type: ActivityType;
  /** What it happened to: an expense description, a person, a new group name. */
  subject: string;
  expenseId: string | null;
  /** Extra context, for example "₹500 to ₹650". */
  detail: string | null;
};

export type Group = {
  id: string;
  name: string;
  type: GroupType;
  simplify: boolean;
  /** Null until the server has seen the group and issued a code. */
  inviteCode: string | null;
  createdBy: string;
  createdAt: string;
  /** Goes up on every change, so a client can ask only for groups that moved. */
  rev: number;
  members: Member[];
  expenses: Expense[];
  activity: Activity[];
};

export type SyncRequest = {
  /** Who the client thinks is signed in. Refused if the session belongs to someone else. */
  userId: string;
  /** Sent raw and validated one by one, so a single bad op cannot block the queue. */
  ops: unknown[];
  known: Record<string, number>;
};
export type OpResult = { id: string; ok: true } | { id: string; ok: false; error: string };
export type SyncResponse = {
  results: OpResult[];
  /** Groups whose rev differs from what the client said it had. */
  groups: Group[];
  /** Every group the person is in; anything else should be dropped locally. */
  groupIds: string[];
};

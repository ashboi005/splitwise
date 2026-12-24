import type { ActivityType, Category, Expense, GroupType, Split } from "@splitwise/core";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

const moment = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });
/** Paise. */
const money = (name: string) => bigint(name, { mode: "number" });

export const groups = pgTable("groups", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").$type<GroupType>().notNull(),
  simplify: boolean("simplify").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: moment("created_at").notNull(),
  /** Goes up on every change to the group or anything in it. Clients sync by comparing it. */
  rev: integer("rev").notNull(),
  deletedAt: moment("deleted_at"),
});

export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    /** Null for someone added by name who has not joined yet. */
    userId: text("user_id").references(() => user.id),
    name: text("name").notNull(),
    createdAt: moment("created_at").notNull().defaultNow(),
    removedAt: moment("removed_at"),
  },
  (table) => [
    unique("members_group_user").on(table.groupId, table.userId),
    index("members_user").on(table.userId),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    kind: text("kind").$type<Expense["kind"]>().notNull(),
    description: text("description").notNull(),
    amount: money("amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    category: text("category").$type<Category>().notNull(),
    notes: text("notes").notNull(),
    /** What was typed into the split form. The money itself is in expense_shares. */
    split: jsonb("split").$type<Split>(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => members.id),
    createdAt: moment("created_at").notNull(),
    updatedAt: moment("updated_at").notNull(),
    deletedAt: moment("deleted_at"),
  },
  (table) => [
    index("expenses_group").on(table.groupId),
    check("expenses_amount_positive", sql`${table.amount} > 0`),
  ],
);

export const expenseShares = pgTable(
  "expense_shares",
  {
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    paid: money("paid").notNull(),
    owed: money("owed").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.expenseId, table.memberId] }),
    check("expense_shares_not_negative", sql`${table.paid} >= 0 and ${table.owed} >= 0`),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    text: text("text").notNull(),
    at: moment("at").notNull(),
  },
  (table) => [index("comments_expense").on(table.expenseId)],
);

export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    type: text("type").$type<ActivityType>().notNull(),
    subject: text("subject").notNull(),
    expenseId: uuid("expense_id"),
    detail: text("detail"),
    at: moment("at").notNull(),
  },
  (table) => [index("activity_group_at").on(table.groupId, table.at)],
);

/** Ops that already ran, so a client retrying after a lost response cannot apply one twice. */
export const appliedOps = pgTable("applied_ops", {
  id: uuid("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  appliedAt: moment("applied_at").notNull().defaultNow(),
});

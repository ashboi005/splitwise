"use client";

import type { Activity, Group } from "@splitwise/core";

import { EmptyState, MemberAvatar, Sheet } from "@/components/bits";
import { Link } from "@/components/link";
import { myself, nameOf, timeAgo } from "@/lib/format";
import { useStore } from "@/lib/store";

const SHOWN = 100;

export function ActivityScreen() {
  const { groups, user } = useStore();
  const entries = groups
    .flatMap((group) => group.activity.map((entry) => ({ group, entry })))
    .sort((a, b) => b.entry.at.localeCompare(a.entry.at))
    .slice(0, SHOWN);

  return (
    <>
      <h1 className="py-5 text-2xl font-bold">Activity</h1>
      <Sheet>
        {entries.length === 0 && (
          <EmptyState title="Nothing has happened yet">
            Expenses, payments and changes from all your groups are listed here.
          </EmptyState>
        )}
        {entries.map(({ group, entry }) => {
          const me = myself(group, user!.id);
          return (
            <Link
              key={entry.id}
              to={
                entry.expenseId
                  ? `/groups/${group.id}/expenses/${entry.expenseId}`
                  : `/groups/${group.id}`
              }
              className="flex items-start gap-3 px-4 py-3 outline-none hover:bg-muted/60 focus-visible:bg-secondary"
            >
              <MemberAvatar group={group} memberId={entry.memberId} className="size-9" />
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block break-words">
                  <strong className="font-semibold">{nameOf(group, entry.memberId, me.id)}</strong>{" "}
                  {describe(entry, group)}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {group.name}, {timeAgo(entry.at)}
                </span>
              </span>
            </Link>
          );
        })}
      </Sheet>
    </>
  );
}

function describe(entry: Activity, group: Group): string {
  const isPayment =
    group.expenses.find((expense) => expense.id === entry.expenseId)?.kind === "payment";
  const what = isPayment ? "a payment" : `"${entry.subject}"`;
  const detail = entry.detail ? `, ${entry.detail}` : "";
  switch (entry.type) {
    case "group.created":
      return "created the group";
    case "group.renamed":
      return `renamed "${entry.detail}" to "${entry.subject}"`;
    case "simplify.on":
      return "turned on simplify debts";
    case "simplify.off":
      return "turned off simplify debts";
    case "member.added":
      return `added ${entry.subject}`;
    case "member.joined":
      return "joined";
    case "member.left":
      return "left";
    case "member.removed":
      return `removed ${entry.subject}`;
    case "expense.added":
      return `${isPayment ? "recorded" : "added"} ${what}${detail}`;
    case "expense.edited":
      return `edited ${what}${detail}`;
    case "expense.deleted":
      return `deleted ${what}${detail}`;
    case "expense.restored":
      return `restored ${what}${detail}`;
    case "comment.added":
      return `commented on ${what}: ${entry.detail}`;
  }
}

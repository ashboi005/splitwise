"use client";

import {
  type Expense,
  formatINR,
  type Group,
  groupDebts,
  netBalances,
  pairwiseDebts,
  simplifyDebts,
} from "@splitwise/core";
import { Input } from "@splitwise/ui/components/input";
import { Switch } from "@splitwise/ui/components/switch";
import { cn } from "@splitwise/ui/lib/utils";
import { ArrowRight, HandCoins, Search, Settings, UserPlus } from "lucide-react";
import { useState } from "react";

import {
  CATEGORY_INFO,
  EmptyState,
  MemberAvatar,
  PendingMark,
  ScreenHeader,
  Sheet,
  toneOf,
} from "@/components/bits";
import { DebtGraph } from "@/components/debt-graph";
import { InviteCard } from "@/components/invite-card";
import { ButtonLink, Link } from "@/components/link";
import { activeMembers, monthLabel, myself, nameOf, newestFirst, shortMonth } from "@/lib/format";
import { change, type User, useStore } from "@/lib/store";

const TABS = ["expenses", "balances", "totals"] as const;
const LABELS = { expenses: "Expenses", balances: "Balances", totals: "Totals" };

export function GroupScreen({
  group,
  user,
  tab: wanted,
}: {
  group: Group;
  user: User;
  tab: string | null;
}) {
  const me = myself(group, user.id);
  const tab = TABS.find((name) => name === wanted) ?? "expenses";
  const mine = groupDebts(group).filter((debt) => debt.from === me.id || debt.to === me.id);
  const base = `/groups/${group.id}`;

  return (
    <>
      <ScreenHeader title={group.name} back="/">
        <ButtonLink variant="ghost" size="icon" aria-label="Invite people" to={`${base}/settings`}>
          <UserPlus />
        </ButtonLink>
        <ButtonLink variant="ghost" size="icon" aria-label="Group settings" to={`${base}/settings`}>
          <Settings />
        </ButtonLink>
      </ScreenHeader>

      <section aria-label="Your balance" className="flex items-end justify-between gap-4 pt-2 pb-5">
        {mine.length === 0 ? (
          <p className="text-xl font-semibold">
            {group.expenses.some((expense) => !expense.deletedAt)
              ? "You are settled up here"
              : "No expenses yet"}
          </p>
        ) : (
          <ul className="space-y-0.5 text-lg leading-snug">
            {mine.slice(0, 4).map((debt) => {
              const getting = debt.to === me.id;
              return (
                <li key={debt.from + debt.to}>
                  {getting
                    ? `${nameOf(group, debt.from, me.id)} owes you `
                    : `You owe ${nameOf(group, debt.to, me.id)} `}
                  <strong className={cn("money", toneOf(getting ? 1 : -1))}>
                    {formatINR(debt.amount)}
                  </strong>
                </li>
              );
            })}
            {mine.length > 4 && (
              <li className="text-base text-muted-foreground">and {mine.length - 4} more</li>
            )}
          </ul>
        )}
        {mine.length > 0 && tab !== "balances" && (
          <ButtonLink
            variant="secondary"
            to={mine.length === 1 ? settleLink(group.id, mine[0]!) : `${base}?tab=balances`}
          >
            <HandCoins /> Settle up
          </ButtonLink>
        )}
      </section>

      <div role="tablist" className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {TABS.map((name) => (
          <Link
            key={name}
            role="tab"
            aria-selected={tab === name}
            to={name === "expenses" ? base : `${base}?tab=${name}`}
            replace
            className={cn(
              "grid h-9 place-items-center rounded-lg text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              tab === name ? "bg-card text-foreground dark:bg-input" : "text-muted-foreground",
            )}
          >
            {LABELS[name]}
          </Link>
        ))}
      </div>

      {tab === "expenses" && <Expenses group={group} meId={me.id} />}
      {tab === "balances" && <Balances group={group} meId={me.id} />}
      {tab === "totals" && <Totals group={group} meId={me.id} />}
    </>
  );
}

const settleLink = (groupId: string, debt: { from: string; to: string; amount: number }) =>
  `/groups/${groupId}/settle?from=${debt.from}&to=${debt.to}&amount=${debt.amount}`;

/* --------------------------------------------------------------- expenses */

function Expenses({ group, meId }: { group: Group; meId: string }) {
  const [query, setQuery] = useState("");
  const { pending } = useStore();
  const all = group.expenses.filter((expense) => !expense.deletedAt).sort(newestFirst);

  if (all.length === 0) {
    const alone = activeMembers(group).length === 1;
    return alone ? (
      <InviteCard group={group} title="Bring your people in" />
    ) : (
      <Sheet>
        <EmptyState
          title="Add the first expense"
          action={<ButtonLink to={`/groups/${group.id}/add`}>Add expense</ButtonLink>}
        >
          Say who paid and who it was for. The balances work themselves out.
        </EmptyState>
      </Sheet>
    );
  }

  const text = query.trim().toLowerCase();
  const shown = text
    ? all.filter((expense) =>
        [
          expense.description,
          expense.notes,
          CATEGORY_INFO[expense.category].label,
          ...Object.keys(expense.paid).map((id) => nameOf(group, id, "")),
        ].some((part) => part.toLowerCase().includes(text)),
      )
    : all;
  const months = Map.groupBy(shown, (expense) => expense.date.slice(0, 7));

  return (
    <>
      {all.length > 8 && (
        <div className="relative mb-2">
          <Search className="absolute top-3 left-3 size-5 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search expenses"
            placeholder="Search expenses"
            className="pl-10"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      {shown.length === 0 && (
        <p className="py-10 text-center text-muted-foreground">Nothing matches "{query}".</p>
      )}
      {[...months].map(([month, expenses]) => (
        <section key={month} className="mb-5">
          <h2 className="px-1 pt-2 pb-2 text-sm font-semibold text-muted-foreground">
            {monthLabel(expenses[0]!.date)}
          </h2>
          <Sheet>
            {expenses.map((expense) => (
              <ExpenseRow
                key={expense.id}
                group={group}
                expense={expense}
                meId={meId}
                pending={pending.has(expense.id)}
              />
            ))}
          </Sheet>
        </section>
      ))}
    </>
  );
}

function ExpenseRow({
  group,
  expense,
  meId,
  pending,
}: {
  group: Group;
  expense: Expense;
  meId: string;
  pending: boolean;
}) {
  const isPayment = expense.kind === "payment";
  const Icon = isPayment ? HandCoins : CATEGORY_INFO[expense.category].icon;
  const payers = Object.keys(expense.paid);
  const involved = meId in expense.paid || meId in expense.owed;
  const effect = (expense.paid[meId] ?? 0) - (expense.owed[meId] ?? 0);
  const receiver = Object.keys(expense.owed)[0] ?? "";

  return (
    <Link
      to={`/groups/${group.id}/expenses/${expense.id}`}
      className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/60 focus-visible:bg-secondary"
    >
      <span className="w-8 shrink-0 text-center leading-none">
        <span className="money block text-lg font-semibold">{Number(expense.date.slice(8))}</span>
        <span className="text-xs text-muted-foreground">{shortMonth(expense.date)}</span>
      </span>
      <Icon
        aria-hidden
        className={cn("size-5 shrink-0", isPayment ? "text-owed" : "text-muted-foreground")}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cn("truncate", !isPayment && "font-semibold")}>
            {isPayment
              ? `${nameOf(group, payers[0]!, meId)} paid ${nameOf(group, receiver, meId, "you")}`
              : expense.description}
          </span>
          {pending && <PendingMark />}
        </span>
        {!isPayment && (
          <span className="block truncate text-sm text-muted-foreground">
            {payers.length > 1 ? `${payers.length} people` : nameOf(group, payers[0]!, meId)} paid{" "}
            <span className="money">{formatINR(expense.amount)}</span>
          </span>
        )}
      </span>
      {isPayment ? (
        <span className="money font-semibold">{formatINR(expense.amount)}</span>
      ) : !involved ? (
        <span className="text-sm text-muted-foreground">not involved</span>
      ) : effect === 0 ? (
        <span className="text-sm text-muted-foreground">no change</span>
      ) : (
        <span className={cn("text-right leading-tight", toneOf(effect))}>
          <span className="block text-xs">{effect > 0 ? "you lent" : "you borrowed"}</span>
          <span className="money block font-semibold">{formatINR(effect)}</span>
        </span>
      )}
    </Link>
  );
}

/* --------------------------------------------------------------- balances */

function Balances({ group, meId }: { group: Group; meId: string }) {
  const net = netBalances(group.expenses);
  const plain = pairwiseDebts(group.expenses);
  const simple = simplifyDebts(net);
  const debts = group.simplify ? simple : plain;
  // Everyone either view needs, so people stay in place when the switch flips.
  const inGraph = new Set([...plain, ...simple].flatMap((debt) => [debt.from, debt.to]));
  const people = group.members.filter((member) => inGraph.has(member.id));
  const count = (n: number) => (n === 1 ? "1 payment" : `${n} payments`);

  return (
    <div className="space-y-5">
      <Sheet>
        {debts.length === 0 ? (
          <EmptyState title="Everyone is settled up">Nobody owes anybody anything.</EmptyState>
        ) : (
          people.length <= 10 && (
            <div className="p-4 pt-5">
              <DebtGraph
                meId={meId}
                debts={debts}
                people={people.map((member) => ({
                  id: member.id,
                  tint: group.members.indexOf(member),
                  name: member.name,
                }))}
              />
            </div>
          )
        )}
        <label className="flex items-center justify-between gap-4 p-4">
          <span>
            <span className="block font-semibold">Simplify debts</span>
            <span className="block text-sm text-muted-foreground">
              {plain.length > simple.length
                ? group.simplify
                  ? `${count(simple.length)} instead of ${plain.length}. Everyone still ends up even.`
                  : `Could settle with ${count(simple.length)} instead of ${plain.length}.`
                : "Applies to everyone in the group."}
            </span>
          </span>
          <Switch
            checked={group.simplify}
            onCheckedChange={(simplify) =>
              void change({ type: "group.update", groupId: group.id, simplify })
            }
          />
        </label>
      </Sheet>

      {debts.length > 0 && (
        <section>
          <h2 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">Who owes whom</h2>
          <Sheet>
            {debts.map((debt) => {
              const mine = debt.from === meId || debt.to === meId;
              return (
                <div key={debt.from + debt.to} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex items-center">
                    <MemberAvatar group={group} memberId={debt.from} className="size-9" />
                    <ArrowRight aria-hidden className="mx-1 size-4 text-muted-foreground" />
                    <MemberAvatar group={group} memberId={debt.to} className="size-9" />
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="block truncate text-sm">
                      {nameOf(group, debt.from, meId)} {debt.from === meId ? "owe" : "owes"}{" "}
                      {nameOf(group, debt.to, meId, "you")}
                    </span>
                    <span
                      className={cn(
                        "money font-semibold",
                        mine && toneOf(debt.to === meId ? 1 : -1),
                      )}
                    >
                      {formatINR(debt.amount)}
                    </span>
                  </span>
                  <ButtonLink
                    size="sm"
                    variant={mine ? "default" : "outline"}
                    to={settleLink(group.id, debt)}
                  >
                    Settle up
                  </ButtonLink>
                </div>
              );
            })}
          </Sheet>
        </section>
      )}

      <section>
        <h2 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">Overall balances</h2>
        <Sheet>
          {group.members
            .filter((member) => !member.removedAt || net[member.id])
            .map((member) => {
              const balance = net[member.id] ?? 0;
              const isMe = member.id === meId;
              return (
                <div key={member.id} className="flex items-center gap-3 px-4 py-2.5">
                  <MemberAvatar group={group} memberId={member.id} className="size-9" />
                  <span className="min-w-0 flex-1 truncate">{isMe ? "You" : member.name}</span>
                  {balance === 0 ? (
                    <span className="text-sm text-muted-foreground">settled up</span>
                  ) : (
                    <span className={toneOf(balance)}>
                      <span className="text-sm">
                        {balance > 0
                          ? isMe
                            ? "get back"
                            : "gets back"
                          : isMe
                            ? "owe"
                            : "owes"}{" "}
                      </span>
                      <span className="money font-semibold">{formatINR(balance)}</span>
                    </span>
                  )}
                </div>
              );
            })}
        </Sheet>
      </section>
    </div>
  );
}

/* ----------------------------------------------------------------- totals */

function Totals({ group, meId }: { group: Group; meId: string }) {
  const expenses = group.expenses.filter((e) => e.kind === "expense" && !e.deletedAt);
  if (expenses.length === 0) {
    return (
      <Sheet>
        <EmptyState title="Nothing spent yet">
          Totals show up here once the group has an expense.
        </EmptyState>
      </Sheet>
    );
  }
  const spent = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const byCategory: Record<string, number> = {};
  const paid: Record<string, number> = {};
  const share: Record<string, number> = {};
  for (const expense of expenses) {
    byCategory[expense.category] = (byCategory[expense.category] ?? 0) + expense.amount;
    for (const [id, amount] of Object.entries(expense.paid)) paid[id] = (paid[id] ?? 0) + amount;
    for (const [id, amount] of Object.entries(expense.owed)) share[id] = (share[id] ?? 0) + amount;
  }
  const categories = (Object.keys(CATEGORY_INFO) as (keyof typeof CATEGORY_INFO)[])
    .filter((category) => byCategory[category])
    .sort((a, b) => byCategory[b]! - byCategory[a]!);
  const top = byCategory[categories[0]!]!;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-card p-4">
        <p className="text-sm text-muted-foreground">The group has spent</p>
        <p className="money text-3xl font-bold">{formatINR(spent)}</p>
        <ul className="mt-4 space-y-3 border-t pt-4">
          {categories.map((category) => {
            const { icon: Icon, label } = CATEGORY_INFO[category];
            const amount = byCategory[category]!;
            return (
              <li key={category}>
                <div className="mb-1 flex items-center gap-2 text-sm">
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                  <span className="flex-1">{label}</span>
                  <span className="money font-semibold">{formatINR(amount)}</span>
                </div>
                <div
                  aria-hidden
                  className="h-2 rounded-r-full bg-primary"
                  style={{ width: `${Math.max(1, (amount / top) * 100)}%` }}
                />
              </li>
            );
          })}
        </ul>
      </section>
      <Sheet>
        <table className="w-full">
          <thead className="text-sm text-muted-foreground">
            <tr className="border-b">
              <th className="px-4 py-3 text-left font-medium">Person</th>
              <th className="py-3 text-right font-medium">Paid</th>
              <th className="px-4 py-3 text-right font-medium">Their share</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {group.members
              .filter((member) => !member.removedAt || paid[member.id] || share[member.id])
              .map((member) => (
                <tr key={member.id}>
                  <td className="max-w-0 truncate px-4 py-2.5">
                    {member.id === meId ? "You" : member.name}
                  </td>
                  <td className="money py-2.5 text-right">{formatINR(paid[member.id] ?? 0)}</td>
                  <td className="money px-4 py-2.5 text-right">
                    {formatINR(share[member.id] ?? 0)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </Sheet>
    </div>
  );
}

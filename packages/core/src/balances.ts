import type { Expense, Group } from "./model";

export type Debt = { from: string; to: string; amount: number };
type Entry = Pick<Expense, "paid" | "owed" | "deletedAt">;

/** Member id -> paise. Positive means the group owes them, negative means they owe the group. */
export function netBalances(entries: readonly Entry[]): Record<string, number> {
  const net: Record<string, number> = {};
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    for (const [id, amount] of Object.entries(entry.paid)) net[id] = (net[id] ?? 0) + amount;
    for (const [id, amount] of Object.entries(entry.owed)) net[id] = (net[id] ?? 0) - amount;
  }
  return net;
}

/** Biggest debtor pays biggest creditor, repeat. At most n-1 payments for n people. */
function settleGreedily(net: Readonly<Record<string, number>>): Debt[] {
  const bySize = (a: { id: string; left: number }, b: { id: string; left: number }) =>
    b.left - a.left || (a.id < b.id ? -1 : 1);
  const entries = Object.entries(net);
  const creditors = entries.filter(([, v]) => v > 0).map(([id, left]) => ({ id, left }));
  const debtors = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, left: -v }));
  const debts: Debt[] = [];
  while (creditors.length && debtors.length) {
    const creditor = creditors.sort(bySize)[0]!;
    const debtor = debtors.sort(bySize)[0]!;
    const amount = Math.min(creditor.left, debtor.left);
    debts.push({ from: debtor.id, to: creditor.id, amount });
    creditor.left -= amount;
    debtor.left -= amount;
    if (creditor.left === 0) creditors.shift();
    if (debtor.left === 0) debtors.shift();
  }
  return debts;
}

/**
 * Who owes whom from the expenses themselves: each expense is settled on its own, then debts
 * between the same two people cancel out.
 */
export function pairwiseDebts(entries: readonly Entry[]): Debt[] {
  const pairs = new Map<string, Debt>();
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    for (const debt of settleGreedily(netBalances([entry]))) {
      const [from, to] = debt.from < debt.to ? [debt.from, debt.to] : [debt.to, debt.from];
      const key = `${from}|${to}`;
      const pair = pairs.get(key) ?? { from, to, amount: 0 };
      pair.amount += debt.from === from ? debt.amount : -debt.amount;
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()]
    .filter((pair) => pair.amount !== 0)
    .map((pair) =>
      pair.amount > 0 ? pair : { from: pair.to, to: pair.from, amount: -pair.amount },
    )
    .sort(byAmount);
}

/** Above this many people with a balance, the exact search is skipped (it doubles per person). */
const EXACT_LIMIT = 15;

/**
 * The fewest payments that clear everyone's balance.
 *
 * People can be cut into independent circles whose balances sum to zero, and a circle of k people
 * needs k-1 payments, so the best plan is the one with the most circles. That is found exactly
 * for up to EXACT_LIMIT people; larger groups use the greedy plan, which is still at most n-1.
 */
export function simplifyDebts(net: Readonly<Record<string, number>>): Debt[] {
  const people = Object.entries(net)
    .filter(([, value]) => value !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  if (people.length > EXACT_LIMIT) return settleGreedily(Object.fromEntries(people)).sort(byAmount);

  const size = 1 << people.length;
  const sums = new Float64Array(size);
  const circles = new Uint8Array(size);
  const last = new Int8Array(size).fill(-1);
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sums[mask] = sums[mask & (mask - 1)]! + people[low]![1];
    let best = -1;
    for (let i = 0; i < people.length; i++) {
      if (!(mask & (1 << i))) continue;
      const without = circles[mask ^ (1 << i)]!;
      if (without > best) {
        best = without;
        last[mask] = i;
      }
    }
    circles[mask] = best + (sums[mask] === 0 ? 1 : 0);
  }

  // Walk back from "everyone", closing a circle each time the remaining people sum to zero.
  const debts: Debt[] = [];
  let circle: Record<string, number> = {};
  for (let mask = size - 1; mask > 0; ) {
    const [id, value] = people[last[mask]!]!;
    circle[id] = value;
    mask ^= 1 << last[mask]!;
    if (sums[mask] === 0) {
      debts.push(...settleGreedily(circle));
      circle = {};
    }
  }
  return debts.sort(byAmount);
}

function byAmount(a: Debt, b: Debt) {
  return b.amount - a.amount || (a.from + a.to < b.from + b.to ? -1 : 1);
}

/** Who owes whom in a group, honouring its "simplify debts" setting. */
export function groupDebts(group: Pick<Group, "expenses" | "simplify">): Debt[] {
  return group.simplify
    ? simplifyDebts(netBalances(group.expenses))
    : pairwiseDebts(group.expenses);
}

export type PersonBalance = {
  /** The user id, or the member id for someone without an account. */
  key: string;
  name: string;
  /** Positive: they owe you. Negative: you owe them. */
  amount: number;
  groups: { groupId: string; memberId: string; amount: number }[];
};

/** Your balance with every person you share a group with, across all groups. */
export function peopleBalances(groups: readonly Group[], userId: string): PersonBalance[] {
  const people = new Map<string, PersonBalance>();
  for (const group of groups) {
    const me = group.members.find((member) => member.userId === userId);
    if (!me) continue;
    const debts = groupDebts(group);
    for (const member of group.members) {
      if (member.id === me.id) continue;
      let amount = 0;
      for (const debt of debts) {
        if (debt.from === member.id && debt.to === me.id) amount += debt.amount;
        if (debt.from === me.id && debt.to === member.id) amount -= debt.amount;
      }
      if (member.removedAt && amount === 0) continue;
      const key = member.userId ?? member.id;
      const person = people.get(key) ?? { key, name: member.name, amount: 0, groups: [] };
      person.amount += amount;
      person.groups.push({ groupId: group.id, memberId: member.id, amount });
      people.set(key, person);
    }
  }
  return [...people.values()].sort(
    (a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.name.localeCompare(b.name),
  );
}

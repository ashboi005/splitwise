import { describe, expect, test } from "bun:test";

import { type Debt, netBalances, pairwiseDebts, simplifyDebts } from "../src";

const entry = (paid: Record<string, number>, owed: Record<string, number>) => ({
  paid,
  owed,
  deletedAt: null,
});

/** Balances after every debt is paid. All zero means the plan works. */
function after(net: Record<string, number>, debts: Debt[]) {
  const left = { ...net };
  for (const { from, to, amount } of debts) {
    expect(amount).toBeGreaterThan(0);
    left[from] = (left[from] ?? 0) + amount;
    left[to] = (left[to] ?? 0) - amount;
  }
  return Object.values(left).filter((value) => value !== 0);
}

describe("who owes whom", () => {
  // A owes B 100, B owes C 100.
  const chain = [entry({ b: 100 }, { a: 100 }), entry({ c: 100 }, { b: 100 })];

  test("without simplifying, both debts stand", () => {
    expect(pairwiseDebts(chain)).toEqual([
      { from: "a", to: "b", amount: 100 },
      { from: "b", to: "c", amount: 100 },
    ]);
  });

  test("simplified, A pays C directly and B drops out", () => {
    expect(simplifyDebts(netBalances(chain))).toEqual([{ from: "a", to: "c", amount: 100 }]);
  });

  test("debts between two people cancel out", () => {
    const entries = [entry({ a: 500 }, { b: 500 }), entry({ b: 200 }, { a: 200 })];
    expect(pairwiseDebts(entries)).toEqual([{ from: "b", to: "a", amount: 300 }]);
  });

  test("a payment clears a debt, and overpaying turns it around", () => {
    const debt = entry({ a: 500 }, { b: 500 });
    expect(pairwiseDebts([debt, entry({ b: 500 }, { a: 500 })])).toEqual([]);
    expect(pairwiseDebts([debt, entry({ b: 700 }, { a: 700 })])).toEqual([
      { from: "a", to: "b", amount: 200 },
    ]);
  });

  test("several people paying for one expense", () => {
    const shared = entry({ a: 600, b: 300 }, { a: 300, b: 300, c: 300 });
    expect(pairwiseDebts([shared])).toEqual([{ from: "c", to: "a", amount: 300 }]);
  });

  test("deleted entries do not count", () => {
    const deleted = { ...entry({ a: 500 }, { b: 500 }), deletedAt: "2026-01-01T00:00:00.000Z" };
    expect(netBalances([deleted])).toEqual({});
    expect(pairwiseDebts([deleted])).toEqual([]);
  });

  test("finds the true minimum where the greedy plan needs one more payment", () => {
    // Two independent circles: {a, b, c} and {d, e}. Greedy starts by crossing them.
    const net = { a: 6, b: -3, c: -3, d: 5, e: -5 };
    const plan = simplifyDebts(net);
    expect(after(net, plan)).toEqual([]);
    expect(plan).toHaveLength(3);
  });

  test("random groups: both views settle everyone, simplified never needs more payments", () => {
    for (let run = 0; run < 400; run++) {
      const people = Array.from({ length: 2 + (run % 9) }, (_, i) => `p${i}`);
      const pick = () => people[Math.floor(Math.random() * people.length)]!;
      const entries = Array.from({ length: 1 + (run % 14) }, () => {
        const amount = 1 + Math.floor(Math.random() * 50_000);
        const cut = Math.floor(Math.random() * amount);
        const owed: Record<string, number> = { [pick()]: cut };
        const other = pick();
        owed[other] = (owed[other] ?? 0) + amount - cut;
        return entry({ [pick()]: amount }, owed);
      });
      const net = netBalances(entries);
      const plain = pairwiseDebts(entries);
      const simple = simplifyDebts(net);
      expect(after(net, plain)).toEqual([]);
      expect(after(net, simple)).toEqual([]);
      expect(simple.length).toBeLessThanOrEqual(plain.length);
      expect(simple.length).toBeLessThan(people.length);
    }
  });

  test("large groups still settle", () => {
    const net: Record<string, number> = {};
    for (let i = 0; i < 40; i++) net[`p${i}`] = i % 2 ? 100 + i : -(100 + i + 1);
    expect(after(net, simplifyDebts(net))).toEqual([]);
  });
});

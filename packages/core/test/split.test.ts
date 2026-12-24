import { describe, expect, test } from "bun:test";

import { computeOwed, type Split, sumValues } from "../src";

const owed = (amount: number, split: Split) => computeOwed(amount, split, "seed");

describe("computeOwed", () => {
  test("equal, only between some people", () => {
    expect(owed(9000, { mode: "equal", members: ["a", "c"] })).toEqual({ a: 4500, c: 4500 });
  });

  test("equal ignores a person listed twice", () => {
    expect(owed(9000, { mode: "equal", members: ["a", "a", "b"] })).toEqual({ a: 4500, b: 4500 });
  });

  test("exact amounts must match the total", () => {
    expect(owed(1000, { mode: "exact", amounts: { a: 700, b: 300, c: 0 } })).toEqual({
      a: 700,
      b: 300,
    });
    expect(() => owed(1000, { mode: "exact", amounts: { a: 700 } })).toThrow("₹3 short of");
    expect(() => owed(1000, { mode: "exact", amounts: { a: 1300 } })).toThrow("₹3 over");
  });

  test("percent must be 100", () => {
    const thirds = { a: 3333, b: 3333, c: 3334 };
    expect(owed(100_000, { mode: "percent", percents: thirds })).toEqual({
      a: 33330,
      b: 33330,
      c: 33340,
    });
    expect(() => owed(100, { mode: "percent", percents: { a: 9999 } })).toThrow("99.99%");
  });

  test("shares, including halves", () => {
    expect(owed(3500, { mode: "shares", shares: { a: 100, b: 200, c: 50 } })).toEqual({
      a: 1000,
      b: 2000,
      c: 500,
    });
    expect(() => owed(100, { mode: "shares", shares: { a: 0 } })).toThrow("at least one");
  });

  test("adjust gives extras first, then splits the rest", () => {
    const split: Split = { mode: "adjust", members: ["a", "b"], extras: { a: 200 } };
    expect(owed(1000, split)).toEqual({ a: 600, b: 400 });
    expect(() => owed(100, split)).toThrow("₹1 over");
  });

  test("items: tax and discount follow what each person ordered", () => {
    const split: Split = {
      mode: "items",
      items: [
        { name: "Thali", amount: 30000, members: ["a"] },
        { name: "Lassi", amount: 10000, members: ["a", "b"] },
      ],
    };
    expect(owed(40000, split)).toEqual({ a: 35000, b: 5000 });
    expect(owed(44000, split)).toEqual({ a: 38500, b: 5500 });
    expect(owed(36000, split)).toEqual({ a: 31500, b: 4500 });
  });

  test("every mode adds up to the total for awkward amounts", () => {
    const m = ["a", "b", "c", "d", "e", "f", "g"];
    for (let amount = 1; amount < 400; amount++) {
      const splits: Split[] = [
        { mode: "equal", members: m },
        { mode: "percent", percents: { a: 1111, b: 2222, c: 6667 } },
        { mode: "shares", shares: { a: 150, b: 100, c: 33 } },
        { mode: "adjust", members: m, extras: { a: 1 } },
        {
          mode: "items",
          items: [
            { name: "", amount: 101, members: ["a", "b", "c"] },
            { name: "", amount: 7, members: ["d", "e"] },
          ],
        },
      ];
      for (const split of splits) expect(sumValues(owed(amount, split))).toBe(amount);
    }
  });
});

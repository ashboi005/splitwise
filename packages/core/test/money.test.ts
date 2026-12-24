import { describe, expect, test } from "bun:test";

import { allocate, formatINR, parseRupees, sumValues, toRupeeInput } from "../src";

describe("parseRupees", () => {
  test.each([
    ["0", 0],
    ["1", 100],
    ["1.5", 150],
    ["1.05", 105],
    [".5", 50],
    ["12.", 1200],
    ["₹1,23,456.78", 12345678],
    // 19.99 * 100 is 1998.9999999999998 in floating point.
    ["19.99", 1999],
  ])("%s -> %d paise", (input, paise) => expect(parseRupees(input)).toBe(paise));

  test.each(["", ".", "-5", "1.234", "abc", "1e5", "99999999999"])("rejects %p", (input) =>
    expect(parseRupees(input)).toBeNull(),
  );

  test("round-trips through the input format", () => {
    for (const paise of [1, 10, 99, 100, 1999, 123450]) {
      expect(parseRupees(toRupeeInput(paise))).toBe(paise);
    }
  });
});

test("formatINR groups in lakhs and hides zero paise", () => {
  expect(formatINR(12345600)).toBe("₹1,23,456");
  expect(formatINR(-12345650)).toBe("₹1,23,456.50");
});

describe("allocate", () => {
  test("100 rupees between three people", () => {
    const parts = allocate(10000, { a: 1, b: 1, c: 1 }, "x");
    expect(Object.values(parts).sort()).toEqual([3333, 3333, 3334]);
  });

  test("ignores the order people are listed in", () => {
    expect(allocate(10001, { a: 1, b: 2, c: 3 }, "s")).toEqual(
      allocate(10001, { c: 3, a: 1, b: 2 }, "s"),
    );
  });

  test("the odd paisa moves around between expenses", () => {
    const unlucky = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const parts = allocate(100, { a: 1, b: 1, c: 1 }, `expense-${i}`);
      unlucky.add(Object.keys(parts).find((id) => parts[id] === 34)!);
    }
    expect(unlucky.size).toBe(3);
  });

  test("always adds up, and is never a paisa or more off the exact share", () => {
    for (let run = 0; run < 3000; run++) {
      const total = Math.floor(Math.random() * 1e11);
      const weights: Record<string, number> = {};
      const people = 1 + Math.floor(Math.random() * 12);
      for (let i = 0; i < people; i++) weights[`p${i}`] = Math.floor(Math.random() * 1e6) + 1;
      const parts = allocate(total, weights, String(run));
      expect(sumValues(parts)).toBe(total);
      const sum = BigInt(sumValues(weights));
      for (const [id, part] of Object.entries(parts)) {
        const error = BigInt(part) * sum - BigInt(total) * BigInt(weights[id]!);
        expect(error < sum && error > -sum).toBe(true);
      }
    }
  });
});

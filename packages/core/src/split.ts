import type { Split } from "./model";
import { allocate, formatINR, sumValues } from "./money";

/** A rule was broken. The message is written for the person using the app. */
export class RuleError extends Error {
  override name = "RuleError";
}

const once = (ids: readonly string[]) => [...new Set(ids)];
const equally = (ids: readonly string[]) => Object.fromEntries(once(ids).map((id) => [id, 1]));

/**
 * Works out what each person owes. The result always adds up to exactly `amount`.
 * `seed` (the expense id) decides who absorbs a leftover paisa.
 */
export function computeOwed(amount: number, split: Split, seed: string): Record<string, number> {
  return dropZeros(owedFor(amount, split, seed));
}

function owedFor(amount: number, split: Split, seed: string): Record<string, number> {
  switch (split.mode) {
    case "equal":
      return allocate(amount, equally(split.members), seed);

    case "exact": {
      const difference = amount - sumValues(split.amounts);
      if (difference !== 0) {
        throw new RuleError(
          `The amounts are ${formatINR(difference)} ${difference > 0 ? "short of" : "over"} the total`,
        );
      }
      return split.amounts;
    }

    case "percent": {
      const total = sumValues(split.percents);
      if (total !== 10_000) {
        throw new RuleError(`The percentages add up to ${total / 100}%, not 100%`);
      }
      return allocate(amount, split.percents, seed);
    }

    case "shares":
      if (sumValues(split.shares) === 0) throw new RuleError("Give at least one person a share");
      return allocate(amount, split.shares, seed);

    case "adjust": {
      const members = once(split.members);
      const extras = Object.entries(split.extras).filter(([, extra]) => extra > 0);
      if (extras.some(([id]) => !members.includes(id))) {
        throw new RuleError("Only people in the split can pay extra");
      }
      const rest = amount - extras.reduce((sum, [, extra]) => sum + extra, 0);
      if (rest < 0) throw new RuleError(`The extras are ${formatINR(rest)} over the total`);
      const owed = allocate(rest, equally(members), seed);
      for (const [id, extra] of extras) owed[id]! += extra;
      return owed;
    }

    case "items": {
      const subtotals: Record<string, number> = {};
      split.items.forEach((item, index) => {
        const parts = allocate(item.amount, equally(item.members), `${seed}:${index}`);
        for (const [id, part] of Object.entries(parts)) {
          subtotals[id] = (subtotals[id] ?? 0) + part;
        }
      });
      // When the items already equal the total this hands back the subtotals untouched.
      return allocate(amount, subtotals, seed);
    }
  }
}

function dropZeros(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== 0));
}

/**
 * All money is an integer number of paise. Rupees only exist at the edges:
 * parsing what someone typed, and formatting what they read.
 */

/** ₹100 crore. Far below 2^53 paise, so sums over a whole group stay exact. */
export const MAX_AMOUNT = 100_000_000_000;

/** "1,234.5" -> 123450. Returns null for anything that is not a plain rupee amount. */
export function parseRupees(input: string): number | null {
  const text = input.replace(/[₹,\s]/g, "");
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(text);
  if (!match || !/\d/.test(text)) return null;
  const paise = Number(match[1] || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return paise <= MAX_AMOUNT ? paise : null;
}

/** Paise as a string for an input field: 123450 -> "1234.50", 120000 -> "1200". */
export function toRupeeInput(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, "0")}`;
}

const whole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const withPaise = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

/** ₹1,23,456 or ₹1,23,456.50. The sign is dropped: the UI says who owes whom in words. */
export function formatINR(paise: number): string {
  const abs = Math.abs(paise);
  return (abs % 100 === 0 ? whole : withPaise).format(abs / 100);
}

/** Small stable string hash (FNV-1a). Used only to rotate who absorbs leftover paise. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Splits `total` in proportion to `weights` so the parts add up to exactly `total`.
 *
 * Largest-remainder method: everyone gets their share rounded down, then the leftover paise go
 * one each to the largest fractions. Ties are broken by a rotation derived from `seed`, so the
 * same person does not pay the odd paisa on every expense.
 *
 * Ids are sorted first, so the result never depends on the order the caller listed people in.
 */
export function allocate(
  total: number,
  weights: Readonly<Record<string, number>>,
  seed: string,
): Record<string, number> {
  const ids = Object.keys(weights).sort();
  const sum = ids.reduce((acc, id) => acc + BigInt(weights[id]!), 0n);
  if (sum <= 0n) throw new RangeError("Weights must add up to more than zero");

  const offset = hashSeed(seed) % ids.length;
  // BigInt because amount * weight can pass 2^53.
  const parts = ids.map((id, index) => {
    const scaled = BigInt(total) * BigInt(weights[id]!);
    return {
      id,
      amount: Number(scaled / sum),
      fraction: scaled % sum,
      turn: (index + offset) % ids.length,
    };
  });

  let left = total - parts.reduce((acc, part) => acc + part.amount, 0);
  const order = [...parts].sort((a, b) =>
    a.fraction === b.fraction ? a.turn - b.turn : a.fraction > b.fraction ? -1 : 1,
  );
  for (const part of order) {
    if (left === 0) break;
    part.amount += 1;
    left -= 1;
  }
  return Object.fromEntries(parts.map((part) => [part.id, part.amount]));
}

export function sumValues(record: Readonly<Record<string, number>>): number {
  let total = 0;
  for (const value of Object.values(record)) total += value;
  return total;
}

"use client";

import { type Debt, formatINR } from "@splitwise/core";
import { cn } from "@splitwise/ui/lib/utils";

import { Avatar } from "./bits";

type Person = { id: string; tint: number; name: string };

const WIDTH = 340;
const NODE = 24;

/**
 * Who owes whom, drawn. People sit on a ring, each arrow runs from the person paying to the
 * person being paid, and thicker means more money. When "simplify debts" flips, the people stay
 * put and only the arrows change, so you can see exactly what simplifying did.
 */
export function DebtGraph({
  people,
  debts,
  meId,
}: {
  people: Person[];
  debts: Debt[];
  meId?: string;
}) {
  const height = [110, 110, 110, 190, 230][people.length] ?? 300;
  // Two people sit side by side; more start from the top and go clockwise.
  const start = people.length === 2 ? Math.PI : -Math.PI / 2;
  const angles = people.map((_, index) => start + (index * 2 * Math.PI) / people.length);
  // Odd numbers of people leave a gap at the bottom of a ring, so stretch it to fill the height.
  const heights = angles.map((angle) => Math.round(Math.sin(angle) * 1000) / 1000);
  const [highest, lowest] = [Math.min(...heights), Math.max(...heights)];
  const [top, bottom] = [NODE + 2, height - 18 - NODE];
  const spots = new Map(
    people.map((person, index) => [
      person.id,
      {
        x: WIDTH / 2 + Math.cos(angles[index]!) * (WIDTH / 2 - 44),
        y:
          lowest === highest
            ? (top + bottom) / 2
            : top + ((heights[index]! - highest) / (lowest - highest)) * (bottom - top),
      },
    ]),
  );
  const largest = Math.max(1, ...debts.map((debt) => debt.amount));
  const busy = new Set(debts.flatMap((debt) => [debt.from, debt.to]));
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name;

  const arrows = debts.flatMap((debt) => {
    const from = spots.get(debt.from);
    const to = spots.get(debt.to);
    if (!from || !to) return [];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length];
    const width = 1.5 + 3 * (debt.amount / largest);
    const head = 5 + width * 1.6;
    // Start and stop short of the avatars, leaving room for the arrow head.
    const start = { x: from.x + dx * (NODE + 4), y: from.y + dy * (NODE + 4) };
    const tip = { x: to.x - dx * (NODE + 5), y: to.y - dy * (NODE + 5) };
    const neck = { x: tip.x - dx * head, y: tip.y - dy * head };
    const side = { x: -dy * head * 0.6, y: dx * head * 0.6 };
    const tone =
      debt.to === meId ? "text-owed" : debt.from === meId ? "text-owe" : "text-foreground/45";
    return [{ debt, start, tip, neck, side, width, tone, key: `${debt.from}-${debt.to}` }];
  });

  return (
    <div
      role="img"
      aria-label={debts
        .map((debt) => `${nameOf(debt.from)} pays ${nameOf(debt.to)} ${formatINR(debt.amount)}`)
        .join(", ")}
      className="relative mx-auto w-full max-w-[420px]"
      style={{ aspectRatio: `${WIDTH} / ${height}` }}
    >
      <svg viewBox={`0 0 ${WIDTH} ${height}`} className="absolute inset-0 size-full">
        {arrows.map(({ key, start, tip, neck, side, width, tone }) => (
          <g key={key} className={tone}>
            <line
              x1={start.x}
              y1={start.y}
              x2={neck.x}
              y2={neck.y}
              pathLength={1}
              stroke="currentColor"
              strokeWidth={width}
              className="animate-draw"
            />
            <path
              fill="currentColor"
              d={`M${tip.x} ${tip.y}L${neck.x + side.x} ${neck.y + side.y}L${neck.x - side.x} ${neck.y - side.y}Z`}
            />
          </g>
        ))}
      </svg>
      {people.map((person) => {
        const spot = spots.get(person.id)!;
        return (
          <div
            key={person.id}
            className={cn(
              "absolute flex -translate-x-1/2 -translate-y-6 flex-col items-center transition-opacity",
              !busy.has(person.id) && "opacity-40",
            )}
            style={{ left: `${(spot.x / WIDTH) * 100}%`, top: `${(spot.y / height) * 100}%` }}
          >
            <Avatar id={person.id} name={person.name} tint={person.tint} className="size-12" />
            <span className="mt-0.5 max-w-20 truncate rounded bg-card/85 px-1 text-xs font-medium">
              {person.id === meId ? "You" : person.name.split(" ")[0]}
            </span>
          </div>
        );
      })}
      {/* Labels sit a little towards the payer so crossing arrows do not stack them. */}
      {arrows.length <= 6 &&
        arrows.map(({ key, debt, start, tip, tone }) => (
          <span
            key={key}
            className={cn(
              "money absolute -translate-x-1/2 -translate-y-1/2 rounded-md bg-card px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap",
              tone === "text-foreground/45" ? "text-foreground" : tone,
            )}
            style={{
              left: `${((start.x * 0.58 + tip.x * 0.42) / WIDTH) * 100}%`,
              top: `${((start.y * 0.58 + tip.y * 0.42) / height) * 100}%`,
            }}
          >
            {formatINR(debt.amount)}
          </span>
        ))}
    </div>
  );
}

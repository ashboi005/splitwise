"use client";

import { Button } from "@splitwise/ui/components/button";
import { cn } from "@splitwise/ui/lib/utils";
import { formatINR, type Category, type Group, type GroupType, hashSeed } from "@splitwise/core";
import {
  ArrowLeft,
  BedDouble,
  Car,
  Clock,
  Fuel,
  Gift,
  HeartPulse,
  House,
  KeyRound,
  Lightbulb,
  type LucideIcon,
  Luggage,
  Plane,
  Receipt,
  ShoppingBag,
  ShoppingBasket,
  Ticket,
  Users,
  Utensils,
  Wine,
  Heart,
} from "lucide-react";

import { goBack } from "@/lib/router";

/** ₹10 brown, ₹20 olive, ₹50 blue, ₹100 violet, ₹200 amber, ₹500 slate, ₹2000 magenta. */
const NOTES = [
  "bg-[#e6d3c5] text-[#5c3318]",
  "bg-[#e2e5b0] text-[#474d0c]",
  "bg-[#bfe5ee] text-[#0c4a59]",
  "bg-[#d5cdf3] text-[#3a2c7d]",
  "bg-[#fbdc9c] text-[#694500]",
  "bg-[#d3d7dc] text-[#333d49]",
  "bg-[#f5c6dc] text-[#7a1546]",
];

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : [words[0]!];
  return letters.map((word) => [...word][0]?.toUpperCase()).join("");
}

export function Avatar({
  id,
  name,
  tint = hashSeed(id),
  className,
}: {
  id: string;
  name: string;
  /** Which note colour to use. Defaults to one picked from the id. */
  tint?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold select-none",
        NOTES[tint % NOTES.length],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Inside a group colours go by position, so the first seven people never look alike. */
export function MemberAvatar({
  group,
  memberId,
  className,
}: {
  group: Pick<Group, "members">;
  memberId: string;
  className?: string;
}) {
  const index = group.members.findIndex((member) => member.id === memberId);
  const name = group.members[index]?.name ?? "?";
  return <Avatar id={memberId} name={name} tint={Math.max(0, index)} className={className} />;
}

export const CATEGORY_INFO: Record<Category, { label: string; icon: LucideIcon }> = {
  general: { label: "General", icon: Receipt },
  food: { label: "Food", icon: Utensils },
  groceries: { label: "Groceries", icon: ShoppingBasket },
  drinks: { label: "Drinks", icon: Wine },
  transport: { label: "Transport", icon: Car },
  fuel: { label: "Fuel", icon: Fuel },
  flights: { label: "Flights", icon: Plane },
  stay: { label: "Stay", icon: BedDouble },
  activities: { label: "Activities", icon: Ticket },
  shopping: { label: "Shopping", icon: ShoppingBag },
  rent: { label: "Rent", icon: KeyRound },
  utilities: { label: "Utilities", icon: Lightbulb },
  health: { label: "Health", icon: HeartPulse },
  gifts: { label: "Gifts", icon: Gift },
};

export const GROUP_INFO: Record<GroupType, { label: string; icon: LucideIcon }> = {
  trip: { label: "Trip", icon: Luggage },
  home: { label: "Home", icon: House },
  couple: { label: "Couple", icon: Heart },
  other: { label: "Other", icon: Users },
};

/** Green when you get money, magenta when you owe it, plain when settled. */
export const toneOf = (amount: number) =>
  amount > 0 ? "text-owed" : amount < 0 ? "text-owe" : "text-muted-foreground";

/** Your side of a balance, in words and money: "you owe ₹500". */
export function BalanceText({
  amount,
  className,
  settled = "settled up",
}: {
  amount: number;
  className?: string;
  settled?: string;
}) {
  if (amount === 0) {
    return <span className={cn("text-sm text-muted-foreground", className)}>{settled}</span>;
  }
  return (
    <span className={cn("text-right leading-tight", toneOf(amount), className)}>
      <span className="block text-xs">{amount > 0 ? "you get back" : "you owe"}</span>
      <span className="money block font-semibold">{formatINR(amount)}</span>
    </span>
  );
}

export function PendingMark() {
  return (
    <span title="Not synced yet" className="text-pending">
      <Clock aria-label="Not synced yet" className="size-3.5" />
    </span>
  );
}

/** Top of every screen below the main tabs. */
export function ScreenHeader({
  title,
  back,
  children,
}: {
  title: string;
  /** Where "back" goes when the screen was opened directly from a link. */
  back: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 -mx-4 flex h-14 items-center gap-1 bg-background px-2">
      <Button variant="ghost" size="icon" aria-label="Back" onClick={() => goBack(back)}>
        <ArrowLeft />
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
      {children}
    </header>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="px-6 py-14 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-xs text-balance text-muted-foreground">{children}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** One surface holding a list of rows, so related things read as one ledger. */
export function Sheet({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("divide-y overflow-hidden rounded-2xl bg-card", className)} {...props} />
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-sm text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/** A row of choices where exactly one is on. Scrolls sideways when it does not fit. */
export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 py-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40 [&_svg]:size-4",
            option.value === value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground hover:bg-secondary",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

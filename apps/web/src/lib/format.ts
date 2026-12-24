import type { Expense, Group, Member } from "@splitwise/core";

/** Today as YYYY-MM-DD on this device. */
export function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Reads YYYY-MM-DD as a local day. `new Date("2026-01-02")` would be midnight UTC. */
const localDay = (date: string) => new Date(`${date}T00:00`);

const thisYear = () => String(new Date().getFullYear());

export const monthLabel = (date: string) =>
  localDay(date).toLocaleDateString("en-IN", {
    month: "long",
    ...(date.startsWith(thisYear()) ? {} : { year: "numeric" }),
  });
export const shortMonth = (date: string) =>
  localDay(date).toLocaleDateString("en-IN", { month: "short" });
export const fullDate = (date: string) =>
  localDay(date).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

export function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(iso.startsWith(thisYear()) ? {} : { year: "numeric" }),
  });
}

export const activeMembers = (group: Group) => group.members.filter((member) => !member.removedAt);

/** Your own membership. Every group in the store has one. */
export const myself = (group: Group, userId: string): Member =>
  group.members.find((member) => member.userId === userId)!;

/** "You", or the person's name. */
export function nameOf(group: Group, memberId: string, meId: string, you = "You"): string {
  if (memberId === meId) return you;
  return group.members.find((member) => member.id === memberId)?.name ?? "Someone";
}

export const newestFirst = (a: Expense, b: Expense) =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export const inviteUrl = (code: string) => `${window.location.origin}/join/${code}`;

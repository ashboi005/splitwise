"use client";

import type { Group } from "@splitwise/core";
import { cn } from "@splitwise/ui/lib/utils";
import { Activity, CircleUser, CloudOff, Layers, Loader2, Plus, Users } from "lucide-react";
import { useEffect } from "react";

import { useLocation } from "@/lib/router";
import { start, type User, useStore } from "@/lib/store";
import { AccountScreen } from "@/screens/account";
import { ActivityScreen } from "@/screens/activity";
import { AddPicker } from "@/screens/add-picker";
import { ExpenseScreen } from "@/screens/expense";
import { ExpenseForm } from "@/screens/expense-form";
import { FriendsScreen } from "@/screens/friends";
import { GroupScreen } from "@/screens/group";
import { GroupSettings } from "@/screens/group-settings";
import { GroupsScreen } from "@/screens/groups";
import { JoinScreen } from "@/screens/join";
import { LoginScreen } from "@/screens/login";
import { NewGroup } from "@/screens/new-group";
import { SettleForm } from "@/screens/settle-form";

import { EmptyState } from "./bits";
import { ButtonLink, Link } from "./link";

export default function App() {
  const location = useLocation();
  const { status, user, groups, synced, offline } = useStore();

  useEffect(() => void start(), []);

  // The static shell renders this too, so opening the app never flashes the wrong screen.
  if (!location || status === "starting") return <Splash />;
  if (status === "signed-out" || !user) return <LoginScreen path={location.pathname} />;

  const [first, id, section, item, action] = location.pathname.split("/").filter(Boolean);
  if (first === "groups" && id === "new") return <Frame focused>{<NewGroup />}</Frame>;
  if (first === "groups" && id) {
    const group = groups.find((candidate) => candidate.id === id);
    if (!group) return <Frame>{synced || offline ? <GroupMissing /> : <Splash />}</Frame>;
    return (
      <Frame focused={section === "add" || section === "settle" || action === "edit"} group={group}>
        {groupScreen({ group, user, section, item, action, query: location.searchParams })}
      </Frame>
    );
  }
  switch (first) {
    case undefined:
    case "groups":
    case "login":
      return <Frame>{<GroupsScreen />}</Frame>;
    case "friends":
      return <Frame>{<FriendsScreen />}</Frame>;
    case "activity":
      return <Frame>{<ActivityScreen />}</Frame>;
    case "account":
      return <Frame>{<AccountScreen />}</Frame>;
    case "add":
      return <Frame focused>{<AddPicker />}</Frame>;
    case "join":
      return <JoinScreen key={id} code={id ?? ""} />;
    default:
      return (
        <Frame>
          <EmptyState title="Nothing here" action={<HomeButton />}>
            This link does not lead anywhere in the app.
          </EmptyState>
        </Frame>
      );
  }
}

function groupScreen({
  group,
  user,
  section,
  item,
  action,
  query,
}: {
  group: Group;
  user: User;
  section?: string;
  item?: string;
  action?: string;
  query: URLSearchParams;
}) {
  if (section === "add") return <ExpenseForm group={group} user={user} />;
  if (section === "settings") return <GroupSettings group={group} user={user} />;
  if (section === "settle") {
    const editing = group.expenses.find((expense) => expense.id === query.get("edit"));
    return (
      <SettleForm
        key={query.toString()}
        group={group}
        user={user}
        editing={editing}
        preset={{
          from: query.get("from"),
          to: query.get("to"),
          amount: Number(query.get("amount")) || 0,
        }}
      />
    );
  }
  if (section === "expenses" && item) {
    const expense = group.expenses.find((candidate) => candidate.id === item);
    if (!expense) {
      return (
        <EmptyState title="Expense not found" action={<HomeButton />}>
          It may have been added on a phone that has not synced yet.
        </EmptyState>
      );
    }
    if (action === "edit") return <ExpenseForm group={group} user={user} editing={expense} />;
    return <ExpenseScreen group={group} user={user} expense={expense} />;
  }
  return <GroupScreen group={group} user={user} tab={query.get("tab")} />;
}

const HomeButton = () => <ButtonLink to="/">Go to your groups</ButtonLink>;

const GroupMissing = () => (
  <EmptyState title="Group not found" action={<HomeButton />}>
    It may have been deleted, or you are no longer in it.
  </EmptyState>
);

const Splash = () => (
  <div className="grid min-h-[60svh] place-items-center text-muted-foreground">
    <Loader2 aria-label="Loading" className="size-6 animate-spin" />
  </div>
);

const TABS = [
  { to: "/", label: "Groups", icon: Layers },
  { to: "/friends", label: "Friends", icon: Users },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/account", label: "Account", icon: CircleUser },
] as const;

/** Bottom tabs on a phone, a side rail on a larger screen. `focused` hides them for forms. */
function Frame({
  children,
  focused = false,
  group,
}: {
  children: React.ReactNode;
  focused?: boolean;
  group?: Group;
}) {
  const location = useLocation();
  const { groups } = useStore();
  const path = location?.pathname ?? "/";
  const addTo = group ? `/groups/${group.id}/add` : "/add";
  // Only where a list of expenses or groups is in view; elsewhere it would just cover things.
  const showAdd = groups.length > 0 && (path === "/" || path === `/groups/${group?.id}`);
  const isOn = (to: string) =>
    to === "/" ? path === "/" || path.startsWith("/groups") : path === to;

  return (
    <div className="mx-auto flex min-h-svh max-w-4xl md:gap-8 md:px-6">
      <nav
        aria-label="Main"
        className="sticky top-0 hidden h-svh w-48 shrink-0 flex-col gap-1 py-6 md:flex"
      >
        <Link to="/" className="mb-5 flex items-center gap-2.5 px-3 text-xl font-bold">
          <Logo className="size-8" />
          Splitwise
        </Link>
        {TABS.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            aria-current={isOn(to) ? "page" : undefined}
            className={cn(
              "flex h-11 items-center gap-3 rounded-lg px-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              isOn(to)
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
        <ButtonLink className="mt-4" to={addTo}>
          <Plus /> Add expense
        </ButtonLink>
      </nav>

      <main
        className={cn(
          "w-full min-w-0 flex-1 px-4 pt-[env(safe-area-inset-top)] md:max-w-2xl md:pt-3 md:pb-16",
          focused ? "pb-10" : "pb-36",
        )}
      >
        <SyncNotice />
        {children}
      </main>

      {!focused && (
        <>
          {showAdd && (
            <ButtonLink
              className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 h-13 rounded-full px-5 md:hidden"
              to={addTo}
            >
              <Plus /> Add expense
            </ButtonLink>
          )}
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
          >
            {TABS.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-current={isOn(to) ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium outline-none focus-visible:bg-secondary",
                  isOn(to) ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-6" />
                {label}
              </Link>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}

function SyncNotice() {
  const { offline, queued } = useStore();
  if (!offline) return null;
  return (
    <p
      role="status"
      className="mt-2 flex items-center gap-2 rounded-lg bg-pending-soft px-3 py-2 text-sm text-pending"
    >
      <CloudOff className="size-4 shrink-0" />
      {queued === 0
        ? "You are offline. You can still add expenses."
        : `You are offline. ${queued} ${queued === 1 ? "change" : "changes"} will sync when you reconnect.`}
    </p>
  );
}

/** One bill, split down the middle. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="8" fill="#43348b" />
      <path d="M8 8h7.2v16l-2.4-1.8L10.4 24 8 22.2z" fill="#fbdc9c" />
      <path d="M24 8h-7.2v16l2.4-1.8 2.4 1.8 2.4-1.8z" fill="#d5cdf3" />
    </svg>
  );
}

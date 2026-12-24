"use client";

import { formatINR, type Group, groupDebts } from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { Input } from "@splitwise/ui/components/input";
import { ChevronDown, Plus } from "lucide-react";
import { useState } from "react";

import { BalanceText, EmptyState, GROUP_INFO, PendingMark, Sheet, toneOf } from "@/components/bits";
import { ButtonLink, Link } from "@/components/link";
import { activeMembers, myself } from "@/lib/format";
import { navigate } from "@/lib/router";
import { useStore } from "@/lib/store";

const lastChange = (group: Group) => group.activity[0]?.at ?? group.createdAt;

export function GroupsScreen() {
  const { groups, user, pending, synced, offline } = useStore();
  const [showSettled, setShowSettled] = useState(false);

  const rows = groups
    .map((group) => {
      const me = myself(group, user!.id);
      const owedToMe = groupDebts(group).reduce(
        (sum, debt) =>
          sum + (debt.to === me.id ? debt.amount : debt.from === me.id ? -debt.amount : 0),
        0,
      );
      return { group, balance: owedToMe };
    })
    .sort((a, b) => lastChange(b.group).localeCompare(lastChange(a.group)));
  const total = rows.reduce((sum, row) => sum + row.balance, 0);

  // Finished trips fold away once there are enough groups for them to be in the way.
  const isDone = (row: (typeof rows)[number]) => row.balance === 0 && row.group.expenses.length > 0;
  const done = rows.length > 5 ? rows.filter(isDone) : [];
  const open = rows.filter((row) => !done.includes(row));

  return (
    <>
      <div className="flex items-start justify-between gap-4 py-5">
        <h1 className="text-2xl leading-tight font-bold">
          {rows.length === 0 ? (
            `Hello, ${user!.name.split(" ")[0]}`
          ) : total === 0 ? (
            "You are all settled up"
          ) : (
            <>
              Overall, {total > 0 ? "you get back" : "you owe"}{" "}
              <span className={`money block text-4xl ${toneOf(total)}`}>{formatINR(total)}</span>
            </>
          )}
        </h1>
        <ButtonLink variant="outline" size="sm" to="/groups/new">
          <Plus /> New group
        </ButtonLink>
      </div>

      {rows.length === 0 ? (
        synced || offline ? (
          <>
            <Sheet>
              <EmptyState
                title="Start with a group"
                action={<ButtonLink to="/groups/new">Create a group</ButtonLink>}
              >
                Make one for a trip, your flat, or anything you share the cost of.
              </EmptyState>
            </Sheet>
            <JoinByCode />
          </>
        ) : (
          <p className="py-10 text-center text-muted-foreground">Loading your groups</p>
        )
      ) : (
        <>
          <Sheet>
            {open.map((row) => (
              <GroupRow key={row.group.id} {...row} pending={pending.has(row.group.id)} />
            ))}
          </Sheet>
          {done.length > 0 && (
            <>
              <button
                type="button"
                aria-expanded={showSettled}
                onClick={() => setShowSettled(!showSettled)}
                className="mt-4 mb-2 flex h-10 items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-muted-foreground"
              >
                <ChevronDown className={`size-4 transition ${showSettled ? "rotate-180" : ""}`} />
                {done.length} settled {done.length === 1 ? "group" : "groups"}
              </button>
              {showSettled && (
                <Sheet>
                  {done.map((row) => (
                    <GroupRow key={row.group.id} {...row} pending={pending.has(row.group.id)} />
                  ))}
                </Sheet>
              )}
            </>
          )}
          <JoinByCode />
        </>
      )}
    </>
  );
}

function GroupRow({
  group,
  balance,
  pending,
}: {
  group: Group;
  balance: number;
  pending: boolean;
}) {
  const { icon: Icon } = GROUP_INFO[group.type];
  const people = activeMembers(group).length;
  return (
    <Link
      to={`/groups/${group.id}`}
      className="flex items-center gap-3 p-4 outline-none hover:bg-muted/60 focus-visible:bg-secondary"
    >
      <span className="grid size-11 place-items-center rounded-xl bg-secondary text-secondary-foreground">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-semibold">{group.name}</span>
          {pending && <PendingMark />}
        </span>
        <span className="block text-sm text-muted-foreground">
          {people === 1 ? "Only you" : `${people} people`}
        </span>
      </span>
      <BalanceText
        amount={balance}
        settled={group.expenses.length === 0 ? "no expenses" : "settled up"}
      />
    </Link>
  );
}

function JoinByCode() {
  return (
    <form
      className="mt-6 flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get("code")).trim();
        // People paste the whole link as often as the code.
        const code = text.split("/").filter(Boolean).at(-1);
        if (code) navigate(`/join/${encodeURIComponent(code)}`);
      }}
    >
      <label className="flex-1 text-sm font-medium">
        Have an invite code?
        <Input
          name="code"
          required
          className="mt-1.5"
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="Code or link"
        />
      </label>
      <Button type="submit" variant="outline">
        Join
      </Button>
    </form>
  );
}

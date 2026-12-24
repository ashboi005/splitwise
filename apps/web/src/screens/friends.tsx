"use client";

import { formatINR, peopleBalances, type PersonBalance } from "@splitwise/core";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { Avatar, BalanceText, EmptyState, Sheet, toneOf } from "@/components/bits";
import { Link } from "@/components/link";
import { useStore } from "@/lib/store";

export function FriendsScreen() {
  const { groups, user } = useStore();
  const people = peopleBalances(groups, user!.id);
  const gets = people.reduce((sum, person) => sum + Math.max(0, person.amount), 0);
  const owes = people.reduce((sum, person) => sum + Math.max(0, -person.amount), 0);

  return (
    <>
      <h1 className="py-5 text-2xl font-bold">Friends</h1>
      {people.length === 0 ? (
        <Sheet>
          <EmptyState title="No one here yet">
            People you share a group with show up here, with what you owe each other in total.
          </EmptyState>
        </Sheet>
      ) : (
        <>
          <dl className="mb-5 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-muted-foreground">You get back</dt>
              <dd className={`money text-2xl font-bold ${toneOf(gets)}`}>{formatINR(gets)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">You owe</dt>
              <dd className={`money text-2xl font-bold ${toneOf(-owes)}`}>{formatINR(owes)}</dd>
            </div>
          </dl>
          <Sheet>
            {people.map((person) => (
              <PersonRow key={person.key} person={person} />
            ))}
          </Sheet>
        </>
      )}
    </>
  );
}

function PersonRow({ person }: { person: PersonBalance }) {
  const { groups } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-secondary"
      >
        <Avatar id={person.key} name={person.name} />
        <span className="min-w-0 flex-1 truncate font-semibold">{person.name}</span>
        <BalanceText amount={person.amount} />
        <ChevronDown
          aria-hidden
          className={`size-4 text-muted-foreground transition ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <ul className="pb-2">
          {person.groups.map((entry) => {
            const name = groups.find((group) => group.id === entry.groupId)?.name;
            return (
              <li key={entry.groupId}>
                <Link
                  to={`/groups/${entry.groupId}?tab=balances`}
                  className="flex min-h-11 items-center justify-between gap-3 py-1 pr-11 pl-17 text-sm outline-none hover:bg-muted/60 focus-visible:bg-secondary"
                >
                  <span className="truncate">{name}</span>
                  <span className={toneOf(entry.amount)}>
                    {entry.amount === 0
                      ? "settled up"
                      : `${entry.amount > 0 ? "owes you" : "you owe"} ${formatINR(entry.amount)}`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

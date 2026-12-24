"use client";

import { useEffect } from "react";

import { EmptyState, GROUP_INFO, ScreenHeader, Sheet } from "@/components/bits";
import { ButtonLink, Link } from "@/components/link";
import { navigate } from "@/lib/router";
import { useStore } from "@/lib/store";

/** "Add expense" from outside a group: ask which one, unless there is only one. */
export function AddPicker() {
  const { groups } = useStore();
  const only = groups.length === 1 ? groups[0]!.id : null;
  useEffect(() => {
    if (only) navigate(`/groups/${only}/add`, { replace: true });
  }, [only]);
  if (only) return null;

  const recent = [...groups].sort((a, b) =>
    (b.activity[0]?.at ?? b.createdAt).localeCompare(a.activity[0]?.at ?? a.createdAt),
  );
  return (
    <>
      <ScreenHeader title="Add to which group?" back="/" />
      <Sheet>
        {recent.length === 0 && (
          <EmptyState
            title="Make a group first"
            action={
              <ButtonLink to="/groups/new" replace>
                Create a group
              </ButtonLink>
            }
          >
            Expenses live in groups. One other person is enough.
          </EmptyState>
        )}
        {recent.map((group) => {
          const { icon: Icon } = GROUP_INFO[group.type];
          return (
            <Link
              key={group.id}
              to={`/groups/${group.id}/add`}
              replace
              className="flex min-h-14 items-center gap-3 px-4 font-medium outline-none hover:bg-muted/60 focus-visible:bg-secondary"
            >
              <Icon className="size-5 text-muted-foreground" />
              <span className="truncate">{group.name}</span>
            </Link>
          );
        })}
      </Sheet>
    </>
  );
}

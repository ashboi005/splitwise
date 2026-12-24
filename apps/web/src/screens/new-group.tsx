"use client";

import { GROUP_TYPES, type GroupType } from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { Input } from "@splitwise/ui/components/input";
import { Switch } from "@splitwise/ui/components/switch";
import { useState } from "react";

import { Choices, Field, GROUP_INFO, ScreenHeader } from "@/components/bits";
import { navigate } from "@/lib/router";
import { change } from "@/lib/store";
import { uuid } from "@/lib/uuid";

const EXAMPLES: Record<GroupType, string> = {
  trip: "Goa trip",
  home: "Flat 402",
  couple: "Us two",
  other: "Office lunch",
};

export function NewGroup() {
  const [type, setType] = useState<GroupType>("trip");
  const [simplify, setSimplify] = useState(true);

  async function submit(form: FormData) {
    const groupId = uuid();
    const people = String(form.get("people"))
      .split(/[,\n]/)
      .map((name) => name.trim())
      .filter(Boolean);
    const ok = await change(
      {
        type: "group.create",
        groupId,
        name: String(form.get("name")).trim(),
        groupType: type,
        simplify,
        memberId: uuid(),
      },
      ...people.map((name) => ({
        type: "member.add" as const,
        groupId,
        memberId: uuid(),
        name: name.slice(0, 60),
      })),
    );
    if (ok) navigate(`/groups/${groupId}`, { replace: true });
  }

  return (
    <>
      <ScreenHeader title="New group" back="/" />
      <form
        className="space-y-6 pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(new FormData(event.currentTarget));
        }}
      >
        <Field label="Name" htmlFor="group-name">
          <Input
            id="group-name"
            name="name"
            required
            pattern=".*\S.*"
            maxLength={60}
            autoComplete="off"
            placeholder={EXAMPLES[type]}
            autoFocus
          />
        </Field>
        <Field label="What is it for?">
          <Choices
            label="What is it for?"
            value={type}
            onChange={setType}
            options={GROUP_TYPES.map((value) => {
              const { label, icon: Icon } = GROUP_INFO[value];
              return { value, label: [<Icon key="icon" />, label] };
            })}
          />
        </Field>
        <Field
          label="Add people by name (optional)"
          htmlFor="people"
          hint="Separate with commas. You can split with them right away, and they can take over their name when they join with your invite link."
        >
          <Input id="people" name="people" autoComplete="off" placeholder="Ravi, Meera, Zoya" />
        </Field>
        <label className="flex items-center justify-between gap-4 rounded-2xl bg-card p-4">
          <span>
            <span className="block font-semibold">Simplify debts</span>
            <span className="block text-sm text-muted-foreground">
              Settle the group with the fewest payments. You can change this any time.
            </span>
          </span>
          <Switch checked={simplify} onCheckedChange={setSimplify} />
        </label>
        <Button type="submit" className="w-full">
          Create group
        </Button>
      </form>
    </>
  );
}

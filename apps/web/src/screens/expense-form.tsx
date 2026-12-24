"use client";

import {
  CATEGORIES,
  type Category,
  computeOwed,
  type Expense,
  formatINR,
  type Group,
  type Member,
  parseRupees,
  RuleError,
  type Split,
  type SplitMode,
  toRupeeInput,
} from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { Input } from "@splitwise/ui/components/input";
import { Textarea } from "@splitwise/ui/components/textarea";
import { cn } from "@splitwise/ui/lib/utils";
import { Check, Plus, Users, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  CATEGORY_INFO,
  Choices,
  Field,
  MemberAvatar,
  ScreenHeader,
  selectClass,
  Sheet,
} from "@/components/bits";
import { activeMembers, myself, today } from "@/lib/format";
import { guessCategory } from "@/lib/guess-category";
import { goBack } from "@/lib/router";
import { change, type User } from "@/lib/store";
import { uuid } from "@/lib/uuid";

const MODES: { value: SplitMode; label: string; help: string }[] = [
  { value: "equal", label: "Equally", help: "Tap to leave someone out." },
  { value: "exact", label: "Amounts", help: "Enter exactly what each person owes." },
  { value: "percent", label: "Percent", help: "Enter each person's percentage." },
  { value: "shares", label: "Shares", help: "For example 2 shares for a couple, 1 for a single." },
  { value: "adjust", label: "Plus extra", help: "Split equally, after some people pay extra." },
  { value: "items", label: "By item", help: "Tax, tip and discounts are shared in proportion." },
];

type Texts = Record<string, string>;
type Item = { key: string; name: string; amount: string; members: string[] };

/** Percents and shares are stored in hundredths, which is what parseRupees already produces. */
const parse = (text: string | undefined) => (text?.trim() ? parseRupees(text) : 0);

const newItem = (members: string[]): Item => ({ key: uuid(), name: "", amount: "", members });

/** Turns what was typed into a Split. Throws RuleError with what to fix. */
function readSplit(mode: SplitMode, people: Set<string>, texts: Texts, items: Item[]): Split {
  const numbers = () => {
    const values: Record<string, number> = {};
    for (const [id, text] of Object.entries(texts)) {
      const value = parse(text);
      if (value === null) throw new RuleError(`"${text}" is not a number`);
      if (value > 0) values[id] = value;
    }
    return values;
  };
  switch (mode) {
    case "equal":
      if (people.size === 0) throw new RuleError("Pick at least one person");
      return { mode, members: [...people] };
    case "exact":
      return { mode, amounts: numbers() };
    case "percent":
      return { mode, percents: numbers() };
    case "shares":
      return { mode, shares: numbers() };
    case "adjust": {
      if (people.size === 0) throw new RuleError("Pick at least one person");
      const extras = Object.fromEntries(Object.entries(numbers()).filter(([id]) => people.has(id)));
      return { mode, members: [...people], extras };
    }
    case "items": {
      const filled = items.filter((item) => item.name.trim() || item.amount.trim());
      if (filled.length === 0) throw new RuleError("Add at least one item");
      return {
        mode,
        items: filled.map((item) => {
          const label = item.name.trim() || "An item";
          const amount = parse(item.amount);
          if (!amount) throw new RuleError(`${label} needs an amount`);
          if (item.members.length === 0) throw new RuleError(`Pick who had ${label}`);
          return { name: item.name.trim(), amount, members: item.members };
        }),
      };
    }
  }
}

function initialSplit(split: Split | null | undefined, everyone: string[]) {
  const texts = (values: Record<string, number>) =>
    Object.fromEntries(Object.entries(values).map(([id, value]) => [id, toRupeeInput(value)]));
  /** Percents and shares read as plain numbers: 1.5, not 1.50. */
  const plain = (values: Record<string, number>) =>
    Object.fromEntries(Object.entries(values).map(([id, value]) => [id, String(value / 100)]));
  const state = {
    mode: split?.mode ?? ("equal" as SplitMode),
    people: new Set(everyone),
    texts: {} as Partial<Record<SplitMode, Texts>>,
    items: [newItem(everyone)],
  };
  if (!split) return state;
  if (split.mode === "equal") state.people = new Set(split.members);
  if (split.mode === "exact") state.texts.exact = texts(split.amounts);
  if (split.mode === "percent") state.texts.percent = plain(split.percents);
  if (split.mode === "shares") state.texts.shares = plain(split.shares);
  if (split.mode === "adjust") {
    state.people = new Set(split.members);
    state.texts.adjust = texts(split.extras);
  }
  if (split.mode === "items") {
    state.items = split.items.map((item) => ({
      key: uuid(),
      name: item.name,
      amount: toRupeeInput(item.amount),
      members: item.members,
    }));
  }
  return state;
}

export function ExpenseForm({
  group,
  user,
  editing,
}: {
  group: Group;
  user: User;
  editing?: Expense;
}) {
  const me = myself(group, user.id);
  // Someone who has left still belongs on an expense they were part of.
  const members = group.members.filter(
    (member) =>
      !member.removedAt || (editing && (member.id in editing.paid || member.id in editing.owed)),
  );
  const everyone = activeMembers(group).map((member) => member.id);
  // Fixed up front: it decides who gets the odd paisa, so the preview matches what is saved.
  const [id] = useState(() => editing?.id ?? uuid());

  const [description, setDescription] = useState(editing?.description ?? "");
  const [amountText, setAmountText] = useState(editing ? toRupeeInput(editing.amount) : "");
  const [date, setDate] = useState(editing?.date ?? today());
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [picked, setPicked] = useState<Category | null>(editing?.category ?? null);
  const category = picked ?? guessCategory(description);

  const paidBefore = Object.keys(editing?.paid ?? {});
  const [payer, setPayer] = useState(paidBefore.length > 1 ? "many" : (paidBefore[0] ?? me.id));
  const [payments, setPayments] = useState<Texts>(() =>
    Object.fromEntries(
      Object.entries(editing?.paid ?? {}).map(([member, paid]) => [member, toRupeeInput(paid)]),
    ),
  );

  const [split, setSplit] = useState(() => initialSplit(editing?.split, everyone));
  const texts = split.texts[split.mode] ?? {};
  const [saving, setSaving] = useState(false);
  const [showError, setShowError] = useState(false);

  const amount = parse(amountText);
  const result = preview();

  function preview(): { split: Split; owed: Record<string, number> } | { error: string } {
    try {
      const read = readSplit(split.mode, split.people, texts, split.items);
      if (!amount) return { error: "Enter an amount" };
      return { split: read, owed: computeOwed(amount, read, id) };
    } catch (error) {
      if (error instanceof RuleError) return { error: error.message };
      throw error;
    }
  }

  async function save() {
    setShowError(true);
    if (!description.trim()) return void toast.error("Say what the expense was for");
    if (!amount) return void toast.error("Enter an amount in rupees");
    if ("error" in result) return void toast.error(result.error);
    let paid: Record<string, number> = { [payer]: amount };
    if (payer === "many") {
      const entries = Object.entries(payments).map(([member, text]) => [member, parse(text)]);
      if (entries.some(([, value]) => value === null)) {
        return void toast.error("One of the amounts paid is not a number");
      }
      paid = Object.fromEntries(entries.filter(([, value]) => value));
    }
    setSaving(true);
    const ok = await change({
      type: "expense.save",
      groupId: group.id,
      expense: {
        id,
        description: description.trim(),
        amount,
        date: date || today(),
        category,
        notes: notes.trim(),
        paid,
        split: result.split,
      },
    });
    setSaving(false);
    if (ok) goBack(`/groups/${group.id}`);
  }

  const setText = (member: string, value: string) =>
    setSplit({
      ...split,
      texts: { ...split.texts, [split.mode]: { ...texts, [member]: value } },
    });
  const toggle = (member: string) => {
    const people = new Set(split.people);
    if (!people.delete(member)) people.add(member);
    setSplit({ ...split, people });
  };

  const paidSoFar = Object.values(payments).reduce((sum, text) => sum + (parse(text) ?? 0), 0);
  const CategoryIcon = CATEGORY_INFO[category].icon;

  return (
    <>
      <ScreenHeader
        title={editing ? "Edit expense" : `Add to ${group.name}`}
        back={`/groups/${group.id}`}
      />
      <form
        noValidate
        className="space-y-6 pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="space-y-3">
          <Input
            aria-label="What was it for?"
            placeholder="What was it for?"
            className="h-13 text-lg"
            value={description}
            maxLength={120}
            autoComplete="off"
            autoFocus={!editing}
            onChange={(event) => setDescription(event.target.value)}
          />
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-3xl font-semibold text-muted-foreground">
              ₹
            </span>
            <Input
              aria-label="Amount in rupees"
              inputMode="decimal"
              placeholder="0"
              autoComplete="off"
              className="money h-17 pl-11 text-4xl font-bold"
              value={amountText}
              aria-invalid={amountText !== "" && amount === null}
              onChange={(event) => setAmountText(event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="relative">
              <CategoryIcon className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" />
              <select
                aria-label="Category"
                className={cn(selectClass, "pl-10")}
                value={category}
                onChange={(event) => setPicked(event.target.value as Category)}
              >
                {CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {CATEGORY_INFO[value].label}
                  </option>
                ))}
              </select>
            </div>
            <Input
              type="date"
              aria-label="Date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
        </div>

        <Field label="Paid by">
          <Choices
            label="Paid by"
            value={payer}
            onChange={setPayer}
            options={[
              ...members.map((member) => ({
                value: member.id,
                label: member.id === me.id ? "You" : member.name,
              })),
              ...(members.length > 1
                ? [{ value: "many", label: [<Users key="icon" />, "Several people"] }]
                : []),
            ]}
          />
          {payer === "many" && (
            <Sheet className="mt-1">
              {members.map((member) => (
                <MemberRow key={member.id} group={group} member={member} meId={me.id}>
                  <NumberBox
                    label={`${member.name} paid`}
                    before="₹"
                    value={payments[member.id] ?? ""}
                    onChange={(value) => setPayments({ ...payments, [member.id]: value })}
                  />
                </MemberRow>
              ))}
              <Status
                ok={Boolean(amount) && paidSoFar === amount}
                text={gapText(paidSoFar, amount ?? 0)}
              />
            </Sheet>
          )}
        </Field>

        <Field label="Split">
          <Choices
            label="How to split"
            value={split.mode}
            options={MODES}
            onChange={(mode) => setSplit({ ...split, mode })}
          />
          <p className="pb-1 text-sm text-muted-foreground">
            {MODES.find((mode) => mode.value === split.mode)!.help}
          </p>
          {split.mode === "items" ? (
            <Items
              items={split.items}
              members={members}
              meId={me.id}
              everyone={everyone}
              onChange={(items) => setSplit({ ...split, items })}
            />
          ) : null}
          <Sheet className={split.mode === "items" ? "mt-3" : undefined}>
            {members.map((member) => {
              const owes = "owed" in result ? (result.owed[member.id] ?? 0) : null;
              const canToggle = split.mode === "equal" || split.mode === "adjust";
              const isIn = !canToggle || split.people.has(member.id);
              return (
                <MemberRow
                  key={member.id}
                  group={group}
                  member={member}
                  meId={me.id}
                  detail={
                    split.mode !== "exact" && split.mode !== "equal" && owes !== null
                      ? formatINR(owes)
                      : undefined
                  }
                  checked={canToggle ? isIn : undefined}
                  onToggle={canToggle ? () => toggle(member.id) : undefined}
                >
                  {split.mode === "equal" && isIn && owes !== null && (
                    <span className="money font-semibold">{formatINR(owes)}</span>
                  )}
                  {split.mode !== "equal" && split.mode !== "items" && isIn && (
                    <NumberBox
                      label={`${member.name}, ${MODES.find((m) => m.value === split.mode)!.label}`}
                      before={
                        split.mode === "exact" ? "₹" : split.mode === "adjust" ? "+ ₹" : undefined
                      }
                      after={split.mode === "percent" ? "%" : undefined}
                      value={texts[member.id] ?? ""}
                      onChange={(value) => setText(member.id, value)}
                    />
                  )}
                </MemberRow>
              );
            })}
            <Status {...splitStatus()} />
          </Sheet>
        </Field>

        <Field label="Notes (optional)" htmlFor="notes">
          <Textarea
            id="notes"
            value={notes}
            maxLength={1000}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>

        <div className="sticky bottom-0 -mx-4 bg-background px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button type="submit" className="w-full" disabled={saving}>
            {editing ? "Save changes" : "Add expense"}
          </Button>
        </div>
      </form>
    </>
  );

  /** The line under the split: how far off it is, or that it works. */
  function splitStatus(): { ok: boolean; text: string } {
    const entered = Object.values(texts).reduce((sum, text) => sum + (parse(text) ?? 0), 0);
    if (split.mode === "exact") {
      return { ok: Boolean(amount) && entered === amount, text: gapText(entered, amount ?? 0) };
    }
    if (split.mode === "percent") {
      const left = (10_000 - entered) / 100;
      if (left === 0) return { ok: true, text: "Adds up to 100%" };
      return { ok: false, text: left > 0 ? `${left}% left` : `${-left}% over` };
    }
    if ("error" in result) {
      return { ok: false, text: showError || amount ? result.error : "Enter an amount to split" };
    }
    if (split.mode === "items") {
      const items = split.items.reduce((sum, item) => sum + (parse(item.amount) ?? 0), 0);
      const rest = amount! - items;
      if (rest === 0) return { ok: true, text: "Items match the total" };
      const what = rest > 0 ? "tax and tip" : "discount";
      return { ok: true, text: `${formatINR(rest)} ${what}, shared in proportion` };
    }
    const count = Object.keys(result.owed).length;
    return { ok: true, text: count === 1 ? "For 1 person" : `Between ${count} people` };
  }
}

function gapText(entered: number, total: number) {
  if (total === 0) return `${formatINR(entered)} so far`;
  if (entered === total) return `Adds up to ${formatINR(total)}`;
  return entered < total
    ? `${formatINR(total - entered)} left of ${formatINR(total)}`
    : `${formatINR(entered - total)} over ${formatINR(total)}`;
}

function Status({ ok, text }: { ok: boolean; text: string }) {
  return (
    <p
      role="status"
      className={cn("px-4 py-3 text-sm font-medium", ok ? "text-owed" : "text-muted-foreground")}
    >
      {text}
    </p>
  );
}

function MemberRow({
  group,
  member,
  meId,
  detail,
  checked,
  onToggle,
  children,
}: {
  group: Group;
  member: Member;
  meId: string;
  detail?: string;
  checked?: boolean;
  onToggle?: () => void;
  children?: React.ReactNode;
}) {
  const name = (
    <>
      <MemberAvatar group={group} memberId={member.id} className="size-9" />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium">
          {member.id === meId ? "You" : member.name}
        </span>
        {detail && <span className="money block text-sm text-muted-foreground">{detail}</span>}
      </span>
    </>
  );
  return (
    <div className="flex min-h-14 items-center gap-3 px-4 py-2">
      {onToggle ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          onClick={onToggle}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            !checked && "opacity-50",
          )}
        >
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-md border",
              checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
            )}
          >
            {checked && <Check className="size-4" />}
          </span>
          {name}
        </button>
      ) : (
        name
      )}
      {children}
    </div>
  );
}

function NumberBox({
  label,
  before,
  after,
  value,
  onChange,
}: {
  label: string;
  before?: string;
  after?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
      {before}
      <Input
        aria-label={label}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        className="money h-10 w-24 text-right text-foreground"
        value={value}
        aria-invalid={parse(value) === null}
        onChange={(event) => onChange(event.target.value)}
      />
      {after}
    </span>
  );
}

function Items({
  items,
  members,
  meId,
  everyone,
  onChange,
}: {
  items: Item[];
  members: Member[];
  meId: string;
  everyone: string[];
  onChange: (items: Item[]) => void;
}) {
  const update = (key: string, patch: Partial<Item>) =>
    onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  return (
    <Sheet>
      {items.map((item, index) => (
        <div key={item.key} className="space-y-2.5 p-4">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`Item ${index + 1} name`}
              placeholder={`Item ${index + 1}`}
              autoComplete="off"
              maxLength={80}
              className="h-10"
              value={item.name}
              onChange={(event) => update(item.key, { name: event.target.value })}
            />
            <NumberBox
              label={`Item ${index + 1} amount`}
              before="₹"
              value={item.amount}
              onChange={(amount) => update(item.key, { amount })}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove item ${index + 1}`}
              disabled={items.length === 1}
              onClick={() => onChange(items.filter((other) => other.key !== item.key))}
            >
              <X />
            </Button>
          </div>
          <div role="group" aria-label="Who had it" className="flex flex-wrap gap-1.5">
            {members.map((member) => {
              const on = item.members.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    update(item.key, {
                      members: on
                        ? item.members.filter((other) => other !== member.id)
                        : [...item.members, member.id],
                    })
                  }
                  className={cn(
                    "h-9 rounded-full border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    on
                      ? "border-transparent bg-secondary text-secondary-foreground"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {member.id === meId ? "You" : member.name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, newItem(everyone)])}
        className="flex h-12 w-full items-center justify-center gap-2 font-semibold text-primary outline-none hover:bg-muted/60 focus-visible:bg-secondary"
      >
        <Plus className="size-5" /> Add item
      </button>
    </Sheet>
  );
}

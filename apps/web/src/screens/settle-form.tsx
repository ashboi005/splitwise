"use client";

import {
  type Expense,
  formatINR,
  type Group,
  groupDebts,
  parseRupees,
  toRupeeInput,
} from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { Input } from "@splitwise/ui/components/input";
import { ArrowDown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, ScreenHeader, selectClass } from "@/components/bits";
import { myself, nameOf, today } from "@/lib/format";
import { goBack } from "@/lib/router";
import { change, type User } from "@/lib/store";
import { uuid } from "@/lib/uuid";

/** Records money that changed hands. The app never moves money itself. */
export function SettleForm({
  group,
  user,
  editing,
  preset,
}: {
  group: Group;
  user: User;
  editing?: Expense;
  preset: { from: string | null; to: string | null; amount: number };
}) {
  const me = myself(group, user.id);
  const start = editing
    ? {
        from: Object.keys(editing.paid)[0]!,
        to: Object.keys(editing.owed)[0]!,
        amount: editing.amount,
      }
    : preset;
  const members = group.members.filter(
    (member) => !member.removedAt || member.id === start.from || member.id === start.to,
  );
  const [from, setFrom] = useState(start.from ?? me.id);
  const [to, setTo] = useState(
    start.to ?? members.find((member) => member.id !== from)?.id ?? me.id,
  );
  const [amountText, setAmountText] = useState(start.amount ? toRupeeInput(start.amount) : "");
  const [date, setDate] = useState(editing?.date ?? today());
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const amount = parseRupees(amountText);
  const debt = groupDebts(group).find((entry) => entry.from === from && entry.to === to)?.amount;

  async function save() {
    if (!amount) return void toast.error("Enter an amount in rupees");
    const ok = await change({
      type: "payment.save",
      groupId: group.id,
      payment: {
        id: editing?.id ?? uuid(),
        from,
        to,
        amount,
        date: date || today(),
        notes: notes.trim(),
      },
    });
    if (!ok) return;
    toast.success(editing ? "Payment updated" : "Payment recorded");
    goBack(`/groups/${group.id}`);
  }

  const people = members.map((member) => (
    <option key={member.id} value={member.id}>
      {member.id === me.id ? "You" : member.name}
    </option>
  ));

  return (
    <>
      <ScreenHeader
        title={editing ? "Edit payment" : "Record a payment"}
        back={`/groups/${group.id}`}
      />
      <form
        noValidate
        className="space-y-5 pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="rounded-2xl bg-card p-4">
          <Field label="Who paid" htmlFor="from">
            <select
              id="from"
              className={selectClass}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            >
              {people}
            </select>
          </Field>
          <ArrowDown aria-hidden className="mx-auto mt-4 size-5 text-muted-foreground" />
          <Field label="Who received it" htmlFor="to">
            <select
              id="to"
              className={selectClass}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            >
              {people}
            </select>
          </Field>
        </div>
        <Field
          label="Amount"
          htmlFor="settle-amount"
          hint={
            debt && !editing
              ? `${nameOf(group, from, me.id)} ${from === me.id ? "owe" : "owes"} ${nameOf(group, to, me.id, "you")} ${formatINR(debt)} in total.`
              : undefined
          }
        >
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-3xl font-semibold text-muted-foreground">
              ₹
            </span>
            <Input
              id="settle-amount"
              inputMode="decimal"
              placeholder="0"
              autoComplete="off"
              className="money h-17 pl-11 text-4xl font-bold"
              value={amountText}
              aria-invalid={amountText !== "" && amount === null}
              onChange={(event) => setAmountText(event.target.value)}
            />
          </div>
        </Field>
        <Field label="Date" htmlFor="settle-date">
          <Input
            id="settle-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <Field label="Note (optional)" htmlFor="settle-notes">
          <Input
            id="settle-notes"
            value={notes}
            maxLength={1000}
            autoComplete="off"
            placeholder="UPI, cash, bank transfer"
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={from === to}>
          {editing ? "Save changes" : "Record payment"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {from === to
            ? "Pick two different people."
            : "This only records the payment. Send the money however you usually do."}
        </p>
      </form>
    </>
  );
}

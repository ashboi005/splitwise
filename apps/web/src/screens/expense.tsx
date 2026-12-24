"use client";

import { type Expense, formatINR, type Group } from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { ConfirmDialog } from "@splitwise/ui/components/confirm-dialog";
import { Input } from "@splitwise/ui/components/input";
import { cn } from "@splitwise/ui/lib/utils";
import { HandCoins, Pencil, SendHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { CATEGORY_INFO, MemberAvatar, PendingMark, ScreenHeader, Sheet } from "@/components/bits";
import { ButtonLink } from "@/components/link";
import { fullDate, myself, nameOf, timeAgo } from "@/lib/format";
import { goBack } from "@/lib/router";
import { change, type User, useStore } from "@/lib/store";
import { uuid } from "@/lib/uuid";

const MODE_TEXT = {
  equal: "Split equally",
  exact: "Split by exact amounts",
  percent: "Split by percentage",
  shares: "Split by shares",
  adjust: "Split equally, plus extras",
  items: "Split by item",
};

export function ExpenseScreen({
  group,
  user,
  expense,
}: {
  group: Group;
  user: User;
  expense: Expense;
}) {
  const { pending } = useStore();
  const me = myself(group, user.id);
  const isPayment = expense.kind === "payment";
  const { icon: CategoryIcon, label } = CATEGORY_INFO[expense.category];
  const Icon = isPayment ? HandCoins : CategoryIcon;
  const back = `/groups/${group.id}`;
  const editLink = isPayment
    ? `${back}/settle?edit=${expense.id}`
    : `${back}/expenses/${expense.id}/edit`;
  const noun = isPayment ? "payment" : "expense";
  const target = { groupId: group.id, expenseId: expense.id };

  const restore = () => change({ type: "expense.restore", ...target });
  async function remove() {
    if (!(await change({ type: "expense.delete", ...target }))) return;
    toast.success(`${isPayment ? "Payment" : "Expense"} deleted`, {
      action: { label: "Undo", onClick: () => void restore() },
    });
    goBack(back);
  }

  const involved = group.members.filter(
    (member) => member.id in expense.paid || member.id in expense.owed,
  );
  const history = group.activity.filter(
    (entry) => entry.expenseId === expense.id && entry.type === "expense.edited",
  );
  const [payerId, receiverId] = [Object.keys(expense.paid)[0]!, Object.keys(expense.owed)[0]!];

  return (
    <>
      <ScreenHeader title={isPayment ? "Payment" : "Expense"} back={back}>
        {!expense.deletedAt && (
          <>
            <ButtonLink variant="ghost" size="icon" aria-label={`Edit ${noun}`} to={editLink}>
              <Pencil />
            </ButtonLink>
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="icon" aria-label={`Delete ${noun}`}>
                  <Trash2 />
                </Button>
              }
              title={`Delete this ${noun}?`}
              description="It is removed for everyone in the group and balances are updated. You can restore it later from Activity."
              action="Delete"
              onConfirm={() => void remove()}
            />
          </>
        )}
      </ScreenHeader>

      {expense.deletedAt && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-pending-soft p-4 text-pending">
          <p className="text-sm">This {noun} was deleted and does not count.</p>
          <Button size="sm" onClick={() => void restore()}>
            Restore
          </Button>
        </div>
      )}

      <div className="flex items-start gap-4 py-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
          <Icon className="size-6" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl leading-tight font-semibold break-words">
            {isPayment
              ? `${nameOf(group, payerId, me.id)} paid ${nameOf(group, receiverId, me.id, "you")}`
              : expense.description}
          </h2>
          <p className={cn("money text-4xl font-bold", expense.deletedAt && "line-through")}>
            {formatINR(expense.amount)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {fullDate(expense.date)}
            {!isPayment && `, ${label}`}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            Added by {nameOf(group, expense.createdBy, me.id, "you")} {timeAgo(expense.createdAt)}
            {pending.has(expense.id) && <PendingMark />}
          </p>
        </div>
      </div>

      {expense.notes && (
        <p className="mb-2 rounded-2xl bg-card p-4 break-words whitespace-pre-wrap">
          {expense.notes}
        </p>
      )}

      {!isPayment && (
        <section className="mt-3">
          <h3 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">
            {MODE_TEXT[expense.split?.mode ?? "equal"]}
          </h3>
          <Sheet>
            {involved.map((member) => {
              const isMe = member.id === me.id;
              const paid = expense.paid[member.id];
              const owed = expense.owed[member.id];
              return (
                <div key={member.id} className="flex items-center gap-3 px-4 py-2.5">
                  <MemberAvatar group={group} memberId={member.id} className="size-9" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{isMe ? "You" : member.name}</span>
                    {paid && (
                      <span className="block text-sm text-owed">
                        paid <span className="money">{formatINR(paid)}</span>
                      </span>
                    )}
                  </span>
                  <span className="text-right leading-tight">
                    <span className="block text-xs text-muted-foreground">
                      {isMe ? "your share" : "share"}
                    </span>
                    <span className="money font-semibold">{formatINR(owed ?? 0)}</span>
                  </span>
                </div>
              );
            })}
          </Sheet>
        </section>
      )}

      {expense.split?.mode === "items" && (
        <section className="mt-5">
          <h3 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">Items</h3>
          <Sheet>
            {expense.split.items.map((item, index) => (
              <div key={index} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {item.name || `Item ${index + 1}`}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {item.members.map((id) => nameOf(group, id, me.id)).join(", ")}
                  </span>
                </span>
                <span className="money font-semibold">{formatINR(item.amount)}</span>
              </div>
            ))}
          </Sheet>
        </section>
      )}

      {history.length > 0 && (
        <section className="mt-5">
          <h3 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">Changes</h3>
          <Sheet>
            {history.map((entry) => (
              <p key={entry.id} className="px-4 py-2.5 text-sm">
                {nameOf(group, entry.memberId, me.id)} edited this
                {entry.detail?.includes(" to ") && `, ${entry.detail}`}
                <span className="text-muted-foreground"> {timeAgo(entry.at)}</span>
              </p>
            ))}
          </Sheet>
        </section>
      )}

      <section className="mt-5">
        <h3 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">Comments</h3>
        <Sheet>
          {expense.comments.map((comment) => (
            <div key={comment.id} className="px-4 py-2.5">
              <p className="text-sm">
                <span className="font-semibold">{nameOf(group, comment.memberId, me.id)}</span>{" "}
                <span className="text-muted-foreground">{timeAgo(comment.at)}</span>
              </p>
              <p className="break-words whitespace-pre-wrap">{comment.text}</p>
            </div>
          ))}
          <form
            className="flex gap-2 p-2.5"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const text = String(new FormData(form).get("text")).trim();
              if (!text) return;
              const ok = await change({
                type: "comment.add",
                ...target,
                commentId: uuid(),
                text,
              });
              if (ok) form.reset();
            }}
          >
            <Input
              name="text"
              aria-label="Add a comment"
              placeholder="Add a comment"
              autoComplete="off"
              maxLength={1000}
            />
            <Button type="submit" variant="secondary" size="icon" aria-label="Send comment">
              <SendHorizontal />
            </Button>
          </form>
        </Sheet>
      </section>
    </>
  );
}

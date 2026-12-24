"use client";

import { formatINR, type Group, GROUP_TYPES, netBalances } from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { ConfirmDialog } from "@splitwise/ui/components/confirm-dialog";
import { Input } from "@splitwise/ui/components/input";
import { Download, LogOut, RefreshCw, Trash2, UserMinus } from "lucide-react";
import { toast } from "sonner";

import {
  Choices,
  Field,
  GROUP_INFO,
  MemberAvatar,
  ScreenHeader,
  Sheet,
  toneOf,
} from "@/components/bits";
import { InviteCard } from "@/components/invite-card";
import { api } from "@/lib/api";
import { downloadCsv, groupCsv } from "@/lib/csv";
import { activeMembers, myself } from "@/lib/format";
import { navigate } from "@/lib/router";
import { change, sync, type User } from "@/lib/store";

export function GroupSettings({ group, user }: { group: Group; user: User }) {
  const me = myself(group, user.id);
  const net = netBalances(group.expenses);
  const members = activeMembers(group);
  const creatorIsHere = members.some((member) => member.userId === group.createdBy);
  const canDelete = group.createdBy === user.id || !creatorIsHere;
  const exportable = group.expenses.some((expense) => !expense.deletedAt);

  async function resetLink() {
    try {
      await api(`/groups/${group.id}/invite`, {});
      await sync();
      toast.success("New invite link made. The old one no longer works.");
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <ScreenHeader title="Group settings" back={`/groups/${group.id}`} />

      <InviteCard group={group} title="Invite people" />

      <section>
        <h2 className="px-1 pb-2 text-sm font-semibold text-muted-foreground">People</h2>
        <Sheet>
          {members.map((member) => {
            const balance = net[member.id] ?? 0;
            const isMe = member.id === me.id;
            return (
              <div key={member.id} className="flex items-center gap-3 px-4 py-2.5">
                <MemberAvatar group={group} memberId={member.id} className="size-9" />
                <span className="min-w-0 flex-1">
                  {member.userId ? (
                    <span className="block truncate font-medium">
                      {member.name}
                      {isMe && " (you)"}
                    </span>
                  ) : (
                    <input
                      key={member.name}
                      aria-label={`Rename ${member.name}`}
                      defaultValue={member.name}
                      maxLength={60}
                      className="w-full rounded bg-transparent font-medium outline-none focus:ring-3 focus:ring-ring/30"
                      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                      onBlur={async (event) => {
                        const input = event.currentTarget;
                        const name = input.value.trim();
                        const ok =
                          name === member.name ||
                          (name &&
                            (await change({
                              type: "member.rename",
                              groupId: group.id,
                              memberId: member.id,
                              name,
                            })));
                        if (!ok) input.value = member.name;
                      }}
                    />
                  )}
                  <span className="block text-sm text-muted-foreground">
                    {member.userId ? "" : "Has not joined yet. "}
                    {balance !== 0 && (
                      <span className={toneOf(balance)}>
                        {balance > 0 ? "Gets back" : "Owes"} {formatINR(balance)}
                      </span>
                    )}
                  </span>
                </span>
                {!isMe && (
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${member.name}`}>
                        <UserMinus />
                      </Button>
                    }
                    title={`Remove ${member.name}?`}
                    description="They lose access to the group. Past expenses stay as they are."
                    action="Remove"
                    onConfirm={() =>
                      void change({
                        type: "member.remove",
                        groupId: group.id,
                        memberId: member.id,
                      })
                    }
                  />
                )}
              </div>
            );
          })}
        </Sheet>
      </section>

      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name")).trim();
          if (name === group.name) return;
          if (await change({ type: "group.update", groupId: group.id, name })) {
            toast.success("Group renamed");
          }
        }}
      >
        <Field label="Group name" htmlFor="rename">
          <div className="flex gap-2">
            <Input
              id="rename"
              name="name"
              key={group.name}
              defaultValue={group.name}
              required
              pattern=".*\S.*"
              maxLength={60}
              autoComplete="off"
            />
            <Button type="submit" variant="outline">
              Rename
            </Button>
          </div>
        </Field>
        <Field label="Type">
          <Choices
            label="Type"
            value={group.type}
            onChange={(groupType) =>
              void change({ type: "group.update", groupId: group.id, groupType })
            }
            options={GROUP_TYPES.map((value) => {
              const { label, icon: Icon } = GROUP_INFO[value];
              return { value, label: [<Icon key="icon" />, label] };
            })}
          />
        </Field>
      </form>

      <Sheet>
        <Row
          icon={<Download />}
          disabled={!exportable}
          onClick={() => downloadCsv(`${group.name}.csv`, groupCsv(group))}
        >
          Export expenses as a spreadsheet
        </Row>
        <ConfirmDialog
          trigger={<Row icon={<RefreshCw />}>Reset invite link</Row>}
          title="Reset the invite link?"
          description="The current link and code stop working. People already in the group stay."
          action="Reset link"
          onConfirm={() => void resetLink()}
        />
        <ConfirmDialog
          trigger={<Row icon={<LogOut />}>Leave group</Row>}
          title={`Leave ${group.name}?`}
          description="You need to be settled up. You can come back later with an invite link."
          action="Leave"
          onConfirm={async () => {
            const input = { groupId: group.id, memberId: me.id };
            if (await change({ type: "member.remove", ...input })) navigate("/", { replace: true });
          }}
        />
        {canDelete && (
          <ConfirmDialog
            trigger={
              <Row icon={<Trash2 />} className="text-destructive">
                Delete group
              </Row>
            }
            title={`Delete ${group.name}?`}
            description="The group and all its expenses disappear for everyone, even if people still owe money."
            action="Delete group"
            onConfirm={async () => {
              if (await change({ type: "group.delete", groupId: group.id })) {
                navigate("/", { replace: true });
              }
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function Row({
  icon,
  className = "",
  children,
  ...props
}: { icon: React.ReactNode } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={`flex min-h-13 w-full items-center gap-3 px-4 text-left font-medium outline-none hover:bg-muted/60 focus-visible:bg-secondary disabled:opacity-50 [&_svg]:size-5 ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

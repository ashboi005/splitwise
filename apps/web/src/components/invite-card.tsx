"use client";

import type { Group } from "@splitwise/core";
import { Button } from "@splitwise/ui/components/button";
import { Input } from "@splitwise/ui/components/input";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

import { inviteUrl } from "@/lib/format";
import { change } from "@/lib/store";
import { uuid } from "@/lib/uuid";

export function InviteCard({ group, title }: { group: Group; title: string }) {
  const code = group.inviteCode;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Copying is blocked here. Select the code and copy it by hand.");
    }
  }

  async function share() {
    const url = inviteUrl(code!);
    if (!navigator.share) return copy(url, "Invite link");
    await navigator
      .share({ title: group.name, text: `Join ${group.name} on Splitwise`, url })
      .catch(
        // Closing the share sheet rejects too; that is not an error.
        () => {},
      );
  }

  return (
    <section className="rounded-2xl bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      {code ? (
        <>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Anyone with this link or code can join the group.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-label={`Copy invite code ${code}`}
              onClick={() => copy(code, "Invite code")}
              className="col-span-2 h-12 rounded-lg border border-dashed border-input px-4 text-lg font-bold tracking-widest select-text"
            >
              {code}
            </button>
            <Button variant="outline" onClick={() => copy(inviteUrl(code), "Invite link")}>
              <Copy /> Copy link
            </Button>
            <Button onClick={share}>
              <Share2 /> Share
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-0.5 text-sm text-pending">
          The invite link appears once this group has synced.
        </p>
      )}
      <form
        className="mt-4 flex items-end gap-2 border-t pt-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const name = String(new FormData(form).get("name")).trim();
          const ok = await change({
            type: "member.add",
            groupId: group.id,
            memberId: uuid(),
            name,
          });
          if (ok) form.reset();
        }}
      >
        <label className="flex-1 text-sm font-medium">
          Or add someone by name
          <Input
            name="name"
            required
            pattern=".*\S.*"
            maxLength={60}
            autoComplete="off"
            className="mt-1.5"
            placeholder="They can join later"
          />
        </label>
        <Button type="submit" variant="outline">
          Add
        </Button>
      </form>
    </section>
  );
}

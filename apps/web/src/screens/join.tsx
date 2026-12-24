"use client";

import { Button } from "@splitwise/ui/components/button";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/app";
import { Avatar } from "@/components/bits";
import { ButtonLink } from "@/components/link";
import { api, type InvitePreview } from "@/lib/api";
import { navigate } from "@/lib/router";
import { sync, useStore } from "@/lib/store";

export function JoinScreen({ code }: { code: string }) {
  const { user } = useStore();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = `/invites/${encodeURIComponent(code)}`;

  useEffect(() => {
    let current = true;
    api<InvitePreview>(path).then(
      (preview) => {
        if (!current) return;
        if (preview.joined) navigate(`/groups/${preview.groupId}`, { replace: true });
        else setInvite(preview);
      },
      (error: Error) => current && setError(error.message),
    );
    return () => {
      current = false;
    };
  }, [path]);

  async function join(claimId: string | null) {
    setBusy(true);
    try {
      const { groupId } = await api<{ groupId: string }>(`${path}/join`, { claimId });
      await sync();
      navigate(`/groups/${groupId}`, { replace: true });
    } catch (error) {
      setBusy(false);
      toast.error((error as Error).message);
    }
  }

  return (
    <main className="mx-auto grid min-h-svh max-w-sm content-center px-5 py-10">
      <Logo className="size-10" />
      {error ? (
        <>
          <h1 className="mt-5 text-2xl font-bold">This invite did not open</h1>
          <p className="mt-1 text-muted-foreground">{error}</p>
          <ButtonLink className="mt-6" to="/" replace>
            Go to your groups
          </ButtonLink>
        </>
      ) : !invite ? (
        <p role="status" className="mt-5 text-muted-foreground">
          Opening the invite
        </p>
      ) : (
        <>
          <h1 className="mt-5 text-3xl leading-tight font-bold break-words">Join {invite.name}</h1>
          <p className="mt-1 text-muted-foreground">With {listNames(invite.members)}.</p>
          {invite.guests.length > 0 && (
            <section className="mt-6">
              <h2 className="font-semibold">Are you one of these people?</h2>
              <p className="text-sm text-muted-foreground">
                They were added by name. Pick yours to take over its expenses.
              </p>
              <div className="mt-3 divide-y overflow-hidden rounded-2xl bg-card">
                {invite.guests.map((guest) => (
                  <button
                    key={guest.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void join(guest.id)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 text-left font-medium outline-none hover:bg-muted/60 focus-visible:bg-secondary"
                  >
                    <Avatar id={guest.id} name={guest.name} className="size-9" />I am {guest.name}
                  </button>
                ))}
              </div>
            </section>
          )}
          <Button
            className="mt-6"
            variant={invite.guests.length > 0 ? "outline" : "default"}
            disabled={busy}
            onClick={() => void join(null)}
          >
            {invite.guests.length > 0 ? `No, join as ${user?.name}` : "Join group"}
          </Button>
          <ButtonLink className="mt-2" variant="ghost" to="/" replace>
            Not now
          </ButtonLink>
        </>
      )}
    </main>
  );
}

function listNames(names: string[]): string {
  if (names.length <= 3) return new Intl.ListFormat("en-IN").format(names);
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
}

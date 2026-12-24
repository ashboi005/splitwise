"use client";

import { Button } from "@splitwise/ui/components/button";
import { ConfirmDialog } from "@splitwise/ui/components/confirm-dialog";
import { Input } from "@splitwise/ui/components/input";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar, Choices, Field, Sheet } from "@/components/bits";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { checkSession, signOut, useStore } from "@/lib/store";

import { GoogleMark } from "./login";

const THEMES = [
  { value: "system", label: "Same as phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Reports the outcome of an account change. Returns whether it worked. */
async function report(
  request: Promise<{ error: { message?: string } | null }>,
  success: string,
): Promise<boolean> {
  const { error } = await request.catch(() => ({ error: { message: "" } }));
  if (error) {
    toast.error(error.message || "That needs a connection. Try again when you are online.");
    return false;
  }
  toast.success(success);
  return true;
}

export function AccountScreen() {
  const { user, queued } = useStore();
  const { theme = "system", setTheme } = useTheme();
  /** Null until known, or when offline. */
  const [logins, setLogins] = useState<{ google: boolean; providers: string[] } | null>(null);

  useEffect(() => {
    Promise.all([api<{ google: boolean }>("/config"), authClient.listAccounts()]).then(
      ([config, accounts]) =>
        accounts.data &&
        setLogins({
          google: config.google,
          providers: accounts.data.map((account) => account.providerId),
        }),
      () => {},
    );
  }, []);

  if (!user) return null;

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4 pt-6">
        <Avatar id={user.id} name={user.name} className="size-14 text-lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-tight font-bold">{user.name}</h1>
          <p className="truncate text-muted-foreground">
            {user.email}
            {user.username && `, @${user.username}`}
          </p>
        </div>
      </div>

      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const name = String(form.get("name")).trim();
          const username = String(form.get("username")).trim();
          const patch = {
            ...(name !== user.name ? { name } : {}),
            ...(username && username.toLowerCase() !== user.username ? { username } : {}),
          };
          if (Object.keys(patch).length === 0) return void toast.success("Nothing to change");
          if (await report(authClient.updateUser(patch), "Profile saved")) await checkSession();
        }}
      >
        <Field label="Name" htmlFor="account-name">
          <Input
            id="account-name"
            name="name"
            key={user.name}
            defaultValue={user.name}
            required
            pattern=".*\S.*"
            maxLength={60}
            autoComplete="name"
          />
        </Field>
        <Field label="Username" htmlFor="account-username" hint="You can sign in with this too.">
          <Input
            id="account-username"
            name="username"
            key={user.username}
            defaultValue={user.username ?? ""}
            minLength={3}
            maxLength={30}
            pattern="[A-Za-z0-9_.]+"
            title="Letters, numbers, dots and underscores"
            autoCapitalize="none"
            autoComplete="off"
          />
        </Field>
        <Button type="submit" variant="secondary">
          Save profile
        </Button>
      </form>

      {logins?.google && !logins.providers.includes("google") && (
        <Button
          variant="outline"
          onClick={() =>
            void authClient.linkSocial({ provider: "google", callbackURL: "/account" })
          }
        >
          <GoogleMark /> Connect Google
        </Button>
      )}

      {logins?.providers.includes("credential") && (
        <details className="rounded-2xl bg-card p-4">
          <summary className="font-semibold">Change password</summary>
          <form
            className="mt-4 space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              const element = event.currentTarget;
              const form = new FormData(element);
              const ok = await report(
                authClient.changePassword({
                  currentPassword: String(form.get("current")),
                  newPassword: String(form.get("next")),
                  revokeOtherSessions: true,
                }),
                "Password changed. Other devices were signed out.",
              );
              if (ok) element.reset();
            }}
          >
            <Field label="Current password" htmlFor="current">
              <Input
                id="current"
                name="current"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="New password" htmlFor="next" hint="At least 8 characters.">
              <Input
                id="next"
                name="next"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <Button type="submit" variant="secondary">
              Change password
            </Button>
          </form>
        </details>
      )}

      <Field label="Appearance">
        <Choices label="Appearance" value={theme} options={THEMES} onChange={setTheme} />
      </Field>

      <InstallHint />

      <Sheet>
        <ConfirmDialog
          trigger={
            <button
              type="button"
              className="h-13 w-full px-4 text-left font-medium text-destructive outline-none hover:bg-muted/60 focus-visible:bg-secondary"
            >
              Sign out
            </button>
          }
          title="Sign out?"
          description={
            queued > 0
              ? `${queued} ${queued === 1 ? "change has" : "changes have"} not synced yet and will be lost.`
              : "Your groups are removed from this device and come back when you sign in."
          }
          action="Sign out"
          onConfirm={() => void signOut()}
        />
      </Sheet>
    </div>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void> };
let installEvent: InstallEvent | null = null;
if (typeof window !== "undefined") {
  // Fires once, early, so it has to be caught before this screen is ever opened.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event as InstallEvent;
  });
}

function InstallHint() {
  if (window.matchMedia("(display-mode: standalone)").matches) return null;
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (!installEvent && !isApple) return null;
  return (
    <section className="rounded-2xl bg-card p-4">
      <h2 className="font-semibold">Put it on your home screen</h2>
      <p className="text-sm text-muted-foreground">
        {isApple
          ? 'In Safari, tap the share button, then "Add to Home Screen".'
          : "Opens like an app and works without a connection."}
      </p>
      {installEvent && (
        <Button className="mt-3" size="sm" onClick={() => void installEvent?.prompt()}>
          Install
        </Button>
      )}
    </section>
  );
}

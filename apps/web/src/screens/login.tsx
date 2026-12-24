"use client";

import { Button } from "@splitwise/ui/components/button";
import { Input } from "@splitwise/ui/components/input";
import { Switch } from "@splitwise/ui/components/switch";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/app";
import { Field } from "@/components/bits";
import { DebtGraph } from "@/components/debt-graph";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { checkSession, useStore } from "@/lib/store";

const OAUTH_ERRORS: Record<string, string> = {
  account_not_linked:
    "This email already has a password account. Sign in with the password, then connect Google from the Account page.",
};

/** Shown in place of any screen while signed out, so the link that was opened still works after. */
export function LoginScreen({ path }: { path: string }) {
  const { user, queued, offline } = useStore();
  const [mode, setMode] = useState<"in" | "up">(user ? "in" : "up");
  const [google, setGoogle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    return code && (OAUTH_ERRORS[code] ?? "Google sign-in did not finish. Try again.");
  });
  const joining = path.startsWith("/join/");
  const signingUp = mode === "up";

  useEffect(() => {
    // Offline just means the button stays hidden; it could not work anyway.
    api<{ google: boolean }>("/config").then(
      (config) => setGoogle(config.google),
      () => {},
    );
  }, []);

  async function submit(form: FormData) {
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    const login = text("login");
    const { error } = await (
      signingUp
        ? authClient.signUp.email({
            name: text("name"),
            email: text("email"),
            password,
            ...(text("username") ? { username: text("username") } : {}),
          })
        : login.includes("@")
          ? authClient.signIn.email({ email: login, password })
          : authClient.signIn.username({ username: login, password })
    ).catch(() => ({ error: { status: 0, message: "" } }));
    if (!error) {
      await checkSession();
      return;
    }
    setBusy(false);
    setError(
      error.status
        ? (error.message ?? "That did not work. Try again.")
        : "Could not reach the server. Check your connection and try again.",
    );
  }

  async function withGoogle() {
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: path,
      errorCallbackURL: path,
    });
    if (error) toast.error(error.message ?? "Google sign-in is not available right now.");
  }

  return (
    <div className="mx-auto grid min-h-svh max-w-4xl content-center items-center gap-14 px-5 py-10 md:grid-cols-2">
      <main className="mx-auto w-full max-w-sm">
        <div className="flex items-center gap-2.5 text-xl font-bold">
          <Logo className="size-9" /> Splitwise
        </div>
        <h1 className="mt-6 text-3xl leading-tight font-bold text-balance">
          {joining
            ? "You are invited to a group"
            : signingUp
              ? "Split the bill, keep the friends"
              : "Welcome back"}
        </h1>
        <p className="mt-1.5 text-muted-foreground">
          {joining
            ? signingUp
              ? "Create an account to join and see the expenses."
              : "Sign in to join and see the expenses."
            : signingUp
              ? "Track trip and home expenses, and see who owes whom."
              : "Sign in to see your groups."}
        </p>
        {!signingUp && user && queued > 0 && (
          <p className="mt-4 rounded-lg bg-pending-soft px-3 py-2 text-sm text-pending">
            {queued} unsent {queued === 1 ? "change is" : "changes are"} safe on this device. Sign
            in as {user.name} to send {queued === 1 ? "it" : "them"}.
          </p>
        )}

        <form
          key={mode}
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(new FormData(event.currentTarget));
          }}
        >
          {signingUp ? (
            <>
              <Field label="Your name" htmlFor="name" hint="Shown to people in your groups.">
                <Input id="name" name="name" autoComplete="name" required maxLength={60} />
              </Field>
              <Field label="Username (optional)" htmlFor="username">
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  minLength={3}
                  maxLength={30}
                  pattern="[A-Za-z0-9_.]+"
                  title="Letters, numbers, dots and underscores"
                />
              </Field>
              <Field label="Email" htmlFor="email">
                <Input id="email" name="email" type="email" autoComplete="email" required />
              </Field>
            </>
          ) : (
            <Field label="Email or username" htmlFor="login">
              <Input
                id="login"
                name="login"
                autoComplete="username"
                autoCapitalize="none"
                defaultValue={user?.email}
                required
              />
            </Field>
          )}
          <Field
            label="Password"
            htmlFor="password"
            hint={signingUp ? "At least 8 characters." : undefined}
          >
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={signingUp ? "new-password" : "current-password"}
              minLength={signingUp ? 8 : undefined}
              required
            />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "One moment" : signingUp ? "Create account" : "Sign in"}
          </Button>
          {google && (
            <Button type="button" variant="outline" className="w-full" onClick={withGoogle}>
              <GoogleMark /> Continue with Google
            </Button>
          )}
        </form>

        <p className="mt-5 text-muted-foreground">
          {signingUp ? "Already have an account?" : "New here?"}{" "}
          <button
            type="button"
            className="rounded font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
            onClick={() => {
              setMode(signingUp ? "in" : "up");
              setError(null);
            }}
          >
            {signingUp ? "Sign in" : "Create an account"}
          </button>
        </p>
        {offline && (
          <p className="mt-4 text-sm text-pending">
            You are offline. Signing in needs a connection.
          </p>
        )}
      </main>
      <Demo />
    </div>
  );
}

const PEOPLE = [
  { id: "ravi", tint: 2, name: "Ravi" },
  { id: "meera", tint: 4, name: "Meera" },
  { id: "asha", tint: 6, name: "Asha" },
];

function Demo() {
  const [simple, setSimple] = useState(false);
  return (
    <aside aria-label="Example" className="hidden rounded-3xl bg-card p-6 md:block">
      <DebtGraph
        people={PEOPLE}
        debts={
          simple
            ? [{ from: "asha", to: "meera", amount: 80000 }]
            : [
                { from: "asha", to: "ravi", amount: 80000 },
                { from: "ravi", to: "meera", amount: 80000 },
              ]
        }
      />
      <label className="mt-6 flex items-center justify-between gap-4 border-t pt-4">
        <span>
          <span className="block font-semibold">Simplify debts</span>
          <span className="block text-sm text-muted-foreground">
            {simple ? "One payment, and Ravi is out of it." : "Two payments. Can it be fewer?"}
          </span>
        </span>
        <Switch checked={simple} onCheckedChange={setSimple} />
      </label>
    </aside>
  );
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5">
      <path
        fill="#4285F4"
        d="M22.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.300h5.900a5 5 0 0 1-2.200 3.300v2.800h3.600c2.100-1.900 3.300-4.800 3.300-8.200z"
      />
      <path
        fill="#34A853"
        d="M12 23c3 0 5.500-1 7.300-2.600l-3.600-2.800c-1 .7-2.300 1.100-3.700 1.100-2.900 0-5.300-1.900-6.200-4.500H2.200v2.800A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.800 14.100a6.600 6.600 0 0 1 0-4.200V7.100H2.200a11 11 0 0 0 0 9.900l3.600-2.900z"
      />
      <path
        fill="#EA4335"
        d="M12 5.400c1.600 0 3.100.6 4.200 1.600l3.200-3.200A11 11 0 0 0 2.200 7.100l3.600 2.800C6.700 7.300 9.100 5.400 12 5.400z"
      />
    </svg>
  );
}

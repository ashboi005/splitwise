import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@splitwise/db";
import * as schema from "@splitwise/db/schema/auth";
import { betterAuth } from "better-auth";
import { username } from "better-auth/plugins/username";

export type AuthConfig = {
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

export function createAuth(
  env: AuthConfig,
  database: Database,
  /** Group members keep a copy of the person's name, so it has to follow a rename. */
  onUserUpdated: (user: { id: string; name: string }) => Promise<void>,
) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
      : undefined;

  return betterAuth({
    database: drizzleAdapter(database, { provider: "pg", schema }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    emailAndPassword: { enabled: true },
    socialProviders: google ? { google } : {},
    // An installed phone app should not ask people to sign in every week.
    session: { expiresIn: 60 * 60 * 24 * 90, updateAge: 60 * 60 * 24 },
    // Without email verification, signing in with Google must not take over a password account
    // that uses the same address. People connect Google from the account page instead.
    account: { accountLinking: { allowDifferentEmails: true } },
    databaseHooks: {
      user: { update: { after: (user) => onUserUpdated({ id: user.id, name: user.name }) } },
    },
    plugins: [username()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

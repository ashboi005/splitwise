/**
 * There is no email server, so "forgot password" is a command for whoever runs the app:
 *   bun run reset-password someone@example.com
 * Prints a temporary password and signs the person out everywhere.
 */
import { account, session, user } from "@splitwise/db/schema/auth";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";

import { db } from "./services";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: bun run reset-password <email>");
  process.exit(1);
}

const [found] = await db.select().from(user).where(eq(user.email, email));
if (!found) {
  console.error(`No account uses ${email}`);
  process.exit(1);
}

const password = crypto.randomUUID().slice(0, 13);
const hash = await hashPassword(password);
await db.transaction(async (tx) => {
  const updated = await tx
    .update(account)
    .set({ password: hash })
    .where(and(eq(account.userId, found.id), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  if (updated.length === 0) {
    // They only ever used Google; give them a password sign-in as well.
    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: found.id,
      providerId: "credential",
      userId: found.id,
      password: hash,
    });
  }
  await tx.delete(session).where(eq(session.userId, found.id));
});
console.log(`Temporary password for ${email}: ${password}`);
console.log("They can change it from the Account page after signing in.");
process.exit(0);

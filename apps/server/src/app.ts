import { type Actor, RuleError } from "@splitwise/core";
import type { Auth } from "@splitwise/auth";
import type { Database } from "@splitwise/db";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { z } from "zod";

import { acceptInvite, previewInvite, resetInvite } from "./invites";
import { sync } from "./sync";

/** Everything lives under /api because the web app forwards that path here. */
export function createApp({ db, auth, google }: { db: Database; auth: Auth; google: boolean }) {
  const signedIn = new Elysia({ name: "signed-in" }).derive(
    { as: "scoped" },
    async ({ request, status }) => {
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return status(401, { error: "Please sign in again" });
      return { actor: { userId: session.user.id, name: session.user.name } satisfies Actor };
    },
  );

  return new Elysia()
    .onError(({ code, error, status }) => {
      if (error instanceof RuleError) return status(422, { error: error.message });
      if (code === "VALIDATION" || code === "PARSE")
        return status(400, { error: "Invalid request" });
      if (code === "NOT_FOUND") return status(404, { error: "Not found" });
      console.error(error);
      return status(500, { error: "Something went wrong on the server" });
    })
    .get("/api/health", async () => {
      await db.execute(sql`select 1`);
      return { ok: true };
    })
    .get("/api/config", () => ({ google }))
    .all("/api/auth/*", ({ request }) => auth.handler(request), { parse: "none" })
    .group("/api", (app) =>
      app
        .use(signedIn)
        .post(
          "/sync",
          ({ body, actor, status }) => {
            // Another account signed in on this device: never file the old queue under it.
            if (body.userId !== actor.userId) return status(401, { error: "Please sign in again" });
            return sync(db, actor, body);
          },
          {
            body: z.object({
              userId: z.string(),
              ops: z.array(z.unknown()).max(100),
              known: z.record(z.string(), z.int()),
            }),
          },
        )
        .get("/invites/:code", ({ params, actor }) => previewInvite(db, actor, params.code))
        .post(
          "/invites/:code/join",
          ({ params, body, actor }) => acceptInvite(db, actor, params.code, body.claimId),
          { body: z.object({ claimId: z.uuid().nullable() }) },
        )
        .post("/groups/:id/invite", ({ params, actor }) => resetInvite(db, actor, params.id), {
          params: z.object({ id: z.uuid() }),
        }),
    );
}

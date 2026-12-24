import {
  type Actor,
  applyOp,
  type Group,
  type Op,
  type OpResult,
  opSchema,
  RuleError,
  type SyncResponse,
} from "@splitwise/core";
import type { Database } from "@splitwise/db";
import { appliedOps, groups } from "@splitwise/db/schema/index";
import { eq } from "drizzle-orm";

import { groupRevs, loadGroup, lockGroup, saveGroup } from "./groups";

/** Applies queued changes in order, then returns every group the client is behind on. */
export async function sync(
  db: Database,
  actor: Actor,
  request: { ops: unknown[]; known: Record<string, number> },
): Promise<SyncResponse> {
  const results: OpResult[] = [];
  for (const raw of request.ops) results.push(await runOp(db, actor, raw));

  const revs = await groupRevs(db, actor.userId);
  const behind = Object.keys(revs).filter((id) => request.known[id] !== revs[id]);
  const changed = await Promise.all(behind.map((id) => loadGroup(db, id)));
  return {
    results,
    groups: changed.filter((group): group is Group => group !== undefined),
    groupIds: Object.keys(revs),
  };
}

/**
 * A broken rule or malformed op is an answer the client should stop retrying, so it comes back as
 * a result. Anything else (say, the database being down) is thrown and the client tries again.
 */
async function runOp(db: Database, actor: Actor, raw: unknown): Promise<OpResult> {
  const parsed = opSchema.safeParse(raw);
  if (!parsed.success) {
    const id = raw && typeof raw === "object" && "id" in raw ? String(raw.id) : "";
    return { id, ok: false, error: "This change is not valid" };
  }
  const op = notInFuture(parsed.data);
  try {
    await db.transaction(async (tx) => {
      const before = await lockGroup(tx, op.groupId);
      const [isNew] = await tx
        .insert(appliedOps)
        .values({ id: op.id, userId: actor.userId })
        .onConflictDoNothing()
        .returning({ id: appliedOps.id });
      if (!isNew) return;

      const after = applyOp(before, op, actor);
      if (after) {
        await saveGroup(tx, before, after);
      } else {
        // Kept in the database so an accidental delete can be undone by hand.
        await tx.update(groups).set({ deletedAt: new Date() }).where(eq(groups.id, op.groupId));
      }
    });
    return { id: op.id, ok: true };
  } catch (error) {
    if (error instanceof RuleError) return { id: op.id, ok: false, error: error.message };
    if (isBadData(error)) return { id: op.id, ok: false, error: "This change could not be saved" };
    throw error;
  }
}

/** A phone with a wrong clock should not pin its changes to the top of everyone's activity. */
function notInFuture(op: Op): Op {
  const now = new Date();
  return new Date(op.at) > now ? { ...op, at: now.toISOString() } : op;
}

/** Postgres class 22 (bad value) and 23 (constraint): retrying the same op can never work. */
function isBadData(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ("code" in cause && typeof cause.code === "string" && /^2[23]/.test(cause.code)) return true;
  }
  return false;
}

import { type Actor, type Group, joinGroup, RuleError } from "@splitwise/core";
import type { Database } from "@splitwise/db";
import { groups } from "@splitwise/db/schema/index";
import { and, eq, isNull, sql } from "drizzle-orm";

import { loadGroup, lockGroup, newInviteCode, saveGroup } from "./groups";

const BAD_CODE = "This invite link does not work any more. Ask for a new one.";

async function findByCode(db: Database, code: string): Promise<Group> {
  const [row] = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.inviteCode, code.trim().toUpperCase()), isNull(groups.deletedAt)));
  const group = row && (await loadGroup(db, row.id));
  if (!group) throw new RuleError(BAD_CODE);
  return group;
}

/** What someone sees before joining: enough to recognise the group, no money details. */
export async function previewInvite(db: Database, actor: Actor, code: string) {
  const group = await findByCode(db, code);
  const active = group.members.filter((member) => !member.removedAt);
  const mine = group.members.find((member) => member.userId === actor.userId);
  return {
    groupId: group.id,
    name: group.name,
    type: group.type,
    members: active.map((member) => member.name),
    joined: Boolean(mine && !mine.removedAt),
    // Someone coming back gets their old place, so there is nothing to claim.
    guests: mine
      ? []
      : active.filter((member) => !member.userId).map(({ id, name }) => ({ id, name })),
  };
}

export async function acceptInvite(
  db: Database,
  actor: Actor,
  code: string,
  claimId: string | null,
) {
  const { id } = await findByCode(db, code);
  await db.transaction(async (tx) => {
    const before = await lockGroup(tx, id);
    if (!before) throw new RuleError(BAD_CODE);
    const after = joinGroup(before, actor, {
      activityId: crypto.randomUUID(),
      memberId: crypto.randomUUID(),
      at: new Date().toISOString(),
      claimId,
    });
    if (after !== before) await saveGroup(tx, before, after);
  });
  return { groupId: id };
}

/** Swaps the code so old links stop working. */
export async function resetInvite(db: Database, actor: Actor, groupId: string) {
  const inviteCode = newInviteCode();
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    if (!group?.members.some((member) => member.userId === actor.userId && !member.removedAt)) {
      throw new RuleError("You are not in this group");
    }
    await tx
      .update(groups)
      .set({ inviteCode, rev: sql`${groups.rev} + 1` })
      .where(eq(groups.id, groupId));
  });
  return { inviteCode };
}

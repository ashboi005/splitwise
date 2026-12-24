import type { Actor } from "./apply";
import type { Group, Member } from "./model";
import { RuleError } from "./split";

/**
 * Adds someone who opened an invite link. They either come in as a new member, take over a
 * person who was added by name (and with it everything that person paid and owes), or, if they
 * were here before, get their old place back.
 */
export function joinGroup(
  group: Group,
  actor: Actor,
  join: { activityId: string; memberId: string; at: string; claimId: string | null },
): Group {
  const existing = group.members.find((member) => member.userId === actor.userId);
  if (existing && !existing.removedAt) return group;

  let me: Member;
  if (existing) {
    me = { ...existing, name: actor.name, removedAt: null };
  } else if (join.claimId) {
    const guest = group.members.find((member) => member.id === join.claimId);
    if (!guest || guest.removedAt || guest.userId) {
      throw new RuleError("Someone else has already joined as this person");
    }
    me = { ...guest, userId: actor.userId, name: actor.name };
  } else {
    me = { id: join.memberId, userId: actor.userId, name: actor.name, removedAt: null };
  }

  const isNew = !group.members.some((member) => member.id === me.id);
  return {
    ...group,
    rev: group.rev + 1,
    members: isNew
      ? [...group.members, me]
      : group.members.map((member) => (member.id === me.id ? me : member)),
    activity: [
      {
        id: join.activityId,
        at: join.at,
        memberId: me.id,
        type: "member.joined",
        subject: actor.name,
        expenseId: null,
        detail: null,
      },
      ...group.activity,
    ],
  };
}

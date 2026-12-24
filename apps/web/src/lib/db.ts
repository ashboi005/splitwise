import type { Group, Op } from "@splitwise/core";
import { type DBSchema, deleteDB, type IDBPDatabase, openDB } from "idb";

interface Schema extends DBSchema {
  /** Groups exactly as the server last sent them. */
  groups: { key: string; value: Group };
  /** Changes made here that the server has not confirmed, oldest first. */
  outbox: { key: number; value: Op };
}

export type LocalDb = IDBPDatabase<Schema>;

/** One database per account, so people sharing a phone never see or send each other's data. */
const nameFor = (userId: string) => `splitwise-${userId}`;

export function openLocalDb(userId: string): Promise<LocalDb> {
  return openDB<Schema>(nameFor(userId), 1, {
    upgrade(db) {
      db.createObjectStore("groups", { keyPath: "id" });
      db.createObjectStore("outbox", { autoIncrement: true });
    },
    // Another tab wants to delete the database (sign out); do not hold it open.
    blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close(),
  });
}

export const deleteLocalDb = (userId: string) => deleteDB(nameFor(userId));

export async function readOutbox(db: LocalDb): Promise<{ key: number; op: Op }[]> {
  const tx = db.transaction("outbox");
  const [keys, ops] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()]);
  return keys.map((key, index) => ({ key, op: ops[index]! }));
}

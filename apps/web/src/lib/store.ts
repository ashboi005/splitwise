"use client";

import {
  applyOp,
  type Group,
  type Op,
  type OpInput,
  RuleError,
  type SyncRequest,
  type SyncResponse,
} from "@splitwise/core";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { ApiError, api, OfflineError } from "./api";
import { authClient } from "./auth-client";
import { deleteLocalDb, type LocalDb, openLocalDb, readOutbox } from "./db";
import { uuid } from "./uuid";

/**
 * Local-first state. What you see is the last synced copy of your groups with every queued change
 * applied on top, so the app works the same with or without a connection.
 *
 * IndexedDB is the source of truth and `state` mirrors it, which keeps several open tabs in step.
 */
export type User = {
  id: string;
  name: string;
  email: string;
  username?: string | null;
};

type State = {
  status: "starting" | "signed-out" | "ready";
  user: User | null;
  groups: Group[];
  /** Expense and group ids with changes the server has not seen yet. */
  pending: ReadonlySet<string>;
  queued: number;
  offline: boolean;
  /** False until the first sync finishes, so an empty list is not mistaken for "no groups". */
  synced: boolean;
};

const initial: State = {
  status: "starting",
  user: null,
  groups: [],
  pending: new Set(),
  queued: 0,
  offline: false,
  synced: false,
};

let state = initial;
let db: LocalDb | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useStore = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );

const USER_KEY = "splitwise.user";
const SYNC_EVERY = 15_000;
const BATCH = 50;
const channel =
  typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("splitwise-store");

/* ---------------------------------------------------------------- session */

let started = false;

/** Shows local data straight away, then checks the session and starts syncing. */
export async function start() {
  if (started) return;
  started = true;

  const saved = localStorage.getItem(USER_KEY);
  if (saved) await open(JSON.parse(saved) as User);
  await checkSession();

  window.addEventListener(
    "online",
    () => void (state.status === "ready" ? sync() : checkSession()),
  );
  window.addEventListener("offline", () => set({ offline: true }));
  window.addEventListener("focus", () => void sync());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void sync();
  });
  setInterval(() => {
    if (document.visibilityState === "visible") void sync();
  }, SYNC_EVERY);
  channel?.addEventListener("message", (event) => {
    if (event.data === "signed-out") window.location.reload();
    else void refresh();
  });
}

/** Asks the server who is signed in. Being offline is not the same as being signed out. */
export async function checkSession() {
  const { data, error } = await authClient.getSession().catch((error) => ({ data: null, error }));
  if (data) {
    await open(data.user as User);
    void sync();
  } else if (error) {
    set({ offline: true, status: state.user ? "ready" : "signed-out" });
  } else {
    // Keep the local data: signing back in as the same person picks up any unsent changes.
    set({ status: "signed-out", offline: false });
  }
}

async function open(user: User) {
  const { id, name, email, username } = user;
  const next = { id, name, email, username };
  localStorage.setItem(USER_KEY, JSON.stringify(next));
  if (state.user?.id !== id || !db) {
    db?.close();
    db = await openLocalDb(id);
    set({ synced: false });
    // Ask the browser not to clear unsent expenses when the phone runs low on space.
    void navigator.storage?.persist?.();
  }
  set({ user: next });
  await refresh();
  set({ status: "ready" });
}

export async function signOut() {
  const userId = state.user?.id;
  const { error } = await authClient.signOut();
  if (error) {
    toast.error("You need a connection to sign out.");
    return;
  }
  localStorage.removeItem(USER_KEY);
  db?.close();
  db = null;
  if (userId) await deleteLocalDb(userId);
  channel?.postMessage("signed-out");
  window.location.assign("/");
}

/* ------------------------------------------------------------------- data */

/** Rebuilds what is on screen from IndexedDB. */
async function refresh() {
  if (!db || !state.user) return;
  const [base, outbox] = await Promise.all([db.getAll("groups"), readOutbox(db)]);
  const user = state.user;
  const groups = new Map(base.map((group) => [group.id, group]));
  const pending = new Set<string>();

  for (const { op } of outbox) {
    try {
      const next = applyOp(groups.get(op.groupId), op, { userId: user.id, name: user.name });
      if (next) groups.set(op.groupId, next);
      else groups.delete(op.groupId);
      pending.add(op.groupId);
      if (op.type === "expense.save") pending.add(op.expense.id);
      if (op.type === "payment.save") pending.add(op.payment.id);
      if ("expenseId" in op) pending.add(op.expenseId);
    } catch (error) {
      // Someone else's change made this one impossible. The server will say so on the next sync.
      if (!(error instanceof RuleError)) throw error;
    }
  }

  const mine = [...groups.values()].filter((group) =>
    group.members.some((member) => member.userId === user.id && !member.removedAt),
  );
  set({ groups: mine, pending, queued: outbox.length });
}

/**
 * Makes a change: checks it against the rules, saves it on this device, shows it, and sends it
 * when it can. Returns false (after telling the person why) if it is not allowed.
 */
export async function change(...inputs: OpInput[]): Promise<boolean> {
  if (!db || !state.user) return false;
  const actor = { userId: state.user.id, name: state.user.name };
  const ops = inputs.map((input) => ({ ...input, id: uuid(), at: new Date().toISOString() }) as Op);
  try {
    const groups = new Map(state.groups.map((group) => [group.id, group]));
    for (const op of ops) {
      const next = applyOp(groups.get(op.groupId), op, actor);
      if (next) groups.set(op.groupId, next);
    }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error;
    toast.error(error.message);
    return false;
  }
  const tx = db.transaction("outbox", "readwrite");
  for (const op of ops) void tx.store.add(op);
  await tx.done;
  await refresh();
  channel?.postMessage("changed");
  void sync();
  return true;
}

/* ------------------------------------------------------------------- sync */

let running: Promise<void> | null = null;
let again = false;

/** Sends queued changes and fetches what is new. Safe to call at any time. */
export function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await exclusively(syncOnce);
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Only one tab talks to the server at a time. */
const exclusively = (task: () => Promise<void>): Promise<void> =>
  navigator.locks ? navigator.locks.request("splitwise-sync", task) : task();

async function syncOnce() {
  const user = state.user;
  const local = db;
  if (!local || !user || state.status !== "ready") return;

  const [base, outbox] = await Promise.all([local.getAll("groups"), readOutbox(local)]);
  const batch = outbox.slice(0, BATCH);
  const request: SyncRequest = {
    userId: user.id,
    ops: batch.map(({ op }) => op),
    known: Object.fromEntries(base.map((group) => [group.id, group.rev])),
  };

  let response: SyncResponse;
  try {
    response = await api<SyncResponse>("/sync", request);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await checkSession();
      return;
    }
    // Queue and copy are untouched, so the next attempt starts from the same place.
    if (!(error instanceof OfflineError)) console.error(error);
    set({ offline: true });
    return;
  }
  // Signed out or switched account while waiting.
  if (db !== local) return;

  // Dropping sent changes and storing their result is one transaction: a change is always either
  // queued or part of the synced copy, never both or neither.
  const keep = new Set(response.groupIds);
  const tx = local.transaction(["groups", "outbox"], "readwrite");
  for (const { key } of batch) void tx.objectStore("outbox").delete(key);
  for (const group of base) if (!keep.has(group.id)) void tx.objectStore("groups").delete(group.id);
  for (const group of response.groups) void tx.objectStore("groups").put(group);
  await tx.done;

  await refresh();
  set({ offline: false, synced: true });
  if (batch.length > 0 || response.groups.length > 0) channel?.postMessage("changed");

  for (const [index, result] of response.results.entries()) {
    if (result.ok) continue;
    const op = batch[index]?.op;
    toast.error(`${describe(op)} was not saved`, {
      description: result.error,
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  }
  if (outbox.length > batch.length) again = true;
}

function describe(op: Op | undefined): string {
  if (op?.type === "expense.save") return `"${op.expense.description}"`;
  if (op?.type === "payment.save") return "A payment";
  if (op?.type === "group.create") return `The group "${op.name}"`;
  return "A change you made";
}

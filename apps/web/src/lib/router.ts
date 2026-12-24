"use client";

import { useSyncExternalStore } from "react";

/**
 * A small client-side router. Next's own navigation asks the server for every new route, which
 * fails offline, so screens are switched with the History API instead.
 */
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** How many screens deep we are, so "back" never leaves the app from a shared link. */
let depth = 0;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    depth = Math.max(0, depth - 1);
    emit();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Path and query of the current screen, or null while rendering the static shell. */
export function useLocation(): URL | null {
  const href = useSyncExternalStore(
    subscribe,
    () => window.location.href,
    () => null,
  );
  return href === null ? null : new URL(href);
}

export function navigate(to: string, options: { replace?: boolean } = {}) {
  if (options.replace) {
    window.history.replaceState(null, "", to);
  } else {
    window.history.pushState(null, "", to);
    depth += 1;
  }
  emit();
  window.scrollTo(0, 0);
}

/** Goes back, or to `fallback` when this was the first screen opened. */
export function goBack(fallback: string) {
  if (depth > 0) window.history.back();
  else navigate(fallback, { replace: true });
}

import type { GroupType } from "@splitwise/core";

/** The request never got an answer. */
export class OfflineError extends Error {
  override name = "OfflineError";
}
/** The server answered with an error. The message is safe to show. */
export class ApiError extends Error {
  override name = "ApiError";
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new OfflineError("You are offline. Try again when you have a connection.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error ?? "Something went wrong. Try again.");
  }
  return response.json();
}

export type InvitePreview = {
  groupId: string;
  name: string;
  type: GroupType;
  members: string[];
  joined: boolean;
  guests: { id: string; name: string }[];
};

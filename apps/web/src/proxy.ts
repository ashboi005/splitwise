import { type NextRequest, NextResponse } from "next/server";

/**
 * Sends /api to the Elysia server. The browser only ever talks to this origin, which keeps the
 * sign-in cookie first-party: Safari drops cross-site cookies, installed iPhone apps included.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(new URL(pathname + search, process.env.SERVER_URL));
}

export const config = { matcher: "/api/:path*" };

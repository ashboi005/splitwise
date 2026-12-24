import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";
import type { NextConfig } from "next";

import { withPwa } from "./pwa.config";

// The Docker image resolves the env at boot through varlock/auto-load
const withVarlock = varlockNextConfigPlugin({ freezeIntoBundle: false });

const nextConfig: NextConfig = {
  reactCompiler: true,
  output: "standalone",
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        // Invite codes are part of the address, so never pass it on to other sites.
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
  // Every address is the same static page; src/lib/router.ts picks the screen. That is what lets
  // the service worker open any link offline from a single cached copy.
  rewrites: async () => ({
    beforeFiles: [],
    afterFiles: [],
    fallback: [{ source: "/:path([^.]*)", destination: "/" }],
  }),
};

export default withVarlock(withPwa(nextConfig));

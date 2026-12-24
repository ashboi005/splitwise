"use client";

import { useEffect } from "react";

export default function PwaRegistration() {
  useEffect(() => {
    // Not in development, where cached scripts would hide code changes.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((error) => console.error("Service worker registration failed:", error));
  }, []);

  return null;
}

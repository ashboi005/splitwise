/**
 * Makes the app open without a connection.
 *
 * Every address serves the same static page (see next.config.ts), so one cached copy of it plus
 * its scripts is enough to open any link offline. API responses are never cached here: groups and
 * unsent changes live in IndexedDB, managed by src/lib/store.ts.
 */
const CACHE = "splitwise-v1";
const SHELL = "/";
const EXTRAS = [
  "/manifest.webmanifest",
  "/favicon/favicon.svg",
  "/favicon/web-app-manifest-192x192.png",
];
/** On a bad connection, open from the cache rather than wait for the network to give up. */
const PATIENCE = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(EXTRAS);
      await saveShell(await fetch(SHELL, { cache: "reload" }));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Includes the redirect back from Google, which has to reach the server.
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(openPage(event));
  } else if (url.pathname.startsWith("/_next/static/") || EXTRAS.includes(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});

async function openPage(event) {
  const network = fetch(event.request);
  event.waitUntil(network.then((response) => saveShell(response.clone())).catch(() => {}));
  const cached = await caches.match(SHELL);
  if (!cached) return network;
  const slow = new Promise((resolve) => setTimeout(resolve, PATIENCE, cached));
  return Promise.race([network.then((response) => (response.ok ? response : cached)), slow]).catch(
    () => cached,
  );
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

/**
 * Stores the page only after every file it needs is stored, so the cached copy always works.
 * Then drops files from older releases.
 */
async function saveShell(response) {
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.includes("text/html")) throw new Error("Not the app page");
  const html = await response.clone().text();
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? [])];
  const cache = await caches.open(CACHE);
  await Promise.all(
    files.map(async (file) => {
      if (!(await cache.match(file))) await cache.add(file);
    }),
  );
  await cache.put(SHELL, new Response(html, { headers: { "content-type": type } }));

  const current = new Set(files.map((file) => new URL(file, self.location.origin).pathname));
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    const isOld = /\/_next\/static\/.*\.(js|css)$/.test(pathname) && !current.has(pathname);
    if (isOld) await cache.delete(request);
  }
}

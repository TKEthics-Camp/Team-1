// A small, hand-rolled service worker — no build-time precache manifest
// (Vite's hashed filenames change every build), so this caches
// opportunistically instead: network-first, falling back to whatever's
// already cached when offline, and always updating the cache from a
// successful network response. Good enough for "load once, then it works
// offline" without pulling in a bundler plugin.
// v2: v1 kept error pages and every old build's files. Activating this
// version deletes that whole cache.
const CACHE = "forest-v2";
// Enough for the app shell, a build's scripts and styles, and its icons.
// Past this the oldest entries go, so files from old builds don't pile up.
const MAX_ENTRIES = 80;
// self.registration.scope is the directory this worker was registered
// under (e.g. "/" at the domain root, or "/Team-1/" on a project subpath) —
// deriving the shell paths from it keeps this file portable across deploys.
const SCOPE = self.registration.scope;
const APP_SHELL = [SCOPE, "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"].map(
  (p) => new URL(p, SCOPE).pathname
);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  // Only same-origin GETs — anything else (Supabase API calls, POSTs) goes
  // straight to the network untouched.
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        // Only a real, complete answer is worth keeping. A 404 or a server
        // error kept here would be served offline in place of the app.
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c)));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match(SCOPE)))
  );
});

// Oldest first, since a cache lists entries in the order they were added.
// The app shell is never dropped: it is what loads offline.
async function trim(cache) {
  const keys = await cache.keys();
  const shell = new Set(APP_SHELL);
  let extra = keys.length - MAX_ENTRIES;
  for (const key of keys) {
    if (extra <= 0) break;
    if (shell.has(new URL(key.url).pathname)) continue;
    await cache.delete(key);
    extra--;
  }
}

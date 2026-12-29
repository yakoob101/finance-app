// Offline shell for My Money. Vite's built assets have hashed names, so caching them as they are fetched is safe.
// shortcut: bump CACHE_VERSION when the shell files or caching rules need to be replaced.
const CACHE_VERSION = "my-money-v2";
const MAX_CACHE_ENTRIES = 40;
const scope = self.registration.scope;
const indexUrl = new URL("index.html", scope).href;
const SHELL = [indexUrl, new URL("manifest.webmanifest", scope).href, new URL("icon-192.png", scope).href, new URL("icon-512.png", scope).href];

// Remove older runtime-cached files (for example old hashed scripts) so the cache cannot grow without limit.
async function trim(cache) {
  const keys = await cache.keys();
  let over = keys.length - MAX_CACHE_ENTRIES;
  if (over <= 0) return;
  for (const req of keys) {
    if (over <= 0) break;
    if (SHELL.includes(req.url)) continue;
    await cache.delete(req);
    over--;
  }
}
async function store(request, response) {
  const cache = await caches.open(CACHE_VERSION);
  await cache.put(request, response);
  await trim(cache);
}

self.addEventListener("install", event => {
  // Wait for the page to offer a reload, so a tab is never left mixing old and new files.
  event.waitUntil(caches.open(CACHE_VERSION).then(cache => cache.addAll(SHELL)));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE_VERSION).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Pages go to the network first so a new version arrives; offline falls back to the saved app shell.
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) await store(indexUrl, response.clone());
        return response;
      } catch { return (await caches.match(indexUrl)) || Response.error(); }
    })());
    return;
  }
  event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(async response => {
    if (response.ok && response.type === "basic") await store(request, response.clone());
    return response;
  })));
});

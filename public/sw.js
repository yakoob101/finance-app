// Offline shell for My Money. Vite's built assets have hashed names, so caching them as they are fetched is safe.
// shortcut: bump CACHE_VERSION when the shell files or caching rules need to be replaced.
const CACHE_VERSION = "my-money-v1";
const scope = self.registration.scope;
const indexUrl = new URL("index.html", scope).href;
const SHELL = [indexUrl, new URL("manifest.webmanifest", scope).href, new URL("icon-192.png", scope).href, new URL("icon-512.png", scope).href];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_VERSION).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE_VERSION).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Pages go to the network first so a new version arrives; offline falls back to the saved app shell.
    event.respondWith(fetch(request)
      .then(response => {
        if (response.ok) { const copy = response.clone(); event.waitUntil(caches.open(CACHE_VERSION).then(cache => cache.put(indexUrl, copy))); }
        return response;
      })
      .catch(async () => (await caches.match(indexUrl)) || Response.error()));
    return;
  }
  event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(response => {
    if (response.ok && response.type === "basic") { const copy = response.clone(); event.waitUntil(caches.open(CACHE_VERSION).then(cache => cache.put(request, copy))); }
    return response;
  })));
});

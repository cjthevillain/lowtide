/*
 * Lowtide service worker. It keeps the app's own files (scripts, styles, fonts, images) so pages open fast and the
 * app can be installed. It never stores market data: /api/ requests and pages always go to the network, and when
 * a page cannot load offline it shows /offline.html instead.
 */
const VERSION = "lowtide-static-v1";
const PRECACHE = ["/offline.html", "/brand/lockup-flat.svg", "/brand/favicon.svg", "/brand/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Built files carry a content hash in their name, so a stored copy is always right. */
const isHashed = (path) => path.startsWith("/assets/");
/** Images and icons from public/: served from storage, refreshed in the background. */
const isStatic = (path) => /^\/(landing|brand)\//.test(path) || /\.(?:woff2|svg|png|avif|webp|jpg|ico)$/.test(path);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Video and other ranged reads stream straight from the network (partial responses cannot be stored).
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Market data and share images: always live, never stored.
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
    return;
  }
  if (isHashed(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }
  if (isStatic(url.pathname)) {
    event.respondWith(
      caches.open(VERSION).then((cache) =>
        cache.match(req).then((hit) => {
          const fresh = fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => hit);
          return hit || fresh;
        }),
      ),
    );
  }
});

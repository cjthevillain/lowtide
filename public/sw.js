/*
 * Lowtide service worker. It keeps the app's own files (scripts, styles, fonts, images) so pages open fast and the
 * app can be installed. It never stores market data: /api/ requests and pages always go to the network, and when
 * a page cannot load offline it shows /offline.html instead.
 *
 * Watch alerts arrive as web pushes ({ title, body, url, tag }, see src/contracts/watch.ts, WatchPushPayload): the
 * worker shows them, and a click focuses an open Lowtide tab on the alert's page or opens it.
 */
const VERSION = "lowtide-static-v5";
// The offline page and what it loads: its theme script and both lockups (it follows the saved theme).
const PRECACHE = [
  "/offline.html",
  "/offline-theme.js",
  "/brand/lockup-flat.svg",
  "/brand/lockup-ink.svg",
  "/brand/favicon.svg",
  "/brand/icon-192.png",
];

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
/** Images and icons from public/, and the offline page's theme script: served from storage, refreshed in the background. */
const isStatic = (path) =>
  path === "/offline-theme.js" ||
  /^\/(landing|brand)\//.test(path) ||
  /\.(?:woff2|svg|png|avif|webp|jpg|ico)$/.test(path);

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

/** A same-site path to open from a notification ("/watch"); anything else falls back to /watch. */
const samePath = (u) => (typeof u === "string" && /^\/(?![/\\])/.test(u) ? u : "/watch");

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 80) : "Lowtide";
  const body = typeof data.body === "string" ? data.body.slice(0, 280) : "";
  const tag = typeof data.tag === "string" && data.tag ? data.tag.slice(0, 64) : undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: "/brand/icon-192.png",
      badge: "/brand/badge-96.png",
      data: { url: samePath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(samePath(event.notification.data && event.notification.data.url), self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      const ours = tabs.filter((c) => new URL(c.url).origin === self.location.origin);
      const tab = ours.find((c) => new URL(c.url).pathname === target.pathname) || ours[0];
      if (!tab) return self.clients.openWindow(target.href);
      const shown = tab.focus();
      if (new URL(tab.url).pathname === target.pathname || !("navigate" in tab)) return shown;
      return shown.then((c) => (c || tab).navigate(target.href)).catch(() => shown);
    }),
  );
});

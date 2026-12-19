const prefix = "meshdeck-" + self.registration.scope,
  version = prefix + "-2.5.0rc1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) =>
        c
          .addAll([
            "./",
            "./index.html",
            "./app.js",
            "./style.css",
            "./leaflet.css",
            "./mqtt.js",
            "./head.woff2",
            "./mono.woff2",
            "./mark.svg",
            "./icon192.png",
            "./icon512.png",
            "./ridge.svg",
            "./app.webmanifest",
            "./arduino-guide.html",
          ])
          .then(() => self.skipWaiting()),
      ),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(prefix) && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  if (e.request.method === "GET")
    e.respondWith(
      caches
        .open(version)
        .then(
          async (c) =>
            (await c.match(e.request, { ignoreSearch: true })) ||
            fetch(e.request),
        ),
    );
});

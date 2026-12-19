import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
let hooks = {},
  cached = new Map(),
  old = [];
let store = {
  addAll: async (paths) =>
    paths.forEach((path) =>
      cached.set(
        path,
        readFileSync("dist/" + (path === "./" ? "index.html" : path)),
      ),
    ),
  match: async (key) => cached.get(String(key)),
};
let self = {
  registration: { scope: "https://example.org/meshdeck/" },
  addEventListener: (k, f) => (hooks[k] = f),
  skipWaiting() {},
  clients: { claim() {} },
};
let caches = {
  open: async () => store,
  keys: async () => [
    "meshdeck-" + self.registration.scope + "-1.0.0rc1",
    "other",
  ],
  delete: (k) => old.push(k),
};
runInNewContext(readFileSync("dist/sw.js", "utf8"), {
  self,
  caches,
  fetch: () => {
    throw Error("offline");
  },
});
let job;
for (let k of ["install", "activate"]) {
  hooks[k]({ waitUntil: (p) => (job = p) });
  await job;
}
assert.equal(old.length, 1);
assert.equal(cached.size, 14);
for (let url of cached.keys()) {
  hooks.fetch({
    request: Object.assign(new String(url), { method: "GET" }),
    respondWith: (p) => (job = p),
  });
  await job;
}
console.log(
  "PASS service worker simulation, version cleanup and offline assets",
);

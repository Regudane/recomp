/*
  Keeps Recomp working with no signal at the gym: the app's own files and every exercise picture are kept on
  the phone when the app is first opened. Anything from Microsoft (sign-in, OneDrive) always goes to the network
  and is never stored here. Change VERSION with every release so phones pick up the new files.
*/
const VERSION = "recomp-0.1.0";
const SHELL = ["./", "index.html", "manifest.webmanifest", "config.js", "css/app.css", "js/util.js", "js/plan.js", "js/engine.js", "js/store.js", "js/auth.js", "js/graph.js", "js/sync.js", "js/app.js", "js/ui-train.js", "js/ui-body.js", "js/ui-progress.js", "js/ui-plan.js", "js/boot.js", "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-500-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-700-normal.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];
const MEDIA = ["media/back-extension-peak.webp", "media/back-extension-start.webp", "media/band-pull-apart-peak.webp", "media/band-pull-apart-start.webp", "media/cable-crunch-peak.webp", "media/cable-crunch-start.webp", "media/cable-curl-peak.webp", "media/cable-curl-start.webp", "media/cable-external-rotation-peak.webp", "media/cable-external-rotation-start.webp", "media/cable-fly-peak.webp", "media/cable-fly-start.webp", "media/cable-lateral-raise-peak.webp", "media/cable-lateral-raise-start.webp", "media/cable-overhead-tricep-extension-peak.webp", "media/cable-overhead-tricep-extension-start.webp", "media/captains-chair-knee-raise-peak.webp", "media/captains-chair-knee-raise-start.webp", "media/chest-press-machine-peak.webp", "media/chest-press-machine-start.webp", "media/chest-supported-machine-row-peak.webp", "media/chest-supported-machine-row-start.webp", "media/deadlift-peak.webp", "media/deadlift-start.webp", "media/hack-squat-peak.webp", "media/hack-squat-start.webp", "media/incline-db-press-peak.webp", "media/incline-db-press-start.webp", "media/lat-pulldown-peak.webp", "media/lat-pulldown-start.webp", "media/leg-extension-peak.webp", "media/leg-extension-start.webp", "media/leg-press-peak.webp", "media/leg-press-start.webp", "media/machine-preacher-curl-peak.webp", "media/machine-preacher-curl-start.webp", "media/machine-reverse-fly-peak.webp", "media/machine-reverse-fly-start.webp", "media/machine-shoulder-press-peak.webp", "media/machine-shoulder-press-start.webp", "media/preacher-curl-peak.webp", "media/preacher-curl-start.webp", "media/push-up-peak.webp", "media/push-up-start.webp", "media/reverse-crunches-peak.webp", "media/reverse-crunches-start.webp", "media/romanian-deadlift-peak.webp", "media/romanian-deadlift-start.webp", "media/seated-cable-row-peak.webp", "media/seated-cable-row-start.webp", "media/seated-leg-curl-peak.webp", "media/seated-leg-curl-start.webp", "media/single-arm-db-row-peak.webp", "media/single-arm-db-row-start.webp", "media/single-leg-calf-raise-peak.webp", "media/single-leg-calf-raise-start.webp", "media/sit-ups-peak.webp", "media/sit-ups-start.webp", "media/standing-calf-raise-peak.webp", "media/standing-calf-raise-start.webp", "media/tricep-pushdown-peak.webp", "media/tricep-pushdown-start.webp"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.concat(MEDIA).map((u) => new Request(u, { cache: "reload" })))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Microsoft sign-in, Graph and OneDrive: straight to the network
  if (req.mode === "navigate") {
    // Pages (including the return from Microsoft's sign-in) get the app's index.html.
    e.respondWith(caches.match("index.html").then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});

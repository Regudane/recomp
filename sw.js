/*
  Keeps Recomp working with no signal at the gym: the app's own files and every exercise picture are kept on
  the phone when the app is first opened. Anything from Microsoft (sign-in, OneDrive) always goes to the network
  and is never stored here. Change VERSION with every release so phones pick up the new files: a phone
  downloads the new version in the background and switches to it by itself.
  It also shows the rest-over notification when one arrives (see js/push.js).
*/
const VERSION = "recomp-0.4.1";
const SHELL = ["./", "index.html", "manifest.webmanifest", "config.js", "css/app.css", "css/themes.css", "js/look.js", "js/viewport.js", "js/util.js", "js/plan.js", "js/engine.js", "js/store.js", "js/auth.js", "js/graph.js", "js/sync.js", "js/push.js", "js/app.js", "js/ui-train.js", "js/ui-today.js", "js/ui-finish.js", "js/ui-body.js", "js/ui-progress.js", "js/ui-plan.js", "js/ui-settings.js", "js/boot.js", "fonts/anton-latin-400-normal.woff2", "fonts/baloo-2-latin-700-normal.woff2", "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-500-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-700-normal.woff2", "fonts/big-shoulders-display-latin-800-normal.woff2", "fonts/caprasimo-latin-400-normal.woff2", "fonts/caveat-brush-latin-400-normal.woff2", "fonts/fira-sans-latin-400-normal.woff2", "fonts/fira-sans-latin-600-normal.woff2", "fonts/fira-sans-latin-700-normal.woff2", "fonts/jost-latin-400-normal.woff2", "fonts/jost-latin-600-normal.woff2", "fonts/jost-latin-700-normal.woff2", "fonts/squada-one-latin-400-normal.woff2", "icons/app-180.png", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];
const MEDIA = ["media/arnold-press-peak.webp", "media/arnold-press-start.webp", "media/back-extension-peak.webp", "media/back-extension-start.webp", "media/ball-leg-curl-peak.webp", "media/ball-leg-curl-start.webp", "media/band-pull-apart-peak.webp", "media/band-pull-apart-start.webp", "media/barbell-wrist-curl-peak.webp", "media/barbell-wrist-curl-start.webp", "media/bulgarian-split-squat-peak.webp", "media/bulgarian-split-squat-start.webp", "media/cable-crunch-peak.webp", "media/cable-crunch-start.webp", "media/cable-curl-peak.webp", "media/cable-curl-start.webp", "media/cable-external-rotation-peak.webp", "media/cable-external-rotation-start.webp", "media/cable-fly-peak.webp", "media/cable-fly-start.webp", "media/cable-lateral-raise-peak.webp", "media/cable-lateral-raise-start.webp", "media/cable-overhead-tricep-extension-peak.webp", "media/cable-overhead-tricep-extension-start.webp", "media/cable-wrist-curl-peak.webp", "media/cable-wrist-curl-start.webp", "media/captains-chair-knee-raise-peak.webp", "media/captains-chair-knee-raise-start.webp", "media/chest-press-machine-peak.webp", "media/chest-press-machine-start.webp", "media/chest-supported-db-row-peak.webp", "media/chest-supported-db-row-start.webp", "media/chest-supported-machine-row-peak.webp", "media/chest-supported-machine-row-start.webp", "media/crunches-peak.webp", "media/crunches-start.webp", "media/db-bench-press-peak.webp", "media/db-bench-press-start.webp", "media/db-goblet-squat-peak.webp", "media/db-goblet-squat-start.webp", "media/db-skull-crusher-peak.webp", "media/db-skull-crusher-start.webp", "media/dead-bug-peak.webp", "media/dead-bug-start.webp", "media/deadlift-peak.webp", "media/deadlift-start.webp", "media/dumbbell-floor-press-peak.webp", "media/dumbbell-floor-press-start.webp", "media/dumbbell-hip-thrust-peak.webp", "media/dumbbell-hip-thrust-start.webp", "media/dumbbell-reverse-fly-peak.webp", "media/dumbbell-reverse-fly-start.webp", "media/dumbbell-romanian-deadlift-peak.webp", "media/dumbbell-romanian-deadlift-start.webp", "media/dumbbell-split-squat-peak.webp", "media/dumbbell-split-squat-start.webp", "media/dumbbell-wrist-curl-peak.webp", "media/dumbbell-wrist-curl-start.webp", "media/hack-squat-peak.webp", "media/hack-squat-start.webp", "media/hammer-curl-peak.webp", "media/hammer-curl-start.webp", "media/incline-db-curl-peak.webp", "media/incline-db-curl-start.webp", "media/incline-db-press-peak.webp", "media/incline-db-press-start.webp", "media/lat-pulldown-peak.webp", "media/lat-pulldown-start.webp", "media/leg-curl-peak.webp", "media/leg-curl-start.webp", "media/leg-extension-peak.webp", "media/leg-extension-start.webp", "media/leg-press-peak.webp", "media/leg-press-start.webp", "media/machine-preacher-curl-peak.webp", "media/machine-preacher-curl-start.webp", "media/machine-reverse-fly-peak.webp", "media/machine-reverse-fly-start.webp", "media/machine-shoulder-press-peak.webp", "media/machine-shoulder-press-start.webp", "media/preacher-curl-peak.webp", "media/preacher-curl-start.webp", "media/push-up-peak.webp", "media/push-up-start.webp", "media/reverse-crunches-peak.webp", "media/reverse-crunches-start.webp", "media/romanian-deadlift-peak.webp", "media/romanian-deadlift-start.webp", "media/seated-cable-row-peak.webp", "media/seated-cable-row-start.webp", "media/seated-db-shoulder-press-peak.webp", "media/seated-dumbbell-curl-peak.webp", "media/seated-dumbbell-curl-start.webp", "media/seated-dumbbell-lateral-raise-peak.webp", "media/seated-dumbbell-lateral-raise-start.webp", "media/seated-dumbbell-tricep-extension-peak.webp", "media/seated-dumbbell-tricep-extension-start.webp", "media/seated-leg-curl-peak.webp", "media/seated-leg-curl-start.webp", "media/single-arm-db-row-peak.webp", "media/single-arm-db-row-start.webp", "media/single-leg-calf-raise-peak.webp", "media/single-leg-calf-raise-start.webp", "media/single-leg-glute-bridge-peak.webp", "media/single-leg-glute-bridge-start.webp", "media/sit-ups-peak.webp", "media/sit-ups-start.webp", "media/standing-calf-raise-peak.webp", "media/standing-calf-raise-start.webp", "media/tricep-pushdown-peak.webp", "media/tricep-pushdown-start.webp", "media/v-bar-lat-pulldown-peak.webp", "media/v-bar-lat-pulldown-start.webp"];

self.addEventListener("install", (e) => {
  // Once every file is stored, take over straight away. The open page decides when to reload onto the new
  // version (js/boot.js): at once if nothing is going on, after the session if one is under way.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.concat(MEDIA).map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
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

/*
  A rest-over alert has arrived. Newer iPhones show it by themselves (the message says what to show); this is
  for phones and browsers that hand the message to the app instead. A notification is always shown: phones stop
  delivering to an app that receives pushes and shows nothing.
*/
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {}
  const n = (d && d.notification) || d || {};
  e.waitUntil(self.registration.showNotification(n.title || "Recomp", {
    body: n.body || "Rest over", tag: n.tag || "rest", icon: "icons/icon-192.png", badge: "icons/icon-192.png", lang: "en-AU", data: { url: n.navigate || self.registration.scope },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("focus" in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});

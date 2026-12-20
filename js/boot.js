/* Starts the app: loads the log, finishes a sign-in that has just come back from Microsoft, draws the first screen. */
(async function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, A = window.RCAuth, App = window.RCApp, T = window.RCTrain, Sync = window.RCSync;
  S.load();
  App.tab = "train"; // the app always opens on Train: that's what it's for at the gym

  let note = null;
  try {
    const r = await A.finish();
    if (r && r.error) note = r.error;
    else if (r && r.ok) note = "Signed in. Your log now saves to OneDrive.";
  } catch (e) { note = (e && e.message) || "The sign-in didn't finish. Try again from the Plan tab."; }

  App.render();
  setInterval(() => { if (window.RC_PLAN) T.tick(); }, 250);
  if (window.RC_PLAN && T.active()) T.Wake.on();
  if (note) App.toast(note, 4500);

  const calm = () => { const a = document.activeElement; return !App.sheetOpen() && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  S.sub((st, opts) => { if (opts.merged && calm()) App.render(); });
  Sync.onChange((what) => { if ((what === "plan" || !window.RC_PLAN || App.tab === "plan") && calm()) App.render(); });

  if (A.signedIn()) Sync.run();
  if (window.RCPush) window.RCPush.verify();
  else if (A.configured() && A.user() && A.maySilent() && !T.active() && navigator.onLine) A.silent().catch(() => {});

  let day = U.today();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (U.today() !== day) { day = U.today(); if (calm()) App.render(); }
    if (A.signedIn()) Sync.soon(1200);
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    try {
      /*
        New versions apply themselves. The service worker downloads a new version in the background and takes
        over as soon as it has every file. This page then reloads onto it, unless a session is under way or
        something is being typed: then it waits, and reloads when the app is next brought to the front, opened
        again, or told to from the Plan tab.
      */
      const had = !!navigator.serviceWorker.controller; // false on the very first visit: nothing to switch from
      const reg = await navigator.serviceWorker.register("sw.js");
      let reloaded = false;
      const swap = () => { if (reloaded) return; reloaded = true; location.reload(); };
      const free = () => !T.active() && calm();
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!had) return;
        if (free()) return swap();
        App.updateReady = true; App.applyUpdate = swap;
        if (App.tab === "plan" && calm()) App.render();
      });
      // A worker from before 0.2.1 waits to be told. Tell it.
      const nudge = (w) => { if (w && navigator.serviceWorker.controller) w.postMessage("skip"); };
      nudge(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (w) w.addEventListener("statechange", () => { if (w.state === "installed") nudge(w); });
      });
      // Coming back to the app: load a version that was held back, and look for a newer one (hourly at most).
      let looked = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible") return;
        if (App.updateReady && free()) return swap();
        if (Date.now() - looked > 3600000) { looked = Date.now(); reg.update().catch(() => {}); }
      });
    } catch (e) {}
  }
})();

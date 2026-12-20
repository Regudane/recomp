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
      const reg = await navigator.serviceWorker.register("sw.js");
      const ready = (w) => { if (!w) return; App.updateReady = true; App.applyUpdate = () => w.postMessage("skip"); if (!T.active()) App.toast("A new version is ready. Update it from the Plan tab.", 5000); if (App.tab === "plan" && calm()) App.render(); };
      if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (w) w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) ready(w); });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloaded || !App.updateReady) return; reloaded = true; location.reload(); });
    } catch (e) {}
  }
})();

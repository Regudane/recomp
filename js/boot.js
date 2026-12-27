/* Starts the app: loads the log, finishes a sign-in that has just come back from Microsoft, draws the first screen. */
(async function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, A = window.RCAuth, App = window.RCApp, T = window.RCTrain, Sync = window.RCSync;
  S.load();
  window.RCSettings.restoreLook(); window.RCSettings.newPhone();
  App.tab = "train"; // the app always opens on Train: that's what it's for at the gym

  const calm = () => { const a = document.activeElement; return !App.sheetOpen() && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  // Everything he needs in the gym starts now. Finishing a sign-in can be slow on a weak signal, so it comes after.
  App.render();
  setInterval(() => { if (window.RC_PLAN) T.tick(); }, 250);
  if (window.RC_PLAN && T.active()) T.Wake.on();

  let note = null;
  try {
    const r = await A.finish();
    if (r && r.error) note = r.error;
    else if (r && r.ok && !r.quiet) note = "Signed in. Your log now saves to OneDrive.";
  } catch (e) { note = (e && e.message) || "The sign-in didn't finish. Try again in Settings."; }

  if (note && calm()) App.render();
  if (S.wasDamaged()) App.toast("The log on this phone couldn't be read. The damaged copy is kept. " + (A.signedIn() ? "Looking in OneDrive for your log." : "Sign in, in Settings, to look for your log in OneDrive."), 9000);
  else if (note) App.toast(note, 4500);

  // Newer entries or a new plan came in: draw them, or as soon as nothing is open or being typed.
  let late = false;
  const draw = () => { if (calm()) { late = false; App.render(); } else late = true; };
  S.sub((st, opts) => { if (opts.merged) draw(); });
  Sync.onChange((what) => { if (what === "plan") draw(); else if ((!window.RC_PLAN || App.tab === "plan") && calm()) App.render(); });

  /* Back up, and if Microsoft's day-long pass has run out, ask for a new one quietly. Never during a session, with
     something open or being typed, or after he has signed out himself (then there is no user). */
  const mayAsk = () => A.configured() && !A.signedIn() && !!A.user() && A.maySilent() && !T.active() && calm() && navigator.onLine && document.visibilityState === "visible";
  let asking = false;
  async function backUp() {
    if (A.signedIn()) await Sync.run(); // this is what finds out that the pass is dead
    if (asking || !mayAsk()) return;
    asking = true;
    try { await A.silent(mayAsk); } catch (e) {} finally { asking = false; }
  }
  /* What's new, once after an update: after the backup, because a quiet sign-in waits while anything is open. */
  const news = () => { if (!S.wasDamaged()) window.RCSettings.newsOnce(); };
  backUp().then(news, news);
  if (window.RCPush) window.RCPush.verify();


  /* A new day: draw the screen again, so that a weight, tick or waist typed now goes under today. Leaving the box first
     saves what was typed last night under last night's date. A sheet that belongs to the old day closes. */
  let day = U.today();
  function newDay() {
    if (U.today() === day) return;
    const a = document.activeElement;
    if (a && a.matches && a.matches("[data-date]")) a.blur();
    if (App.sheetOpen() && document.querySelector("#sheet [data-date]")) App.closeSheet();
    if (!calm()) return; // still typing a set or a note: try again shortly
    day = U.today();
    App.render();
  }
  setInterval(() => { if (document.visibilityState === "visible") { newDay(); if (late) draw(); } }, 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    newDay();
    setTimeout(() => backUp().then(news, news), 1200);
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    try {
      /*
        New versions apply themselves. The service worker downloads a new version in the background and takes
        over as soon as it has every file. This page then reloads onto it, unless a session is under way or
        something is being typed: then it waits, and reloads when the app is next brought to the front, opened
        again, or told to in Settings.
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

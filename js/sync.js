/*
  Keeps OneDrive in step with the phone: Apps/Recomp/data/log.json (the log Claude reads at check-ins),
  plus photos/ and clips/. The phone always works without it; this only runs when signed in and online.
*/
(function () {
  "use strict";
  const S = window.RCStore, A = window.RCAuth, Gr = window.RCGraph;
  const root = () => (window.RC_CONFIG && window.RC_CONFIG.folder) || "Apps/Recomp";
  const LOG = () => root() + "/data/log.json";
  let busy = false, again = false, timer = null;
  const listeners = [];
  const tell = (what) => listeners.forEach((f) => { try { f(what); } catch (e) {} });

  function status() {
    const m = S.get().meta;
    if (!A.configured()) return { kind: "off", text: "Backup isn't set up in this copy of the app." };
    if (!A.signedIn()) return { kind: "signin", text: m.syncError === "expired" ? "Microsoft wants you to sign in again." : "Not signed in. Your log is on this phone only." };
    if (busy) return { kind: "busy", text: "Saving to OneDrive." };
    if (m.syncError) return { kind: "error", text: m.syncError };
    if (m.dirty) return { kind: "pending", text: "Changes waiting to go to OneDrive." };
    return { kind: "ok", text: m.lastSync ? "Saved to OneDrive " + ago(m.lastSync) + "." : "Signed in." };
  }
  function ago(ms) {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 90) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    return Math.round(s / 86400) + " days ago";
  }

  async function media() {
    const st = S.get();
    const jobs = [];
    Object.values(st.photos).forEach((p) => { if (p && !p.del && p.path && !p.up) jobs.push({ coll: "photos", id: p.id, path: p.path }); });
    Object.keys(st.clips).forEach((k) => { const c = st.clips[k]; if (c && !c.del && c.path && !c.up) jobs.push({ coll: "clips", id: k, path: c.path }); });
    for (const j of jobs) {
      const blob = await S.getFile(j.path);
      if (!blob) continue; // made on another device: nothing to send from here
      await Gr.putBlob(root() + "/" + j.path, blob);
      S.change((s) => { const r = s[j.coll][j.id]; if (r && r.path === j.path) { r.up = true; r.u = S.now(); } });
    }
  }
  /* A photo or clip this phone doesn't hold yet (recorded on another device): fetch it from OneDrive once. */
  async function fetchFile(path) {
    const have = await S.getFile(path);
    if (have) return have;
    if (!A.signedIn()) return null;
    try {
      const b = await Gr.getBlob(root() + "/" + path);
      if (b) await S.putFile(path, b);
      return b;
    } catch (e) { return null; }
  }

  /* The plan Claude keeps in OneDrive. Checked when the phone has none, and a few times a day after that. */
  async function pullPlan(force) {
    let last = 0;
    try { last = Number(localStorage.getItem("rc.plan-checked") || 0); } catch (e) {}
    if (!force && window.RC_PLAN && Date.now() - last < 4 * 3600000) return false;
    const r = await Gr.readJson(root() + "/data/plan.json");
    try { localStorage.setItem("rc.plan-checked", String(Date.now())); } catch (e) {}
    if (r && r.data && window.RCPlan.valid(r.data)) return window.RCPlan.set(r.data);
    return false;
  }

  async function run(opts) {
    if (busy) { again = true; return; }
    if (!A.configured() || !A.signedIn()) { tell(); return; }
    busy = true; again = false; tell();
    let err = null;
    try {
      if (await pullPlan(!window.RC_PLAN || (opts && opts.plan))) tell("plan");
      // The lock-screen alert's settings live beside the plan. Never let them hold up the log.
      try { if (window.RCPush) await window.RCPush.pullConfig(!!(opts && opts.plan)); } catch (e) {}
      for (let attempt = 0; attempt < 2; attempt++) {
        const edits = S.get().meta.edits || 0;
        const remote = await Gr.readJson(LOG());
        let push = S.get().meta.dirty || !remote;
        if (remote && remote.data) push = S.mergeIn(remote.data).news || push;
        if (push) {
          try { await Gr.putJson(LOG(), S.exportLog(), remote ? { ifMatch: remote.eTag } : { create: true }); }
          catch (e) { if ((e.code === "changed" || e.code === "exists") && attempt === 0) continue; throw e; }
        }
        await media();
        // If anything changed while this was saving (an upload got marked, or a set got ticked), go round once more.
        const clean = (S.get().meta.edits || 0) === edits;
        if (!clean && attempt === 0) continue;
        S.change((s) => { if (clean) s.meta.dirty = false; s.meta.lastSync = Date.now(); s.meta.syncError = null; }, { local: true, quiet: true });
        break;
      }
    } catch (e) {
      err = e && e.code === "signin" ? "expired" : e && e.code === "offline" ? null : (e && e.message) || "OneDrive didn't answer.";
      S.change((s) => { s.meta.syncError = err; }, { local: true, quiet: true });
    } finally {
      busy = false; tell();
      if (again) soon(1500);
    }
  }
  function soon(ms) { clearTimeout(timer); timer = setTimeout(run, ms == null ? 4000 : ms); }

  S.onDirty(() => { if (A.signedIn()) soon(); });
  window.addEventListener("online", () => soon(500));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && S.get() && S.get().meta.dirty) run(); });

  window.RCSync = { run, soon, status, fetchFile, pullPlan, onChange: (f) => listeners.push(f), root };
})();

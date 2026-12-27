/*
  Keeps OneDrive in step with the phone: Apps/Recomp/data/log.json (the log Claude reads at check-ins),
  plus photos/ and clips/. The phone always works without it; this only runs when signed in and online.
*/
(function () {
  "use strict";
  const S = window.RCStore, A = window.RCAuth, Gr = window.RCGraph;
  const root = () => (window.RC_CONFIG && window.RC_CONFIG.folder) || "Apps/Recomp";
  const LOG = () => root() + "/data/log.json";
  let busy = false, again = false, timer = null, waits = 0;
  let cut = false, later = 0; // how the last try ended: no signal, or Microsoft asked for a wait (ms)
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

  /* A time as he would say it: "11:06 am" today, "Friday 11:06 am" this week, "25 Dec" before that. */
  function when(ms) {
    const U = window.RCU, d = new Date(ms), h = d.getHours(), day = U.ymd(d), gap = U.daysBetween(day, U.today());
    const at = (h % 12 || 12) + ":" + U.pad(d.getMinutes()) + (h < 12 ? " am" : " pm");
    return gap <= 0 ? at : gap < 7 ? U.dayName(day) + " " + at : U.short(day);
  }
  /*
    Where his log is, in one line, for Today and the session summary: { kind, text }, or null when this copy has no backup.
    kind "ok" and "busy" need nothing from him. "wait" sorts itself out: no signal, or the day-long pass is about to be
    renewed by itself. "stopped" needs him: Microsoft wants a sign-in, or OneDrive turned the log down. "new" has never
    been signed in.
  */
  const STAY = "On this phone. Backs up when there is signal";
  function line() {
    const m = S.get().meta, s = status(), u = A.user();
    if (S.isFull()) return { kind: "full", text: "Not saved on this phone" };
    if (s.kind === "off") return null;
    if (s.kind === "signin") return !u ? { kind: "new", text: "On this phone only" } : A.maySilent() ? { kind: "wait", text: STAY } : { kind: "stopped", text: "Your log is not backing up" };
    if (s.kind === "error") return later ? { kind: "wait", text: "On this phone. OneDrive had a problem, so it tries again soon" } : { kind: "stopped", text: "Your log is not backing up" };
    if (s.kind === "busy") return { kind: "busy", text: "Saving to OneDrive" };
    if (s.kind === "pending") return cut || navigator.onLine === false ? { kind: "wait", text: STAY } : { kind: "busy", text: "Saving to OneDrive" };
    return m.lastSync ? { kind: "ok", text: "Saved to OneDrive, " + when(m.lastSync) } : cut ? { kind: "wait", text: STAY } : { kind: "ok", text: "Signed in to OneDrive" };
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

  /* The plan Claude keeps in OneDrive. Checked when the phone has none, and a few times a day after that. Never while
     a session is open: a changed plan would move the lifts and targets under him. It comes in after he finishes. */
  const training = () => { const s = S.get(), z = s.sessions[s.ui.active]; return !!window.RC_PLAN && !!z && !z.del && !z.end; };
  const planBad = (bad) => { if (!!S.get().meta.planBad !== bad) S.change((s) => { s.meta.planBad = bad; }, { local: true, quiet: true }); };
  let owed = false; // he asked for the plan during a session
  async function pullPlan(force) {
    if (training()) { owed = owed || !!force; return false; }
    force = force || owed;
    let last = 0;
    try { last = Number(localStorage.getItem("rc.plan-checked") || 0); } catch (e) {}
    if (!force && window.RC_PLAN && Date.now() - last < 4 * 3600000) return false;
    const r = await Gr.readJson(root() + "/data/plan.json");
    if (training()) { owed = true; return false; } // he started one while the plan was on its way
    owed = false;
    try { localStorage.setItem("rc.plan-checked", String(Date.now())); } catch (e) {}
    if (!r) return false;
    if (!window.RCPlan.valid(r.data)) throw { code: "corrupt", message: "That isn't a Recomp plan file." };
    planBad(false);
    return window.RCPlan.set(r.data);
  }

  /* The log in OneDrive can't be read (cut short, or a slip in it). Keep that copy under another name, then let the
     phone's good one take its place. If the phone has nothing of its own, leave the file alone for Claude to mend. */
  async function readLog() {
    let r;
    try {
      r = await Gr.readJson(LOG());
      if (!r || S.isLog(r.data)) return r;
    } catch (e) { if (!e || e.code !== "corrupt") throw e; r = e; }
    const s = S.get();
    if (!S.COLLS.some((k) => Object.keys(s[k]).length)) throw { code: "corrupt", message: "The log in OneDrive can't be read. It has been left as it is. Tell Claude." };
    const d = new Date(), stamp = window.RCU.ymd(d) + "-" + [d.getHours(), d.getMinutes(), d.getSeconds()].map(window.RCU.pad).join("");
    await Gr.putText(root() + "/data/log-damaged-" + stamp + ".json", r.text || "", {}); // if this fails, nothing is replaced
    S.change((x) => { x.meta.mended = Date.now(); }, { local: true, quiet: true });
    return { data: null, eTag: r.eTag };
  }

  async function run(opts) {
    if (busy) { again = true; return; }
    if (!A.configured() || !A.signedIn()) { tell(); return; }
    busy = true; again = false; tell();
    let err = null;
    later = 0;
    try {
      // A plan file that can't be read must never hold up the log: he keeps the plan he has, and the Plan tab says so.
      try { if (await pullPlan(!window.RC_PLAN || (opts && opts.plan))) tell("plan"); }
      catch (e) { if (e && e.code === "corrupt") planBad(true); else if (e && /^(signin|offline|busy)$/.test(e.code)) throw e; else console.error(e); }
      // The lock-screen alert's settings live beside the plan. Never let them hold up the log.
      try { if (window.RCPush) await window.RCPush.pullConfig(!!(opts && opts.plan)); } catch (e) {}
      for (let attempt = 0; attempt < 2; attempt++) {
        const edits = S.get().meta.edits || 0;
        const remote = await readLog();
        let push = S.get().meta.dirty || !remote || !remote.data;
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
        waits = 0; cut = false;
        break;
      }
    } catch (e) {
      err = e && e.code === "signin" ? "expired" : e && e.code === "offline" ? null : (e && e.message) || "OneDrive didn't answer.";
      cut = !!e && e.code === "offline";
      if (e && (e.code === "busy" || e.status === 429 || e.status >= 500)) later = Math.min(60000 * Math.pow(2, waits++), 15 * 60000); // 1 minute, then 2, 4 and so on
      S.change((s) => { s.meta.syncError = err; }, { local: true, quiet: true });
    } finally {
      busy = false; tell();
      if (again) soon(1500);
      else if (later) soon(later);
    }
  }
  function soon(ms) { clearTimeout(timer); timer = setTimeout(run, ms == null ? 4000 : ms); }

  S.onDirty(() => { if (A.signedIn()) soon(); tell(); });
  window.addEventListener("offline", () => tell());
  window.addEventListener("online", () => soon(500));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && S.get() && S.get().meta.dirty) run(); });

  window.RCSync = { run, soon, status, line, when, fetchFile, pullPlan, onChange: (f) => listeners.push(f), root };
})();

/*
  Everything the app knows, kept on the phone.
  - The log (sessions, weigh-ins, tape, daily ticks, DEXA, photo and clip records) is one object saved to the
    phone's storage on every change, so a set you tick survives the app being closed a second later.
  - Photos and clips themselves are files, kept in the phone's database (IndexedDB).
  - Every record carries "u", the time it last changed. When the phone and OneDrive both have a record, the
    newer one wins. A deleted record stays as { del: true } so the deletion travels too.
*/
(function () {
  "use strict";
  const KEY = "rc.state.v1";
  const COLLS = ["sessions", "weights", "measures", "ticks", "dexa", "photos", "clips"];
  const subs = [], dirtyHooks = [];
  let state = null;

  const blank = () => ({
    v: 1,
    settings: { sound: true, extraSets: true, creatineStart: null, inc: {}, u: 0 },
    sessions: {}, weights: {}, measures: {}, ticks: {}, dexa: {}, photos: {}, clips: {},
    meta: { dirty: false, edits: 0, lastSync: 0, syncError: null },
    ui: {},
  });
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
    const b = blank();
    state = Object.assign(b, s || {});
    state.settings = Object.assign(blank().settings, state.settings || {});
    state.meta = Object.assign(blank().meta, state.meta || {});
    state.ui = state.ui || {};
    COLLS.forEach((k) => { if (!state[k] || typeof state[k] !== "object") state[k] = {}; });
    return state;
  }
  let full = false;
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); full = false; }
    catch (e) { full = true; }
  }
  /* Change the log. opts.local: a change that only matters on this phone (which screen is open, sync notes). */
  function change(fn, opts) {
    fn(state);
    const real = !(opts && opts.local);
    if (real) { state.meta.dirty = true; state.meta.edits = (state.meta.edits || 0) + 1; }
    persist();
    if (real) dirtyHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); // the log changed: backup wants to know, even when no screen needs redrawing
    if (!(opts && opts.quiet)) subs.forEach((f) => { try { f(state, opts || {}); } catch (e) { console.error(e); } });
  }
  const get = () => state;
  const sub = (f) => subs.push(f);
  const onDirty = (f) => dirtyHooks.push(f);
  const now = () => Date.now();

  /* ---- merging with the copy in OneDrive ---- */
  function mergeColl(a, b) {
    const out = {};
    let news = false, took = false;
    const keys = new Set(Object.keys(a || {}).concat(Object.keys(b || {})));
    keys.forEach((k) => {
      const x = a && a[k], y = b && b[k];
      if (!x) { out[k] = y; took = true; }
      else if (!y) { out[k] = x; news = true; }
      else if ((y.u || 0) > (x.u || 0)) { out[k] = y; took = true; }
      else { out[k] = x; if ((x.u || 0) > (y.u || 0)) news = true; }
    });
    return { out, news, took };
  }
  /* Folds a log read from OneDrive into the phone's. Returns { news: the phone has things OneDrive lacks, took: OneDrive had newer things }. */
  function mergeIn(remote) {
    let news = false, took = false;
    const next = {};
    COLLS.forEach((k) => {
      const m = mergeColl(state[k], remote && remote[k] && typeof remote[k] === "object" ? remote[k] : {});
      next[k] = m.out; news = news || m.news; took = took || m.took;
    });
    const rs = remote && remote.settings;
    let settings = state.settings;
    if (rs && (rs.u || 0) > (settings.u || 0)) { settings = Object.assign(blank().settings, rs); took = true; }
    else if ((settings.u || 0) > ((rs && rs.u) || 0)) news = true;
    if (took) change((s) => { COLLS.forEach((k) => (s[k] = next[k])); s.settings = settings; }, { local: true, merged: true });
    return { news, took };
  }
  function exportLog() {
    const out = {
      app: "Recomp",
      about: "Gym and body log, written by the Recomp phone app. sessions[].items[].sets: w = kg, r = reps, rir = reps in reserve, t = when (ms). weights/measures/ticks are keyed by date. u = last changed (ms). del = deleted.",
      v: 1, savedAt: new Date().toISOString(), plan: (window.RC_PLAN || {}).version || null, appVersion: (window.RC_CONFIG || {}).version || null,
      settings: state.settings,
    };
    COLLS.forEach((k) => (out[k] = state[k]));
    return out;
  }
  function importLog(obj) {
    if (!obj || typeof obj !== "object" || !obj.sessions) throw new Error("That file isn't a Recomp log.");
    return mergeIn(obj);
  }

  /* ---- files (photos and clips) ---- */
  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const r = indexedDB.open("recomp-files", 1);
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("f")) r.result.createObjectStore("f"); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  function tx(mode, fn) {
    return db().then((d) => new Promise((res, rej) => {
      const t = d.transaction("f", mode), rq = fn(t.objectStore("f"));
      t.oncomplete = () => res(rq ? rq.result : undefined);
      t.onerror = t.onabort = () => rej(t.error);
    }));
  }
  const putFile = (path, blob) => tx("readwrite", (s) => s.put(blob, path));
  const getFile = (path) => tx("readonly", (s) => s.get(path)).catch(() => null);
  const delFile = (path) => tx("readwrite", (s) => s.delete(path)).catch(() => null);
  const urls = {};
  /* A file as an address an <img> or <video> can show, or null if this phone doesn't have it. */
  async function fileUrl(path) {
    if (urls[path]) return urls[path];
    const b = await getFile(path);
    if (!b) return null;
    urls[path] = URL.createObjectURL(b);
    return urls[path];
  }
  function dropUrl(path) { if (urls[path]) { URL.revokeObjectURL(urls[path]); delete urls[path]; } }

  window.RCStore = { load, get, change, sub, onDirty, now, mergeIn, mergeColl, exportLog, importLog, putFile, getFile, delFile, fileUrl, dropUrl, COLLS, isFull: () => full };
})();

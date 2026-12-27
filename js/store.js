/*
  Everything the app knows, kept on the phone.
  - The log (sessions, weigh-ins, tape, daily ticks, DEXA, photo and clip records) is one object saved to the
    phone's storage on every change, so a set you tick survives the app being closed a second later.
  - Photos and clips themselves are files, kept in the phone's database (IndexedDB).
  - Every record carries "u", the time it last changed. When the phone and OneDrive both have a record, the
    newer one wins. A deleted record stays as { del: true } so the deletion travels too.
  - Sessions are the exception: a set logged in either copy is kept (see mergeSession). For that a session can
    also carry "gone" (the times of sets he undid) and a set can carry "e" (when it was last corrected).
*/
(function () {
  "use strict";
  const KEY = "rc.state.v1";
  const BAD = "rc.state.damaged."; // a saved log that couldn't be read is kept under this name plus the time
  const KEYS = ["thu", "fri", "sun", "topup"]; // the sessions this app has always known; the plan can name more
  const COLLS = ["sessions", "weights", "measures", "ticks", "dexa", "photos", "clips", "comments"];
  const subs = [], dirtyHooks = [];
  let state = null;

  const blank = () => ({
    v: 1,
    settings: { sound: true, extraSets: true, creatineStart: null, inc: {}, u: 0 },
    sessions: {}, weights: {}, measures: {}, ticks: {}, dexa: {}, photos: {}, clips: {}, comments: {},
    meta: { dirty: false, edits: 0, lastSync: 0, syncError: null },
    ui: {},
  });
  const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  let damaged = false;
  /* The saved log can't be read. Put it aside before anything is written over it. */
  function keepDamaged(raw) {
    damaged = true;
    const name = BAD + Date.now();
    try { localStorage.setItem(name, raw); }
    catch (e) { putFile("damaged/" + name + ".json", new Blob([raw], { type: "application/json" })).catch(() => {}); } // no room there: the files database has far more
  }
  function load() {
    let s = null, raw = null;
    damaged = false;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    if (raw != null) {
      try { s = JSON.parse(raw); } catch (e) { s = null; }
      if (!plain(s)) { s = null; keepDamaged(raw); }
    }
    const b = blank();
    state = Object.assign(b, s || {});
    state.settings = Object.assign(blank().settings, state.settings || {});
    state.meta = Object.assign(blank().meta, state.meta || {});
    state.ui = plain(state.ui) ? state.ui : {};
    COLLS.forEach((k) => { if (!plain(state[k])) state[k] = {}; });
    if (!plain(state.aside)) state.aside = {};
    if (!plain(state.settings.inc)) state.settings.inc = {};
    COLLS.forEach((k) => { state[k] = sift(k, state[k], state.aside).good; });
    // Something put aside earlier may be fine now (a newer plan can name its session): bring it back.
    Object.keys(state.aside).forEach((k) => {
      const x = state.aside[k];
      if (!plain(x) || COLLS.indexOf(x.coll) < 0 || state[x.coll][x.id]) return;
      const ok = fit(x.coll, x.id, x.rec);
      if (ok) { state[x.coll][x.id] = ok; delete state.aside[k]; }
    });
    return state;
  }

  /*
    One faulty record must not shut a screen. Every record is checked on its way in: a good one is returned (with
    small gaps filled), a faulty one gives null. This only asks what the screens need, so it is not strict.
  */
  const isDate = (d) => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d);
  const numish = (n) => n == null || (typeof n === "number" && isFinite(n));
  function fit(coll, id, r) {
    if (!plain(r)) return null;
    if (r.del) return r;
    if (coll === "sessions") return fitSession(id, r);
    if (coll === "weights") return isDate(id) && numish(r.v) ? r : null;
    if (coll === "measures" || coll === "ticks") return isDate(id) && (coll === "ticks" || ["waist", "chest", "arm", "thigh", "hips"].every((k) => numish(r[k]))) ? r : null;
    if (coll === "comments") return typeof r.text === "string" ? r : null;
    if (coll === "clips") return typeof r.path === "string" ? r : null;
    if (coll === "photos" && typeof r.path !== "string") return null;
    if (coll === "photos" || coll === "dexa") return isDate(r.date) ? (r.id === id ? r : Object.assign({}, r, { id })) : null;
    return r;
  }
  function fitSession(id, r) {
    const named = KEYS.indexOf(r.key) >= 0 || !!(window.RC_PLAN && window.RC_PLAN.sessions[r.key]);
    if (!named || !isDate(r.date) || !Array.isArray(r.items)) return null;
    const okSet = (x) => x == null || (plain(x) && numish(x.w) && numish(x.r) && numish(x.rir) && numish(x.t));
    if (!r.items.every((it) => plain(it) && typeof it.ex === "string" && it.ex && (it.sets == null || (Array.isArray(it.sets) && it.sets.every(okSet))))) return null;
    const whole = r.id === id && r.items.every((it) => it.sets && it.planned > 0 && it.slot != null && it.kind);
    if (whole) return r;
    return Object.assign({}, r, { id, items: r.items.map((it, i) => Object.assign({ slot: 900 + i, kind: "added", planEx: it.ex, skip: false, note: "" }, it, { sets: it.sets || [], planned: it.planned > 0 ? it.planned : Math.max(1, (it.sets || []).length) })) });
  }
  /* Splits a collection into its good records and the faulty ones, which are added to aside (never thrown away). */
  function sift(coll, recs, aside) {
    const good = {};
    let bad = 0;
    Object.keys(plain(recs) ? recs : {}).forEach((id) => {
      if (recs[id] == null) return;
      const ok = fit(coll, id, recs[id]);
      if (ok) { good[id] = ok; return; }
      bad++;
      const k = coll + ":" + id;
      if (!aside[k] || JSON.stringify(aside[k].rec) !== JSON.stringify(recs[id])) aside[k] = { coll, id, at: Date.now(), rec: recs[id] };
    });
    return { good, bad };
  }
  let full = false;
  const saveSubs = [];
  function persist() {
    const was = full;
    try { localStorage.setItem(KEY, JSON.stringify(state)); full = false; }
    catch (e) { full = true; }
    if (full !== was) saveSubs.forEach((f) => { try { f(full); } catch (e) { console.error(e); } });
    return !full;
  }
  /* fn(true) the moment a save to the phone fails, fn(false) once one works again. */
  const onSaveState = (f) => saveSubs.push(f);
  /* Change the log. opts.local: a change that only matters on this phone (which screen is open, sync notes). */
  function change(fn, opts) {
    const real = !(opts && opts.local), before = real ? setsNow() : null, was = real ? stamps() : null;
    fn(state);
    if (real) { noteUndone(before); stampLater(was); }
    if (real) { state.meta.dirty = true; state.meta.edits = (state.meta.edits || 0) + 1; }
    persist();
    if (real) dirtyHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); // the log changed: backup wants to know, even when no screen needs redrawing
    if (!(opts && opts.quiet)) subs.forEach((f) => { try { f(state, opts || {}); } catch (e) { console.error(e); } });
  }
  /*
    The newer copy of a record wins, so a change must never be stamped earlier than the one before it. That happens
    when the phone's clock ran fast and was then put right: what he logged next looked older than the backup and was
    dropped. was = every record's stamp before the change. Only a record that was stamped again is touched.
  */
  function stamps() {
    const was = { settings: state.settings.u || 0 };
    COLLS.forEach((k) => { const m = (was[k] = {}), c = state[k]; Object.keys(c).forEach((id) => { if (c[id]) m[id] = c[id].u || 0; }); });
    return was;
  }
  function stampLater(was) {
    const fix = (r, old) => { if (r && old && (r.u || 0) < old) r.u = old + 1; };
    fix(state.settings, was.settings);
    COLLS.forEach((k) => Object.keys(state[k]).forEach((id) => fix(state[k][id], was[k][id])));
  }
  /* What is logged in each session: { session id: { set time: "weight|reps|reserve", and "e" } }. */
  function setsNow() {
    const out = {};
    Object.keys(state.sessions).forEach((id) => {
      const z = state.sessions[id];
      if (!z || z.del) return;
      const m = (out[id] = {});
      (z.items || []).forEach((it) => (it.sets || []).forEach((x) => { if (x && x.t) m[x.t] = { v: x.w + "|" + x.r + "|" + x.rir, e: x.e }; }));
    });
    return out;
  }
  /* After a change: remember sets that were undone (or an old copy would bring them back) and when one was corrected. */
  function noteUndone(before) {
    Object.keys(before).forEach((id) => {
      const z = state.sessions[id], was = before[id];
      if (!z) { state.sessions[id] = { id, del: true, u: now() }; return; } // removed outright: leave a mark, so OneDrive's copy goes too
      if (z.del) return;
      const have = {};
      (z.items || []).forEach((it) => (it.sets || []).forEach((x) => {
        if (!x || !x.t) return;
        have[x.t] = true;
        const o = was[x.t];
        if (!o) return;
        if (o.v !== x.w + "|" + x.r + "|" + x.rir) x.e = Math.max(now(), (o.e || 0) + 1);
        else if (o.e && !x.e) x.e = o.e;
      }));
      const lost = Object.keys(was).filter((t) => !have[t]).map(Number);
      if (lost.length) z.gone = (z.gone || []).concat(lost);
    });
  }
  const get = () => state;
  const sub = (f) => subs.push(f);
  const onDirty = (f) => dirtyHooks.push(f);
  const now = () => Date.now();

  /* ---- merging with the copy in OneDrive ---- */
  /*
    One session changed in both places. The newer copy (by "u") gives the names, notes and order, and every set
    logged in either copy is kept. A set is known by its time, "t". Sets he undid ("gone") stay undone, and a set
    corrected in one copy keeps the correction. a is the phone's copy, b the other one.
  */
  function mergeSession(a, b) {
    const fromB = (b.u || 0) > (a.u || 0);
    if (a.del || b.del) return fromB ? b : a;
    const base = fromB ? b : a, other = fromB ? a : b;
    const gone = Array.from(new Set((a.gone || []).concat(b.gone || [])));
    const live = (x) => !(x && x.t && gone.indexOf(x.t) >= 0), sig = (x) => x.t + "|" + x.w + "|" + x.r;
    const out = Object.assign({}, base, { u: Math.max(a.u || 0, b.u || 0) });
    out.items = base.items.map((it) => Object.assign({}, it, { sets: (it.sets || []).filter(live) }));
    // Times typed in by a chat can repeat, so a repeated time is only the same set if the numbers match too.
    const tally = (items) => { const n = {}; items.forEach((it) => (it.sets || []).forEach((x) => { if (x && x.t && live(x)) n[x.t] = (n[x.t] || 0) + 1; })); return n; };
    const mine = tally(out.items), its = tally(other.items), all = new Set();
    out.items.forEach((it) => it.sets.forEach((x) => { if (x && x.t) all.add(sig(x)); }));
    const repeats = (t) => mine[t] > 1 || its[t] > 1;
    const known = (x) => (repeats(x.t) ? all.has(sig(x)) : !!mine[x.t]);
    const used = new Set();
    other.items.forEach((oi) => {
      const m = out.items.find((it) => it.slot === oi.slot && it.ex === oi.ex && !used.has(it));
      if (m) used.add(m);
      const theirs = (oi.sets || []).filter((x) => x && x.t && live(x)), extra = [];
      theirs.forEach((x) => {
        const i = m && !repeats(x.t) ? m.sets.findIndex((y) => y && y.t === x.t) : -1;
        if (i >= 0) { if ((x.e || 0) > (m.sets[i].e || 0)) m.sets[i] = x; }
        else if (!known(x)) extra.push(x); // a set the newer copy has nowhere, not even under another exercise
      });
      if (m) {
        if (extra.length) {
          m.sets = m.sets.filter((x) => x && x.t).concat(extra).sort((x, y) => x.t - y.t);
          m.planned = Math.max(m.planned || 0, m.sets.length);
          if (!oi.skip) m.skip = false;
        }
        if (fromB && !m.note && oi.note) m.note = oi.note;
      } else if (extra.length || (fromB && !out.items.some((it) => it.slot === oi.slot))) {
        out.items.push(Object.assign({}, oi, { sets: extra })); // an exercise the newer copy doesn't have
      }
    });
    if (fromB) {
      // Keep the phone's order, because the screen goes by position.
      const place = (it) => { const i = a.items.findIndex((x) => x.slot === it.slot && x.ex === it.ex); return i < 0 ? 1e6 : i; };
      out.items = out.items.map((it, i) => [place(it), i, it]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]);
      if (!out.note && a.note) out.note = a.note;
      if (!out.end && a.end) { out.end = a.end; delete out.endWas; } // finished on the phone after that copy was read
    }
    if (gone.length) out.gone = gone;
    return out;
  }
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  function mergeColl(a, b, join) {
    const out = {};
    let news = false, took = false;
    const keys = new Set(Object.keys(a || {}).concat(Object.keys(b || {})));
    keys.forEach((k) => {
      const x = a && a[k], y = b && b[k];
      if (!x) { out[k] = y; took = true; }
      else if (!y) { out[k] = x; news = true; }
      else if (join) { const m = same(x, y) ? x : join(x, y); out[k] = same(m, x) ? x : m; if (!same(m, x)) took = true; if (!same(m, y)) news = true; }
      else if ((y.u || 0) > (x.u || 0)) { out[k] = y; took = true; }
      else { out[k] = x; if ((x.u || 0) > (y.u || 0)) news = true; }
    });
    return { out, news, took };
  }
  /* Folds a log read from OneDrive into the phone's. Returns { news: the phone has things OneDrive lacks, took: OneDrive had newer things }. */
  function mergeIn(remote) {
    let news = false, took = false;
    const next = {}, aside = Object.assign({}, state.aside), theirs = (remote && plain(remote.aside) && remote.aside) || {};
    Object.keys(theirs).forEach((k) => { if (!aside[k] && plain(theirs[k])) aside[k] = theirs[k]; });
    if (Object.keys(aside).some((k) => !theirs[k])) news = true;
    const had = Object.keys(state.aside).length;
    COLLS.forEach((k) => {
      const s = sift(k, remote && remote[k], aside);
      if (s.bad) news = true; // the file gets its faulty records moved to "aside"
      const m = mergeColl(state[k], s.good, k === "sessions" ? mergeSession : null);
      next[k] = m.out; news = news || m.news; took = took || m.took;
    });
    if (Object.keys(aside).length !== had) took = true;
    const rs = remote && plain(remote.settings) ? remote.settings : null;
    let settings = state.settings;
    if (rs && (rs.u || 0) > (settings.u || 0)) { settings = Object.assign(blank().settings, rs); if (!plain(settings.inc)) settings.inc = {}; took = true; }
    else if ((settings.u || 0) > ((rs && rs.u) || 0)) news = true;
    if (took) change((s) => { COLLS.forEach((k) => (s[k] = next[k])); s.aside = aside; s.settings = settings; }, { local: true, merged: true });
    return { news, took };
  }
  function exportLog() {
    const out = {
      app: "Recomp",
      about: "Gym and body log, written by the Recomp phone app. sessions[].items[].sets: w = kg, r = reps, rir = reps in reserve, t = when (ms). weights/measures/ticks are keyed by date. u = last changed (ms). del = deleted. gone = times (t) of sets he undid. e = when a set was corrected. comments = his words for Claude: ex = the lift, or null for the whole session, at = when (ms). aside = entries the app could not read.",
      v: 1, savedAt: new Date().toISOString(), plan: (window.RC_PLAN || {}).version || null, appVersion: (window.RC_CONFIG || {}).version || null,
      settings: state.settings,
    };
    COLLS.forEach((k) => (out[k] = state[k]));
    if (Object.keys(state.aside).length) out.aside = state.aside;
    return out;
  }
  /* A log, and not some other file (the plan also has "sessions"). */
  function isLog(obj) {
    if (!plain(obj) || !plain(obj.sessions) || obj.exercises || obj.phases) return false;
    const ids = Object.keys(obj.sessions);
    return !ids.length || obj.app === "Recomp" || ids.some((id) => fit("sessions", id, obj.sessions[id]));
  }
  function importLog(obj) {
    if (!isLog(obj)) throw new Error("That file isn't a Recomp log.");
    return mergeIn(obj);
  }

  /* ---- sessions left open ---- */
  const times = (z) => [].concat.apply([], (z.items || []).map((it) => (it.sets || []).filter((x) => x && x.t && x.r > 0).map((x) => x.t)));
  const isOpen = (z) => !!z && !z.del && !z.end;
  /* An unfinished session with sets in it that this phone doesn't have open (the log was restored): newest, or null. */
  function strayOpen() {
    if (isOpen(state.sessions[state.ui.active])) return null;
    return Object.values(state.sessions).filter((z) => isOpen(z) && times(z).length).sort((a, b) => Math.max.apply(null, times(b)) - Math.max.apply(null, times(a)))[0] || null;
  }
  /* Open it on this phone, at the first exercise with sets left. */
  function resumeSession(id) {
    const z = state.sessions[id];
    if (!isOpen(z) || (state.ui.active !== id && isOpen(state.sessions[state.ui.active]))) return false;
    const at = z.items.findIndex((it) => !it.skip && (it.sets || []).filter((x) => x && x.t && x.r > 0).length < it.planned);
    change((s) => { s.ui.active = id; s.ui.at = at < 0 ? z.items.length - 1 : at; s.ui.edit = null; s.ui.timer = null; }, { local: true, quiet: true });
    return true;
  }
  /* End it at its last logged set (or at its old finish, if it had been opened again to fix a set). An empty one is cleared. */
  function closeSession(id) {
    const z = state.sessions[id];
    if (!isOpen(z)) return null;
    const t = times(z);
    change((s) => {
      const y = s.sessions[id];
      if (t.length) { y.end = y.endWas || Math.max.apply(null, t); delete y.endWas; y.u = now(); } else delete s.sessions[id];
      if (s.ui.active === id) { s.ui.active = null; s.ui.edit = null; s.ui.timer = null; }
    }, { quiet: true });
    return t.length ? state.sessions[id] : null;
  }

  /* A comment for Claude, about one lift (ex) or the whole session (no ex). Kept apart from the session, so that it never
     comes back on the card and Claude never has to touch a session to answer it. */
  function addComment(o) {
    const text = String((o && o.text) || "").trim();
    if (!text) return null;
    const id = window.RCU.uid(), at = now();
    change((s) => { s.comments[id] = { id, date: window.RCU.today(), at, session: o.session || null, ex: o.ex || null, text, u: at }; }, { quiet: true });
    return state.comments[id];
  }

  /* Things the Plan tab has to tell him, as plain sentences. Usually none. Old ones drop off after two weeks. */
  function notices() {
    const out = [], recent = (ms) => Date.now() - ms < 14 * 86400000;
    let at = 0;
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.indexOf(BAD) === 0) at = Math.max(at, Number(k.slice(BAD.length)) || 0); } } catch (e) {}
    if (at && recent(at)) out.push("The log saved on this phone couldn't be read on " + window.RCU.short(window.RCU.ymd(new Date(at))) + ". The damaged copy is kept on this phone. Tell Claude.");
    if (state.meta.mended && recent(state.meta.mended)) out.push("The log in OneDrive couldn't be read on " + window.RCU.short(window.RCU.ymd(new Date(state.meta.mended))) + ". The damaged file is kept there under another name, and this phone's log takes its place. Tell Claude.");
    if (state.meta.planBad) out.push(window.RC_PLAN ? "The new plan file couldn't be read, so you still have the old plan. Your log is still backed up. Tell Claude." : "The plan file in OneDrive couldn't be read. Tell Claude.");
    const odd = Object.keys(state.aside).filter((k) => { const x = state.aside[k]; return recent(x.at || 0) && !(state[x.coll] || {})[x.id]; }).length;
    if (odd) out.push((odd === 1 ? "One entry in your log isn't" : odd + " entries in your log aren't") + " written the way the app needs, so " + (odd === 1 ? "it isn't" : "they aren't") + " shown. Nothing was deleted. Tell Claude.");
    return out;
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

  window.RCStore = { load, get, change, sub, onDirty, now, mergeIn, mergeColl, exportLog, importLog, isLog, addComment, strayOpen, resumeSession, closeSession, putFile, getFile, delFile, fileUrl, dropUrl, COLLS, isFull: () => full, onSaveState, retrySave: persist, notices, wasDamaged: () => damaged };
})();

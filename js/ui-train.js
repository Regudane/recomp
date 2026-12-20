/*
  The Train tab: today's card, and the session screen (pictures, today's targets, set logging, rest timer).
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;

  /* ---------- helpers ---------- */
  function active() { const s = st().sessions[st().ui.active]; return s && !s.del && !s.end ? s : null; }
  function planFor(sess) { return E.build(sess.key, sess.date, { easy: sess.easy, extraSets: st().settings.extraSets }); }
  function slotOf(plan, item) {
    return plan.slots.find((x) => x.i === item.slot) || plan.extras.find((x) => x.i === item.slot) ||
      // an exercise added on the day (not in the plan's session): a sensible default
      { i: item.slot, kind: "added", ex: item.ex, alts: [], reps: [8, 12], rest: 120, note: "Added on the day. It isn't part of this session in the plan.", bonus: false, baseSets: item.planned, sets: item.planned,
        rir: plan.phase.id === "reentry" || plan.easy ? [3, 3] : [1, 2] };
  }
  const sized = (slot, item) => Object.assign({}, slot, { sets: item.planned });
  const doneCount = (item) => E.doneSets(item).length;
  const isBody = (ex) => ex.equip === "body" || ex.equip === "band";
  function wLabel(w, ex, light) {
    if (light && !w) return "Light"; // a warm-up ticked without a weight
    if (w == null) return "?";
    if (isBody(ex)) return w > 0 ? "+" + U.num(w) + " kg" : "Body";
    return U.num(w) + " kg";
  }
  function repsLabel(slot) { return slot.reps === "max" ? "as many as you can" : slot.reps[0] === slot.reps[1] ? String(slot.reps[0]) : slot.reps[0] + " to " + slot.reps[1]; }
  function works(ex) {
    const all = (ex.main || []).concat(ex.help || []).map((m) => m.toLowerCase());
    return all.length ? "Works " + U.list(all) : "Shoulder warm-up";
  }
  function setsLine(n, slot, ex) { return n + (n === 1 ? " set of " : " sets of ") + repsLabel(slot) + (ex && ex.side ? " each side" : ""); }
  const EQUIP = { dumbbell: "Dumbbells", machine: "Machine", cable: "Cable", body: "Body weight", band: "Band", barbell: "Barbell" };
  /* The plan's pick for a slot plus its swaps, in order, without repeats. */
  function swapOptions(base, item) { return [item.planEx].concat(base.alts || []).filter((v, i, a) => P().exercises[v] && a.indexOf(v) === i); }
  /* The tip that goes with the exercise on screen: the plan's note for its own pick, the exercise's own note for a swap. */
  function tipFor(slot, item, ex) { return item.ex === slot.ex ? slot.note || ex.note || "" : ex.note || ""; }
  /* Which gym sessions have been done since Monday. */
  function doneThisWeek(s, d) {
    const mon = U.monday(d), out = {};
    E.sessionsSorted(s).forEach((x) => { if (x.end && x.date >= mon && x.date <= d) out[x.key] = true; });
    return out;
  }
  /* Lighter sets before the first exercise for a muscle. Worked out from today's working weight. */
  function warmupText(sess, at, item, ex, c) {
    if (item.kind === "prep" || item.skip || doneCount(item) || isBody(ex)) return "";
    const mine = ex.main || [];
    if (!mine.length) return "";
    const earlier = sess.items.slice(0, at).some((it) => it.kind !== "prep" && !it.skip && ((P().exercises[it.ex] || {}).main || []).some((m) => mine.indexOf(m) >= 0));
    if (earlier) return "";
    const w = c.targets[0] && c.targets[0].w;
    if (!w || w < 6) return c.kind === "first" ? "Warm up with 1 or 2 lighter sets first. They don't count." : "";
    const step = E.incFor(st(), item.ex), fit = (x) => Math.max(step, Math.round(x / step) * step);
    const a = fit(w * 0.5), b = fit(w * 0.75);
    const unit = " kg" + (ex.each ? " each" : "");
    if (b >= w || b <= a) return "Warm up first: 8 easy reps with " + U.num(a) + unit + ". It doesn't count as a set.";
    return "Warm up first: 8 easy reps with " + U.num(a) + unit + ", then 4 with " + U.num(b) + unit + ". They don't count as sets.";
  }
  /* The rest-over alert for the lock screen, when it's switched on. */
  const Alert = {
    arm(end, body) { try { if (window.RCPush) window.RCPush.schedule({ at: end, title: "Rest over", body }); } catch (e) {} },
    cancel() { try { if (window.RCPush) window.RCPush.cancel(); } catch (e) {} },
  };

  /* ---------- sound and screen ---------- */
  const Sound = {
    ctx: null, nodes: [],
    arm(sec) {
      this.cancel();
      if (!st().settings.sound || sec <= 0) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = this.ctx || new AC();
        if (this.ctx.state === "suspended") this.ctx.resume();
        const t0 = this.ctx.currentTime + sec;
        this.nodes = [0, 0.3, 0.6].map((d) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "square"; o.frequency.value = 880;
          g.gain.setValueAtTime(0.0001, t0 + d);
          g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
          o.connect(g); g.connect(this.ctx.destination);
          o.start(t0 + d); o.stop(t0 + d + 0.25);
          return o;
        });
      } catch (e) {}
    },
    cancel() { this.nodes.forEach((o) => { try { o.stop(0); } catch (e) {} try { o.disconnect(); } catch (e) {} }); this.nodes = []; },
  };
  const Wake = {
    lock: null,
    async on() {
      try {
        if (!("wakeLock" in navigator) || this.lock) return;
        this.lock = await navigator.wakeLock.request("screen");
        this.lock.addEventListener("release", () => { this.lock = null; });
      } catch (e) { this.lock = null; }
    },
    off() { try { if (this.lock) this.lock.release(); } catch (e) {} this.lock = null; },
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && active()) Wake.on(); });

  /* ---------- home ---------- */
  function phaseBlock(ph, d) {
    const week = Math.floor(U.daysBetween(ph.from, d) / 7) + 1;
    const of = ph.id === "after" ? 0 : Math.ceil((U.daysBetween(ph.from, ph.to) + 1) / 7);
    const head = ph.name + (of > 1 ? ", week " + week + " of " + of : "");
    if (ph.id === "reentry" || ph.id === "peak") return '<div class="caution"><div><span class="h3">' + esc(head) + '</span><span class="small">' + esc(ph.note) + "</span></div></div>";
    return '<div class="placard"><div class="pad"><span class="h3">' + esc(head) + '</span><span class="small">' + esc(ph.note) + "</span></div></div>";
  }
  function slotList(plan) {
    return plan.slots.map((sl) => {
      const ex = P().exercises[sl.ex];
      return '<div class="item"><span>' + esc(ex.name) + (sl.kind === "prep" ? " (warm-up)" : "") + '</span><span class="v">' + sl.sets + " &times; " + (sl.reps === "max" ? "max" : sl.reps[0] === sl.reps[1] ? sl.reps[0] : sl.reps[0] + " to " + sl.reps[1]) + "</span></div>";
    }).join("");
  }
  function summary(sess) {
    const sets = sess.items.reduce((a, it) => a + (it.kind === "prep" ? 0 : doneCount(it)), 0);
    return sets + (sets === 1 ? " set" : " sets") + (sess.end && sess.start ? ", " + U.mins(sess.end - sess.start) + " min" : "");
  }
  function home() {
    const s = st(), d = U.today(), ph = E.phaseOn(d), key = E.sessionKeyFor(d), cd = E.goalCountdown(d);
    const doneToday = E.sessionsSorted(s).filter((x) => x.date === d && x.end);
    let h = '<div class="head"><div><span class="kicker">' + esc(U.nice(d)) + '</span><h1 class="title">Today</h1></div>' +
      '<span class="chip">' + (cd.days > 0 ? cd.weeks + (cd.weeks === 1 ? " week" : " weeks") + " to " + esc(cd.name) : esc(cd.name) + " time") + "</span></div>";
    h += phaseBlock(ph, d);
    const doneKeys = doneToday.map((x) => x.key);
    if (doneToday.length) {
      h += '<section class="placard"><div class="strip"><h2 class="h2">Done today</h2></div>' +
        doneToday.map((x) => '<button type="button" class="item" data-act="openSession" data-id="' + x.id + '"><span>' + esc(P().sessions[x.key].name) + '</span><span class="v">' + esc(summary(x)) + "</span></button>").join("") + "</section>";
    }
    if (key && doneKeys.indexOf(key) < 0) {
      const plan = E.build(key, d, { extraSets: s.settings.extraSets });
      h += '<section class="placard"><div class="strip"><h2 class="h2">' + esc(plan.name) + '</h2><span class="sub">' + esc(key === "topup" ? "Optional, about 6 minutes" : plan.where) + "</span></div>" +
        slotList(plan) + '<div class="pad rule"><button type="button" class="btn big go" data-act="start" data-key="' + key + '">Start session</button>' +
        (key === "topup" ? "" : '<button type="button" class="btn quiet" data-act="startEasy" data-key="' + key + '">Joints aching or reps dropping? Start an easy session</button>') + "</div></section>";
    } else if (!key) {
      const nx = E.nextGym(U.addDays(d, 1));
      h += '<section class="placard"><div class="strip"><h2 class="h2">' + esc((P().week[U.dow(d)] || {}).label || "Rest day") + "</h2></div>" +
        '<div class="pad"><span>No gym session today.' + (nx ? " Next up: " + esc(U.dayName(nx.date)) + ", " + esc(P().sessions[nx.key].name.toLowerCase()) + "." : "") + "</span></div></section>";
    }
    if (window.RCBody) h += window.RCBody.jobs(d);
    const rest = ["thu", "fri", "sun", "topup"].filter((k) => k !== key || doneKeys.indexOf(k) >= 0);
    const wk = doneThisWeek(s, d), left = ["thu", "fri", "sun"].filter((k) => !wk[k]);
    h += '<section class="stack"><span class="lab">Start a different session</span><div class="wrap">' +
      rest.map((k) => '<button type="button" class="btn" data-act="startOther" data-key="' + k + '">' + esc(P().sessions[k].short) + (wk[k] && k !== "topup" ? App.icon("check") : "") + "</button>").join("") + "</div>" +
      '<span class="tiny" id="weekleft">' + (left.length ? "Still to do this week: " + esc(U.list(left.map((k) => P().sessions[k].short.toLowerCase()))) + "." : "All three sessions are done this week.") + "</span></section>";
    return h;
  }

  /* ---------- starting, finishing ---------- */
  function start(key, easy) {
    const s = st(), d = U.today();
    if (active()) { App.toast("Finish the session you have open first."); return; }
    const plan = E.build(key, d, { easy, extraSets: s.settings.extraSets });
    const swaps = s.settings.swap || {};
    const id = U.uid();
    const items = plan.slots.map((sl) => {
      const want = swaps[key + ":" + sl.i];
      return { slot: sl.i, kind: sl.kind, planEx: sl.ex, ex: want && sl.alts.indexOf(want) >= 0 ? want : sl.ex, planned: sl.sets, sets: [], skip: false, note: "" };
    });
    S.change((x) => {
      x.sessions[id] = { id, key, date: d, start: Date.now(), end: null, phase: plan.phase.id, easy: !!easy, items, note: "", u: S.now() };
      x.ui.active = id; x.ui.at = 0; x.ui.edit = null; x.ui.timer = null;
    }, { quiet: true });
    Wake.on();
    App.closeSheet();
    App.go("train");
  }
  function bests(sess) {
    const out = [];
    for (const it of sess.items) {
      if (it.kind === "prep" || it.skip) continue;
      const mine = E.doneSets(it);
      if (!mine.length) continue;
      const before = E.history(st(), it.ex, null, sess.id);
      if (!before.length) continue;
      const top = (sets) => sets.reduce((a, x) => (E.e1rm(x.w || 0, x.r) > E.e1rm(a.w || 0, a.r) ? x : a), sets[0]);
      const now = top(mine), old = top(before.reduce((a, h) => a.concat(h.sets), []));
      if (E.e1rm(now.w || 0, now.r) > E.e1rm(old.w || 0, old.r) + 0.001) out.push(P().exercises[it.ex].name + ": " + wLabel(now.w || 0, P().exercises[it.ex]) + " for " + now.r);
    }
    return out;
  }
  function finish() {
    const sess = active();
    if (!sess) return;
    const any = sess.items.some((it) => doneCount(it) > 0);
    Sound.cancel(); Wake.off();
    if (!any) {
      S.change((x) => { delete x.sessions[sess.id]; x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
      App.closeSheet(); App.render(); App.toast("Nothing was logged, so nothing was saved.");
      return;
    }
    const best = bests(sess);
    Alert.cancel();
    S.change((x) => { const z = x.sessions[sess.id]; z.end = z.endWas || Date.now(); delete z.endWas; z.u = S.now(); x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
    const done = st().sessions[sess.id];
    App.render();
    App.sheet('<h2 class="h2">Session saved</h2><div class="placard"><div class="item"><span>' + esc(P().sessions[done.key].name) + '</span><span class="v">' + esc(summary(done)) + "</span></div>" +
      (best.length ? best.map((b) => '<div class="item"><span>New best</span><span class="small">' + esc(b) + "</span></div>").join("") : "") + "</div>" +
      '<button type="button" class="btn big solid" data-act="closeSheet">Done</button>');
    if (window.RCSync) window.RCSync.soon(800);
  }

  /* ---------- the session screen ---------- */
  function picsHtml(exId) {
    const ex = P().exercises[exId], clip = st().clips[exId], hide = (st().ui.hideClip || {})[exId];
    if (clip && !clip.del && clip.path && !hide) {
      return '<div class="pics one"><figure><video data-file="' + esc(clip.path) + '" data-clip="' + esc(exId) + '" muted loop playsinline preload="auto"></video><figcaption><span class="tag">Your clip</span></figcaption></figure></div>';
    }
    if (!ex.pic) return '<div class="nopic">No picture for this one. Film your own and it shows here.</div>';
    if (ex.one) return '<div class="pics one"><figure><img src="media/' + ex.pic + "-" + ex.one + '.webp" alt="' + esc(ex.name) + '"></figure></div>';
    return '<div class="pics"><figure><img src="media/' + ex.pic + '-start.webp" alt="' + esc(ex.name) + ', start position"><figcaption><span class="tag">Start</span></figcaption></figure>' +
      '<figure><img src="media/' + ex.pic + '-peak.webp" alt="' + esc(ex.name) + ', halfway through the rep"><figcaption><span class="tag">Halfway</span></figcaption></figure></div>';
  }
  function draft(sess, at, i, item, c, slot) {
    const e = st().ui.edit;
    if (e && e.sid === sess.id && e.at === at && e.i === i) return e;
    const done = item.sets[i];
    if (done && done.t) return { sid: sess.id, at, i, w: done.w, r: done.r, rir: done.rir };
    const t = c.targets[Math.min(i, c.targets.length - 1)] || {};
    const prev = item.sets[i - 1];
    const w = prev && prev.t ? prev.w : t.w;
    const r = t.aim != null ? t.aim : prev && prev.t ? prev.r : slot.reps === "max" ? null : slot.reps[0];
    return { sid: sess.id, at, i, w: w == null || (slot.kind === "prep" && !w) ? null : w, r, rir: slot.rir ? slot.rir[1] : null };
  }
  function editorHtml(d, ex, slot, isDone) {
    const rirs = slot.rir ? '<div class="step"><span class="lab">Reps left in reserve</span><div class="opts">' +
      [0, 1, 2, 3, 4].map((v) => '<button type="button" class="opt' + (d.rir === v ? " on" : "") + '" data-act="setRir" data-v="' + v + '">' + (v === 4 ? "4+" : v) + "</button>").join("") + "</div></div>" : "";
    return '<div class="editor"><div class="steps">' +
      '<div class="step"><label for="ed-w">' + (isBody(ex) ? "Added weight, kg" : "Weight, kg" + (ex.each ? " each" : "") + (slot.kind === "prep" ? " (optional)" : "")) + '</label><div class="ctl"><button type="button" data-act="stepW" data-d="-1" aria-label="Less weight">&minus;</button>' +
      '<input id="ed-w" inputmode="decimal" autocomplete="off" data-chg="edit" value="' + (d.w == null ? "" : U.num(d.w)) + '" placeholder="kg"><button type="button" data-act="stepW" data-d="1" aria-label="More weight">+</button></div></div>' +
      '<div class="step"><label for="ed-r">Reps' + (ex.side ? " each side" : "") + '</label><div class="ctl"><button type="button" data-act="stepR" data-d="-1" aria-label="Fewer reps">&minus;</button>' +
      '<input id="ed-r" inputmode="numeric" autocomplete="off" data-chg="edit" value="' + (d.r == null ? "" : d.r) + '" placeholder="reps"><button type="button" data-act="stepR" data-d="1" aria-label="More reps">+</button></div></div></div>' +
      rirs + '<div class="rowx"><button type="button" class="btn big go grow" data-act="doneSet">' + (isDone ? "Save set" : "Done") + "</button>" +
      (isDone ? '<button type="button" class="btn" data-act="undoSet">Undo</button>' : "") + "</div></div>";
  }
  /* Today's note for this exercise, or else the one written the last time it was done (seat height, per side, and so on). */
  function noteHtml(s, sess, item) {
    if (item.note) return '<div class="pad small rule exnote"><span><b>Your note today:</b> ' + esc(item.note) + "</span></div>";
    const old = E.history(s, item.ex, null, sess.id).find((h) => h.item.note);
    return old ? '<div class="pad small rule exnote"><span><b>Your note from ' + esc(E.when(old.session.date, sess.date)) + ":</b> " + esc(old.item.note) + "</span></div>" : "";
  }
  function sessionView(sess) {
    const s = st(), plan = planFor(sess);
    const at = U.clamp(s.ui.at || 0, 0, sess.items.length - 1);
    const item = sess.items[at], slot = sized(slotOf(plan, item), item), ex = P().exercises[item.ex];
    const c = E.coach(s, sess.key, slot, item.ex, sess.id, sess.date);
    const nDone = doneCount(item);
    const editing = s.ui.edit && s.ui.edit.sid === sess.id && s.ui.edit.at === at ? s.ui.edit.i : null;
    const nextI = item.sets.findIndex((x, i) => i < item.planned && !(x && x.t));
    const firstOpen = nextI >= 0 ? nextI : nDone < item.planned ? item.sets.length : -1;
    const resting = !!(s.ui.timer && s.ui.timer.end > Date.now());
    const openI = editing != null ? editing : item.skip || resting ? -1 : firstOpen;
    const last = at === sess.items.length - 1;

    let h = '<div class="head"><div><span class="kicker">' + esc(U.dayName(sess.date)) + (sess.easy ? ", easy session" : "") + '</span><h1 class="title">' + esc(plan.name) + "</h1></div>" +
      '<button type="button" class="chip" data-act="overview">Exercise ' + (at + 1) + " of " + sess.items.length + "</button></div>";

    const clip = s.clips[item.ex] && !s.clips[item.ex].del;
    const canSwap = !nDone && swapOptions(slotOf(plan, item), item).length > 1;
    const tip = tipFor(slot, item, ex);
    h += '<section class="placard"><div class="strip"><h2 class="h2">' + esc(ex.name) + (item.kind === "prep" ? ", warm-up" : "") + '</h2><span class="sub">' + esc(works(ex)) + "</span></div>" + picsHtml(item.ex) +
      (ex.picNote ? '<div class="pad small rule">' + esc(ex.picNote) + "</div>" : "") +
      '<div class="foot"><div><span style="font-size:15px;font-weight:600">' + esc(setsLine(item.planned, slot, ex)) + '</span><span class="small">' +
      (slot.rir ? "Stop " + esc(E.rirText(slot.rir)) + (slot.rir[1] === 1 && slot.rir[0] === 1 ? " rep" : " reps") + " short of failure" : "Light weight") + "</span></div></div>" +
      '<div class="acts">' + (canSwap ? '<button type="button" class="btn" data-act="swapList">' + App.icon("swap") + "<span>Busy? Swap</span></button>" : "") +
      '<button type="button" class="btn" data-act="' + (clip ? "clipMenu" : "film") + '" data-ex="' + esc(item.ex) + '">' + App.icon("camera") + "<span>" + (clip ? "My clip" : "Film my own") + "</span></button></div>" +
      (tip ? '<div class="pad small rule">' + esc(tip) + "</div>" : "") + noteHtml(s, sess, item) + "</section>";

    if (item.skip) {
      h += '<div class="flag">Skipped today. <button type="button" class="btn quiet" data-act="unskip">Bring it back</button></div>';
    } else {
      const badge = c.kind === "up" ? '<span class="badge up">' + App.icon("up") + "</span>" : c.kind === "hold" ? '<span class="badge">' + App.icon("same") + "</span>" : '<span class="badge">' + App.icon("star") + "</span>";
      h += '<div class="coach">' + badge + '<div class="stack" style="gap:1px"><span class="h2">' + esc(c.title) + '</span><span class="small">' + esc(c.detail) + "</span></div></div>";
      if (c.flag) h += '<div class="flag">' + esc(c.flag) + "</div>";
      const warm = warmupText(sess, at, item, ex, c);
      if (warm) h += '<div class="warm"><span class="tag">Warm-up</span><span class="small">' + esc(warm) + "</span></div>";
      const before = c.last ? c.last.sets : [];

      h += '<section class="placard sets" aria-label="Sets"><div class="cols"><span>Set</span><span>Weight</span><span>Reps</span><span>' + (slot.rir ? "In reserve" : "") + "</span><span>Done</span></div>";
      for (let i = 0; i < item.planned; i++) {
        const done = item.sets[i] && item.sets[i].t ? item.sets[i] : null;
        const t = c.targets[Math.min(i, c.targets.length - 1)] || {};
        const cls = done ? "done" : i === firstOpen ? "next" : "later";
        const prep = slot.kind === "prep";
        const wv = done ? wLabel(done.w, ex, prep) : wLabel(i > 0 && item.sets[i - 1] && item.sets[i - 1].t ? item.sets[i - 1].w : t.w, ex, prep);
        const rv = done ? done.r : slot.kind === "prep" ? slot.reps[0] : t.aim != null && c.kind !== "up" && slot.reps !== "max" ? t.aim + "+" : slot.reps === "max" ? (t.aim != null ? t.aim + "+" : "max") : slot.reps[0] + " to " + slot.reps[1];
        const iv = !slot.rir ? "" : done ? (done.rir == null ? "" : done.rir >= 4 ? "4+" : done.rir) : E.rirText(slot.rir);
        h += '<button type="button" class="set ' + cls + '" data-act="editSet" data-i="' + i + '" aria-label="Set ' + (i + 1) + (done ? ", done. Tap to change" : "") + '"><span class="n">' + (i + 1) + '</span><span class="v">' + esc(wv) +
          '</span><span class="v">' + esc(rv) + '</span><span class="v">' + esc(iv) + '</span><span class="tick"><span class="box' + (done ? " on" : "") + '">' + (done ? App.icon("check") : "") + "</span></span>" +
          (before[i] ? '<span class="prev">Last time ' + esc(wLabel(before[i].w || 0, ex)) + " &times; " + before[i].r + (before[i].rir == null ? "" : ", " + (before[i].rir >= 4 ? "4+" : before[i].rir) + " in reserve") + "</span>" : "") + "</button>";
        if (i === openI) h += editorHtml(draft(sess, at, i, item, c, slot), ex, slot, !!done);
      }
      h += "</section>";
    }

    const allDone = item.skip || nDone >= item.planned;
    h += '<div class="between"><button type="button" class="btn" data-act="prevEx"' + (at === 0 ? " disabled" : "") + ">" + App.icon("back") + "<span>Back</span></button>" +
      '<button type="button" class="btn" data-act="more">More</button>' +
      (last ? '<button type="button" class="btn ' + (allDone ? "go" : "solid") + '" data-act="finish">Finish</button>'
        : '<button type="button" class="btn' + (allDone ? " go" : "") + '" data-act="nextEx"><span>Next</span>' + App.icon("next") + "</button>") + "</div>";
    if (!last) {
      const nx = sess.items[at + 1];
      h += '<span class="tiny">Next: ' + esc(P().exercises[nx.ex].name) + ", " + esc(setsLine(nx.planned, slotOf(plan, nx), P().exercises[nx.ex])) + "</span>";
    }
    return h;
  }
  App.view("train", () => { const a = active(); return a ? sessionView(a) : home(); });

  /* ---------- actions ---------- */
  const cur = () => { const sess = active(); if (!sess) return null; const at = U.clamp(st().ui.at || 0, 0, sess.items.length - 1); const plan = planFor(sess); const item = sess.items[at]; return { sess, at, plan, item, slot: sized(slotOf(plan, item), item), ex: P().exercises[item.ex] }; };
  function goTo(i) {
    const sess = active(); if (!sess) return;
    S.change((x) => { x.ui.at = U.clamp(i, 0, sess.items.length - 1); x.ui.edit = null; }, { local: true, quiet: true });
    App.closeSheet(); window.scrollTo(0, 0); App.render();
  }
  function readDraft() {
    const c = cur(); if (!c) return null;
    const s = st(), nDone = doneCount(c.item);
    const e = s.ui.edit && s.ui.edit.sid === c.sess.id && s.ui.edit.at === c.at ? s.ui.edit : null;
    const open = c.item.sets.findIndex((x, i) => i < c.item.planned && !(x && x.t));
    const i = e ? e.i : open >= 0 ? open : nDone < c.item.planned ? c.item.sets.length : -1;
    if (i < 0) return null;
    const co = E.coach(s, c.sess.key, c.slot, c.item.ex, c.sess.id, c.sess.date);
    const d = Object.assign({}, draft(c.sess, c.at, i, c.item, co, c.slot));
    const wEl = document.getElementById("ed-w"), rEl = document.getElementById("ed-r");
    if (wEl) d.w = wEl.value.trim() === "" ? null : App.numOf(wEl.value);
    if (rEl) { const r = App.numOf(rEl.value); d.r = r == null ? null : Math.round(r); }
    const on = document.querySelector(".opt.on");
    if (on) d.rir = Number(on.dataset.v);
    return Object.assign({ ctx: c }, d);
  }
  function keepDraft(d) { S.change((x) => { x.ui.edit = { sid: d.sid, at: d.at, i: d.i, w: d.w, r: d.r, rir: d.rir }; }, { local: true, quiet: true }); }

  App.on("start", (el) => start(el.dataset.key, false));
  App.on("startEasy", (el) => {
    App.sheet('<h2 class="h2">Easy session</h2><p>Half the sets, and every set stops 3 reps short of failure. The plan says to take one only if your joints ache or your reps drop two sessions in a row.</p>' +
      '<button type="button" class="btn big go" data-act="startEasyGo" data-key="' + el.dataset.key + '">Start the easy session</button><button type="button" class="btn" data-act="closeSheet">Cancel</button>');
  });
  App.on("startEasyGo", (el) => start(el.dataset.key, true));
  App.on("startOther", (el) => {
    const key = el.dataset.key, plan = E.build(key, U.today(), { extraSets: st().settings.extraSets });
    App.sheet('<h2 class="h2">' + esc(plan.name) + '</h2><div class="placard">' + slotList(plan) + "</div>" +
      '<button type="button" class="btn big go" data-act="start" data-key="' + key + '">Start it today</button>' +
      (key === "topup" ? "" : '<button type="button" class="btn" data-act="startEasyGo" data-key="' + key + '">Start it as an easy session</button>') +
      '<button type="button" class="btn quiet" data-act="closeSheet">Cancel</button>');
  });
  App.on("prevEx", () => goTo((st().ui.at || 0) - 1));
  App.on("nextEx", () => goTo((st().ui.at || 0) + 1));
  App.on("jump", (el) => goTo(Number(el.dataset.i)));
  App.on("finish", () => {
    const sess = active(); if (!sess) return;
    const left = sess.items.filter((it) => !it.skip && it.kind !== "prep" && doneCount(it) < it.planned).length;
    if (!left) return finish();
    App.sheet('<h2 class="h2">Finish now?</h2><p>' + left + (left === 1 ? " exercise still has" : " exercises still have") + " sets to do. What you've logged is kept either way.</p>" +
      '<button type="button" class="btn big solid" data-act="finishGo">Finish the session</button><button type="button" class="btn" data-act="closeSheet">Keep going</button>');
  });
  App.on("finishGo", () => { App.closeSheet(); finish(); });
  App.on("overview", () => {
    const sess = active(); if (!sess) return;
    const plan = planFor(sess);
    App.sheet('<h2 class="h2">' + esc(plan.name) + '</h2><div class="placard">' + sess.items.map((it, i) =>
      '<button type="button" class="item' + (it.skip || doneCount(it) >= it.planned ? " done" : "") + '" data-act="jump" data-i="' + i + '"><span>' + (i + 1) + ". " + esc(P().exercises[it.ex].name) + '</span><span class="v">' +
      (it.skip ? "Skipped" : doneCount(it) + " of " + it.planned) + "</span></button>").join("") + "</div>" +
      (plan.extras.length ? '<button type="button" class="btn" data-act="addExtras">Add the optional extras</button>' : "") +
      '<button type="button" class="btn" data-act="addExList">Add another exercise</button>' +
      '<div class="field"><label for="sessnote">Note for this session</label><textarea id="sessnote" data-focus="no" data-chg="setSessNote" placeholder="Cut short, felt strong, gym was packed">' + esc(sess.note || "") + "</textarea></div>" +
      '<button type="button" class="btn solid" data-act="finish">Finish session</button><button type="button" class="btn quiet" data-act="discard">Throw this session away</button>');
  });
  App.on("addExtras", () => {
    const sess = active(); if (!sess) return;
    const plan = planFor(sess);
    S.change((x) => { const z = x.sessions[sess.id]; plan.extras.forEach((sl) => { if (!z.items.some((it) => it.slot === sl.i)) z.items.push({ slot: sl.i, kind: "extra", planEx: sl.ex, ex: sl.ex, planned: sl.sets, sets: [], skip: false, note: "" }); }); z.u = S.now(); }, { quiet: true });
    App.closeSheet(); App.render(); App.toast("Extras added to the end.");
  });
  App.on("addExList", () => {
    const sess = active(); if (!sess) return;
    const have = sess.items.map((it) => it.ex);
    const ids = Object.keys(P().exercises).filter((id) => have.indexOf(id) < 0 && (P().exercises[id].main || []).length).sort((a, b) => P().exercises[a].name.localeCompare(P().exercises[b].name));
    const groups = (P().muscles || []).map((m) => [m, ids.filter((id) => P().exercises[id].main[0] === m)]).filter((g) => g[1].length);
    const rest = ids.filter((id) => !groups.some((g) => g[1].indexOf(id) >= 0)); // anything the plan's muscle list doesn't name
    if (rest.length) groups.push([groups.length ? "Other" : "All exercises", rest]);
    App.sheet('<div class="between"><h2 class="h2">Add an exercise</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div><p class="small">For anything you did that isn\'t in today\'s session. It joins the end of the list with 2 sets of 8 to 12.</p>' +
      groups.map((g) => '<span class="lab">' + esc(g[0]) + '</span><div class="placard">' +
        g[1].map((id) => '<button type="button" class="item" data-act="addEx" data-ex="' + id + '"><span>' + esc(P().exercises[id].name) + '</span><span class="tiny">' + esc(EQUIP[P().exercises[id].equip] || "") + "</span></button>").join("") + "</div>").join(""));
  });
  App.on("addEx", (el) => {
    const sess = active(); if (!sess) return;
    const ex = el.dataset.ex; if (!P().exercises[ex]) return;
    S.change((x) => { const z = x.sessions[sess.id]; z.items.push({ slot: 200 + z.items.length, kind: "added", planEx: ex, ex, planned: 2, sets: [], skip: false, note: "" }); z.u = S.now(); x.ui.at = z.items.length - 1; x.ui.edit = null; }, { quiet: true });
    App.closeSheet(); window.scrollTo(0, 0); App.render();
  });
  App.on("discard", () => {
    App.sheet('<h2 class="h2">Throw this session away?</h2><p>Every set logged in it is removed. This can\'t be undone.</p>' +
      '<button type="button" class="btn big solid" data-act="discardGo">Yes, throw it away</button><button type="button" class="btn" data-act="closeSheet">Keep it</button>');
  });
  App.on("discardGo", () => {
    const sess = active(); if (!sess) return;
    Sound.cancel(); Wake.off(); Alert.cancel();
    S.change((x) => { x.sessions[sess.id] = { id: sess.id, del: true, u: S.now() }; x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
    App.closeSheet(); App.render();
  });

  App.on("editSet", (el) => {
    const c = cur(); if (!c) return;
    const i = Number(el.dataset.i), done = c.item.sets[i] && c.item.sets[i].t;
    const e = st().ui.edit;
    if (e && e.sid === c.sess.id && e.at === c.at && e.i === i) { S.change((x) => { x.ui.edit = null; }, { local: true, quiet: true }); App.render(); return; }
    if (!done && doneCount(c.item) < i) { App.toast("Do set " + (doneCount(c.item) + 1) + " first."); return; }
    const co = E.coach(st(), c.sess.key, c.slot, c.item.ex, c.sess.id, c.sess.date);
    S.change((x) => { x.ui.edit = null; }, { local: true, quiet: true });
    keepDraft(draft(c.sess, c.at, i, c.item, co, c.slot));
    App.render();
  });
  App.onChange("edit", () => { const d = readDraft(); if (d) keepDraft(d); });
  App.on("stepW", (el) => {
    const d = readDraft(); if (!d) return;
    const inc = E.incFor(st(), d.ctx.item.ex), dir = Number(el.dataset.d);
    d.w = Math.max(0, Math.round(((d.w == null ? 0 : d.w) + dir * inc) * 4) / 4);
    keepDraft(d);
    const box = document.getElementById("ed-w"); if (box) box.value = U.num(d.w);
  });
  App.on("stepR", (el) => {
    const d = readDraft(); if (!d) return;
    d.r = Math.max(0, (d.r == null ? 0 : d.r) + Number(el.dataset.d));
    keepDraft(d);
    const box = document.getElementById("ed-r"); if (box) box.value = d.r;
  });
  App.on("setRir", (el) => {
    document.querySelectorAll(".opt").forEach((b) => b.classList.toggle("on", b === el));
    const d = readDraft(); if (d) keepDraft(d);
  });
  App.on("doneSet", () => {
    const d = readDraft(); if (!d) return;
    const c = d.ctx;
    if (!d.r || d.r < 1) { App.toast("Enter the reps you got."); const b = document.getElementById("ed-r"); if (b) b.focus(); return; }
    if (d.w == null) {
      if (isBody(c.ex) || c.item.kind === "prep") d.w = 0; // warm-ups can be ticked without a weight
      else { App.toast("Enter the weight first."); const b = document.getElementById("ed-w"); if (b) b.focus(); return; }
    }
    const was = c.item.sets[d.i] && c.item.sets[d.i].t;
    const nowDone = doneCount(c.item) + (was ? 0 : 1);
    const lastOfAll = c.at === c.sess.items.length - 1 && nowDone >= c.item.planned;
    const rest = was || lastOfAll ? 0 : c.slot.rest || 0;
    const moveOn = !was && nowDone >= c.item.planned && c.at < c.sess.items.length - 1;
    let label = "";
    if (rest) {
      if (nowDone < c.item.planned) label = "Rest, then set " + (nowDone + 1);
      else { const nx = c.sess.items[c.at + 1]; label = "Rest, then " + (nx ? P().exercises[nx.ex].name.toLowerCase() : "you're done"); }
    }
    S.change((x) => {
      const it = x.sessions[c.sess.id].items[c.at];
      it.sets[d.i] = { w: d.w, r: d.r, rir: c.slot.rir ? d.rir : null, t: was || Date.now() };
      x.sessions[c.sess.id].u = S.now();
      x.ui.edit = null;
      if (rest) x.ui.timer = { end: Date.now() + rest * 1000, total: rest, label, rang: false, note: nowDone < c.item.planned ? c.ex.name + ": set " + (nowDone + 1) + " of " + c.item.planned : c.sess.items[c.at + 1] ? "Next: " + P().exercises[c.sess.items[c.at + 1].ex].name : "Last set done" };
      if (moveOn) x.ui.at = c.at + 1;
    }, { quiet: true });
    if (rest) {
      Sound.arm(rest);
      const nx = c.sess.items[c.at + 1];
      const tm = st().ui.timer; // the alert goes at the same moment the on-screen timer ends
      Alert.arm(tm ? tm.end : Date.now() + rest * 1000, nowDone < c.item.planned ? c.ex.name + ": set " + (nowDone + 1) + " of " + c.item.planned : nx ? "Next: " + P().exercises[nx.ex].name : "Last set done");
    } else if (!was) Alert.cancel();
    // a new best on this exercise, said straight away
    let best = "";
    if (!was && c.item.kind !== "prep") {
      const old = E.history(st(), c.item.ex, null, c.sess.id).reduce((a, h) => a.concat(h.sets), []);
      const mine = E.doneSets(st().sessions[c.sess.id].items[c.at]).filter((x, i) => i !== d.i || true);
      const score = (x) => E.e1rm(x.w || 0, x.r), now = score({ w: d.w, r: d.r });
      const others = mine.filter((x) => !(x.w === d.w && x.r === d.r)).concat(old);
      if (old.length && others.every((x) => now > score(x) + 0.001)) best = "New best: " + wLabel(d.w, c.ex) + " for " + d.r + ". ";
    }
    if (moveOn) { window.scrollTo(0, 0); App.toast(best + c.ex.name + " done. Next: " + P().exercises[c.sess.items[c.at + 1].ex].name.toLowerCase() + ".", best ? 4200 : 2600); }
    else if (best) App.toast(best.trim(), 3600);
    App.render();
    tick();
  });
  App.on("undoSet", () => {
    const d = readDraft(); if (!d) return;
    const c = d.ctx;
    S.change((x) => { const it = x.sessions[c.sess.id].items[c.at]; it.sets.splice(d.i, 1); x.sessions[c.sess.id].u = S.now(); x.ui.edit = null; }, { quiet: true });
    App.render();
  });
  App.on("unskip", () => { const c = cur(); if (!c) return; S.change((x) => { x.sessions[c.sess.id].items[c.at].skip = false; x.sessions[c.sess.id].u = S.now(); }, { quiet: true }); App.render(); });

  App.on("more", () => {
    const c = cur(); if (!c) return;
    const opts = swapOptions(slotOf(c.plan, c.item), c.item);
    const inc = E.incFor(st(), c.item.ex);
    let h = '<h2 class="h2">' + esc(c.ex.name) + "</h2>";
    h += '<div class="wrap">' + (opts.length > 1 ? '<button type="button" class="btn" data-act="swapList">' + App.icon("swap") + "<span>Swap it</span></button>" : "") + '<button type="button" class="btn" data-act="addSet">Add a set</button>' +
      (c.item.planned > 1 && doneCount(c.item) < c.item.planned ? '<button type="button" class="btn" data-act="dropSet">One set fewer</button>' : "") +
      '<button type="button" class="btn" data-act="skip">Skip this exercise</button></div>';
    if (!isBody(c.ex) || true) {
      h += '<div class="field"><label for="inc">Smallest weight jump on this one, kg</label><select id="inc" data-chg="setInc">' + [0.5, 1, 1.25, 2, 2.5, 5, 10].map((v) => "<option" + (v === inc ? " selected" : "") + ">" + v + "</option>").join("") + "</select></div>";
    }
    h += '<div class="field"><label for="exnote">Note for this exercise today</label><textarea id="exnote" data-focus="no" data-chg="setNote" placeholder="Seat height, pin position, how it felt">' + esc(c.item.note || "") + "</textarea></div>" +
      '<button type="button" class="btn solid" data-act="closeSheet">Close</button>';
    App.sheet(h);
  });
  /* Busy? Swap: the plan's pick and its stand-ins, with what each one needs. */
  App.on("swapList", () => {
    const c = cur(); if (!c) return;
    if (doneCount(c.item)) { App.toast("You've already logged sets here, so it can't be swapped now."); return; }
    const opts = swapOptions(slotOf(c.plan, c.item), c.item);
    const kept = (st().settings.swap || {})[c.sess.key + ":" + c.item.slot];
    App.sheet('<div class="between"><h2 class="h2">Do this instead</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>' +
      '<p class="small">Same muscles, different equipment.</p><div class="placard">' + opts.map((id) => {
        const x = P().exercises[id];
        const mark = id === c.item.ex ? "Now" : id === c.item.planEx ? "Plan's pick" : id === kept ? "Your usual" : "";
        return '<button type="button" class="item pick" data-act="swapPick" data-ex="' + id + '">' +
          (x.pic ? '<img class="thumb" src="media/' + x.pic + "-" + (x.one || "start") + '.webp" alt="">' : '<span class="thumb"></span>') +
          '<span class="grow2"><span style="font-weight:600">' + esc(x.name) + '</span><span class="tiny">' + esc(EQUIP[x.equip] || "") + "</span></span>" +
          (mark ? '<span class="tag">' + mark + "</span>" : "") + "</button>";
      }).join("") + "</div>");
  });
  App.on("swapPick", (el) => {
    const c = cur(); if (!c) return;
    const to = el.dataset.ex, x = P().exercises[to];
    if (!x || to === c.item.ex) { App.closeSheet(); return; }
    if (to === c.item.planEx) return applySwap(to, true); // back to the plan's pick: nothing to choose
    App.sheet('<h2 class="h2">' + esc(x.name) + "</h2><p>Use it just for today, or every time this session comes up?</p>" +
      '<button type="button" class="btn big go" data-act="swapGo" data-ex="' + esc(to) + '" data-keep="0">Just today</button>' +
      '<button type="button" class="btn big" data-act="swapGo" data-ex="' + esc(to) + '" data-keep="1">From now on</button>' +
      '<button type="button" class="btn quiet" data-act="swapList">Back</button>');
  });
  function applySwap(to, keep) {
    const c = cur(); if (!c || !P().exercises[to]) return;
    if (doneCount(c.item)) { App.toast("You've already logged sets here, so it can't be swapped now."); return; }
    const k = c.sess.key + ":" + c.item.slot;
    S.change((x) => {
      x.sessions[c.sess.id].items[c.at].ex = to; x.sessions[c.sess.id].u = S.now(); x.ui.edit = null;
      if (keep) {
        x.settings.swap = x.settings.swap || {};
        if (to === c.item.planEx) delete x.settings.swap[k]; else x.settings.swap[k] = to;
        x.settings.u = S.now();
      }
    }, { quiet: true });
    App.closeSheet(); window.scrollTo(0, 0); App.render();
    App.toast(to === c.item.planEx ? "Back to the plan's pick." : keep ? "Swapped. It'll start on this one from now on." : "Swapped for today.");
  }
  App.on("swapGo", (el) => applySwap(el.dataset.ex, el.dataset.keep === "1"));
  App.on("addSet", () => { const c = cur(); if (!c) return; S.change((x) => { const it = x.sessions[c.sess.id].items[c.at]; it.planned += 1; it.skip = false; x.sessions[c.sess.id].u = S.now(); }, { quiet: true }); App.closeSheet(); App.render(); });
  App.on("dropSet", () => { const c = cur(); if (!c) return; S.change((x) => { const it = x.sessions[c.sess.id].items[c.at]; it.planned = Math.max(Math.max(1, doneCount(it)), it.planned - 1); x.sessions[c.sess.id].u = S.now(); x.ui.edit = null; }, { quiet: true }); App.closeSheet(); App.render(); });
  App.on("skip", () => { const c = cur(); if (!c) return; S.change((x) => { x.sessions[c.sess.id].items[c.at].skip = true; x.sessions[c.sess.id].u = S.now(); x.ui.edit = null; }, { quiet: true }); App.closeSheet(); App.render(); });
  App.onChange("setInc", (el) => { const c = cur(); if (!c) return; S.change((x) => { x.settings.inc = x.settings.inc || {}; x.settings.inc[c.item.ex] = Number(el.value); x.settings.u = S.now(); }, { quiet: true }); });
  App.onChange("setSessNote", (el) => { const sess = active(); if (!sess) return; S.change((x) => { x.sessions[sess.id].note = el.value.trim().slice(0, 500); x.sessions[sess.id].u = S.now(); }, { quiet: true }); });
  App.onChange("setNote", (el) => { const c = cur(); if (!c) return; S.change((x) => { x.sessions[c.sess.id].items[c.at].note = el.value.trim().slice(0, 500); x.sessions[c.sess.id].u = S.now(); }, { quiet: true }); });

  /* ---------- your own clips ---------- */
  let filmFor = null;
  App.on("film", (el) => { filmFor = el.dataset.ex; const p = document.getElementById("pick-video"); p.value = ""; p.click(); });
  document.addEventListener("change", async (e) => {
    if (e.target.id !== "pick-video" || !filmFor) return;
    const f = e.target.files && e.target.files[0], exId = filmFor;
    filmFor = null;
    if (!f) return;
    if (f.size > 120 * 1024 * 1024) { App.toast("That clip is too big. Keep it to about 10 seconds.", 4000); return; }
    const ext = (/\.([a-z0-9]{2,4})$/i.exec(f.name || "") || [, /quicktime/.test(f.type) ? "mov" : "mp4"])[1].toLowerCase();
    const path = "clips/" + exId + "-" + Date.now().toString(36) + "." + ext;
    const old = st().clips[exId];
    try { await S.putFile(path, f); } catch (err) { App.toast("The phone couldn't keep that clip: " + (err && err.message ? err.message : "no room")); return; }
    if (old && old.path) { S.dropUrl(old.path); S.delFile(old.path); }
    S.change((x) => { x.clips[exId] = { path, type: f.type || "", size: f.size, u: S.now() }; if (x.ui.hideClip) delete x.ui.hideClip[exId]; }, { quiet: true });
    App.closeSheet(); App.render(); App.toast("Clip saved. It plays here from now on.");
  });
  App.on("clipMenu", (el) => {
    const exId = el.dataset.ex, hide = (st().ui.hideClip || {})[exId];
    App.sheet('<h2 class="h2">Your clip</h2><div class="stack"><button type="button" class="btn" data-act="film" data-ex="' + esc(exId) + '">' + App.icon("camera") + "<span>Film a new one</span></button>" +
      '<button type="button" class="btn" data-act="clipToggle" data-ex="' + esc(exId) + '">' + (hide ? "Show my clip" : "Show the pictures instead") + "</button>" +
      '<button type="button" class="btn" data-act="clipDelete" data-ex="' + esc(exId) + '">Delete my clip</button><button type="button" class="btn solid" data-act="closeSheet">Close</button></div>');
  });
  App.on("clipToggle", (el) => { const exId = el.dataset.ex; S.change((x) => { x.ui.hideClip = x.ui.hideClip || {}; if (x.ui.hideClip[exId]) delete x.ui.hideClip[exId]; else x.ui.hideClip[exId] = true; }, { local: true, quiet: true }); App.closeSheet(); App.render(); });
  App.on("clipDelete", (el) => {
    const exId = el.dataset.ex, c = st().clips[exId];
    if (c && c.path) { S.dropUrl(c.path); S.delFile(c.path); }
    S.change((x) => { x.clips[exId] = { del: true, u: S.now() }; }, { quiet: true });
    App.closeSheet(); App.render(); App.toast("Clip deleted. The pictures are back.");
  });
  /* If a clip won't play on this phone, fall back to the pictures. */
  App.afterRender((root) => {
    root.querySelectorAll("video[data-clip]").forEach((v) => {
      const back = () => { const exId = v.dataset.clip; S.change((x) => { x.ui.hideClip = x.ui.hideClip || {}; x.ui.hideClip[exId] = true; }, { local: true, quiet: true }); App.render(); };
      v.addEventListener("error", back, { once: true });
      v.addEventListener("nofile", back, { once: true });
    });
  });

  /* ---------- rest timer ---------- */
  function tick() {
    const host = document.getElementById("timer"), view = document.getElementById("view"), t = st().ui.timer;
    if (!t || !active() || App.tab !== "train") {
      if (!host.hidden) { host.hidden = true; host.innerHTML = ""; view.classList.remove("resting"); }
      if (t && !active()) S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true });
      return;
    }
    const left = (t.end - Date.now()) / 1000;
    if (left <= -6) { S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true }); return tick(); }
    // You're looking at the app as the rest ends, so the lock-screen alert isn't needed: call it off.
    if (left <= 3 && left > 0 && !t.off && document.visibilityState === "visible") { S.change((x) => { if (x.ui.timer) x.ui.timer.off = true; }, { local: true, quiet: true }); Alert.cancel(); }
    const over = left <= 0;
    if (over && !t.rang) {
      S.change((x) => { if (x.ui.timer) x.ui.timer.rang = true; }, { local: true, quiet: true });
      try { if (navigator.vibrate) navigator.vibrate([220, 120, 220]); } catch (e) {}
      const a = document.activeElement;
      if (!App.sheetOpen() && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) App.render(); // rest is over: open the next set
    }
    if (host.hidden || !host.firstChild) {
      host.innerHTML = '<div class="caution"><div><div class="grow"><span class="lab" id="t-label" style="color:#16181B"></span><div class="rowx" style="align-items:baseline;gap:6px"><span class="big" id="t-big"></span><span class="small" id="t-of" style="font-weight:500;color:#16181B"></span></div><div class="bar"><i id="t-bar"></i></div></div>' +
        '<div class="rowx"><button type="button" class="tbtn" data-act="timerAdd">+30 s</button><button type="button" class="tbtn solid" data-act="timerSkip" id="t-skip">Skip</button></div></div></div>';
      host.hidden = false; view.classList.add("resting");
    }
    host.classList.toggle("done", over);
    document.getElementById("t-label").textContent = over ? t.label.replace(/^Rest, then /, "Rest over: ") : t.label;
    document.getElementById("t-big").textContent = over ? "Go" : U.mmss(left);
    document.getElementById("t-of").textContent = over ? "" : "of " + U.mmss(t.total);
    document.getElementById("t-bar").style.width = U.clamp((1 - left / t.total) * 100, 0, 100) + "%";
    document.getElementById("t-skip").textContent = over ? "OK" : "Skip";
  }
  /* Leaving the app in the last few seconds of a rest, after the alert was called off: set it again. */
  document.addEventListener("visibilitychange", () => {
    const t = S.get() && st().ui.timer;
    if (document.visibilityState !== "hidden" || !t || !t.off || t.end - Date.now() < 1000) return;
    S.change((x) => { if (x.ui.timer) x.ui.timer.off = false; }, { local: true, quiet: true });
    Alert.arm(t.end, t.note || "Back to it");
  });
  App.on("timerAdd", () => {
    const t = st().ui.timer; if (!t) return;
    const end = Math.max(t.end, Date.now()) + 30000;
    S.change((x) => { x.ui.timer = { end, total: t.total + 30, label: t.label, rang: false, note: t.note }; }, { local: true, quiet: true });
    Sound.arm((end - Date.now()) / 1000);
    Alert.arm(end, t.note || "Back to it");
    tick();
  });
  App.on("timerSkip", () => { Sound.cancel(); Alert.cancel(); S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true }); tick(); if (!App.sheetOpen()) App.render(); });

  App.on("openSession", (el) => { if (window.RCProgress) window.RCProgress.openSession(el.dataset.id); });

  /* Open a finished session again to fix a set. It keeps its own date and finishing time. */
  function reopen(id) {
    const z = st().sessions[id];
    if (!z || z.del) return false;
    if (active()) { App.toast("Finish the session you have open first."); return false; }
    S.change((x) => { const y = x.sessions[id]; y.endWas = y.end; y.end = null; y.u = S.now(); x.ui.active = id; x.ui.at = 0; x.ui.edit = null; x.ui.timer = null; }, { quiet: true });
    App.closeSheet(); App.go("train");
    return true;
  }

  window.RCTrain = { active, start, tick, Wake, wLabel, summary, setsLine, isBody, reopen };
})();

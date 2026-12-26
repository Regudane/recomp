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
  /*
    A session left open from an earlier day, with nothing logged in it for 3 hours: Today asks what to do with it.
    One that simply runs past midnight is left alone. Also an unfinished session that came back with a restored log.
  */
  const QUIET = 3 * 3600000;
  function lastLogged(sess) { return sess.items.reduce((a, it) => it.sets.reduce((b, x) => (x && x.t > b ? x.t : b), a), 0); }
  function leftOpen() {
    const a = active();
    if (!a) return S.strayOpen();
    const kept = st().ui.carry && st().ui.carry.id === a.id ? st().ui.carry.at : 0;
    return a.date < U.today() && Date.now() - Math.max(lastLogged(a), a.start || 0, kept) >= QUIET ? a : null;
  }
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
  const allDoneOn = (it) => it.skip || doneCount(it) >= it.planned;
  /*
    The next exercise with sets left, or -1. It looks further down the list first, then back at the top for anything
    he passed over (a warm-up he passed over is left alone).
  */
  function nextOpen(sess, at) {
    const after = sess.items.findIndex((it, i) => i > at && !allDoneOn(it));
    return after >= 0 ? after : sess.items.findIndex((it, i) => i < at && it.kind !== "prep" && !allDoneOn(it));
  }
  /* Where the Next button goes: the next one down the list with sets left, or once this one is finished, anywhere with sets left.
     In a past session reopened to fix a set (endWas is its old finishing time), Next steps through every exercise. */
  function nextFrom(sess, at) {
    if (sess.endWas) return at + 1 < sess.items.length ? at + 1 : -1;
    const n = nextOpen(sess, at);
    return n > at || (n >= 0 && allDoneOn(sess.items[at])) ? n : at + 1 < sess.items.length ? at + 1 : -1;
  }
  /* What the rest is for, worked out from the exercise on screen, so it stays right after a skip, a swap or a jump. */
  function restFor(sess, at) {
    let it = sess.items[at], n = doneCount(it) + 1;
    if (allDoneOn(it)) { const j = nextOpen(sess, at); if (j < 0) return { label: "Rest, then you're done", note: "Last set done" }; it = sess.items[j]; n = doneCount(it) + 1; }
    const name = P().exercises[it.ex].name;
    return n > 1 ? { label: "Rest, then set " + n, note: name + ": set " + n + " of " + it.planned } : { label: "Rest, then " + name.toLowerCase(), note: "Next: " + name };
  }
  function setsLine(n, slot, ex) { return n + (n === 1 ? " set of " : " sets of ") + repsLabel(slot) + (ex && ex.side ? " each side" : ""); }
  const EQUIP = { dumbbell: "Dumbbells", machine: "Machine", cable: "Cable", body: "Body weight", band: "Band", barbell: "Barbell" };
  /* The tag on a lift the plan leaves out for now (plan.hold: which lifts, until when if there is a date, and the words). */
  function heldTag(id) {
    const h = P().hold;
    return h && h.tag && (h.lifts || []).indexOf(id) >= 0 && (!h.until || U.today() < h.until) ? '<span class="held">' + esc(h.tag) + "</span>" : "";
  }
  /* The plan's pick for a slot plus its swaps, in order, without repeats. */
  function swapOptions(base, item) { return [item.planEx].concat(base.alts || []).filter((v, i, a) => P().exercises[v] && a.indexOf(v) === i); }
  /* The tip that goes with the exercise on screen: the plan's note for its own pick, the exercise's own note for a swap. */
  function tipFor(slot, item, ex) { return item.ex === slot.ex ? slot.note || ex.note || "" : ex.note || ""; }
  /* The plan's stop rule for his shoulder (coach-lead's words), shown wherever push-ups come up. */
  const STOP = { "push-up": "Stop if your shoulder feels loose, slips or clunks. Leave push-ups out today." };
  /* Which gym sessions have been done since Monday. */
  function doneThisWeek(s, d) {
    const mon = U.monday(d), out = {};
    E.sessionsSorted(s).forEach((x) => { if (x.end && x.date >= mon && x.date <= d) out[x.key] = true; });
    return out;
  }
  /* Lighter sets before the first exercise for a muscle. Worked out from today's working weight. */
  const LIGHTER = "Warm up with 1 or 2 lighter sets first. They don't count.";
  function warmupText(sess, at, item, ex, c) {
    if (item.kind === "prep" || item.skip || doneCount(item) || isBody(ex)) return "";
    const mine = ex.main || [];
    if (!mine.length) return "";
    const earlier = sess.items.slice(0, at).some((it) => it.kind !== "prep" && !it.skip && ((P().exercises[it.ex] || {}).main || []).some((m) => mine.indexOf(m) >= 0));
    if (earlier) return "";
    const w = c.targets[0] && c.targets[0].w;
    if (!w || w < 6) return c.kind === "first" || c.kind === "guess" ? LIGHTER : "";
    const fit = (x) => Math.max(E.stepFrom(st(), item.ex, 0, 1), E.fitDown(st(), item.ex, x));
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
  /* The plan's own line on how to warm up for this session. */
  const warmLine = (plan) => (plan.warmup ? '<span class="small">' + esc(plan.warmup) + "</span>" : "");
  function summary(sess) {
    const sets = sess.items.reduce((a, it) => a + (it.kind === "prep" ? 0 : doneCount(it)), 0);
    return sets + (sets === 1 ? " set" : " sets") + (sess.end && sess.start ? ", " + U.mins(sess.end - sess.start) + " min" : "");
  }
  const clock = (ms) => { const d = new Date(ms), h = d.getHours(); return (h % 12 || 12) + ":" + U.pad(d.getMinutes()) + (h < 12 ? " am" : " pm"); };
  function openCard(z, d) {
    const n = z.items.reduce((a, it) => a + doneCount(it), 0), t = lastLogged(z), today = z.date === d, day = U.nice(z.date);
    const far = U.daysBetween(z.date, d) > 6, name = far ? day.replace(/^\S+ /, "") : U.dayName(z.date);
    const title = today ? "Today's session is still open" : far ? "Your " + name + " session is still open" : name + "'s session is still open";
    const line = !n ? "Nothing was logged in it." : n === 1 ? "1 set logged, at " + clock(t) + "." : n + " sets logged. The last was at " + clock(t) + ".";
    const btn = (act, text, go) => '<button type="button" class="btn big' + (go ? " go" : "") + '" data-act="' + act + '" data-id="' + esc(z.id) + '">' + esc(text) + "</button>";
    const shut = btn("openClose", !n ? "Close it" : today ? "Finish it" : "Finish " + (far ? "it" : name + "'s session"), !today || !n) + (n ? '<span class="small">It ends at your last set, so the length is right.</span>' : "");
    const carry = btn("openCarry", "Carry on with it", today) + (today ? "" : '<span class="small">New sets count for ' + esc(day) + ".</span>");
    return '<section class="placard" id="left-open"><div class="strip"><h2 class="h2">' + esc(title) + '</h2></div><div class="pad"><span>' + esc(line) + "</span>" + (!n ? shut : today ? carry + shut : shut + carry) + "</div></section>";
  }
  App.on("openClose", (el) => {
    Sound.cancel(); Alert.cancel(); Wake.off();
    const told = sendTold(el.dataset.id), z = S.closeSession(el.dataset.id);
    S.change((x) => { x.ui.timer = null; x.ui.edit = null; x.ui.carry = null; }, { local: true, quiet: true });
    App.render();
    if (z) App.toast((z.date === U.today() ? "Today" : U.daysBetween(z.date, U.today()) > 6 ? U.nice(z.date).replace(/^\S+ /, "") : U.dayName(z.date)) + "'s session is saved" + (z.start && z.end ? ": " + U.mins(z.end - z.start) + " min." : ".") + (told ? " " + told : ""), 4000);
    else if (told) App.toast(told, 4000);
    if (window.RCSync) window.RCSync.soon(800);
  });
  App.on("openCarry", (el) => {
    const id = el.dataset.id;
    if (st().ui.active !== id && !S.resumeSession(id)) return;
    S.change((x) => { x.ui.carry = { id, at: Date.now() }; }, { local: true, quiet: true });
    Wake.on(); window.scrollTo(0, 0); App.render();
  });
  function home() {
    const open = leftOpen();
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
    if (open) h += openCard(open, d);
    else if (key && doneKeys.indexOf(key) < 0) {
      const plan = E.build(key, d, { extraSets: s.settings.extraSets });
      h += '<section class="placard"><div class="strip"><h2 class="h2">' + esc(plan.name) + '</h2><span class="sub">' + esc(key === "topup" ? "Optional, about 6 minutes" : plan.where) + "</span></div>" +
        slotList(plan) + '<div class="pad rule"><button type="button" class="btn big go" data-act="start" data-key="' + key + '">Start session</button>' +
        (key === "topup" ? "" : '<button type="button" class="btn quiet" data-act="startEasy" data-key="' + key + '">Joints aching or reps dropping? Start an easy session</button>') + warmLine(plan) + "</div></section>";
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
    if (leftOpen()) { App.closeSheet(); App.toast("Answer the open session on Today first."); return; }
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
    const told = sendTold(sess.id);
    if (!any) {
      S.change((x) => { delete x.sessions[sess.id]; x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
      App.closeSheet(); App.render(); App.toast(told ? "Nothing was logged. " + told : "Nothing was logged, so nothing was saved.", told ? 4000 : 0);
      return;
    }
    const best = bests(sess);
    Alert.cancel();
    S.change((x) => { const z = x.sessions[sess.id]; const t = lastLogged(z); z.end = z.endWas || (Date.now() - t >= QUIET ? t : Date.now()); delete z.endWas; z.u = S.now(); x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
    const done = st().sessions[sess.id];
    App.render();
    App.sheet('<h2 class="h2">Session saved</h2><div class="placard"><div class="item"><span>' + esc(P().sessions[done.key].name) + '</span><span class="v">' + esc(summary(done)) + "</span></div>" +
      (best.length ? best.map((b) => '<div class="item"><span>New best</span><span class="small">' + esc(b) + "</span></div>").join("") : "") + "</div>" +
      '<button type="button" class="btn big solid" data-act="closeSheet">Done</button>');
    if (told) App.toast(told, 4000);
    if (window.RCSync) window.RCSync.soon(800);
  }

  /* ---------- the session screen ---------- */
  function picsHtml(exId, low) {
    const ex = P().exercises[exId], clip = st().clips[exId], hide = (st().ui.hideClip || {})[exId], small = low ? " low" : "";
    if (clip && !clip.del && clip.path && !hide) {
      return '<div class="pics one' + small + '"><figure><video data-file="' + esc(clip.path) + '" data-clip="' + esc(exId) + '" muted loop playsinline preload="auto"></video><figcaption><span class="tag">Your clip</span></figcaption></figure></div>';
    }
    if (!ex.pic) return '<div class="nopic">No picture for this one. Film your own and it shows here.</div>';
    if (ex.one) return '<div class="pics one' + small + '"><figure><img src="media/' + ex.pic + "-" + ex.one + '.webp" alt="' + esc(ex.name) + '"></figure></div>';
    return '<div class="pics' + small + '"><figure><img src="media/' + ex.pic + '-start.webp" alt="' + esc(ex.name) + ', start position"><figcaption><span class="tag">Start</span></figcaption></figure>' +
      '<figure><img src="media/' + ex.pic + '-peak.webp" alt="' + esc(ex.name) + ', halfway through the rep"><figcaption><span class="tag">Halfway</span></figcaption></figure></div>';
  }
  /*
    What the engine says after the set he logged last on a lift: go up, drop, stay, or that the weight looks off for him.
    It carries the next set's weight and reps. Worked out each time, never kept. Nothing while he fixes an old session.
  */
  const nextSet = (sess, at) => (sess.endWas || sess.items[at].skip ? null : E.nextSet(st(), sess, at));
  const isNote = (n) => !!n && ["heavy", "easy", "hard", "strong"].indexOf(n.kind) >= 0;
  /* The lift he logged last, by when each set was ticked, or -1. */
  function lastLift(sess) { return sess.items.reduce((a, it, k) => { const t = it.sets.reduce((b, x) => (x && x.t > b ? x.t : b), 0); return t > a[1] ? [k, t] : a; }, [-1, 0])[0]; }
  function draft(sess, at, i, item, c, slot) {
    const e = st().ui.edit;
    if (e && e.sid === sess.id && e.at === at && e.i === i) return e;
    const done = item.sets[i];
    if (done && done.t) return { sid: sess.id, at, i, w: done.w, r: done.r, rir: done.rir };
    const t = c.targets[Math.min(i, c.targets.length - 1)] || {};
    const prev = item.sets[i - 1];
    const nx = prev && prev.t ? nextSet(sess, at) : null;
    const w = nx ? nx.w : prev && prev.t ? prev.w : t.w;
    const r = nx && nx.aim != null ? nx.aim : t.aim != null ? t.aim : prev && prev.t ? prev.r : slot.reps === "max" ? null : slot.reps[0];
    return { sid: sess.id, at, i, w: w == null || (slot.kind === "prep" && !w) ? null : w, r, rir: slot.rir ? slot.rir[1] : null };
  }
  /* Which set an entry box belongs to. A box can report its number late, when the card has already moved on (see "edit"). */
  function setKey(sess, at, i) { const it = sess.items[at], x = it.sets[i]; return [sess.id, at, i, it.ex, x && x.t ? "done" : "open"].join(":"); }
  function editorHtml(d, ex, slot, isDone, key) {
    const rirs = slot.rir ? '<div class="step"><span class="lab">Reps left in reserve</span><div class="opts">' +
      [0, 1, 2, 3, 4].map((v) => '<button type="button" class="opt' + (d.rir === v ? " on" : "") + '" data-act="setRir" data-v="' + v + '">' + (v === 4 ? "4+" : v) + "</button>").join("") + "</div></div>" : "";
    return '<div class="editor" data-set="' + esc(key) + '"><div class="steps">' +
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

    let h = '<div class="head"><div><span class="kicker">' + esc(U.dayName(sess.date)) + (sess.easy ? ", easy session" : "") + '</span><h1 class="title">' + esc(plan.name) + "</h1></div>" +
      '<button type="button" class="chip" data-act="overview">Exercise ' + (at + 1) + " of " + sess.items.length + "</button></div>";

    const clip = s.clips[item.ex] && !s.clips[item.ex].del;
    const canSwap = !nDone && swapOptions(slotOf(plan, item), item).length > 1;
    const tip = tipFor(slot, item, ex), est = c.kind === "guess", nx = nextSet(sess, at), note = isNote(nx);
    // the last set of a lift moves him on at once, so a note about it shows on the next card, only while no set box is open
    const was = resting && openI < 0 ? lastLift(sess) : -1, about = was >= 0 && was !== at ? nextSet(sess, was) : null;
    if (isNote(about)) h += '<section class="placard" id="about"><div class="pad" style="gap:2px"><span class="lab">About your ' + esc(P().exercises[sess.items[was].ex].name.toLowerCase()) + '</span><span class="h3">' + esc(about.title) + '</span><span class="small">' + esc(about.detail) + "</span></div></section>";
    h += '<section class="placard"><div class="strip"><h2 class="h2">' + esc(ex.name) + (item.kind === "prep" ? ", warm-up" : "") + '</h2><span class="sub">' + esc(works(ex)) + "</span></div>" + picsHtml(item.ex, STOP[item.ex] || note || c.low) +
      (ex.picNote ? '<div class="pad small rule">' + esc(ex.picNote) + "</div>" : "") +
      '<div class="foot"><div><span style="font-size:15px;font-weight:600">' + esc(setsLine(item.planned, slot, ex)) + '</span><span class="small">' +
      (slot.rir ? "Stop " + esc(E.rirText(slot.rir)) + (slot.rir[1] === 1 && slot.rir[0] === 1 ? " rep" : " reps") + " short of failure" : "Light weight") + "</span>" + (STOP[item.ex] ? '<strong class="stop">' + esc(STOP[item.ex]) + "</strong>" : "") + "</div></div>" +
      '<div class="acts">' + (canSwap ? '<button type="button" class="btn" data-act="swapList">' + App.icon("swap") + "<span>Busy? Swap</span></button>" : "") +
      '<button type="button" class="btn" data-act="' + (clip ? "clipMenu" : "film") + '" data-ex="' + esc(item.ex) + '">' + App.icon("camera") + "<span>" + (clip ? "My clip" : "Film my own") + "</span></button></div>" +
      (tip ? '<div class="pad small rule">' + esc(tip) + "</div>" : "") + noteHtml(s, sess, item) + "</section>";

    if (item.skip) {
      h += '<div class="flag">Skipped today. <button type="button" class="btn quiet" data-act="unskip">Bring it back</button></div>';
    } else {
      const say = nx || c;
      const badge = note ? '<span class="badge">' + (nx.kind === "easy" ? App.icon("up") : "?") + "</span>" : nx ? '<span class="badge">' + App.icon("star") + "</span>" : c.kind === "up" ? '<span class="badge up">' + App.icon("up") + "</span>" : c.kind === "hold" || c.kind === "down" ? '<span class="badge">' + App.icon("same") + "</span>" : '<span class="badge">' + App.icon("star") + "</span>";
      h += '<div class="coach">' + badge + '<div class="stack" style="gap:1px"><span class="h2">' + esc(say.title) + '</span><span class="small">' + esc(say.detail) + "</span></div></div>";
      if (c.flag) h += '<div class="flag">' + esc(c.flag) + "</div>";
      const warm = est && !nDone && warmupText(sess, at, item, ex, c) ? LIGHTER : warmupText(sess, at, item, ex, c);
      if (warm) h += '<div class="warm"><span class="tag">Warm-up</span><span class="small">' + esc(warm) + "</span></div>";
      const before = c.last ? c.last.sets : [];

      h += '<section class="placard sets" aria-label="Sets"><div class="cols"><span>Set</span><span>' + (est && !nDone ? "Estimate" : "Weight") + '</span><span>Reps</span><span>' + (slot.rir ? "In reserve" : "") + "</span><span>Done</span></div>";
      for (let i = 0; i < item.planned; i++) {
        const done = item.sets[i] && item.sets[i].t ? item.sets[i] : null;
        const t = c.targets[Math.min(i, c.targets.length - 1)] || {};
        const cls = done ? "done" : i === firstOpen ? "next" : "later";
        const prep = slot.kind === "prep";
        const wv = done ? wLabel(done.w, ex, prep) : wLabel(nx ? nx.w : i > 0 && item.sets[i - 1] && item.sets[i - 1].t ? item.sets[i - 1].w : t.w, ex, prep);
        const rv = done ? done.r : slot.kind === "prep" ? slot.reps[0] : t.aim != null && c.kind !== "up" && !est && !nx && slot.reps !== "max" ? t.aim + "+" : slot.reps === "max" ? (t.aim != null ? t.aim + "+" : "max") : slot.reps[0] + " to " + slot.reps[1];
        const iv = !slot.rir ? "" : done ? (done.rir == null ? "" : done.rir >= 4 ? "4+" : done.rir) : E.rirText(slot.rir);
        h += '<button type="button" class="set ' + cls + '" data-act="editSet" data-i="' + i + '" aria-label="Set ' + (i + 1) + (done ? ", done. Tap to change" : "") + '"><span class="n">' + (i + 1) + '</span><span class="v">' + esc(wv) +
          '</span><span class="v">' + esc(rv) + '</span><span class="v">' + esc(iv) + '</span><span class="tick"><span class="box' + (done ? " on" : "") + '">' + (done ? App.icon("check") : "") + "</span></span>" +
          (before[i] ? '<span class="prev">Last time ' + esc(wLabel(before[i].w || 0, ex)) + " &times; " + before[i].r + (before[i].rir == null ? "" : ", " + (before[i].rir >= 4 ? "4+" : before[i].rir) + " in reserve") + "</span>" : "") + "</button>";
        if (i === openI) h += editorHtml(draft(sess, at, i, item, c, slot), ex, slot, !!done, setKey(sess, at, i));
      }
      h += "</section>";
    }

    const allDone = allDoneOn(item), to = nextFrom(sess, at), end = to < 0 || (!sess.endWas && allDone && nextOpen(sess, at) < 0);
    h += '<div class="between"><button type="button" class="btn" data-act="prevEx"' + (at === 0 ? " disabled" : "") + ">" + App.icon("back") + "<span>Back</span></button>" +
      '<button type="button" class="btn" data-act="tell">Tell Claude</button><button type="button" class="btn" data-act="more">More</button>' +
      (end ? '<button type="button" class="btn ' + (allDone ? "go" : "solid") + '" data-act="finish">Finish</button>'
        : '<button type="button" class="btn' + (allDone ? " go" : "") + '" data-act="nextEx"><span>Next</span>' + App.icon("next") + "</button>") + "</div>";
    if (!end) {
      const nx = sess.items[to];
      h += '<span class="tiny">Next: ' + esc(P().exercises[nx.ex].name) + ", " + esc(setsLine(nx.planned, slotOf(plan, nx), P().exercises[nx.ex])) + "</span>";
    }
    return h;
  }
  App.view("train", () => { const a = active(); return a && !leftOpen() ? sessionView(a) : home(); });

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
    App.sheet('<h2 class="h2">' + esc(plan.name) + '</h2><div class="placard">' + slotList(plan) + "</div>" + warmLine(plan) +
      '<button type="button" class="btn big go" data-act="start" data-key="' + key + '">Start it today</button>' +
      (key === "topup" ? "" : '<button type="button" class="btn" data-act="startEasyGo" data-key="' + key + '">Start it as an easy session</button>') +
      '<button type="button" class="btn quiet" data-act="closeSheet">Cancel</button>');
  });
  App.on("prevEx", () => goTo((st().ui.at || 0) - 1));
  App.on("nextEx", () => { const sess = active(), at = st().ui.at || 0, to = sess ? nextFrom(sess, at) : -1; goTo(to >= 0 ? to : at); });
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
      '<div class="field"><label for="sessnote">Note for this session</label>' + App.noteBox('id="sessnote" data-focus="no" data-chg="setSessNote" placeholder="Cut short, felt strong, gym was packed"', sess.note) + "</div>" +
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
        g[1].map((id) => '<button type="button" class="item" data-act="addEx" data-ex="' + id + '"><span class="grow2"><span>' + esc(P().exercises[id].name) + "</span>" + heldTag(id) + '</span><span class="tiny">' + esc(EQUIP[P().exercises[id].equip] || "") + "</span></button>").join("") + "</div>").join(""));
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

  App.on("editSet", (el, ev) => {
    const c = cur(); if (!c) return;
    const i = Number(el.dataset.i), done = c.item.sets[i] && c.item.sets[i].t;
    const e = st().ui.edit, d = document.querySelector(".editor") ? readDraft() : null;
    if (d && d.i === i) { // the set whose box is open
      const was = c.item.sets[i], same = done && was.w === d.w && was.r === d.r && was.rir === d.rir;
      if (!same && ev && ev.target.closest(".tick")) return logSet(false, false); // the tick box does what Done does
      if (!same) return; // his numbers stay as they are
    }
    if (e && e.sid === c.sess.id && e.at === c.at && e.i === i) { S.change((x) => { x.ui.edit = null; }, { local: true, quiet: true }); App.render(); return; }
    if (!done && doneCount(c.item) < i) { App.toast("Do set " + (doneCount(c.item) + 1) + " first."); return; }
    const co = E.coach(st(), c.sess.key, c.slot, c.item.ex, c.sess.id, c.sess.date);
    S.change((x) => { x.ui.edit = null; }, { local: true, quiet: true });
    keepDraft(draft(c.sess, c.at, i, c.item, co, c.slot));
    App.render();
  });
  // Only for the set the box was drawn for: with the cursor still in it, Done redraws the card and the old box speaks up late.
  App.onChange("edit", (el) => { const d = readDraft(), box = el.closest(".editor"); if (d && box && box.dataset.set === setKey(d.ctx.sess, d.at, d.i)) keepDraft(d); });
  App.on("stepW", (el) => {
    const d = readDraft(); if (!d) return;
    d.w = E.stepFrom(st(), d.ctx.item.ex, Math.max(0, d.w || 0), Number(el.dataset.d));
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
  /*
    A number that can't be right is asked about before it's saved (limits agreed with coach-lead): a weight over twice
    his heaviest on this lift and at least 20 kg above it, or under a quarter of it, or more than 50 reps (100 where the
    plan says as many as you can). Returns what to ask, or null.
  */
  function oddOne(d, c, okW) {
    const id = c.item.ex, past = E.history(st(), id, null, c.sess.id).reduce((a, h) => a.concat(h.sets), []);
    const all = past.concat(c.item.sets.filter((x, i) => i !== d.i && x && x.t)), top = all.reduce((a, x) => Math.max(a, x.w || 0), 0);
    const first = isBody(c.ex) ? 40 : c.ex.equip === "dumbbell" ? 60 : 200; // no weight to compare with yet
    const odd = top > 0 ? (d.w > top * 2 && d.w >= top + 20) || (d.w < top / 4 && c.item.kind !== "prep" && !isBody(c.ex)) : d.w > first;
    if (odd && !okW) return { what: "w", ask: "Is " + U.num(d.w) + " kg right?", yes: "Yes, save " + U.num(d.w) + " kg", why: top > 0 ? "Your heaviest on this lift is " + U.num(top) + " kg." : all.length ? "You haven't added weight on this lift before." : "It's your first time on this lift." };
    if (d.r > (c.slot.reps === "max" ? 100 : 50)) return { what: "r", ask: "Are " + d.r + " reps right?", yes: "Yes, save " + d.r + " reps", why: "That's a lot for one set." };
    return null;
  }
  App.on("oddFix", (el) => {
    App.closeSheet();
    const b = document.getElementById(el.dataset.what === "r" ? "ed-r" : "ed-w");
    if (b) { b.focus(); try { b.setSelectionRange(0, b.value.length); } catch (e) {} }
  });
  App.on("oddYes", (el) => { App.closeSheet(); logSet(true, el.dataset.what === "r"); });
  App.on("doneSet", () => logSet(false, false));
  function logSet(okW, okR) {
    const d = readDraft(); if (!d) return;
    const c = d.ctx;
    if (!d.r || d.r < 1) { App.toast("Enter the reps you got."); const b = document.getElementById("ed-r"); if (b) b.focus(); return; }
    if (d.w == null) {
      if (isBody(c.ex) || c.item.kind === "prep") d.w = 0; // warm-ups can be ticked without a weight
      else { App.toast("Enter the weight first."); const b = document.getElementById("ed-w"); if (b) b.focus(); return; }
    }
    if (d.w < 0) { App.toast("Weight can't be less than zero."); return; }
    if (!d.w && !isBody(c.ex) && c.item.kind !== "prep") { App.toast("Enter the weight first."); return; }
    const odd = okR ? null : oddOne(d, c, okW);
    if (odd) {
      keepDraft(d);
      App.sheet('<h2 class="h2">' + esc(odd.ask) + "</h2><p>" + esc(odd.why) + "</p>" +
        '<button type="button" class="btn big go" data-act="oddFix" data-what="' + odd.what + '">Fix it</button>' +
        '<button type="button" class="btn big" data-act="oddYes" data-what="' + odd.what + '">' + esc(odd.yes) + "</button>");
      return;
    }
    const was = c.item.sets[d.i] && c.item.sets[d.i].t;
    const nowDone = doneCount(c.item) + (was ? 0 : 1);
    const finished = nowDone >= c.item.planned, to = finished ? nextOpen(c.sess, c.at) : c.at;
    const rest = was || to < 0 ? 0 : c.slot.rest || 0;
    const moveOn = !was && finished && to >= 0;
    S.change((x) => {
      const it = x.sessions[c.sess.id].items[c.at];
      it.sets[d.i] = { w: d.w, r: d.r, rir: c.slot.rir ? d.rir : null, t: was || Date.now() };
      x.sessions[c.sess.id].u = S.now();
      x.ui.edit = null;
      if (moveOn) x.ui.at = to;
      if (rest) x.ui.timer = Object.assign({ end: Date.now() + rest * 1000, total: rest, rang: false }, restFor(x.sessions[c.sess.id], moveOn ? to : c.at));
    }, { quiet: true });
    if (rest) {
      Sound.arm(rest);
      const tm = st().ui.timer; // the alert goes at the same moment the on-screen timer ends
      Alert.arm(tm.end, tm.note);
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
    if (moveOn) { window.scrollTo(0, 0); App.toast(best + c.ex.name + " done. Next: " + P().exercises[c.sess.items[to].ex].name.toLowerCase() + ".", best ? 4200 : 2600); }
    else if (best) App.toast(best.trim(), 3600);
    App.render();
    tick();
  }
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
    const own = (st().settings.inc || {})[c.item.ex], steps = (P().steps || {})[c.ex.equip], inc = steps ? own : E.incFor(st(), c.item.ex);
    // the plan's own steps, such as "1 up to 10 kg, then 2", stay on until he picks a jump himself
    const asPlan = steps ? '<option value=""' + (own ? "" : " selected") + ">" + esc(steps.map((x) => x[1] + (x[0] == null ? "" : " up to " + x[0] + " kg")).join(", then ")) + "</option>" : "";
    let h = '<h2 class="h2">' + esc(c.ex.name) + "</h2>";
    h += '<div class="wrap">' + (opts.length > 1 ? '<button type="button" class="btn" data-act="swapList">' + App.icon("swap") + "<span>Swap it</span></button>" : "") + '<button type="button" class="btn" data-act="addSet">Add a set</button>' +
      (c.item.planned > 1 && doneCount(c.item) < c.item.planned ? '<button type="button" class="btn" data-act="dropSet">One set fewer</button>' : "") +
      '<button type="button" class="btn" data-act="skip">Skip this exercise</button></div>';
    if (!isBody(c.ex) || true) {
      h += '<div class="field"><label for="inc">Smallest weight jump on this one, kg</label><select id="inc" data-chg="setInc">' + asPlan + [0.5, 1, 1.25, 2, 2.5, 5, 10].map((v) => "<option" + (v === inc ? " selected" : "") + ">" + v + "</option>").join("") + "</select></div>";
    }
    h += '<div class="field"><label for="exnote">Note to yourself for next time</label>' + App.noteBox('id="exnote" data-focus="no" data-chg="setNote" placeholder="Seat height, pin position, how it felt"', c.item.note) + '<span class="tiny">Shows on this lift next time. For Claude, use Tell Claude.</span></div>' +
      '<button type="button" class="btn solid" data-act="closeSheet">Close</button>';
    App.sheet(h);
  });
  /*
    A comment for Claude, about this lift or the whole session. It goes in its own list in the log (S.addComment), never
    in the session's notes, so it doesn't come back on the card. Unsaved words wait in ui.tell for the rest of the session.
  */
  const told = (sess) => { const t = st().ui.tell; return t && t.sid === sess.id ? t : { sid: sess.id, text: "", all: false }; };
  function keepTold(sess, fn) { S.change((x) => { const t = Object.assign({}, told(sess)); fn(t); x.ui.tell = t; }, { local: true, quiet: true }); }
  const tellAbout = (c, all) => (all ? planFor(c.sess).name + ", " + U.dayName(c.sess.date).slice(0, 3) + " " + U.short(c.sess.date) : c.ex.name);
  App.on("tell", () => {
    const c = cur(); if (!c) return;
    const t = told(c.sess), opt = (all, text) => '<button type="button" class="opt' + (t.all === all ? " on" : "") + '" data-act="tellAbout" data-all="' + (all ? 1 : 0) + '" aria-pressed="' + (t.all === all) + '">' + text + "</button>";
    App.sheet('<div class="between"><h2 class="h2">Tell Claude</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>' +
      '<div class="opts">' + opt(false, "This lift") + opt(true, "Whole session") + '</div><span class="small" id="tell-on">' + esc(tellAbout(c, t.all)) + "</span>" +
      '<div class="field"><label for="tell">What should change?</label>' + App.noteBox('id="tell" placeholder="Wrong picture, odd tip, doesn\'t suit you"', t.text) + "</div>" +
      '<button type="button" class="btn big go" data-act="tellSave">Save comment</button>' +
      '<span class="tiny">Claude can read this when a chat next opens your log. It won\'t come back on the card.</span>');
  });
  document.addEventListener("input", (e) => { const c = e.target.id === "tell" && cur(); if (c) keepTold(c.sess, (t) => { t.text = e.target.value; t.ex = c.item.ex; }); });
  /* The session is ending: words he typed and never saved go to Claude, for the lift he wrote them on. Returns what to tell him, or "". */
  function sendTold(id) {
    const t = st().ui.tell;
    if (!t || t.sid !== id) return "";
    const kept = S.addComment({ text: t.text, session: id, ex: t.all ? null : t.ex || null });
    S.change((x) => { x.ui.tell = null; }, { local: true, quiet: true });
    return kept ? "Your unsaved comment was saved for Claude." : "";
  }
  App.on("tellAbout", (el) => {
    const c = cur(), all = el.dataset.all === "1"; if (!c) return;
    keepTold(c.sess, (t) => { t.all = all; });
    el.parentNode.querySelectorAll(".opt").forEach((b) => { b.classList.toggle("on", b === el); b.setAttribute("aria-pressed", b === el); });
    document.getElementById("tell-on").textContent = tellAbout(c, all);
  });
  App.on("tellSave", () => {
    const c = cur(); if (!c) return;
    const box = document.getElementById("tell"), t = told(c.sess);
    if (!S.addComment({ text: box.value, session: c.sess.id, ex: t.all ? null : c.item.ex })) { App.toast("Write something first."); box.focus(); return; }
    S.change((x) => { x.ui.tell = null; }, { local: true, quiet: true });
    App.closeSheet();
    App.toast(window.RCAuth && window.RCAuth.signedIn() ? "Saved for Claude's next look at your log." : "Saved on this phone. Claude can't see it until you sign in on the Plan tab.", 4000);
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
          '<span class="grow2"><span style="font-weight:600">' + esc(x.name) + '</span><span class="tiny">' + esc(EQUIP[x.equip] || "") + "</span>" + heldTag(id) + "</span>" +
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
  App.onChange("setSessNote", (el) => { const sess = active(); if (!sess) return; S.change((x) => { x.sessions[sess.id].note = el.value.trim(); x.sessions[sess.id].u = S.now(); }, { quiet: true }); });
  App.onChange("setNote", (el) => { const c = cur(); if (!c) return; S.change((x) => { x.sessions[c.sess.id].items[c.at].note = el.value.trim(); x.sessions[c.sess.id].u = S.now(); }, { quiet: true }); });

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
  /* The next set's box still has to be opened: a rest ended while a sheet was up, or while the phone was away. */
  let owed = false, touched = 0;
  ["pointerdown", "pointerup"].forEach((n) => document.addEventListener(n, () => { touched = Date.now(); }, true));
  function openNext() {
    if (App.tab !== "train" || !active() || document.querySelector("#view .editor")) { owed = false; return; }
    const a = document.activeElement;
    if (App.sheetOpen() || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || Date.now() - touched < 400) { owed = true; return; } // not under his finger or his typing
    owed = false; App.render();
  }
  function tick() {
    if (owed) openNext();
    // the app was left open on an old session: ask about it, once nothing is being typed
    if (App.tab === "train" && active() && !App.sheetOpen() && leftOpen() && !document.getElementById("left-open") && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) App.render();
    const host = document.getElementById("timer"), view = document.getElementById("view"), t = st().ui.timer;
    if (!t || !active() || App.tab !== "train" || leftOpen()) {
      if (!host.hidden) { host.hidden = true; host.innerHTML = ""; view.classList.remove("resting"); }
      if (t && !active()) S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true });
      return;
    }
    const left = (t.end - Date.now()) / 1000;
    if (left <= -6) { S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true }); openNext(); return tick(); }
    // You're looking at the app as the rest ends, so the lock-screen alert isn't needed: call it off.
    if (left <= 3 && left > 0 && !t.off && document.visibilityState === "visible") { S.change((x) => { if (x.ui.timer) x.ui.timer.off = true; }, { local: true, quiet: true }); Alert.cancel(); }
    const over = left <= 0, sess = active(), now = restFor(sess, U.clamp(st().ui.at || 0, 0, sess.items.length - 1));
    if (now.label !== t.label || now.note !== t.note) { // he skipped, swapped or moved to another exercise
      S.change((x) => { if (x.ui.timer) Object.assign(x.ui.timer, now); }, { local: true, quiet: true });
      if (left > 5 && !t.off) Alert.arm(t.end, now.note);
    }
    if (over && !t.rang) {
      S.change((x) => { if (x.ui.timer) x.ui.timer.rang = true; }, { local: true, quiet: true });
      try { if (navigator.vibrate) navigator.vibrate([220, 120, 220]); } catch (e) {}
      openNext();
    }
    if (host.hidden || !host.firstChild) {
      host.innerHTML = '<div class="caution"><div><div class="grow"><span class="lab" id="t-label" style="color:#16181B"></span><div class="rowx" style="align-items:baseline;gap:6px"><span class="big" id="t-big"></span><span class="small" id="t-of" style="font-weight:500;color:#16181B"></span></div><div class="bar"><i id="t-bar"></i></div></div>' +
        '<div class="rowx"><button type="button" class="tbtn" data-act="timerAdd">+30 s</button><button type="button" class="tbtn solid" data-act="timerSkip" id="t-skip">Skip</button></div></div></div>';
      host.hidden = false; view.classList.add("resting");
    }
    host.classList.toggle("done", over);
    document.getElementById("t-label").textContent = over ? now.label.replace(/^Rest, then /, "Rest over: ") : now.label;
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
    if (active() || leftOpen()) { App.toast("Finish the session you have open first."); return false; }
    S.change((x) => { const y = x.sessions[id]; y.endWas = y.end; y.end = null; y.u = S.now(); x.ui.active = id; x.ui.at = 0; x.ui.edit = null; x.ui.timer = null; x.ui.carry = { id, at: Date.now() }; }, { quiet: true });
    App.closeSheet(); App.go("train");
    return true;
  }

  window.RCTrain = { active, start, tick, Wake, wLabel, summary, setsLine, isBody, reopen };
})();

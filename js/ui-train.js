/*
  The Train tab while a session is open: the lift card (pictures, targets, set logging), its sheets and the rest timer.
  Today is in js/ui-today.js and finishing in js/ui-finish.js.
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
  function tipFor(slot, item, ex) { return item.ex === slot.ex && slot.kind !== "added" ? slot.note || ex.note || "" : ex.note || ""; }
  /* The plan's stop rule for his shoulder (coach-lead's words), shown wherever push-ups come up. */
  const STOP = { "push-up": "Stop if your shoulder feels loose, slips or clunks. Leave push-ups out today." };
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
    if (b >= w || b <= a) return "Warm up first: 8 reps at " + U.num(a) + " kg.";
    return "Warm up first: 8 reps at " + U.num(a) + " kg, then 4 at " + U.num(b) + " kg.";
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

  function summary(sess) {
    const sets = sess.items.reduce((a, it) => a + (it.kind === "prep" ? 0 : doneCount(it)), 0);
    return sets + (sets === 1 ? " set" : " sets") + (sess.end && sess.start ? ", " + U.mins(sess.end - sess.start) + " min" : "");
  }
  /* ---------- the session screen ---------- */
  /* The picture: Start and Halfway taking turns, or the one there is, or his own clip whole. A tap opens the full tip. */
  const clipOf = (exId) => { const c = st().clips[exId]; return c && !c.del && c.path && !(st().ui.hideClip || {})[exId] ? c : null; };
  function shots(exId) {
    const ex = P().exercises[exId], clip = clipOf(exId), pic = (n) => '<img src="media/' + ex.pic + "-" + n + '.webp" alt="">';
    if (!clip && !ex.pic) return "";
    return '<button type="button" class="shots' + (clip ? " clip" : ex.one ? "" : " two") + '" data-act="howto" aria-label="Pictures, full tip and filming">' +
      (clip ? '<video data-file="' + esc(clip.path) + '" data-clip="' + esc(exId) + '" muted loop playsinline preload="auto"></video>'
        : ex.one ? pic(ex.one) : pic("start") + pic("peak") + '<span class="flip"><i></i><i></i></span>') + "</button>";
  }
  /*
    What the engine says after the set he logged last on a lift: go up, drop, stay, or that the weight looks off for him.
    It carries the next set's weight and reps. Worked out each time, never kept. Nothing while he fixes an old session.
  */
  const nextSet = (sess, at) => (sess.endWas || sess.items[at].skip ? null : E.nextSet(st(), sess, at));
  const isNote = (n) => !!n && ["heavy", "easy", "hard", "strong"].indexOf(n.kind) >= 0;
  /* The lift he logged last, by when each set was ticked, or -1. */
  function lastLift(sess) { return sess.items.reduce((a, it, k) => { const t = it.sets.reduce((b, x) => (x && x.t > b ? x.t : b), 0); return t > a[1] ? [k, t] : a; }, [-1, 0])[0]; }
  /* Numbers he has set for a set but not logged yet, by lift and set. They wait while he looks at another lift or fixes a set. */
  const heldKey = (sess, at, i) => [at, i, sess.items[at].ex].join(":");
  const heldFor = (sess) => { const h = st().ui.held; return h && h.sid === sess.id ? h.sets : {}; };
  function dropHeld(x, sess, at) { if (x.ui.held) Object.keys(x.ui.held.sets).forEach((k) => { if (k.indexOf(at + ":") === 0) delete x.ui.held.sets[k]; }); }
  function draft(sess, at, i, item, c, slot) {
    const e = st().ui.edit;
    if (e && e.sid === sess.id && e.at === at && e.i === i) return e;
    const done = item.sets[i];
    if (done && done.t) return { sid: sess.id, at, i, w: done.w, r: done.r, rir: done.rir };
    const typed = heldFor(sess)[heldKey(sess, at, i)];
    if (typed) return Object.assign({ sid: sess.id, at, i }, typed);
    const t = c.targets[Math.min(i, c.targets.length - 1)] || {};
    const prev = item.sets[i - 1];
    const nx = prev && prev.t ? nextSet(sess, at) : null;
    const w = nx ? nx.w : prev && prev.t ? prev.w : t.w;
    // First what the message after a set asks for, then this set's own aim from the card's words, as long as the weight is the card's.
    // With neither, the reps he just got at this weight are the best guess
    const same = prev && prev.t && w === prev.w && (slot.reps === "max" || prev.r >= slot.reps[0]) ? prev.r : null, own = t.aim != null && (same == null || (t.w || 0) === (w || 0)) ? t.aim : null;
    const r = nx && nx.aim != null ? nx.aim : own != null ? own : same != null ? same : slot.reps === "max" ? null : slot.reps[0];
    return { sid: sess.id, at, i, w: w == null || (slot.kind === "prep" && !w) ? null : w, r, rir: slot.rir ? slot.rir[1] : null };
  }
  /* Which set an entry box belongs to. A box can report its number late, when the card has already moved on (see "edit"). */
  function setKey(sess, at, i) { const it = sess.items[at], x = it.sets[i]; return [sess.id, at, i, it.ex, x && x.t ? "done" : "open"].join(":"); }
  /* The entry boxes for one set. ed-w, ed-r and .opt.on are read back by readDraft. */
  function editorHtml(v) {
    const { d, ex, slot, item, est, i } = v, ex1 = slot.reps === "max" ? "max" : slot.reps[0] === slot.reps[1] ? slot.reps[0] : slot.reps[0] + " to " + slot.reps[1], b = v.before[i];
    const box = (id, act, mode, label, val, less, more) => '<div class="step"><label for="' + id + '">' + label + '</label><div class="ctl"><button type="button" data-act="' + act + '" data-d="-1" aria-label="' + less + '">&minus;</button><input id="' + id + '" inputmode="' + mode +
      '" autocomplete="off" data-chg="edit" value="' + (val == null ? "" : U.num(val)) + '"><button type="button" data-act="' + act + '" data-d="1" aria-label="' + more + '">+</button></div></div>';
    return '<div class="steps' + (ex.noLoad ? " solo" : "") + '">' +
      (ex.noLoad ? "" : box("ed-w", "stepW", "decimal", (isBody(ex) ? "Added weight, kg" : (est ? "Estimate" : "Weight") + ", kg" + (ex.each ? " each" : "")), d.w, "Less weight", "More weight")) +
      box("ed-r", "stepR", "numeric", "Reps" + (ex.side ? " each side" : "") + "<b>, " + ex1 + "</b>", d.r, "Fewer reps", "More reps") + "</div>" +
      (b ? '<div class="last">Last time ' + esc((ex.noLoad || (item.kind === "prep" && !b.w) ? "" : wLabel(b.w || 0, ex) + " \u00d7 ") + b.r + (b.rir == null ? "" : ", " + leftText(b.rir))) + "</div>" : "") +
      (slot.rir ? '<div class="step"><span class="lab" id="rir-lab">Left in reserve<b>, stop ' + esc(E.rirText(slot.rir)) + ' short</b></span><div class="opts" role="group" aria-labelledby="rir-lab">' +
        [0, 1, 2, 3, 4].map((n) => '<button type="button" class="opt' + (d.rir === n ? " on" : "") + '" data-act="setRir" data-v="' + n + '" aria-pressed="' + (d.rir === n) + '">' + (n === 4 ? "4+" : n) + "</button>").join("") + "</div></div>" : "");
  }
  const leftText = (rir) => (rir >= 4 ? "4+" : rir) + " left";
  /* One lift's sets in a few letters, each weight named once: "16 x 10, 10" or "7 x 7, 4 x 11". */
  function didText(it) {
    const ex = P().exercises[it.ex] || {}, runs = [];
    E.doneSets(it).forEach((s) => { const w = s.w || 0, r = runs[runs.length - 1]; if (r && r.w === w) r.reps.push(s.r); else runs.push({ w, reps: [s.r] }); });
    return runs.map((r) => (r.w ? (isBody(ex) ? "+" : "") + U.num(r.w) + " \u00d7 " : "") + r.reps.join(", ")).join(", ");
  }
  /* Everything the lift card needs to know about where he is, worked out once per draw. */
  function where(sess) {
    const s = st(), plan = planFor(sess), at = U.clamp(s.ui.at || 0, 0, sess.items.length - 1), item = sess.items[at], slot = sized(slotOf(plan, item), item), ex = P().exercises[item.ex];
    const c = E.coach(s, sess.key, slot, item.ex, sess.id, sess.date), nDone = doneCount(item), t = s.ui.timer, now = Date.now();
    const editing = s.ui.edit && s.ui.edit.sid === sess.id && s.ui.edit.at === at ? s.ui.edit.i : null;
    const nextI = item.sets.findIndex((x, i) => i < item.planned && !(x && x.t)), firstOpen = nextI >= 0 ? nextI : nDone < item.planned ? item.sets.length : -1;
    const i = editing != null ? editing : item.skip ? -1 : firstOpen, done = i >= 0 && !!(item.sets[i] && item.sets[i].t);
    const all = allDoneOn(item), to = nextFrom(sess, at), end = to < 0 ? all || !!sess.endWas : !sess.endWas && all && nextOpen(sess, at) < 0;
    return { s, sess, plan, at, item, slot, ex, c, nDone, i, done, all, to, end, nx: nextSet(sess, at), est: c.kind === "guess" && !nDone, before: c.last ? c.last.sets : [],
      rest: t && t.end > now ? "on" : t ? "over" : "" };
  }
  /* The line that matters now, first that applies: his safety line, the looks-off note, falling reps, the warm-up, his own note. */
  function slotLine(v) {
    const { sess, at, item, ex, c } = v, line = (b, text) => '<div class="slot"><b>' + esc(b) + "</b> " + esc(text) + "</div>";
    const note = (n, about) => '<div class="slot" role="status">' + (about ? esc(about) + "<br>" : "") + '<b class="h3">' + esc(n.title) + "</b>" + esc(n.detail) + "</div>";
    const warm = item.skip || v.nDone ? "" : v.est && warmupText(sess, at, item, ex, c) ? LIGHTER : warmupText(sess, at, item, ex, c), w = warm ? line("Warm-up:", warm.replace(/^Warm up (first: |with )/, "")) : "";
    // the last set of a lift moves him on at once, so a note about it shows on the next card while he rests
    const was = v.rest === "on" && !v.nDone ? lastLift(sess) : -1, about = was >= 0 && was !== at ? nextSet(sess, was) : null;
    if (isNote(about)) return note(about, "Your " + P().exercises[sess.items[was].ex].name.toLowerCase()) + w;
    if (STOP[item.ex]) return '<div class="slot"><b>' + esc(STOP[item.ex]) + "</b></div>";
    if (isNote(v.nx)) return note(v.nx);
    if (v.rest === "on" && v.nDone) return "";
    if (c.flag) return '<div class="slot">' + esc(c.flag) + "</div>";
    if (w) return w;
    if (item.kind === "prep") return '<div class="slot tip">' + esc(tipFor(v.slot, item, ex)) + "</div>";
    return "";
  }
  /* His own note (seat height and so on) comes with that line until the first set is logged: that is when he needs it. After that, when nothing else has the place. */
  function slotHtml(v) {
    const main = slotLine(v), n = !v.item.skip && (!v.nDone || (!main && v.rest !== "on")) ? noteFor(v) : null;
    return main + (n ? '<div class="slot exnote"><b>' + esc(n.label) + "</b> " + esc(n.text) + "</div>" : "");
  }
  /* Today's note for this exercise, or else the one written the last time it was done (seat height, per side, and so on). */
  const noteDay = (d, today) => "Your note from " + E.when(d, today).replace(/^on /, "") + ":";
  function noteFor(v) {
    if (v.item.note) return { label: "Your note today:", text: v.item.note };
    const old = E.history(v.s, v.item.ex, null, v.sess.id).find((h) => h.item.note);
    return old ? { label: noteDay(old.session.date, v.sess.date), text: old.item.note } : null;
  }
  const tight = (v) => !!v.rest || !!STOP[v.item.ex] || (!v.nDone && !!noteFor(v));
  function sayHtml(v, more) {
    const { item, ex, c, nx } = v, n = v.nDone, each = ex.each ? " each" : "";
    // no picture to tap, so a button opens the same sheet. When the card has more to say it sits beside the words, alone
    const how = '<button type="button" class="btn" data-act="howto">How to do it</button>', film = shots(item.ex) || item.skip || v.i < 0 ? "" :
      '<div class="film">' + how + (tight(v) ? "" : '<button type="button" class="btn" data-act="film" data-ex="' + esc(item.ex) + '">' + App.icon("camera") + "Film your own</button>") + "</div>";
    let a = c.title, b = c.detail;
    if (item.skip) { a = "Skipped today"; b = n ? "The " + (n === 1 ? "set" : n + " sets") + " you did " + (n === 1 ? "is" : "are") + " kept." : "Nothing is logged for it."; }
    else if (v.i < 0) { const one = E.doneSets(item), w = one[0] && one[0].w; a = n === 1 ? "Set done" : n === 2 ? "Both sets done" : "All " + n + " sets done"; b = "You got " + (w && one.every((x) => x.w === w) ? one.map((x) => x.r).join(", ") + " at " + wLabel(w, ex) + each : didText(item)) + ". Tap a set to fix it."; }
    // no words: when he fixes a finished session the next weight is his to say, and a note has the slot and names the next weight
    else if ((v.sess.endWas && n) || isNote(nx)) return more ? '<div class="say">' + more + "</div>" + film : film ? '<div class="say">' + film + "</div>" : "";
    else if (nx) { a = nx.title; b = nx.detail; }
    return '<div class="say">' + (more || "") + '<b class="h2">' + esc(a) + "</b>" + esc(b) + (tight(v) && !(n && v.rest) ? "</div>" + film : film + "</div>");
  }
  /* The countdown, "Go", what he did today, or the picture with the coach's words. */
  function blockHtml(v) {
    const { s, sess, at, item } = v, t = s.ui.timer;
    if (v.end && v.all && !sess.endWas && v.i < 0) {
      const sets = E.workSets(sess);
      return '<div class="placard today"><div class="ptitle"><h2 class="h2">What you did</h2><span class="fact">' + sets + (sets === 1 ? " set" : " sets") + '</span></div><div class="did">' +
        sess.items.filter((it) => doneCount(it)).map((it) => '<div class="item"><span>' + esc(P().exercises[it.ex].name) + '</span><span class="v">' + esc(didText(it)) + "</span></div>").join("") + "</div></div>";
    }
    if (v.rest === "on") {
      const next = !v.nDone, keys = '<div class="keys"><button type="button" class="btn" data-act="timerLess" aria-label="30 seconds less">&minus;30</button><button type="button" class="btn" data-act="timerAdd" aria-label="30 seconds more">+30</button><button type="button" class="btn solid" data-act="timerSkip">Skip</button></div>';
      const label = '<span class="lab" id="t-label">' + esc(next ? "Rest, then this lift" : restFor(sess, at).label + (v.i >= 0 || !v.all ? " of " + item.planned : "")) + "</span>", clock = '<span class="clock' + (t.end - Date.now() >= 599500 ? " long" : "") + '" id="t-big" role="timer">' + U.mmss((t.end - Date.now()) / 1000) + "</span>", drain = '<i class="drain" id="t-bar"></i>';
      return next ? '<div class="block shared"><div class="rest">' + label + clock + keys + drain + "</div>" + (shots(item.ex) || '<button type="button" class="btn nopic" data-act="howto">How to do it</button>') + "</div>"
        : '<div class="block"><div class="rest"><div class="left">' + label + clock + "</div>" + keys + drain + "</div></div>";
    }
    if (v.rest === "over" && v.i >= 0 && v.nDone) return '<div class="block"><div class="rest ready"><div class="go"><b>Go</b>Rest over <span id="t-big">' + U.mmss((Date.now() - t.end) / 1000) + "</span></div>" + sayHtml(v) + "</div></div>";
    const pic = shots(item.ex);
    return '<div class="block' + (!pic ? " words" + (tight(v) ? " side" : "") : (isNote(v.nx) || (sess.endWas && v.nDone)) && v.i >= 0 && v.rest !== "over" ? " noted" : "") + '">' + pic + sayHtml(v, v.rest === "over" && v.i >= 0 ? '<span class="lab">Go. Rest over <span id="t-big">' + U.mmss((Date.now() - t.end) / 1000) + "</span></span>" : "") + "</div>";
  }
  const minutes = (sess) => (sess.endWas ? "Fixing" : sess.date === U.today() ? U.mins(Date.now() - sess.start) + " min" : "");
  let drawn = ""; // the rest as the card shows it now: "on", "over" or ""
  function topHtml(v) {
    drawn = v.rest;
    const { sess, plan, at, item, ex } = v, name = esc(ex.name) + (item.kind === "prep" ? ", warm-up" : ""), text = slotHtml(v);
    const known = E.history(v.s, item.ex, null, sess.id).length;
    return '<div class="topline"><span class="between"><span>' + esc(U.dayName(sess.date) + ", " + plan.name.toLowerCase() + (sess.easy ? ", easy" : "")) + '</span><span id="mins">' + minutes(sess) + "</span></span>" +
      '<div class="marks" role="img" aria-label="Lift ' + (at + 1) + " of " + sess.items.length + '">' + sess.items.map((it, i) => '<i class="' + (i === at ? "now" : it.skip ? "skip" : allDoneOn(it) ? "done" : "") + '"></i>').join("") + "</div></div>" +
      (known ? '<button type="button" class="lift-name" data-act="openLift" data-ex="' + esc(item.ex) + '" aria-label="' + name + ', past sessions">' + name + "</button>" : '<h1 class="lift-name">' + name + "</h1>") +
      (/role="status"/.test(text) ? "" : '<div class="cue">' + esc(ex.feel || works(ex)) + "</div>") + text + blockHtml(v);
  }
  function sessionView(sess) {
    const v = where(sess), { at, item, ex, i, done, all, to, end } = v, gold = v.rest === "on" ? "" : " go";
    const boxes = item.skip && !v.nDone ? "" : Array.from({ length: Math.max(item.planned, item.sets.length) }, (_, k) => {
      const x = item.sets[k] && item.sets[k].t ? item.sets[k] : null, w = x && x.w ? (isBody(ex) ? "+" : "") + U.num(x.w) + " \u00d7 " : "";
      return '<button type="button" class="sbox ' + (k === i ? "next" : x ? "done" : "") + (x && k === i ? " fix" : "") + '" data-act="editSet" data-i="' + k + '" aria-label="Set ' + (k + 1) + (x ? ", " + (w ? wLabel(x.w, ex) + ", " : "") + x.r + " reps" + (x.rir == null ? "" : ", " + leftText(x.rir)) + ". Tap to change" : k === i ? ", now" : ", to do") + '">' +
        (x ? w + x.r + "<small>" + (x.rir == null ? "done" : leftText(x.rir)) + "</small>" : "Set " + (k + 1) + "<small>" + (k === i ? (v.rest === "on" ? "next" : "now") : "to do") + "</small>") + "</button>";
    }).join("");
    const swap = !v.nDone && i >= 0 && swapOptions(slotOf(v.plan, item), item).length > 1 ? '<button type="button" class="btn" data-act="swapList">' + App.icon("swap") + "Swap</button>" : "";
    const side = (act, text) => '<button type="button" class="btn side" data-act="' + act + '">' + text + "</button>", main = (act, text, go) => '<button type="button" class="btn big grow' + go + '" data-act="' + act + '">' + text + "</button>";
    const last = end ? main("finish", sess.endWas ? "Finish fixing" : "Finish session", gold) : main("nextEx", "Next lift", gold);
    const row = i >= 0 ? (done ? main("doneSet", "Save set " + (i + 1), gold) + side("undoSet", "Undo set") : main("doneSet", "Done, set " + (i + 1), gold))
      : item.skip ? last + side("unskip", "Bring it back") : last + (end && !sess.endWas ? "" : side("addSet", "Add a set"));
    return '<div class="lift-top">' + topHtml(v) + "</div>" +
      '<section class="setpanel" aria-label="Sets">' + (boxes || swap ? '<div class="setstrip">' + boxes + swap + "</div>" : "") +
      (i >= 0 ? '<div class="editor" data-set="' + esc(setKey(sess, at, i)) + '">' + editorHtml(Object.assign({ d: draft(sess, at, i, item, v.c, v.slot) }, v)) + '<div class="rowx">' + row + "</div></div>" : '<div class="rowx">' + row + "</div>") + "</section>" +
      '<div class="nav"><button type="button" class="btn iconly" data-act="prevEx" aria-label="Back"' + (at === 0 ? " disabled" : "") + ">" + App.icon("back") + '</button><button type="button" class="btn" data-act="overview" aria-label="Lift ' + (at + 1) + " of " + sess.items.length + ', open the list">' + (at + 1) + " of " + sess.items.length + "</button>" +
      '<button type="button" class="btn" data-act="tell">Tell Claude</button><button type="button" class="btn" data-act="more">More</button><button type="button" class="btn iconly" data-act="nextEx" aria-label="Next"' + (to < 0 ? " disabled" : "") + ">" + App.icon("next") + "</button></div>";
  }
  /* The top of the card on its own: the clock, the words and the picture change without touching the boxes he may be typing in. */
  function drawTop() {
    const sess = active(), top = document.querySelector("#view .lift-top");
    if (!sess || !top) return;
    const v = where(sess); top.innerHTML = topHtml(v);
    App.filled(top);
    const big = document.querySelector("#view .setpanel .btn.big"), nxt = document.querySelector("#view .sbox.next:not(.fix) small");
    if (big) big.classList.toggle("go", v.rest !== "on");
    if (nxt) nxt.textContent = v.rest === "on" ? "next" : "now";
  }
  App.view("train", () => { const a = active(); return a && !leftOpen() ? sessionView(a) : window.RCToday.home(); });

  /* ---------- actions ---------- */
  const cur = () => { const sess = active(); if (!sess) return null; const at = U.clamp(st().ui.at || 0, 0, sess.items.length - 1); const plan = planFor(sess); const item = sess.items[at]; return { sess, at, plan, item, slot: sized(slotOf(plan, item), item), ex: P().exercises[item.ex] }; };
  function goTo(i) {
    const sess = active(); if (!sess) return;
    S.change((x) => { x.ui.at = U.clamp(i, 0, sess.items.length - 1); x.ui.edit = null; if (x.ui.timer && x.ui.timer.end <= Date.now()) x.ui.timer = null; }, { local: true, quiet: true });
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
    const on = document.querySelector("#view .opt.on");
    if (on) d.rir = Number(on.dataset.v);
    return Object.assign({ ctx: c }, d);
  }
  /* The set whose box is open. set: he changed a number himself, so it also waits for him if he looks elsewhere. */
  function keepDraft(d, set) {
    S.change((x) => {
      const n = { w: d.w, r: d.r, rir: d.rir }, it = x.sessions[d.sid].items[d.at], open = !(it.sets[d.i] && it.sets[d.i].t);
      if (set && open) { if (!x.ui.held || x.ui.held.sid !== d.sid) x.ui.held = { sid: d.sid, sets: {} }; x.ui.held.sets[[d.at, d.i, it.ex].join(":")] = n; }
      x.ui.edit = Object.assign({ sid: d.sid, at: d.at, i: d.i }, n);
    }, { local: true, quiet: true });
  }

  App.on("prevEx", () => goTo((st().ui.at || 0) - 1));
  App.on("nextEx", () => { const sess = active(), at = st().ui.at || 0, to = sess ? nextFrom(sess, at) : -1; goTo(to >= 0 ? to : at); });
  App.on("jump", (el) => goTo(Number(el.dataset.i)));
  const shead = (title, sub) => '<div class="shead"><div><h2 class="h2">' + esc(title) + "</h2>" + (sub ? '<span class="soft">' + esc(sub) + "</span>" : "") + '</div><button type="button" class="btn" data-act="closeSheet">Close</button></div>';
  App.on("overview", () => {
    const sess = active(); if (!sess) return;
    const plan = planFor(sess), at = U.clamp(st().ui.at || 0, 0, sess.items.length - 1);
    App.sheet(shead(plan.name) + '<div class="placard">' + sess.items.map((it, i) => {
      const full = !it.skip && doneCount(it) >= it.planned;
      return '<button type="button" class="jump' + (i === at ? ' now" aria-current="true' : "") + '" data-act="jump" data-i="' + i + '"><span class="num">' + (i + 1) + "</span><span>" + esc(P().exercises[it.ex].name) + '</span><span class="' + (full ? "" : "soft") + '">' + (it.skip ? "Skipped" : full ? App.icon("check") + '<span class="sr">done</span>' : doneCount(it) + " of " + it.planned) + "</span></button>";
    }).join("") + "</div>" +
      '<div class="wrap"><button type="button" class="btn" data-act="addExList">Add a lift</button>' + (plan.extras.length ? '<button type="button" class="btn" data-act="addExtras">Add the optional extras</button>' : "") + "</div>" +
      '<div class="field"><label for="sessnote">Note for this session</label>' + App.noteBox('id="sessnote" data-focus="no" data-chg="setSessNote" placeholder="Cut short, felt strong, gym was packed"', sess.note) + "</div>",
      '<button type="button" class="btn big solid" data-act="finish">Finish session</button><button type="button" class="btn quiet" data-act="discard">Throw this session away</button>');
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
    App.sheet(shead("Add a lift") + '<p class="soft">For anything you did that isn\'t in today\'s session. It joins the end of the list with 2 sets of 8 to 12.</p>' +
      groups.map((g) => '<span class="lab">' + esc(g[0]) + '</span><div class="placard">' +
        g[1].map((id) => '<button type="button" class="item" data-act="addEx" data-ex="' + id + '"><span class="grow2"><span>' + esc(P().exercises[id].name) + "</span>" + heldTag(id) + '</span><span class="soft">' + esc(EQUIP[P().exercises[id].equip] || "") + "</span></button>").join("") + "</div>").join(""));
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
    const e = st().ui.edit, d = document.querySelector("#view .editor") ? readDraft() : null;
    if (d && d.i === i) { // the set whose box is open: his numbers stay as they are. A logged one he hasn't changed closes
      const was = c.item.sets[i];
      if (!(done && was.w === d.w && was.r === d.r && was.rir === d.rir)) return;
    }
    if (e && e.sid === c.sess.id && e.at === c.at && e.i === i) { S.change((x) => { x.ui.edit = null; }, { local: true, quiet: true }); App.render(); return; }
    if (!done && doneCount(c.item) < i) { App.toast("Do set " + (doneCount(c.item) + 1) + " first."); return; }
    const co = E.coach(st(), c.sess.key, c.slot, c.item.ex, c.sess.id, c.sess.date);
    S.change((x) => { x.ui.edit = null; }, { local: true, quiet: true });
    keepDraft(draft(c.sess, c.at, i, c.item, co, c.slot));
    App.render();
  });
  // Only for the set the box was drawn for: with the cursor still in it, Done redraws the card and the old box speaks up late.
  App.onChange("edit", (el) => { const d = readDraft(), box = el.closest(".editor"); if (d && box && box.dataset.set === setKey(d.ctx.sess, d.at, d.i)) keepDraft(d, true); });
  App.on("stepW", (el) => {
    const d = readDraft(); if (!d) return;
    d.w = E.stepFrom(st(), d.ctx.item.ex, Math.max(0, d.w || 0), Number(el.dataset.d));
    keepDraft(d, true);
    const box = document.getElementById("ed-w"); if (box) box.value = U.num(d.w);
  });
  App.on("stepR", (el) => {
    const d = readDraft(); if (!d) return;
    d.r = Math.max(0, (d.r == null ? 0 : d.r) + Number(el.dataset.d));
    keepDraft(d, true);
    const box = document.getElementById("ed-r"); if (box) box.value = d.r;
  });
  App.on("setRir", (el) => {
    document.querySelectorAll("#view .opt").forEach((b) => { b.classList.toggle("on", b === el); b.setAttribute("aria-pressed", b === el); });
    const d = readDraft(); if (d) keepDraft(d, true);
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
      keepDraft(d, true);
      App.sheet('<h2 class="h2">' + esc(odd.ask) + "</h2><p>" + esc(odd.why) + "</p>" +
        '<button type="button" class="btn big go" data-act="oddFix" data-what="' + odd.what + '">Fix it</button>' +
        '<button type="button" class="btn big" data-act="oddYes" data-what="' + odd.what + '">' + esc(odd.yes) + "</button>");
      return;
    }
    const was = c.item.sets[d.i] && c.item.sets[d.i].t;
    const nowDone = doneCount(c.item) + (was ? 0 : 1);
    const finished = nowDone >= c.item.planned, to = finished ? nextOpen(c.sess, c.at) : c.at;
    const rest = was || to < 0 || c.sess.endWas ? 0 : c.slot.rest || 0; // fixing an old session never starts a rest
    const moveOn = !was && finished && to >= 0;
    const t = was || Date.now();
    S.change((x) => {
      const it = x.sessions[c.sess.id].items[c.at];
      it.sets[d.i] = { w: d.w, r: d.r, rir: c.slot.rir ? d.rir : null, t };
      if (x.ui.held && x.ui.held.sid === c.sess.id) delete x.ui.held.sets[[c.at, d.i, it.ex].join(":")];
      x.sessions[c.sess.id].u = S.now();
      x.ui.edit = null;
      if (moveOn) x.ui.at = to;
      if (!was) x.ui.timer = null; // the last set of all ends the rest before it
      if (rest) x.ui.timer = Object.assign({ end: Date.now() + rest * 1000, total: rest, rang: false, set: t }, restFor(x.sessions[c.sess.id], moveOn ? to : c.at));
    }, { quiet: true });
    if (rest) {
      Sound.arm(rest);
      const tm = st().ui.timer; // the alert goes at the same moment the on-screen timer ends
      Alert.arm(tm.end, tm.note);
    } else if (!was) { Sound.cancel(); Alert.cancel(); }
    if (!was) {
      const what = (c.ex.noLoad || (!d.w && (isBody(c.ex) || c.item.kind === "prep")) ? "" : wLabel(d.w, c.ex) + (c.ex.each ? " each" : "") + " \u00d7 ") + d.r;
      const best = E.newBest(st(), st().sessions[c.sess.id], c.at, d.i);
      App.toastUndo((best ? "New best: " : "Set " + (d.i + 1) + " logged: ") + what, { sid: c.sess.id, at: c.at, t });
    }
    else App.toastOff(); // the message would still name the old numbers
    if (moveOn) window.scrollTo(0, 0);
    App.render();
    tick();
  }
  /* Takes one set back, by when it was logged, opens it again and stops the rest it started. */
  function takeBack(sid, at, t) {
    const sess = active(), i = sess && sess.id === sid && sess.items[at] ? sess.items[at].sets.findIndex((x) => x && x.t === t) : -1;
    if (i < 0) return;
    const mine = !!(st().ui.timer && st().ui.timer.set === t);
    if (mine) { Sound.cancel(); Alert.cancel(); }
    S.change((x) => { x.sessions[sid].items[at].sets.splice(i, 1); x.sessions[sid].u = S.now(); dropHeld(x, sess, at); x.ui.edit = null; x.ui.at = at; if (mine) x.ui.timer = null; }, { quiet: true });
    App.render(); tick();
  }
  App.on("undoLast", (el) => { App.toastOff(); if (App.tab !== "train") App.go("train"); takeBack(el.dataset.sid, Number(el.dataset.at), Number(el.dataset.t)); });
  App.on("undoSet", () => { const d = readDraft(); if (d) takeBack(d.sid, d.at, d.ctx.item.sets[d.i].t); });
  App.on("unskip", () => { const c = cur(); if (!c) return; S.change((x) => { x.sessions[c.sess.id].items[c.at].skip = false; x.sessions[c.sess.id].u = S.now(); }, { quiet: true }); App.render(); });

  /* The pictures side by side, where to feel it, the whole tip, what it works, his note, and filming. */
  App.on("howto", () => {
    const c = cur(); if (!c) return;
    const ex = c.ex, clip = clipOf(c.item.ex), pic = (n, cap) => '<figure><img src="media/' + ex.pic + "-" + n + '.webp" alt="">' + (cap ? "<figcaption>" + cap + "</figcaption>" : "") + "</figure>", part = (b, t) => (t ? '<div><b class="lab">' + b + "</b><p>" + esc(t) + "</p></div>" : "");
    const main = ex.main || [], help = (ex.help || []).map((m) => m.toLowerCase()), n = noteFor({ s: st(), sess: c.sess, item: c.item });
    const film = '<button type="button" class="btn" data-act="' + (st().clips[c.item.ex] && !st().clips[c.item.ex].del ? "clipMenu" : "film") + '" data-ex="' + esc(c.item.ex) + '">' + App.icon("camera") + (clip ? "Your clip" : "Film your own") + "</button>";
    App.sheet(shead(ex.name) +
      (clip ? '<div class="big2 one"><figure><video data-file="' + esc(clip.path) + '" muted loop playsinline controls></video></figure></div>' : ex.pic ? '<div class="big2' + (ex.one ? " one" : "") + '">' + (ex.one ? pic(ex.one) : pic("start", "Start") + pic("peak", "Halfway")) + "</div>" : "") +
      part("Feel it", ex.feel) + part("Do it", [ex.picNote, tipFor(c.slot, c.item, ex)].filter(Boolean).join(" ")) + part("Works", main.length ? U.list(main) + "." + (help.length ? " " + U.list(help).replace(/^./, (x) => x.toUpperCase()) + (help.length === 1 && !/s$/.test(help[0]) ? " helps." : " help.") : "") : "") + (n ? part(n.label, n.text) : "") +
      (clip || ex.pic ? film : '<div class="placard pad"><b class="lab">No picture for this one</b><span>Film your own and it shows on the card, so you remember what it is.</span>' + film + "</div>"));
  });
  App.on("more", () => {
    const c = cur(); if (!c) return;
    const own = (st().settings.inc || {})[c.item.ex], steps = (P().steps || {})[c.ex.equip], inc = steps ? own : E.incFor(st(), c.item.ex);
    // the plan's own steps, such as "1 up to 10 kg, then 2", stay on until he picks a jump himself
    const asPlan = steps ? '<option value=""' + (own ? "" : " selected") + ">" + esc(steps.map((x) => x[1] + (x[0] == null ? "" : " up to " + x[0] + " kg")).join(", then ")) + "</option>" : "";
    const row = (act, text, more) => '<button type="button" class="item" data-act="' + act + '"' + (more || "") + "><span>" + text + "</span></button>";
    const h = shead(c.ex.name) + '<div class="placard">' + row("howto", "How to do it") + row("addSet", "Add a set") + (c.item.planned > 1 && doneCount(c.item) < c.item.planned ? row("dropSet", "One set fewer") : "") + (c.item.skip ? "" : row("skip", "Skip this lift today")) +
      row(clipOf(c.item.ex) || (st().clips[c.item.ex] && !st().clips[c.item.ex].del) ? "clipMenu" : "film", clipOf(c.item.ex) ? "Your clip" : "Film your own", ' data-ex="' + esc(c.item.ex) + '"') + "</div>" +
      (c.ex.noLoad ? "" : '<div class="field"><label for="inc">Smallest weight jump, kg</label><select id="inc" data-chg="setInc">' + asPlan + [0.5, 1, 1.25, 2, 2.5, 5, 10].map((v) => "<option" + (v === inc ? " selected" : "") + ">" + v + "</option>").join("") + "</select></div>") +
      '<div class="field"><label for="exnote">Note to yourself for next time</label>' + App.noteBox('id="exnote" data-focus="no" data-chg="setNote" placeholder="Seat height, pin position, how it felt"', c.item.note) + '<span class="soft">Shows on this lift next time. For Claude, use Tell Claude.</span></div>';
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
    const sent = Object.values(st().comments || {}).filter((x) => x && !x.del).length;
    App.sheet(shead("Tell Claude") +
      '<div class="opts">' + opt(false, "This lift") + opt(true, "Whole session") + '</div><span class="soft" id="tell-on">' + esc(tellAbout(c, t.all)) + "</span>" +
      '<div class="field"><label for="tell">What should change?</label>' + App.noteBox('id="tell" placeholder="Wrong picture, odd tip, doesn\'t suit you"', t.text) + "</div>" +
      '<button type="button" class="btn big go" data-act="tellSave">Save comment</button>' +
      '<span class="soft">Claude can read this when a chat next opens your log. It won\'t come back on the card.</span>' +
      (sent && App.has("comments") ? '<button type="button" class="btn quiet" data-act="comments">Comments you sent (' + sent + ")</button>" : ""));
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
    App.toast(window.RCAuth && window.RCAuth.signedIn() ? "Saved for Claude's next look at your log." : "Saved on this phone. Claude can't see it until you sign in, under Settings.", 4000);
  });
  /* Busy? Swap: the plan's pick and its stand-ins, with what each one needs. */
  function swapSheet(on) {
    const c = cur(); if (!c) return;
    if (doneCount(c.item)) { App.toast("You've already logged sets here, so it can't be swapped now."); return; }
    const opts = swapOptions(slotOf(c.plan, c.item), c.item), kept = (st().settings.swap || {})[c.sess.key + ":" + c.item.slot], can = !!on && on !== c.item.ex, home = on === c.item.planEx;
    const go = (keep, text, gold) => '<button type="button" class="btn' + (gold && can ? " go" : "") + '" data-act="swapGo" data-ex="' + esc(on || "") + '" data-keep="' + keep + '"' + (can ? "" : " disabled") + ">" + text + "</button>";
    App.sheet(shead("Do this instead") + '<div class="placard">' + opts.map((id) => {
      const x = P().exercises[id], mark = id === c.item.ex ? "Now" : id === c.item.planEx ? "Plan's pick" : id === kept ? "Your usual" : "";
      return '<button type="button" class="pick' + (id === on ? " on" : "") + '" data-act="swapPick" data-ex="' + id + '" aria-pressed="' + (id === on) + '">' +
        (x.pic ? '<img class="thumb" src="media/' + x.pic + "-" + (x.one || "start") + '.webp" alt="">' : '<span class="thumb none" aria-hidden="true">' + esc(x.name[0]) + "</span>") +
        '<span class="grow"><b>' + esc(x.name) + '</b><span class="soft">' + esc(EQUIP[x.equip] || "") + "</span>" + heldTag(id) + "</span>" + (mark ? '<span class="' + (mark === "Now" ? "tag" : "fact") + '">' + mark + "</span>" : "") + "</button>";
    }).join("") + "</div>", home && can ? '<button type="button" class="btn big go" data-act="swapGo" data-ex="' + esc(on) + '" data-keep="1">Back to the plan\'s pick</button>' : '<div class="go2">' + go(0, "Just today", true) + go(1, "From now on") + "</div>");
  }
  App.on("swapList", () => swapSheet(null));
  App.on("swapPick", (el) => { if (P().exercises[el.dataset.ex]) swapSheet(el.dataset.ex); });
  function applySwap(to, keep) {
    const c = cur(); if (!c || !P().exercises[to]) return;
    if (doneCount(c.item)) { App.toast("You've already logged sets here, so it can't be swapped now."); return; }
    const k = c.sess.key + ":" + c.item.slot;
    S.change((x) => {
      x.sessions[c.sess.id].items[c.at].ex = to; x.sessions[c.sess.id].u = S.now(); x.ui.edit = null; dropHeld(x, c.sess, c.at);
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
  App.onChange("setInc", (el) => { const c = cur(); if (!c) return; S.change((x) => { x.settings.inc = x.settings.inc || {}; x.settings.inc[c.item.ex] = Number(el.value); x.settings.u = S.now(); }, { quiet: true }); App.stale = true; });
  App.onChange("setSessNote", (el) => { const sess = active(); if (!sess) return; S.change((x) => { x.sessions[sess.id].note = el.value.trim(); x.sessions[sess.id].u = S.now(); }, { quiet: true }); });
  // Undo goes with the session it belongs to
  App.afterRender(() => { if (!active() && document.getElementById("toast").classList.contains("undo")) App.toastOff(); });
  App.onChange("setNote", (el) => { const c = cur(); if (!c) return; S.change((x) => { x.sessions[c.sess.id].items[c.at].note = el.value.trim(); x.sessions[c.sess.id].u = S.now(); }, { quiet: true }); App.stale = true; });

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
  /*
    On the lift the countdown sits in the card (topHtml) and this only moves its digits and stripes. On any other tab a slim
    bar above the tabs shows the time left. Once the rest is over it counts up, until he logs the next set or moves on.
  */
  const LONG = 30 * 60000; // a rest this long over is no longer worth counting
  const busy = () => App.sheetOpen() || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");
  function put(id, text) { const e = document.getElementById(id); if (e && e.textContent !== text) e.textContent = text; }
  function tick() {
    const sess = active(), left = sess && leftOpen();
    // the app was left open on an old session: ask about it, once nothing is being typed
    if (App.tab === "train" && left && !busy() && !document.getElementById("left-open")) App.render();
    let t = st().ui.timer;
    if (t && (!sess || Date.now() - t.end > LONG)) { S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true }); t = null; }
    if (App.tab === "train" && sess && !left) put("mins", minutes(sess));
    const host = document.getElementById("timer"), view = document.getElementById("view"), away = !!t && !left && App.tab !== "train", state = t ? (t.end > Date.now() ? "on" : "over") : "";
    if (host.hidden === away) { host.hidden = !away; view.classList.toggle("resting", away); if (!away) host.innerHTML = ""; }
    if (!t || left) { if (!left && App.tab === "train" && drawn) drawTop(); return; }
    const ms = t.end - Date.now(), at = U.clamp(st().ui.at || 0, 0, sess.items.length - 1), now = restFor(sess, at);
    // You're looking at the app as the rest ends, so the lock-screen alert isn't needed: call it off.
    if (ms <= 3000 && ms > 0 && !t.off && document.visibilityState === "visible") { S.change((x) => { if (x.ui.timer) x.ui.timer.off = true; }, { local: true, quiet: true }); Alert.cancel(); }
    if (now.label !== t.label || now.note !== t.note) { // he skipped, swapped or moved to another exercise
      S.change((x) => { if (x.ui.timer) Object.assign(x.ui.timer, now); }, { local: true, quiet: true });
      if (ms > 5000 && !t.off) Alert.arm(t.end, now.note);
    }
    if (state === "over" && !t.rang) { S.change((x) => { if (x.ui.timer) x.ui.timer.rang = true; }, { local: true, quiet: true }); if (ms < -2000) Sound.cancel(); } // back late: no old beep
    const clock = state === "on" ? U.mmss(Math.ceil(ms / 1000)) : U.mmss(-ms / 1000);
    if (away) {
      if (!host.firstChild) host.innerHTML = '<button type="button" class="minirest" data-act="toLift"><span id="m-label"></span><b id="m-big"></b></button>';
      host.firstChild.classList.toggle("ready", state === "over");
      put("m-label", state === "on" ? now.label : now.label.replace(/^Rest, then /, "Go. Rest over: ")); put("m-big", clock);
      return;
    }
    if (drawn !== state) drawTop();
    put("t-big", clock);
    const bar = document.getElementById("t-bar"); if (bar) bar.style.width = U.clamp((1 - ms / 1000 / t.total) * 100, 0, 100) + "%";
  }
  App.on("toLift", () => App.go("train"));
  /* Leaving the app in the last few seconds of a rest, after the alert was called off: set it again. */
  document.addEventListener("visibilitychange", () => {
    const t = S.get() && st().ui.timer;
    if (document.visibilityState !== "hidden" || !t || !t.off || t.end - Date.now() < 1000) return;
    S.change((x) => { if (x.ui.timer) x.ui.timer.off = false; }, { local: true, quiet: true });
    Alert.arm(t.end, t.note || "Back to it");
  });
  /* 30 seconds more or less. The beep and the lock-screen alert move with it. */
  function shift(sec) {
    const t = st().ui.timer; if (!t) return;
    const end = Math.max(Math.max(t.end, Date.now()) + sec * 1000, Date.now()), left = (end - Date.now()) / 1000;
    S.change((x) => { x.ui.timer = Object.assign({}, t, { end, total: Math.max(t.total + sec, left, 1), rang: false, off: false }); }, { local: true, quiet: true });
    if (left > 0) { Sound.arm(left); Alert.arm(end, t.note || "Back to it"); } else { Sound.cancel(); Alert.cancel(); }
    tick();
  }
  App.on("timerAdd", () => shift(30));
  App.on("timerLess", () => shift(-30));
  App.on("timerSkip", () => { Sound.cancel(); Alert.cancel(); S.change((x) => { x.ui.timer = null; }, { local: true, quiet: true }); tick(); });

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

  /* start is added by js/ui-today.js. The rest is shared with the other screens. */
  window.RCTrain = { active, tick, Wake, wLabel, summary, setsLine, isBody, reopen, leftOpen, lastLogged, doneCount, Sound, Alert, sendTold, QUIET };
})();

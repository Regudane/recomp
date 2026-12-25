/*
  The plan's rules as code: which phase a date is in, how many sets today, what to aim for on each set
  (double progression), weekly weight averages and what the plan says to do about them.
  No screen code here, so it can be tested on its own.
*/
(function () {
  "use strict";
  const G = typeof window !== "undefined" ? window : globalThis;
  const U = G.RCU;
  const P = () => G.RC_PLAN;
  const after = () => ({ id: "after", name: (P().after && P().after.name) || "After the plan", from: P().goal.date, to: "9999-12-31", note: (P().after && P().after.note) || "The plan has run its course. Keep training." });

  function phaseOn(date) {
    const p = P().phases.find((x) => date >= x.from && date <= x.to);
    if (p) return p;
    return date < P().start ? P().phases[0] : after();
  }
  function rirRange(s) { const m = String(s).split("-").map(Number); return [m[0], m.length > 1 ? m[1] : m[0]]; }
  function rirText(r) { return !r ? "" : r[0] === r[1] ? String(r[0]) : r[0] + " or " + r[1]; }

  /* How many sets an exercise gets today. */
  function setCount(slot, phaseId, o) {
    o = o || {};
    if (o.easy) return Math.max(1, Math.ceil(slot.sets / 2));
    let n = slot.sets;
    const extra = slot.bonus && o.extraSets !== false;
    if (phaseId === "reentry" && n === 3) n = 2;
    if (phaseId === "cut2" && extra) n += 1;
    if (phaseId === "peak") n = Math.max(1, n + (extra ? 1 : 0) - 1);
    return n;
  }
  /* Which session the plan puts on a date: "thu", "fri", "sun", "topup" or null. */
  function sessionKeyFor(date) {
    if (date < P().start) return null;
    const w = P().week[U.dow(date)];
    if (!w || !w.session) return null;
    if (w.session === "topup" && date < P().topupsFrom) return null;
    return w.session;
  }
  /* Which food day a date is. The weekday decides, except inside a dated run of higher days (the Christmas break,
     Bali week), where every day eats at the Friday to Sunday level. Returns that day's settings plus high and run. */
  function foodOn(date) {
    const f = P().food;
    const run = (f.highRuns || []).find((r) => date >= r.from && date <= r.to) || null;
    const high = !!run || f.high.days.indexOf(U.dow(date)) >= 0;
    return Object.assign({}, high ? f.high : f.low, { high, run });
  }
  /* The next gym session on or after a date: { key, date }. */
  function nextGym(date) {
    for (let i = 0; i < 8; i++) {
      const d = U.addDays(date, i), k = sessionKeyFor(d);
      if (k && k !== "topup") return { key: k, date: d };
    }
    return null;
  }
  /* A session as planned for a date. */
  function build(key, date, o) {
    o = o || {};
    const s = P().sessions[key], ph = phaseOn(date);
    // A slot can change on a date: slot.then = { from: "2027-01-04", ex, reps, ... } replaces those fields from that day on.
    const dated = (slot) => (slot.then && slot.then.from && date >= slot.then.from ? Object.assign({}, slot, slot.then) : slot);
    const mk = (raw, i, kind, slot) => (slot = dated(raw), {
      i, kind, ex: slot.ex, alts: slot.alts || [], reps: slot.reps, rest: slot.rest || 0, note: slot.note || "", bonus: !!slot.bonus, baseSets: slot.sets,
      sets: kind === "prep" ? slot.sets : setCount(slot, ph.id, o),
      rir: kind === "prep" ? null : (ph.id === "reentry" || o.easy) ? [3, 3] : rirRange(slot.rir),
    });
    const slots = [];
    if (s.prep) slots.push(mk(s.prep, -1, "prep"));
    s.slots.forEach((sl, i) => slots.push(mk(sl, i, "main")));
    slots.forEach((sl) => { sl.side = !!(P().exercises[sl.ex] || {}).side; });
    return { key, name: s.name, short: s.short, where: s.where, warmup: s.warmup, phase: ph, easy: !!o.easy, slots, extras: (s.extras || []).map((sl, i) => mk(sl, 100 + i, "extra")) };
  }

  function sessionsSorted(state) {
    return Object.values(state.sessions || {}).filter((s) => s && !s.del).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start || 0) - (b.start || 0)));
  }
  const doneSets = (item) => (item.sets || []).filter((s) => s && s.t && s.r > 0);
  /* Past times an exercise was done, newest first. key = only in that session type; skipId = leave this session out.
     Sets logged before the rest was skipped count (item.skip says so): they set the next weight and aim, but a
     part-done exercise never earns more weight and is never read as reps falling. */
  function history(state, exId, key, skipId) {
    const out = [];
    for (const s of sessionsSorted(state)) {
      if (s.id === skipId || (key && s.key !== key)) continue;
      for (const it of s.items || []) {
        if (it.ex !== exId) continue;
        const d = doneSets(it);
        if (d.length) out.push({ session: s, item: it, sets: d });
      }
    }
    return out.reverse();
  }
  function incFor(state, exId) {
    const own = state.settings && state.settings.inc && state.settings.inc[exId];
    if (own != null && own > 0) return own;
    return P().increments[P().exercises[exId].equip] || 2.5;
  }
  const round = (n) => Math.round(n * 4) / 4;
  function when(date, today) {
    const gap = U.daysBetween(date, today);
    if (gap === 0) return "earlier today";
    if (gap > 0 && gap <= 8) return "last " + U.dayName(date);
    return "on " + U.short(date);
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const wText = (w, body) => (body && !w ? "body weight" : U.num(w) + " kg");
  /* What he did, set by set, each weight named once: "7 kg for 7, then 4 kg for 11", "22 kg for 9, 9". */
  function setsText(sets, body) {
    const runs = [];
    sets.forEach((s) => { const r = runs[runs.length - 1]; if (r && r.w === (s.w || 0)) r.reps.push(s.r); else runs.push({ w: s.w || 0, reps: [s.r] }); });
    return runs.map((r) => wText(r.w, body) + " for " + r.reps.join(", ")).join(", then ");
  }
  /* Does today ask for more reps than the day these sets were done? Compares the two rep ranges in the plan. If the
     exercise wasn't in that session's plan (a swap that has since gone, or one added on the day), looks at his reps. */
  function asksMore(past, exId, lo) {
    const s = P().sessions[past.session.key] ? build(past.session.key, past.session.date).slots : [];
    const was = s.find((x) => x.ex === exId) || s.find((x) => x.alts.indexOf(exId) >= 0);
    return was && was.reps !== "max" ? lo > was.reps[0] : past.sets.some((x) => x.r < lo);
  }
  /* A start for a day the plan itself calls lighter: from his hardest set, counting the reps he had left, the weight
     that should give the bottom of today's range at today's reserve. Rounded down to a weight he can pick up, and
     always at least one jump lighter. */
  function lighterStart(sets, lo, left, inc) {
    const est = Math.min.apply(null, sets.map((s) => ((s.w || 0) * (1 + (s.r + (s.rir || 0)) / 30)) / (1 + (lo + left) / 30)));
    const top = Math.min.apply(null, sets.map((s) => s.w || 0)) - inc;
    return Math.max(0, Math.min(Math.floor(est / inc + 1e-9) * inc, top));
  }

  /*
    What to aim for today on one exercise. Returns { targets: [{ w, lo, hi, aim }], title, detail, kind, flag, last }.
    The plan's rule: when every set reaches the top of the rep range at the target reps in reserve, add the smallest
    weight jump next time, then build the reps back up.
  */
  function coach(state, key, slot, exId, sessionId, date) {
    const ex = P().exercises[exId];
    const ph = phaseOn(date).id;
    const body = ex.equip === "body" || ex.equip === "band";
    const isMax = slot.reps === "max";
    const lo = isMax ? null : slot.reps[0], hi = isMax ? null : slot.reps[1];
    const n = slot.sets;
    const H = history(state, exId, key, sessionId);
    const any = H.length ? null : history(state, exId, null, sessionId)[0] || null;
    const rt = rirText(slot.rir);
    const targets = [];
    let title = "", detail = "", kind = "first", flag = "";

    if (slot.kind === "prep") {
      const w = H.length ? H[0].sets[0].w : any ? any.sets[0].w : null;
      for (let i = 0; i < n; i++) targets.push({ w, lo, hi, aim: hi });
      return { targets, title: "Warm-up, keep it light", detail: "Elbow tucked at your side. This wakes up the shoulder before you press.", kind: "prep", flag, last: H[0] || any, rirTxt: "" };
    }
    if (!H.length) {
      const more = !!any && !isMax && any.sets.some((s) => s.w > 0) && asksMore(any, exId, lo);
      const left = slot.rir ? slot.rir[1] : 2;
      let w = any ? any.sets[0].w || 0 : body ? 0 : null;
      for (let i = 0; i < n; i++) targets.push({ w, lo, hi, aim: null });
      if (isMax) {
        title = "As many as you can";
        detail = "Stop " + rt + " short of failure. Today's numbers become the ones to beat.";
      } else if (more) {
        // Only a day the plan calls lighter gets a worked-out weight. Anywhere else, use a weight from last time: one that
        // already made today's reps, or the lighter of two. With neither, say what he did and let him choose.
        const loads = any.sets.map((s) => s.w || 0), light = Math.min.apply(null, loads), inc = incFor(state, exId);
        const planned = slot.ex === exId && /lighter than/i.test(slot.note || "");
        const go = planned ? lighterStart(any.sets, lo, left, inc) : 0;
        const made = loads.filter((x) => any.sets.every((s) => (s.w || 0) !== x || s.r >= lo));
        w = go > 0 ? go : made.length ? Math.max.apply(null, made) : light < Math.max.apply(null, loads) && light > 0 ? light : null;
        targets.forEach((t) => (t.w = w));
        title = go > 0 ? "Go lighter: about " + wText(w, body) : w ? "Start at " + wText(w, body) : "Pick today's weight";
        detail = cap(when(any.session.date, date)) + ": " + setsText(any.sets, body) + (go > 0 || made.length ? ". Today asks for more reps, " + lo + " to " + hi + "." : ". Today asks for more reps, " + lo + " to " + hi + ", so you may need less.") + " Stop " + rt + " short.";
      } else if (any) {
        title = "Start at " + wText(w, body);
        detail = cap(when(any.session.date, date)) + ", in another session: " + setsText(any.sets, body) + ". Stop " + rt + " short.";
      } else {
        title = ph === "reentry" ? "Find your weight" : "First time here";
        detail = "Pick a weight that leaves about " + left + (left === 1 ? " rep" : " reps") + " in reserve at " + lo + " to " + hi + " reps." + (body ? " Body weight is fine to start." : "");
      }
      return { targets, title, detail, kind, flag, last: any, rirTxt: rt };
    }

    const last = H[0], sets = last.sets, reps = sets.map((s) => s.r);
    const w0 = sets[0].w || 0;
    const day = when(last.session.date, date);
    if (isMax) {
      for (let i = 0; i < n; i++) { const s = sets[Math.min(i, sets.length - 1)]; targets.push({ w: s.w || 0, lo: null, hi: null, aim: s.r + 1 }); }
      title = "Beat " + reps.join(" and ");
      detail = cap(day) + " you got " + reps.join(", ") + ". Stop " + rt + " short of failure." + (reps.some((r) => r > 25) ? " You're past 25 reps, so make it harder, not longer." : "");
      kind = "hold";
    } else {
      const rirOk = sets.every((s) => s.rir == null || s.rir >= slot.rir[0]);
      const sameW = sets.every((s) => (s.w || 0) >= w0);
      const enough = !last.item.skip && sets.length >= Math.min(n, last.item.planned || sets.length);
      const allTop = sets.every((s) => s.r >= hi);
      // The weight changed from set to set last time (finding a weight). The working weight is where it ended up,
      // as long as that set made the rep range. If the last set fell short (too big a jump), it is the heaviest
      // weight that did make the range. It only goes up again once every set reaches the top there.
      const top = sets[sets.length - 1], wTop = top.w || 0;
      const mixed = sets.some((s) => (s.w || 0) !== w0);
      if (mixed) {
        let work = top, why = wTop > w0 ? "up" : "down";
        if (top.r < lo) {
          const made = sets.filter((s) => s.r >= lo);
          work = made.length ? made.reduce((a, s) => ((s.w || 0) >= (a.w || 0) ? s : a), made[0]) : sets.reduce((a, s) => ((s.w || 0) < (a.w || 0) ? s : a), sets[0]);
          why = "over";
        }
        const wWork = work.w || 0, aim = U.clamp(work.r, lo, hi);
        for (let i = 0; i < n; i++) targets.push({ w: wWork, lo, hi, aim });
        kind = "hold";
        title = cap(wText(wWork, body)) + " for every set";
        detail = (why === "up" ? cap(day) + " you worked up to " + wText(wWork, body) + " and got " + work.r + "."
          : why === "down" ? cap(day) + " you came down to " + wText(wWork, body) + " and got " + work.r + "."
          : cap(day) + " " + wText(wTop, body) + " only gave you " + top.r + ", so stay on " + wText(wWork, body) + ".") +
          " Aim for " + aim + " on each set." +
          (last.session.phase === "reentry" && ph !== "reentry" ? " Re-entry is over, so stop " + rt + " short now." : "");
      } else if (enough && sameW && rirOk && allTop) {
        const inc = incFor(state, exId), w = round(w0 + inc);
        for (let i = 0; i < n; i++) targets.push({ w, lo, hi, aim: lo });
        kind = "up";
        title = body && !w0 ? "Add " + U.num(inc) + " kg today" : "Up to " + U.num(w) + " kg today";
        detail = "You got " + reps.join(", ") + " at " + wText(w0, body) + " " + day + ". Build the reps back up from " + lo + ".";
      } else {
        const aims = [];
        for (let i = 0; i < n; i++) {
          const s = sets[Math.min(i, sets.length - 1)];
          const aim = U.clamp(s.r + (s.r < hi ? 1 : 0), lo, hi);
          aims.push(aim);
          targets.push({ w: s.w || 0, lo, hi, aim });
        }
        kind = "hold";
        const moved = last.session.phase === "reentry" && ph !== "reentry";
        if (moved) {
          title = cap(wText(w0, body)) + " again, closer to failure";
          detail = "Re-entry is over. Stop " + rt + " short now and the reps should climb. " + cap(day) + ": " + reps.join(", ") + ".";
        } else {
          title = cap(wText(w0, body)) + " again, beat your reps";
          detail = cap(day) + " you got " + reps.join(", ") + ". Aim for " + aims.join(", ") + "." +
            (allTop && !rirOk ? " You reached the top of the range, but closer to failure than planned. Get there with " + rt + " in reserve before adding weight." : "");
        }
      }
      const whole = H.filter((h) => !h.item.skip);
      if (whole.length >= 3 && whole[0] === last) {
        const tot = (h) => h.sets.reduce((a, s) => a + s.r, 0), w = (h) => h.sets[0].w || 0;
        if (tot(whole[0]) < tot(whole[1]) && tot(whole[1]) < tot(whole[2]) && w(whole[0]) <= w(whole[1]) && w(whole[1]) <= w(whole[2])) {
          flag = "Your reps have fallen two sessions in a row. If you also feel flat, add about 170 calories a day or take an easy week.";
        }
      }
    }
    return { targets, title, detail, kind, flag, last, rirTxt: rt };
  }

  /* ---- progress ---- */
  const e1rm = (w, r) => (w > 0 ? w * (1 + r / 30) : r);
  function series(state, exId) {
    return history(state, exId).filter((h) => h.item.kind !== "prep").reverse().map((h) => {
      let best = h.sets[0];
      for (const s of h.sets) if (e1rm(s.w || 0, s.r) > e1rm(best.w || 0, best.r)) best = s;
      return { date: h.session.date, key: h.session.key, w: best.w || 0, r: best.r, e1: e1rm(best.w || 0, best.r), sets: h.sets, part: !!h.item.skip, total: h.sets.reduce((a, s) => a + s.r, 0) };
    });
  }
  function exercisesDone(state) {
    const seen = {};
    for (const s of sessionsSorted(state)) for (const it of s.items || []) if (it.kind !== "prep" && doneSets(it).length && P().exercises[it.ex]) seen[it.ex] = (seen[it.ex] || 0) + 1;
    return Object.keys(seen).sort((a, b) => P().exercises[a].name.localeCompare(P().exercises[b].name));
  }
  /* A lift counts as stalled when its best set hasn't improved over its last three sessions. */
  function stalled(state) {
    const out = [];
    for (const exId of exercisesDone(state)) {
      const s = series(state, exId).filter((x) => x.key !== "topup" && !x.part);
      if (s.length < 3) continue;
      const a = s.slice(-3);
      if (a[2].e1 <= a[1].e1 && a[1].e1 <= a[0].e1) out.push({ ex: exId, name: P().exercises[exId].name, from: a[0], to: a[2] });
    }
    return out;
  }
  function muscleSets(state, mon) {
    const end = U.addDays(mon, 6), t = {};
    P().muscles.forEach((m) => (t[m] = 0));
    for (const s of sessionsSorted(state)) {
      if (s.date < mon || s.date > end) continue;
      for (const it of s.items || []) {
        const ex = P().exercises[it.ex], n = doneSets(it).length;
        if (!ex || !n || it.kind === "prep") continue;
        (ex.main || []).forEach((m) => { if (m in t) t[m] += n; });
        (ex.help || []).forEach((m) => { if (m in t) t[m] += n * 0.5; });
      }
    }
    return t;
  }
  function plannedMuscleSets(date, o) {
    const t = {};
    P().muscles.forEach((m) => (t[m] = 0));
    const mon = U.monday(date);
    for (let i = 0; i < 7; i++) {
      const d = U.addDays(mon, i), k = sessionKeyFor(d);
      if (!k) continue;
      for (const sl of build(k, d, o).slots) {
        if (sl.kind === "prep") continue;
        const ex = P().exercises[sl.ex];
        (ex.main || []).forEach((m) => { if (m in t) t[m] += sl.sets; });
        (ex.help || []).forEach((m) => { if (m in t) t[m] += sl.sets * 0.5; });
      }
    }
    return t;
  }

  /* ---- body weight ---- */
  function weightOn(state, date) { const w = state.weights && state.weights[date]; return w && w.v > 0 ? w.v : null; }
  function sevenDay(state, date) {
    let sum = 0, n = 0;
    for (let i = 0; i < 7; i++) { const v = weightOn(state, U.addDays(date, -i)); if (v) { sum += v; n++; } }
    return n ? { avg: sum / n, n } : null;
  }
  /* Monday-to-Sunday averages, oldest first: [{ mon, avg, n, change }] (change is against the week before). */
  function weeks(state) {
    const by = {};
    for (const d of Object.keys(state.weights || {})) {
      const v = weightOn(state, d);
      if (!v) continue;
      const m = U.monday(d);
      (by[m] = by[m] || []).push(v);
    }
    const out = Object.keys(by).sort().map((m) => ({ mon: m, avg: by[m].reduce((a, b) => a + b, 0) / by[m].length, n: by[m].length }));
    out.forEach((w, i) => { const p = out[i - 1]; w.change = p && U.daysBetween(p.mon, w.mon) === 7 ? w.avg - p.avg : null; });
    return out;
  }
  function waistSeries(state) {
    return Object.keys(state.measures || {}).sort().filter((d) => state.measures[d] && state.measures[d].waist > 0).map((d) => ({ date: d, v: state.measures[d].waist }));
  }
  /* What the plan's table says about the last two finished weeks. */
  function scaleVerdict(state, date) {
    const rules = P().scale;
    const thisMon = U.monday(date);
    // The first full week from the date the plan names is the starting point. Earlier weeks are shown but never judged.
    const base = U.dow(rules.judgedFrom) === 1 ? rules.judgedFrom : U.addDays(U.monday(rules.judgedFrom), 7);
    const first = U.addDays(base, 20); // the Sunday that ends the third week: the first two weekly changes there can be
    const done = weeks(state).filter((w) => w.mon < thisMon || U.dow(date) === 0).map((w) => (w.mon <= base ? Object.assign({}, w, { change: null }) : w));
    const lastTwo = done.slice(-2);
    const when1 = "Your first verdict can come on " + U.nice(first);
    if (date < rules.judgedFrom) return { kind: "wait", text: rules.before + " " + when1 + ".", weeks: lastTwo };
    if (date < first) return { kind: "need", text: when1 + ". It needs 3 or more weigh-ins in each week from " + U.short(base) + ". Until then, your weekly averages are here to read, not to act on.", weeks: lastTwo };
    if (lastTwo.length < 2 || lastTwo[0].change == null || lastTwo[1].change == null || done.slice(-3).some((w) => w.n < 3)) {
      return { kind: "need", text: "Weigh in most mornings. The plan needs three weeks in a row, with 3 or more weigh-ins in each, before it judges the trend.", weeks: lastTwo };
    }
    const d1 = -lastTwo[1].change, d2 = -lastTwo[0].change;
    const up = (d) => d <= -0.1 + 1e-9; // less than 0.1 kg either way is holding
    // The waist needs two readings about two weeks apart. Without them the app doesn't know, and says so.
    const ws = waistSeries(state), latest = ws[ws.length - 1] || null;
    const old = latest ? ws.filter((x) => U.daysBetween(x.date, latest.date) >= 13).pop() || null : null;
    const stale = !!latest && U.daysBetween(latest.date, date) > 14;
    const known = !!old && !stale, shrinking = known && old.v - latest.v >= 0.5;
    if (d1 > 0.4 && d2 > 0.4) return { kind: "fast", text: "Dropping more than 0.4 kg a week for two weeks. " + rules.rows[3][1], weeks: lastTwo };
    if (d1 < 0.15 && d2 < 0.15) {
      const rising = up(d1) && up(d2);
      if (!known) {
        const sun = U.dow(date) === 0 ? "today" : "on Sunday";
        return { kind: "tape", text: (rising ? "Your weight has gone up two weeks running. " : "Your weight is holding. ") + (stale ? "Your last waist reading is from " + U.short(latest.date) + ". Measure it again " + sun : latest ? "One waist reading isn't enough to compare. Measure it again " + sun : "Measure your waist " + sun) + " to know what that means.", weeks: lastTwo };
      }
      if (shrinking && rising) return { kind: "ok", text: "Your weight is up two weeks running but your waist is shrinking. See what next week does.", weeks: lastTwo };
      if (shrinking) return { kind: "ok", text: "Your weight is holding while your waist shrinks. That's recomposition. Keep going.", weeks: lastTwo };
      return { kind: "slow", text: (rising ? "Your weight has gone up two weeks running" : "Less than 0.15 kg a week for two weeks") + " and your waist isn't shrinking. " + rules.rows[2][1] + " If that would take weekdays below 1,600 calories, check in with Claude first.", weeks: lastTwo };
    }
    if (up(d1)) return { kind: "up", text: "Up " + U.num(-d1, 1) + " kg " + (lastTwo[1].mon === thisMon ? "this" : "last") + " week. One week doesn't call for a change. See what next week does.", weeks: lastTwo };
    return { kind: "ok", text: "On track. Keep going.", weeks: lastTwo };
  }
  function goalCountdown(date) {
    const days = U.daysBetween(date, P().goal.date);
    return { days, weeks: Math.floor(days / 7), name: P().goal.name };
  }
  /* The second Sunday rhythm: check-ins fall on 13 Dec, 27 Dec, 10 Jan and so on. */
  function isCheckIn(date) {
    if (U.dow(date) !== 0) return false;
    const gap = U.daysBetween(P().start, date);
    return gap > 0 && gap % 14 === 0;
  }
  function checkInSummary(state, date) {
    const wk = weeks(state).filter((w) => w.mon < U.monday(date) || U.dow(date) === 0).slice(-2);
    const ws = waistSeries(state).slice(-2);
    return { weeks: wk, waist: ws, stalled: stalled(state) };
  }

  G.RCE = { phaseOn, rirRange, rirText, setCount, sessionKeyFor, foodOn, nextGym, build, sessionsSorted, doneSets, history, incFor, coach, e1rm, series, exercisesDone, stalled,
    muscleSets, plannedMuscleSets, weightOn, sevenDay, weeks, waistSeries, scaleVerdict, goalCountdown, isCheckIn, checkInSummary, when };
})();

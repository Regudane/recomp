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
     A session after skipId is left out too: fixing an old session must not show a later one as last time.
     Sets logged before the rest was skipped count (item.skip says so): they set the next weight and aim, but a
     part-done exercise never earns more weight and is never read as reps falling. */
  function history(state, exId, key, skipId) {
    const out = [];
    for (const s of sessionsSorted(state)) {
      if (skipId && s.id === skipId) break;
      if (key && s.key !== key) continue;
      for (const it of s.items || []) {
        if (it.ex !== exId) continue;
        const d = doneSets(it);
        if (d.length) out.push({ session: s, item: it, sets: d });
      }
    }
    return out.reverse();
  }
  const ownInc = (state, exId) => { const own = state.settings && state.settings.inc && state.settings.inc[exId]; return own != null && own > 0 ? own : null; };
  /* Steps that change with the weight, from the plan: steps.dumbbell = [[10, 1], [null, 2]] is 1 kg steps up to 10 kg,
     then 2 kg. His own setting for a lift wins, and a plan without steps uses the one jump in increments. */
  function stepsFor(state, exId) {
    const s = !ownInc(state, exId) && (P().steps || {})[P().exercises[exId].equip];
    return Array.isArray(s) && s.length && s.every((x) => Array.isArray(x) && x[1] > 0) ? s : null;
  }
  /* Every weight on the steps around w: the one at or under it, and the next one above. */
  function rungs(steps, w) {
    let at = 0;
    for (const [to, by] of steps) {
      const end = to == null ? Infinity : to;
      if (w < end - 1e-9) { const lo = at + Math.floor((w - at) / by + 1e-9) * by; return [round(lo), round(Math.min(lo + by, end))]; }
      at = end;
    }
    const by = steps[steps.length - 1][1], lo = at + Math.floor((w - at) / by + 1e-9) * by;
    return [round(lo), round(lo + by)];
  }
  /* The jump at a weight. Without a weight, the lift's usual jump. */
  function incFor(state, exId, w) {
    const st = w == null ? null : stepsFor(state, exId);
    if (st) { const r = rungs(st, w); return round(r[1] - r[0]); }
    return ownInc(state, exId) || P().increments[P().exercises[exId].equip] || 2.5;
  }
  /* The next weight he can pick up, one step up (dir 1) or down (dir -1). */
  function stepFrom(state, exId, w, dir) {
    const st = stepsFor(state, exId);
    if (!st) return Math.max(0, round(w + dir * incFor(state, exId)));
    const r = rungs(st, w);
    if (dir > 0) return r[1];
    return r[0] < w - 1e-9 ? r[0] : w > 0 ? rungs(st, w - 0.01)[0] : 0;
  }
  /* Rounded down to a weight he can pick up. */
  function fitDown(state, exId, w) {
    const st = stepsFor(state, exId), inc = incFor(state, exId);
    return Math.max(0, st ? rungs(st, w)[0] : Math.floor(w / inc + 1e-9) * inc);
  }
  const round = (n) => Math.round(n * 4) / 4;
  function when(date, today) {
    const gap = U.daysBetween(date, today);
    if (gap === 0) return "earlier today";
    if (gap > 0 && gap <= 8) return "last " + U.dayName(date);
    return "on " + U.short(date);
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const eachText = (w, ex) => U.num(w) + " kg" + (ex.each ? " each" : ""); // a dumbbell in each hand says so
  const wText = (w, body) => (body && !w ? "body weight" : U.num(w) + " kg");
  /* What he did, set by set, each weight named once: "7 kg for 7, then 4 kg for 11", "22 kg for 9, 9". */
  function setsText(sets, body) {
    const runs = [];
    sets.forEach((s) => { const r = runs[runs.length - 1]; if (r && r.w === (s.w || 0)) r.reps.push(s.r); else runs.push({ w: s.w || 0, reps: [s.r] }); });
    return runs.map((r) => wText(r.w, body) + " for " + r.reps.join(", ")).join(", then ");
  }
  /* The rep range the plan gave this lift on a past day, or null if it wasn't in that session's plan. */
  function rangeThen(past, exId) {
    const s = P().sessions[past.session.key] ? build(past.session.key, past.session.date).slots : [];
    const was = s.find((x) => x.ex === exId) || s.find((x) => x.alts.indexOf(exId) >= 0);
    return was ? was.reps : null;
  }
  /* Does today ask for more reps than the day these sets were done? Compares the two rep ranges in the plan. If the
     exercise wasn't in that session's plan (a swap that has since gone, or one added on the day), looks at his reps. */
  function asksMore(past, exId, lo) {
    const was = rangeThen(past, exId);
    return was && was !== "max" ? lo > was[0] : past.sets.some((x) => x.r < lo);
  }
  /*
    His strength against the plan's yardstick. A lift with guide.std in the plan is rated: std is what the published
    tables give for one rep, so any two rated lifts can be compared. The numbers are the plan's; only the method is here.
  */
  const score = (s) => (s.w || 0) * (1 + (s.r + (s.rir || 0)) / 30);
  const guideOf = (exId) => { const g = P().guide && (P().exercises[exId] || {}).guide; return g && g.std > 0 ? g : null; };
  const perRep = (lo, left) => 1 + (lo + left) / 30;
  /* Sets that count for a score, by lift: the last guide.days up to a date. upto = { sid, t } also leaves out sets that
     session logged later than t, and the one logged at t. */
  function ratedSets(state, date, upto) {
    const out = {}, days = P().guide.days || 42;
    for (const s of sessionsSorted(state)) {
      if (s.date > date || U.daysBetween(s.date, date) > days) continue;
      const slots = [];
      for (const it of s.items || []) {
        if (it.kind === "prep" || !guideOf(it.ex) || !doneSets(it).length) continue;
        const slot = slotIn(state, s, it, slots), asked = slot.rir ? slot.rir[1] : null;
        for (const z of doneSets(it)) if (z.w > 0 && z.r + (z.rir || 0) <= 20 && !(upto && s.id === upto.sid && z.t >= upto.t)) (out[it.ex] = out[it.ex] || []).push({ w: z.w, r: z.r, rir: z.rir, sid: s.id, date: s.date, pushed: z.rir != null && asked != null && z.rir < asked });
      }
    }
    return out;
  }
  const bestOf = (sets) => sets.reduce((a, s) => (score(s) > score(a) ? s : a));
  /* { v, ex, best, via }: how strong he is against the yardstick, judged by his other lifts, and the lift that says so.
     A close relative first, then the same family, then presses and rows, then everything. A lift is open when it only
     shows the least he can do: its best set had 4 or more left, or no set went past the effort that day asked for (such as
     a careful first estimate done as told). Open lifts are used only when there is nothing better. */
  function level(all, exId) {
    const g = guideOf(exId);
    const L = Object.keys(all).filter((k) => k !== exId).map((k) => { const best = bestOf(all[k]); return { ex: k, fam: guideOf(k).fam, best, v: score(best) / guideOf(k).std, open: best.rir >= 4 || !all[k].some((s) => s.pushed) }; });
    const closed = (a) => a.some((x) => !x.open);
    let set = L.filter((x) => x.ex === g.like && !x.open), via = "near";
    if (!set.length) set = L.filter((x) => x.fam === g.fam);
    if (!closed(set)) { set = L.filter((x) => x.fam === "press" || x.fam === "pull"); via = "main"; }
    if (!closed(set)) { set = L; via = "all"; }
    if (closed(set)) set = set.filter((x) => !x.open);
    if (!set.length) return null;
    set.sort((a, b) => a.v - b.v);
    return Object.assign({ via }, set[Math.ceil(set.length / 2) - 1]);
  }
  /* The weight he can pick up nearest to w, the lower one on a tie, never above top. */
  function nearest(state, exId, w, top) {
    const lo = fitDown(state, exId, w), hi = stepFrom(state, exId, lo, 1), pick = hi - w < w - lo - 1e-9 ? hi : lo;
    return pick <= top + 1e-9 ? pick : lo <= top + 1e-9 ? lo : fitDown(state, exId, top);
  }
  /* A starting weight for a rated lift, from his other lifts, on the light side: { w, level } or null. */
  function estimate(state, exId, lo, left, date, all) {
    const g = guideOf(exId);
    if (!g) return null;
    const lv = level(all || ratedSets(state, date), exId);
    if (!lv) return null;
    const full = (g.std * lv.v) / perRep(lo, left), rel = g.under && history(state, g.under)[0];
    const w = nearest(state, exId, full * (g.care || 0.9), rel ? Math.min(full, Math.max.apply(null, rel.sets.map((s) => s.w || 0))) : full);
    return w > 0 ? { w, level: lv } : null;
  }
  /* The weight the "Light for you" note names for a set: what his other lifts point to and nothing past it, and never more
     than his own sets on this lift that weren't easy. If that is no more than he lifted, there is nothing to say. mine = his other sets on it that count. */
  function lightPoint(state, exId, s, lo, left, date, all, mine) {
    const est = estimate(state, exId, lo, left, date, all), own = mine.filter((x) => x.rir != null && x.rir < 4).map(score);
    const w = est ? est.w : 0;
    return own.length ? Math.min(w, fitDown(state, exId, Math.max.apply(null, own) / perRep(lo, left))) : w;
  }
  /* Do two earlier sessions already sit at about this set's level? Then it is his. */
  function settled(mine, s, not) {
    const days = {};
    mine.filter((x) => not.indexOf(x.sid) < 0).forEach((x) => (days[x.sid] = Math.max(days[x.sid] || 0, score(x))));
    return Object.values(days).filter((v) => Math.abs(v - score(s)) <= 0.1 * score(s) + 1e-9).length >= 2;
  }
  const bandOf = (g) => { const b = P().guide.bands || {}; return b[g.fam] || b.default || null; };
  /* Today's own session is left out, so the card's weight stays put once he has started.
     Every set last time left 4 or more and his other lifts point higher: open heavier than the normal rules would. At
     most two steps, and at most a third, above last time. { w, point } or null. */
  function heavierStart(state, exId, slot, last, date, sessionId) {
    const g = guideOf(exId), h = P().hold, lo = slot.reps[0], left = slot.rir ? slot.rir[1] : 2, was = rangeThen(last, exId);
    if (!g || g.notes === false || (was && String(was) !== String(slot.reps)) || !last.sets.every((s) => s.w > 0 && s.rir >= 4 && s.r >= lo)) return null;
    if (h && (h.lifts || []).indexOf(exId) >= 0 && (!h.until || date < h.until)) return null;
    const all = ratedSets(state, date, sessionId ? { sid: sessionId, t: 0 } : null), lv = level(all, exId), band = bandOf(g), mine = all[exId] || [], best = bestOf(last.sets);
    if (!lv || !band || best.r + best.rir > 20 || score(best) / (g.std * lv.v) >= band.easy || settled(mine.filter((x) => x.date < last.session.date), best, [last.session.id])) return null;
    const point = lightPoint(state, exId, best, lo, left, date, all, mine), top = Math.max.apply(null, last.sets.map((s) => s.w));
    const one = stepFrom(state, exId, top, 1), two = stepFrom(state, exId, one, 1), w = Math.min(fitDown(state, exId, point), two, Math.max(one, fitDown(state, exId, (top * 4) / 3)));
    return w > top ? { w, point } : null;
  }
  /* A start for a day the plan itself calls lighter: from his hardest set, counting the reps he had left, the weight
     that should give the bottom of today's range at today's reserve. Rounded down to a weight he can pick up, and
     always at least one jump lighter. */
  function lighterStart(state, exId, sets, lo, left) {
    const est = Math.min.apply(null, sets.map((s) => ((s.w || 0) * (1 + (s.r + (s.rir || 0)) / 30)) / (1 + (lo + left) / 30)));
    return Math.min(fitDown(state, exId, est), stepFrom(state, exId, Math.min.apply(null, sets.map((s) => s.w || 0)), -1));
  }

  /*
    What to aim for today on one exercise. Returns { targets: [{ w, lo, hi, aim }], title, detail, kind, flag, last, low }.
    low asks the card for the lower pictures, because these words are longer (N3, CO-4, 5, 18, 19 and 28).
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
    // Numbers to beat come from normal sessions: this day's, then another day's. An easy one is used only when there is nothing else.
    const every = history(state, exId, null, sessionId), normal = every.filter((h) => !h.session.easy);
    const from = normal.length ? normal : every;
    let other = false, H = from.filter((h) => h.session.key === key), any = H.length ? null : from[0] || null;
    // Done only on another day, for the same rep range: that day's history counts as this day's.
    if (any && !isMax && slot.kind !== "prep" && String(rangeThen(any, exId)) === String(slot.reps)) { H = from.filter((h) => h.session.key === any.session.key); any = null; other = true; }
    const rt = rirText(slot.rir);
    const targets = [];
    let title = "", detail = "", kind = "first", flag = "", guess = null, low = false;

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
        // A weight that already made today's reps is kept, unless the plan itself calls today lighter. So is a lighter one he
        // came down to, if it is within a step of the worked-out start. Otherwise he gets the worked-out start. Added weight
        // on a body weight lift can't be worked out this way, so there he keeps the old words.
        const loads = any.sets.map((s) => s.w || 0), light = Math.min.apply(null, loads);
        const planned = slot.ex === exId && /lighter than/i.test(slot.note || "");
        const made = loads.filter((x) => any.sets.every((s) => (s.w || 0) !== x || s.r >= lo));
        let go = body || (made.length && !planned) ? 0 : lighterStart(state, exId, any.sets, lo, left);
        if (go > 0 && !planned && light < Math.max.apply(null, loads) && light <= stepFrom(state, exId, go, 1)) go = 0;
        low = true;
        w = go > 0 ? go : made.length ? Math.max.apply(null, made) : light < Math.max.apply(null, loads) && light > 0 ? light : null;
        targets.forEach((t) => (t.w = w));
        title = go > 0 ? "Go lighter: about " + wText(w, body) : w ? "Start at " + wText(w, body) : "Pick today's weight";
        detail = cap(when(any.session.date, date)) + ": " + setsText(any.sets, body) + (go > 0 || made.length ? ". Today asks for more reps, " + lo + " to " + hi + "." : ". Today asks for more reps, " + lo + " to " + hi + ", so you may need less.") + " Stop " + rt + " short.";
      } else if (any) {
        // The weight he finished on. If that set fell under today's range, the heaviest that made it, if any did.
        const end = any.sets[any.sets.length - 1], made = any.sets.filter((s) => s.r >= lo).map((s) => s.w || 0);
        w = end.r >= lo || !made.length ? end.w || 0 : Math.max.apply(null, made);
        targets.forEach((t) => (t.w = w));
        title = "Start at " + wText(w, body);
        detail = cap(when(any.session.date, date)) + ", in another session: " + setsText(any.sets, body) + ". Stop " + rt + " short.";
      } else if ((guess = estimate(state, exId, lo, left, date))) {
        kind = "guess";
        targets.forEach((t) => (t.w = guess.w));
        const b = guess.level.best, of = P().exercises[guess.level.ex], from1 = of.name.charAt(0).toLowerCase() + of.name.slice(1), set1 = wText(b.w) + " for " + b.r;
        title = "Estimate: " + eachText(guess.w, ex);
        detail = (guess.level.via === "near" ? "From your " + from1 + ", " + set1 : "From your " + (guess.level.via === "main" ? "presses and rows" : "other lifts") + " (" + from1 + ", " + set1 + ")") + ". Set 2 goes up or down to suit.";
      } else if (ex.noLoad) {
        title = "No weight on this one";
        detail = lo + " to " + hi + " reps" + (ex.side ? " each side" : "") + ", stopping " + rt + " short. Too easy? Take 3 seconds on each rep.";
      } else if (P().guide && (ex.equip === "machine" || ex.equip === "cable")) {
        title = "Find your weight";
        detail = "Dumbbell weights don't carry over here. Leave about " + left + (left === 1 ? " rep" : " reps") + " in reserve at " + lo + " to " + hi + " reps.";
      } else {
        title = ph === "reentry" ? "Find your weight" : "First time here";
        detail = "Pick a weight that leaves about " + left + (left === 1 ? " rep" : " reps") + " in reserve at " + lo + " to " + hi + " reps." + (body ? " Body weight is fine to start." : "");
      }
      return { targets, title, detail, kind, flag, last: any, rirTxt: rt, low };
    }

    const last = H[0], sets = last.sets, reps = sets.map((s) => s.r);
    const w0 = sets[0].w || 0;
    const day = when(last.session.date, date);
    const away = U.daysBetween(every[0].session.date, date); // days since he last did this lift, on any day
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
      // as long as that set made the rep range. If the last set fell short (too big a jump), or left him with less in
      // reserve than planned, it is the heaviest weight that made the range with that reserve. If none had it, it is the
      // one that left him the most. It only goes up again once every set reaches the top there.
      const top = sets[sets.length - 1], wTop = top.w || 0;
      const mixed = sets.some((s) => (s.w || 0) !== w0);
      // Two sessions running with every set under today's range, at no lighter a weight the second time: too heavy.
      const under = (h) => h.sets.every((s) => s.r < lo), least = (h) => Math.min.apply(null, h.sets.map((s) => s.w || 0));
      const stuck = H.length > 1 && under(last) && under(H[1]) && least(last) >= least(H[1]) && least(last) > 0;
      const from5 = least(last), w5 = !stuck ? 0 : body ? stepFrom(state, exId, from5, -1) : lighterStart(state, exId, sets, lo, slot.rir ? slot.rir[1] : 2);
      if (stuck && (w5 > 0 || body)) { // a loaded lift already on the lightest weight there is has nowhere to go
        const from = from5, w = w5;
        for (let i = 0; i < n; i++) targets.push({ w, lo, hi, aim: lo });
        kind = "down";
        low = true;
        title = "Back to " + wText(w, body) + " today";
        detail = "Two sessions running under " + lo + " reps at " + wText(from, body) + ". Get " + lo + " or more here, then build back up.";
      } else if (mixed) {
        let work = top, why = wTop > w0 ? "up" : "down", tight = null;
        if (top.r < lo) {
          const made = sets.filter((s) => s.r >= lo);
          work = made.length ? made.reduce((a, s) => ((s.w || 0) >= (a.w || 0) ? s : a), made[0]) : sets.reduce((a, s) => ((s.w || 0) < (a.w || 0) ? s : a), sets[0]);
          why = "over";
        }
        const need = slot.rir ? slot.rir[0] : 0, known = sets.filter((s) => s.r >= lo && s.rir != null);
        if (known.length && (work.rir != null || why === "over")) {
          const met = known.filter((s) => s.rir >= need), heavier = (a, s) => ((s.w || 0) >= (a.w || 0) ? s : a);
          const pick = met.length ? met.reduce(heavier) : known.reduce((a, s) => (s.rir > a.rir || (s.rir === a.rir && (s.w || 0) >= (a.w || 0)) ? s : a));
          if ((pick.w || 0) !== (work.w || 0)) { low = true; why = (pick.w || 0) < (work.w || 0) ? "close" : "kept"; if (why === "close") tight = work; work = pick; }
        }
        const wWork = work.w || 0, aim = U.clamp(work.r, lo, hi);
        for (let i = 0; i < n; i++) targets.push({ w: wWork, lo, hi, aim });
        kind = "hold";
        title = cap(wText(wWork, body)) + " for every set";
        detail = (why === "up" ? cap(day) + " you worked up to " + wText(wWork, body) + " and got " + work.r + "."
          : why === "down" ? cap(day) + " you came down to " + wText(wWork, body) + " and got " + work.r + "."
          : why === "close" ? cap(day) + " " + wText(tight.w, body) + " left you " + tight.rir + " in reserve, so stay on " + wText(wWork, body) + "."
          : why === "kept" ? cap(day) + " " + wText(wWork, body) + " gave you " + work.r + " with " + work.rir + " in reserve, so stay there."
          : cap(day) + " " + wText(wTop, body) + " only gave you " + top.r + ", so stay on " + wText(wWork, body) + ".") +
          " Aim for " + aim + " on each set." +
          (last.session.phase === "reentry" && ph !== "reentry" ? " Re-entry is over, so stop " + rt + " short now." : "");
      } else if (away >= 21) {
        for (let i = 0; i < n; i++) { const s = sets[Math.min(i, sets.length - 1)]; targets.push({ w: s.w || 0, lo, hi, aim: U.clamp(s.r, lo, hi) }); }
        kind = "hold";
        low = true;
        title = "Repeat " + wText(w0, body) + " first";
        detail = "It's been " + Math.floor(away / 7) + " weeks. Last time: " + reps.join(", ") + ". Match that, then build.";
      } else if (enough && sameW && rirOk && allTop) {
        const w = stepFrom(state, exId, w0, 1);
        for (let i = 0; i < n; i++) targets.push({ w, lo, hi, aim: lo });
        kind = "up";
        if (ex.noLoad) { // the plan keeps this one unloaded: slower, not heavier
          targets.forEach((t) => { t.w = w0; t.aim = hi; });
          kind = "hold";
        }
        title = ex.noLoad ? "Slow it down: 3 seconds each rep" : body && !w0 ? "Add " + U.num(w) + " kg today" : "Up to " + U.num(w) + " kg today";
        detail = ex.noLoad ? "You got " + reps.join(", ") + " " + day + ". Same reps, slower. No weight needed."
          : "You got " + reps.join(", ") + " at " + wText(w0, body) + " " + day + ". Build the reps back up from " + lo + ".";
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
        const easy4 = !allTop && slot.rir && slot.rir[1] <= 2 && sets.every((s) => s.rir >= 4);
        if (easy4) {
          low = true;
          title = (body && !w0 ? "Body weight" : eachText(w0, ex)) + " again, go further";
          detail = reps.join(", ") + " with 4+ left " + day + ". Go to " + slot.rir[1] + " short today.";
        } else if (moved) {
          title = cap(wText(w0, body)) + " again, closer to failure";
          detail = "Re-entry is over. Stop " + rt + " short now and the reps should climb. " + cap(day) + ": " + reps.join(", ") + ".";
        } else {
          title = cap(wText(w0, body)) + " again, beat your reps";
          detail = cap(day) + " you got " + reps.join(", ") + ". Aim for " + aims.join(", ") + "." +
            (allTop && !rirOk ? " You reached the top of the range, but closer to failure than planned. Get there with " + rt + " in reserve before adding weight." : "");
        }
      }
      const today = (state.sessions || {})[sessionId], more = away < 21 && !(today && today.easy) ? heavierStart(state, exId, slot, last, date, sessionId) : null;
      if (more && more.w > (targets[0].w || 0)) {
        targets.forEach((t) => { t.w = more.w; t.aim = lo; });
        kind = "up"; low = true;
        title = "Start heavier: " + eachText(more.w, ex);
        detail = cap(day) + ": " + setsText(sets, body) + ", with 4+ left. Your other lifts " + (more.w < more.point ? "point to about " + eachText(more.point, ex) : "say you can") + ". Stop " + rt + " short.";
      }
      const whole = H.filter((h) => !h.item.skip);
      if (whole.length >= 3 && whole[0] === last) {
        const tot = (h) => h.sets.reduce((a, s) => a + s.r, 0), w = (h) => h.sets[0].w || 0;
        if (tot(whole[0]) < tot(whole[1]) && tot(whole[1]) < tot(whole[2]) && w(whole[0]) <= w(whole[1]) && w(whole[1]) <= w(whole[2])) {
          flag = "Your reps have fallen two sessions in a row. If you also feel flat, add about 170 calories a day or take an easy week.";
        }
      }
    }
    return { targets, title, detail, kind, flag, last, rirTxt: rt, low: low || other };
  }

  /* ---- while he trains ---- */
  /* The slot an exercise in a session has today, as the Train tab reads it. */
  function slotIn(state, sess, item, kept) {
    const plan = (kept && kept[0]) || (P().sessions[sess.key] ? build(sess.key, sess.date, { easy: sess.easy, extraSets: state.settings && state.settings.extraSets }) : { slots: [], extras: [], phase: phaseOn(sess.date), easy: sess.easy });
    if (kept) kept[0] = plan;
    return plan.slots.find((x) => x.i === item.slot) || plan.extras.find((x) => x.i === item.slot) || { kind: "added", reps: [8, 12], rir: plan.phase.id === "reentry" || plan.easy ? [3, 3] : [1, 2] };
  }
  /* The lower weight after a set that missed the range: the nearest to 0.85 of what the set was worth, for tired muscles. */
  const dropFrom = (state, exId, s, lo, left) => nearest(state, exId, (0.85 * score(s)) / perRep(lo, left), stepFrom(state, exId, s.w, -1));
  /* The weight the card named for set i when he did it, or null if it named none: the set 2 message's, else the coach
     line's. It carries on from set to set while he follows it. A weight he typed himself is not a suggestion. */
  function suggested(state, sess, at, i) {
    const item = sess.items[at], t = item.sets[i].t, was = (it) => Object.assign({}, it, { sets: (it.sets || []).map((s) => (s && s.t && s.t < t ? s : null)) });
    const then = Object.assign({}, sess, { items: sess.items.map(was) }), st = Object.assign({}, state, { sessions: Object.assign({}, state.sessions, { [sess.id]: then }) });
    let p = -1;
    then.items[at].sets.forEach((s, j) => { if (s && (p < 0 || s.t >= then.items[at].sets[p].t)) p = j; });
    if (p >= 0) {
      const next = nextSet(st, then, at);
      if (next && !next.own) return next.w;
      if (item.sets[p].w === suggested(state, sess, at, p)) return item.sets[p].w;
    }
    const c = coach(st, sess.key, Object.assign({}, slotIn(state, sess, item), { sets: item.planned }), item.ex, sess.id, sess.date), aim = c.targets[Math.min(i, c.targets.length - 1)];
    return aim && aim.w != null ? aim.w : null;
  }
  /* Does this set look off against his other lifts? { kind: "heavy" | "easy" | "hard" | "strong", title, detail, w } or null. */
  function rawNote(state, sess, at, i) {
    const item = sess.items[at], s = item && item.sets[i], g = item && guideOf(item.ex);
    if (!g || g.notes === false || item.kind === "prep" || !s || !s.t || !(s.r > 0) || !(s.w > 0) || s.rir == null) return null;
    const slot = slotIn(state, sess, item);
    if (slot.reps === "max" || !slot.rir) return null;
    const lo = slot.reps[0], left = slot.rir[1], ex = P().exercises[item.ex], next = i >= item.planned - 1 ? "next time" : "next set", cue = g.cue || "";
    if (s.r <= lo - 2 && s.rir <= 1) {
      const w = dropFrom(state, item.ex, s, lo, left);
      return w > 0 ? { kind: "heavy", title: "Heavy for " + lo + " to " + slot.reps[1] + " reps", detail: "You got " + s.r + ". Try " + eachText(w, ex) + " " + next + ".", w } : null;
    }
    if (s.r + s.rir > 20) return null;
    const all = ratedSets(state, sess.date, { sid: sess.id, t: s.t }), lv = level(all, item.ex), band = bandOf(g);
    if (!lv || !band) return null;
    // Two earlier sessions at about this level: it is his.
    const mine = all[item.ex] || [];
    if (settled(mine, s, [sess.id])) return null;
    const ratio = score(s) / (g.std * lv.v);
    if (s.rir >= 4 && s.r >= lo && ratio < band.easy) {
      const w = lightPoint(state, item.ex, s, lo, left, sess.date, all, mine);
      return w > s.w ? { kind: "easy", title: "Light for you", detail: "You had 4 or more left, and your other lifts point to about " + eachText(w, ex) + ". Try that " + next + ".", w } : null;
    }
    // A weight the app chose itself is never called too strong for him, nor too light when he kept the reserve it asked for.
    const hard = s.rir <= 2 && ratio < band.hard, strong = s.r >= lo && ratio > band.strong, said = hard || strong ? suggested(state, sess, at, i) : null;
    if (hard && !(said != null && s.w >= said && s.rir >= slot.rir[0])) return { kind: "hard", title: "Light next to your other lifts", detail: "If it felt hard, check the setup: " + cue + " If it felt easy, go up.", w: null };
    if (strong && !(said != null && s.w <= said)) return { kind: "strong", title: "Well above your other lifts", detail: "If every rep was full, great. If not, check: " + cue, w: null };
    return null;
  }
  /* The note for one logged set, or null. A lift draws at most one in a session, so an earlier one means none here. */
  function looksOff(state, sess, at, i, kinds) {
    const ok = (n) => (n && (!kinds || kinds.indexOf(n.kind) >= 0) ? n : null), item = sess.items[at], me = item && item.sets[i];
    const note = ok(rawNote(state, sess, at, i));
    return note && !item.sets.some((s, j) => j !== i && s && s.t && (s.t < me.t || (s.t === me.t && j < i)) && ok(rawNote(state, sess, at, j))) ? note : null;
  }
  /* He did this set at another weight than the card's opening line names, so that line no longer fits. Easy and lighter:
     up to the card's weight. Otherwise his weight stands. own marks a weight the app did not suggest. */
  function ownWeight(state, sess, at, i, slot) {
    const item = sess.items[at], s = item.sets[i], ex = P().exercises[item.ex];
    if (!(s.w > 0) || bodyLift(item.ex)) return null;
    const c = coach(state, sess.key, Object.assign({}, slot, { sets: item.planned }), item.ex, sess.id, sess.date), card = c.targets[Math.min(i, c.targets.length - 1)];
    if (!card || card.w == null || Math.abs(card.w - s.w) < 1e-9) return null;
    if (s.w < card.w && s.rir >= 4) return { kind: "up", title: "Go up to " + eachText(card.w, ex), detail: "You had 4 or more left.", w: card.w };
    const told = suggested(state, sess, at, i) === s.w;
    return { kind: "same", title: eachText(s.w, ex) + " today", detail: (told ? "" : "You chose this for set " + (i + 1) + ". ") + "Change it any time.", w: s.w, own: !told };
  }
  /*
    What to say and what to put in the box after the latest set of a lift: { kind, title, detail, w, lo, hi, aim, last } or
    null. w fills the next set's box, aim its reps (null to leave them as they are). last says there is no set left. A lift he has never done before
    this session goes up or down from what he just did; any other lift gets the note, if the set drew one.
  */
  function nextSet(state, sess, at) {
    const item = sess.items[at], ex = item && P().exercises[item.ex];
    if (!ex || item.kind === "prep") return null;
    let i = -1;
    item.sets.forEach((s, j) => { if (s && s.t && s.r > 0 && (i < 0 || s.t >= item.sets[i].t)) i = j; });
    if (i < 0) return null;
    const slot = slotIn(state, sess, item), s = item.sets[i], last = doneSets(item).length >= item.planned;
    if (slot.reps === "max" || !slot.rir) return null;
    const lo = slot.reps[0], hi = slot.reps[1], left = slot.rir[1], out = (o) => { if (!o) return null; const w = o.w == null ? s.w : o.w; return Object.assign({ lo, hi, last, aim: w === s.w ? null : lo }, o, { w }); };
    const first = P().guide && !last && s.w > 0 && ex.equip !== "body" && ex.equip !== "band" && !ex.noLoad && !history(state, item.ex, null, sess.id).length;
    if (!first) return out(looksOff(state, sess, at, i) || (last ? null : ownWeight(state, sess, at, i, slot)));
    const fit = nearest(state, item.ex, score(s) / perRep(lo, left), Infinity);
    if (s.r >= lo && s.rir >= 4) {
      const one = stepFrom(state, item.ex, s.w, 1), w = Math.min(stepFrom(state, item.ex, one, 1), Math.max(one, fit)), note = looksOff(state, sess, at, i, ["easy"]);
      return out(note && note.w > w ? note : { kind: "up", title: "Go up to " + eachText(w, ex), detail: "You had 4 or more left.", w });
    }
    if (s.r < lo) {
      const w = fit < s.w ? dropFrom(state, item.ex, s, lo, left) : 0;
      if (w > 0) return out({ kind: "down", title: "Drop to " + eachText(w, ex), detail: s.r + (s.r === 1 ? " rep" : " reps") + " is under the " + lo + " to " + hi + " range.", w });
      return fit < s.w ? null : out({ kind: "same", title: "Stay on " + eachText(s.w, ex), detail: "You had reps left. Go for " + lo + " or more.", w: s.w, aim: lo });
    }
    const note = looksOff(state, sess, at, i, ["hard", "strong"]);
    if (note || s.rir == null) return out(note);
    if (fit > 0 && fit < s.w) return out({ kind: "down", title: "Drop to " + eachText(fit, ex), detail: "You had " + s.rir + " left. Today stops " + left + " short.", w: fit });
    return out({ kind: "same", title: "Stay on " + eachText(s.w, ex), detail: "That's about right.", w: s.w });
  }

  /* ---- progress ---- */
  const e1rm = (w, r) => (w > 0 ? w * (1 + r / 30) : r);
  /* One score for progress and for suggested weights: the reps he had left count. A body weight lift scores its reps, and any
     added weight puts it above every set without it, so adding weight always reads as progress. */
  const bodyLift = (exId) => { const ex = P().exercises[exId]; return !!ex && (ex.equip === "body" || ex.equip === "band"); };
  const progressScore = (exId, s) => (bodyLift(exId) ? s.r + (s.rir || 0) + 30 * (s.w || 0) : s.w > 0 ? score(s) : s.r + (s.rir || 0));
  /* The set a session is judged by: the best of those that made the rep range the plan gave that day. A set too heavy to
     make the range says little, so it counts only when no set made it. h = { session, sets }. */
  function judged(exId, h) {
    const range = rangeThen(h, exId), made = range && range !== "max" ? h.sets.filter((s) => s.r >= range[0]) : [];
    return (made.length ? made : h.sets).reduce((a, s) => (progressScore(exId, s) > progressScore(exId, a) ? s : a));
  }
  function series(state, exId) {
    return history(state, exId).filter((h) => h.item.kind !== "prep").reverse().map((h) => {
      const best = judged(exId, h);
      return { date: h.session.date, key: h.session.key, w: best.w || 0, r: best.r, rir: best.rir == null ? null : best.rir, e1: progressScore(exId, best), sets: h.sets, part: !!h.item.skip, easy: !!h.session.easy, open: !h.session.end && !h.session.endWas, total: h.sets.reduce((a, s) => a + s.r, 0) };
    });
  }
  function exercisesDone(state) {
    const seen = {};
    for (const s of sessionsSorted(state)) for (const it of s.items || []) if (it.kind !== "prep" && doneSets(it).length && P().exercises[it.ex]) seen[it.ex] = (seen[it.ex] || 0) + 1;
    return Object.keys(seen).sort((a, b) => P().exercises[a].name.localeCompare(P().exercises[b].name));
  }
  /* How b went against a, two entries of series(): 1 up, 0 level, -1 down, or null when the log can't say. A set with no
     reserve given is not compared with one that has it. A best set with 4 or more left only shows the least he can do, so
     it is never called level or down. Down needs a real fall: more than 5 per cent, and never with more weight, or the
     same weight for as many reps. Doing what the card asked must never read as a fall. */
  function against(a, b) {
    if ((a.rir == null) !== (b.rir == null)) return null;
    const d = b.e1 - a.e1;
    if (d > 0.01) return 1;
    if (b.rir >= 4) return null;
    return b.w > a.w || (b.w === a.w && b.r >= a.r) || d >= -0.05 * a.e1 ? 0 : -1;
  }
  /* More weight, more reps in the best set, or more reps in all at that weight: not standing still, whatever the score says. */
  const gained = (a, b) => b.w > a.w || (b.w === a.w && (b.r > a.r || b.total > a.total));
  /* Where a lift is heading: { dir, from, to, n }, comparing his last full session with his first on the same kind of day.
     Easy, part-done and top-up sessions are left out, and so is one he hasn't finished yet. dir is null when there is nothing fair to compare. */
  function trend(state, exId) {
    const full = series(state, exId).filter((x) => x.key !== "topup" && !x.part && !x.easy && !x.open), to = full[full.length - 1];
    if (!to) return { dir: null, from: null, to: null, n: 0 };
    const same = full.filter((x) => x.key === to.key), from = same.find((x) => x !== to && against(x, to) != null) || null;
    return { dir: from ? against(from, to) : null, from, to, n: same.length };
  }
  /* A lift counts as stalled when its best set hasn't improved over its last three sessions on one kind of day: Fridays with
     Fridays, Sundays with Sundays. */
  function stalled(state) {
    const out = [];
    for (const exId of exercisesDone(state)) {
      if (P().exercises[exId].noLoad) continue; // it is meant to stay where it is and get slower
      const all = series(state, exId).filter((x) => x.key !== "topup" && !x.part && !x.easy && !x.open), still = (v) => v === 0 || v === -1;
      for (const key of Array.from(new Set(all.map((x) => x.key))).reverse()) {
        const a = all.filter((x) => x.key === key).slice(-3);
        if (a.length === 3 && still(against(a[1], a[2])) && still(against(a[0], a[1])) && !gained(a[1], a[2]) && !gained(a[0], a[1])) { out.push({ ex: exId, name: P().exercises[exId].name, key, from: a[0], to: a[2] }); break; }
      }
    }
    return out;
  }
  /* Sets on a session's own lifts. The warm-up is not one. This is the only set count the app shows. */
  const workSets = (sess) => (sess.items || []).reduce((a, it) => a + (it.kind === "prep" ? 0 : doneSets(it).length), 0);
  /* Is set i of a lift the best he has done? Older sets, and earlier ones today, with fewer reps left counted against it.
     Never for the same weight and reps again, and never the first time he does the lift. */
  function newBest(state, sess, at, i) {
    const item = sess.items[at], s = item.sets[i];
    if (!s || !s.t || !(s.r > 0) || item.kind === "prep") return false;
    const before = [].concat.apply([], history(state, item.ex, null, sess.id).map((h) => h.sets));
    if (!before.length) return false;
    const old = before.concat(item.sets.filter((x, j) => j !== i && x && x.t && x.r > 0 && (x.t < s.t || (x.t === s.t && j < i))));
    const plain = (x) => ({ w: x.w, r: x.r }), beats = (x) => (x.rir == null || s.rir == null ? progressScore(item.ex, plain(s)) > progressScore(item.ex, plain(x)) + 0.001 : progressScore(item.ex, s) > progressScore(item.ex, x) + 0.001);
    return old.every((x) => beats(x) && !((x.w || 0) >= (s.w || 0) && x.r >= s.r));
  }
  /* A finished session, lift by lift, for its summary: [{ ex, at, sets, skip, last: { date, sets } or null, best, up }]. last is
     what the lift card called last time, and up says today beat it on the same kind of day. best is his best set today if it beat everything before. */
  function review(state, sess) {
    return (sess.items || []).map((it, at) => {
      if (it.kind === "prep") return null;
      const sets = doneSets(it), h = history(state, it.ex, null, sess.id), full = h.filter((x) => !x.session.easy), from = full.length ? full : h;
      const last = from.find((x) => x.session.key === sess.key) || from[0] || null;
      let best = null;
      it.sets.forEach((s, i) => { if (newBest(state, sess, at, i)) best = s; });
      const entry = (x) => { const b = judged(it.ex, x); return { w: b.w || 0, r: b.r, rir: b.rir == null ? null : b.rir, e1: progressScore(it.ex, b) }; };
      const up = !!last && last.session.key === sess.key && sets.length > 0 && against(entry(last), entry({ session: sess, sets })) === 1;
      return { ex: it.ex, at, sets, up, skip: !!it.skip, last: last ? { date: last.session.date, key: last.session.key, sets: last.sets } : null, best };
    }).filter(Boolean);
  }
  /* Hard sets per muscle in a week. which: "gym" leaves out the optional top-ups, "extra" counts only them. */
  function muscleSets(state, mon, which) {
    const end = U.addDays(mon, 6), t = {};
    P().muscles.forEach((m) => (t[m] = 0));
    for (const s of sessionsSorted(state)) {
      if (s.date < mon || s.date > end || (which === "gym" && s.key === "topup") || (which === "extra" && s.key !== "topup")) continue;
      for (const it of s.items || []) {
        const ex = P().exercises[it.ex], n = doneSets(it).length;
        if (!ex || !n || it.kind === "prep") continue;
        (ex.main || []).forEach((m) => { if (m in t) t[m] += n; });
        (ex.help || []).forEach((m) => { if (m in t) t[m] += n * 0.5; });
      }
    }
    return t;
  }
  /* The gym sessions' sets per muscle. The top-ups are optional, so they are never owed. */
  function plannedMuscleSets(date, o) {
    const t = {};
    P().muscles.forEach((m) => (t[m] = 0));
    const mon = U.monday(date);
    for (let i = 0; i < 7; i++) {
      const d = U.addDays(mon, i), k = sessionKeyFor(d);
      if (!k || k === "topup") continue;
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
    const thisMon = U.monday(date), all = weeks(state);
    // On a Sunday the week counts once it has its 3 weigh-ins or he has stood on the scale that day.
    const weekOver = U.dow(date) === 0 && (!!weightOn(state, date) || all.some((w) => w.mon === thisMon && w.n >= 3));
    // The first full week from the date the plan names is the starting point. Earlier weeks are shown but never judged.
    const base = U.dow(rules.judgedFrom) === 1 ? rules.judgedFrom : U.addDays(U.monday(rules.judgedFrom), 7);
    const first = U.addDays(base, 20); // the Sunday that ends the third week: the first two weekly changes there can be
    const done = all.filter((w) => w.mon < thisMon || weekOver).map((w) => (w.mon <= base ? Object.assign({}, w, { change: null }) : w));
    const lastTwo = done.slice(-2);
    const when1 = "Your first verdict can come on " + U.nice(first);
    if (date < rules.judgedFrom) return { kind: "wait", text: rules.before + " " + when1 + ".", weeks: lastTwo };
    // Full weeks in a row up to now, from the first one that counts.
    let have = 0;
    for (let i = done.length - 1; i >= 0 && done[i].mon >= base && done[i].n >= 3 && (i === done.length - 1 ? U.daysBetween(done[i].mon, thisMon) <= 7 : U.daysBetween(done[i].mon, done[i + 1].mon) === 7); i--) have++;
    const over = Math.floor(U.daysBetween(base, weekOver ? U.addDays(date, 1) : thisMon) / 7);
    if (date < first && have >= over) return { kind: "need", text: when1 + ". It needs 3 or more weigh-ins in each week from " + U.short(base) + ". Until then, your weekly averages are here to read, not to act on.", weeks: lastTwo };
    if (lastTwo.length < 2 || lastTwo[0].change == null || lastTwo[1].change == null || done.slice(-3).some((w) => w.n < 3) || have < 3 || date < first) {
      const more = Math.max(1, 3 - have), one = more === 1;
      return { kind: "need", text: (one ? "One more week" : more === 2 ? "Two more weeks" : "Three weeks in a row") + " with 3 or more weigh-ins" + (one ? "" : " in each") + " and you get a verdict.", more, weeks: lastTwo };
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

  G.RCE = { phaseOn, rirRange, rirText, setCount, sessionKeyFor, foodOn, nextGym, build, sessionsSorted, doneSets, history, incFor, stepFrom, fitDown, coach, estimate, looksOff, nextSet, e1rm, progressScore, against, trend, series, exercisesDone, workSets, newBest, review, stalled,
    muscleSets, plannedMuscleSets, weightOn, sevenDay, weeks, waistSeries, scaleVerdict, goalCountdown, isCheckIn, checkInSummary, when };
})();

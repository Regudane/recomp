/*
  The Progress tab: how each lift is moving, this week against the plan (tap a muscle for what it does and what
  trains it), and every past session.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, T = window.RCTrain;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;

  /* Sets in one line, each weight named once: "16 kg × 10, 10" or, without units, "7 × 7, 4 × 11". */
  function setsLine(sets, ex, bare) {
    const runs = [];
    sets.forEach((z) => { const r = runs[runs.length - 1]; if (r && r.w === (z.w || 0)) r.reps.push(z.r); else runs.push({ w: z.w || 0, reps: [z.r] }); });
    return runs.map((r) => (bare && !T.isBody(ex) ? U.num(r.w) : T.wLabel(r.w, ex)) + " \u00d7 " + r.reps.join(", ")).join(", ");
  }
  const spare = (z) => (z.rir == null ? "" : (z.rir >= 4 ? "4+" : z.rir) + " left");
  const many = (n, one) => n + " " + one + (n === 1 ? "" : "s");
  const top = (title, sub) => '<div class="shead"><div><h2 class="h2">' + esc(title) + "</h2>" + (sub ? '<span class="small">' + esc(sub) + "</span>" : "") + '</div><button type="button" class="btn" data-act="closeSheet">Close</button></div>';

  /* Every lift he has done, the last ones first and in the order he did them. */
  function liftIds() {
    const out = [];
    E.sessionsSorted(st()).reverse().forEach((x) => (x.items || []).forEach((it) => { if (it.kind !== "prep" && out.indexOf(it.ex) < 0 && P().exercises[it.ex] && E.doneSets(it).length) out.push(it.ex); }));
    return out;
  }
  /* What the log can say about where a lift is heading, or just how many times he has done it. */
  function heading(id, n) {
    const t = E.trend(st(), id);
    return many(n, "session") + (t.dir == null ? "" : (t.dir > 0 ? ", up" : t.dir < 0 ? ", down" : ", level") + " since " + U.short(t.from.date));
  }
  function liftRow(id) {
    const ser = E.series(st(), id), last = ser[ser.length - 1], ex = P().exercises[id];
    return '<button type="button" class="item" data-act="openLift" data-ex="' + esc(id) + '"><span><b style="font-weight:600">' + esc(ex.name) + '</b><br><span class="small">' + esc(heading(id, ser.length)) + '</span></span><span class="v">' + esc(T.wLabel(last.w, ex)) + " &times; " + last.r + "</span></button>";
  }
  function liftsCard() {
    const ids = liftIds();
    return '<section class="placard"><div class="strip line"><h2 class="h2">Lifts</h2>' + (ids.length ? '<span class="fact">' + ids.length + " so far</span>" : "") + "</div>" +
      (!ids.length ? '<div class="empty" style="padding-top:12px"><span>Each lift you log gets a line here, with its best set and whether it is moving.</span><button type="button" class="btn" data-act="tab" data-tab="train">See today\'s session</button></div>'
        : ids.slice(0, 6).map(liftRow).join("") + (ids.length > 6 ? '<button type="button" class="item" data-act="allLifts"><span>All ' + ids.length + " lifts</span></button>" : "")) + "</section>";
  }
  App.on("allLifts", () => { const ids = liftIds(); App.sheet(top("All " + ids.length + " lifts") + '<div class="placard">' + ids.map(liftRow).join("") + "</div>"); });

  function weekCard() {
    const s = st(), d = U.today(), mon = U.monday(d);
    const done = E.muscleSets(s, mon, "gym"), extra = E.muscleSets(s, mon, "extra"), plan = E.plannedMuscleSets(d, { extraSets: s.settings.extraSets });
    const most = Math.max.apply(null, P().muscles.map((m) => Math.max(done[m], plan[m])).concat([1])), pc = (v) => ((v / most) * 100).toFixed(1) + "%";
    return '<section class="placard"><div class="ptitle"><h2 class="h2">This week, by muscle</h2></div><div class="keyline"><span><i></i>Done</span><span><i class="plan"></i>Planned for the week</span></div>' +
      P().muscles.map((m) => '<button type="button" class="muscle" data-act="muscle" data-m="' + esc(m) + '"><span>' + esc(m) + '</span><span class="track"><i style="width:' + pc(done[m]) + '"></i><b style="left:calc(' + pc(plan[m]) + ' - 3px)"></b></span><span class="num">' + U.num(done[m], 1) + " of " + U.num(plan[m], 1) + "</span></button>").join("") +
      '<p class="small" style="padding:6px 14px 14px">Tap a muscle to see what trains it. A set counts one for the main muscle and a half for a helper.' + (P().muscles.some((m) => extra[m] > 0) ? " Your top-ups are extra, so they aren't in these numbers." : "") + "</p></section>";
  }
  /* Every past session. One he has open again to fix a set stays in the list and says so. */
  let shown = 40;
  function historyCard() {
    const list = E.sessionsSorted(st()).filter((x) => x.end || x.endWas).reverse();
    let h = '<section class="placard"><div class="ptitle"><h2 class="h2">Sessions</h2>' + (list.length ? '<span class="fact">' + list.length + " logged</span>" : "") + "</div>";
    if (!list.length) h += '<div class="empty"><span>Your first one shows here as soon as you finish it.</span></div>';
    else h += list.slice(0, shown).map((x) => '<button type="button" class="item" data-act="openSession" data-id="' + esc(x.id) + '"><span><b style="font-weight:600">' + esc(P().sessions[x.key].name) + (x.easy ? ", easy" : "") + '</b><br><span class="small">' + esc(U.nice(x.date)) + (x.end ? "" : ", open to fix") + '</span></span><span class="v">' + esc(T.summary(x)) + "</span></button>").join("") +
      (list.length > shown ? '<button type="button" class="item" data-act="moreSessions"><span>Show older sessions</span></button>' : "");
    return h + "</section>";
  }
  App.on("moreSessions", () => { shown += 40; App.render(); });
  App.view("progress", () => '<div class="head"><h1 class="title">Progress</h1></div>' + liftsCard() + weekCard() + historyCard());

  function openSession(id) {
    const x = st().sessions[id]; if (!x || x.del) return;
    let h = top(P().sessions[x.key].name + (x.easy ? ", easy" : ""), U.nice(x.date) + ", " + T.summary(x)) + (x.note ? '<p class="small sessnote">' + esc(x.note) + "</p>" : "") + '<div class="placard">';
    h += x.items.map((it) => {
      const ex = P().exercises[it.ex] || { name: it.ex, equip: "machine" }, sets = E.doneSets(it);
      return '<div class="item"><span>' + esc(ex.name) + (it.kind === "prep" ? ", warm-up" : "") + (it.note ? '<br><span class="small">' + esc(it.note) + "</span>" : "") + (sets.length && it.skip ? '<br><span class="small">Other sets skipped</span>' : "") + "</span>" +
        (sets.length ? '<span class="v wrapv">' + esc(setsLine(sets, ex, true)) + "</span>" : '<span class="small">' + (it.skip ? "Skipped" : "No sets") + "</span>") + "</div>";
    }).join("") + "</div>";
    h += (x.end ? '<button type="button" class="btn" data-act="fixSession" data-id="' + esc(x.id) + '">Fix a set</button>' : "") + '<button type="button" class="btn danger" data-act="sessionDelete" data-id="' + esc(id) + '">Delete this session</button>';
    App.sheet(h);
  }
  App.on("openSession", (el) => openSession(el.dataset.id));

  /* One muscle: what it does, what trains it in the plan (plan.muscleInfo), and this week's exercises for it. */
  function openMuscle(m) {
    if (P().muscles.indexOf(m) < 0) return;
    const s = st(), d = U.today(), mon = U.monday(d), o = { extraSets: s.settings.extraSets };
    const info = (P().muscleInfo || {})[m] || {};
    const done = E.muscleSets(s, mon, "gym")[m] || 0, more = E.muscleSets(s, mon, "extra")[m] || 0, plan = E.plannedMuscleSets(d, o)[m] || 0;
    const rows = [];
    for (let i = 0; i < 7; i++) {
      const day = U.addDays(mon, i), key = E.sessionKeyFor(day);
      if (!key || key === "topup") continue;
      E.build(key, day, o).slots.forEach((sl) => {
        const ex = P().exercises[sl.ex];
        if (!ex || sl.kind === "prep") return;
        const main = (ex.main || []).indexOf(m) >= 0;
        if (!main && (ex.help || []).indexOf(m) < 0) return;
        rows.push({ day: U.DAYS[U.dow(day)].slice(0, 3), name: ex.name, sets: sl.sets, main });
      });
    }
    let h = top(m);
    if (info.does) h += '<span class="lab">What it does</span><p class="muscletext">' + esc(info.does) + "</p>";
    if (info.plan) h += '<span class="lab">What trains it in your plan</span><p class="muscletext">' + esc(info.plan) + "</p>";
    h += '<span class="lab">This week: ' + U.num(done, 1) + " of " + U.num(plan, 1) + " hard sets done" + (more ? ", and " + U.num(more, 1) + " extra from top-ups" : "") + "</span>";
    h += rows.length ? '<div class="placard">' + rows.map((r) => '<div class="item"><span><b style="font-weight:600">' + esc(r.name) + '</b><br><span class="small">' + r.day + (r.main ? "" : ", as a helper: each set counts a half") + '</span></span><span class="v">' + r.sets + (r.sets === 1 ? " set" : " sets") + "</span></div>").join("") + "</div>"
      : '<p class="small">Nothing in this week\'s plan trains it.</p>';
    App.sheet(h);
  }
  App.on("muscle", (el) => openMuscle(el.dataset.m));
  App.on("fixSession", (el) => { if (window.RCTrain.reopen(el.dataset.id)) App.toast("Session open again. Tap a set to change it, then Finish.", 4200); });
  App.on("sessionDelete", (el) => {
    App.sheet('<h2 class="h2">Delete this session?</h2><p>Its sets leave your history and your targets go back to the session before it.</p>' +
      '<button type="button" class="btn big solid" data-act="sessionDeleteGo" data-id="' + el.dataset.id + '">Yes, delete it</button><button type="button" class="btn" data-act="closeSheet">Keep it</button>');
  });
  App.on("sessionDeleteGo", (el) => { S.change((x) => { x.sessions[el.dataset.id] = { id: el.dataset.id, del: true, u: S.now() }; }, { quiet: true }); App.closeSheet(); App.render(); App.toast("Session deleted."); });

  /* One lift's past sessions, from here or over the lift card: a chart, the last three side by side, and his best set. */
  function openLift(id) {
    const ex = P().exercises[id], ser = E.series(st(), id);
    if (!ex) return;
    if (!ser.length) { App.sheet(top(ex.name, "Not done yet") + "<p>Your sets show here once you have done it.</p>"); return; }
    const body = T.isBody(ex), n = ser.length;
    // A body weight lift charts its reps, from when he last changed the added weight. Anything else charts its score.
    // A session still under way stays off the chart until he finishes it.
    let from = 0;
    if (body) ser.forEach((x, i) => { if (i && x.w !== ser[i - 1].w) from = i; });
    const line = ser.slice(from).filter((x) => !x.open), pts = line.map((x) => [U.daysBetween(line[0].date, x.date), body ? x.r : x.e1]);
    let h = top(ex.name, many(n, "session") + (n > 1 ? ", since " : ", ") + U.nice(ser[0].date).replace(/^\S+ /, ""));
    // 4 or more left is only the least he could do: a hollow dot, and the line doesn't run to it.
    const open = (i) => line[i].rir >= 4, solid = pts.filter((x, i) => !open(i)), hollow = pts.filter((x, i) => open(i));
    if (line.length > 1) h += App.chart({ series: [{ kind: "line", pts: solid }, { kind: "dots", pts: solid }, { kind: "dots", pts: hollow, quiet: true, fill: "var(--panel)" }], from: U.short(line[0].date), to: U.short(line[line.length - 1].date), label: ex.name + " over time", minPad: 1, dp: body ? 0 : 1 }) +
      '<p class="small">' + (body ? "Reps in your best set" + (line[0].w ? " with " + U.num(line[0].w) + " kg added." : ".") : "Roughly what your best set is worth for one rep, in kg, counting the reps you had left.") + (hollow.length ? " A hollow dot means you had 4 or more left, so you could do more than this." : "") + "</p>";
    const t = E.trend(st(), id);
    if (t.dir != null) h += "<p><b>" + (t.dir > 0 ? "Up" : t.dir < 0 ? "Down" : "Level") + "</b> since " + esc(U.nice(t.from.date).replace(/^\S+ /, "")) + ", counting only your " + esc(P().sessions[t.to.key].name.toLowerCase()) + " sessions.</p>";
    const cols = ser.slice(-3), rows = Math.max.apply(null, cols.map((x) => x.sets.length));
    h += '<table class="cols"><thead><tr><th>Set</th>' + cols.map((x) => "<th>" + esc(U.short(x.date)) + "<small>" + (x.easy ? "easy session" : x.part ? "part done" : "") + "</small></th>").join("") + "</tr></thead><tbody>";
    for (let i = 0; i < rows; i++) h += "<tr><td>" + (i + 1) + "</td>" + cols.map((x) => { const z = x.sets[i]; return "<td>" + (z ? "<b>" + esc(setsLine([z], ex, true)) + "</b><small>" + spare(z) + "</small>" : "") + "</td>"; }).join("") + "</tr>";
    h += "</tbody></table>";
    if (n === 1) h += "<p>Do it once more and a chart starts here.</p>";
    const best = ser.reduce((a, x) => (x.e1 > a.e1 ? x : a));
    h += '<div class="placard"><div class="item"><span>Best set</span><span class="v">' + esc(T.wLabel(best.w, ex)) + " &times; " + best.r + "</span></div></div>";
    if (n > 3) h += '<span class="lab">Earlier</span><div class="placard">' + ser.slice(0, -3).reverse().slice(0, 40).map((x) => '<div class="item"><span>' + esc(U.short(x.date)) + (x.easy ? ", easy" : "") + '</span><span class="v wrapv">' + esc(setsLine(x.sets, ex, true)) + "</span></div>").join("") + "</div>";
    App.sheet(h);
  }
  App.on("openLift", (el) => openLift(el.dataset.ex));

  window.RCProgress = { openSession, openMuscle, openLift, setsLine };
})();

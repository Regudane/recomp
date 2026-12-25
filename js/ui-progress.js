/*
  The Progress tab: this week against the plan (tap a muscle for what it does and what trains it), every past
  session, and how each lift is moving.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, T = window.RCTrain;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;

  function weekCard() {
    const s = st(), d = U.today(), mon = U.monday(d);
    const done = E.muscleSets(s, mon), plan = E.plannedMuscleSets(d, { extraSets: s.settings.extraSets });
    const top = Math.max.apply(null, P().muscles.map((m) => Math.max(done[m], plan[m])).concat([1]));
    const sessions = E.sessionsSorted(s).filter((x) => x.date >= mon && x.date <= U.addDays(mon, 6) && x.end);
    let days = "";
    for (let i = 0; i < 7; i++) {
      const k = U.addDays(mon, i), key = E.sessionKeyFor(k), has = sessions.some((x) => x.date === k);
      days += '<div class="stack" style="align-items:center;gap:3px;flex:1"><span class="tiny"' + (k === d ? ' style="font-weight:700;color:#16181B"' : "") + ">" + U.DAYS[U.dow(k)].slice(0, 3) + '</span><span class="box' + (has ? " on" : "") + '" style="' + (key && key !== "topup" ? "" : "border-style:dashed;") + (k === d && !has ? "border-color:#16181B;" : "") + '">' + (has ? App.icon("check") : "") + "</span></div>";
    }
    let h = '<section class="placard"><div class="strip line"><h2 class="h2">This week</h2><span class="chip">' + sessions.length + (sessions.length === 1 ? " session" : " sessions") + "</span></div><div class=\"pad\">" +
      '<div class="rowx" style="gap:4px">' + days + '</div><span class="tiny">Solid boxes are gym days in the plan.</span>' +
      '<span class="lab" style="margin-top:4px">Hard sets per muscle, done against the plan</span><div class="bars">' +
      P().muscles.map((m) => '<button type="button" class="barrow" data-act="muscle" data-m="' + esc(m) + '"><span>' + esc(m) + '</span><span class="track"><i style="width:' + ((done[m] / top) * 100).toFixed(1) + '%"></i><b style="left:calc(' + ((plan[m] / top) * 100).toFixed(1) + '% - 3px)"></b></span><span class="num" style="text-align:right;font-size:16px">' + U.num(done[m], 1) + " of " + U.num(plan[m], 1) + "</span></button>").join("") +
      '</div><span class="tiny">Tap a muscle to see what it does and what trains it. A set counts 1 for the main muscle and a half for a helper. The black line is the plan for this week.</span></div></section>';
    return h;
  }
  function historyCard() {
    const list = E.sessionsSorted(st()).filter((x) => x.end).reverse();
    let h = '<section class="placard"><div class="strip line"><h2 class="h2">Sessions</h2><span class="chip">' + list.length + " logged</span></div>";
    if (!list.length) h += '<div class="pad"><span>No sessions yet. Your first one shows here as soon as you finish it.</span></div>';
    else h += list.slice(0, 40).map((x) => '<button type="button" class="item" data-act="openSession" data-id="' + x.id + '"><span class="stack" style="gap:0"><span style="font-weight:600">' + esc(P().sessions[x.key].name) + (x.easy ? " (easy)" : "") + '</span><span class="tiny">' + esc(U.nice(x.date)) + '</span></span><span class="v">' + esc(T.summary(x)) + "</span></button>").join("");
    return h + "</section>";
  }
  function liftsCard() {
    const s = st(), ids = E.exercisesDone(s).filter((id) => E.series(s, id).length);
    if (!ids.length) return "";
    return '<section class="placard"><div class="strip"><h2 class="h2">Lifts</h2><span class="sub">Best set each session. Tap one for its history.</span></div>' + ids.map((id) => {
      const ser = E.series(s, id), last = ser[ser.length - 1], first = ser[0], ex = P().exercises[id];
      const diff = ser.length > 1 ? last.e1 - first.e1 : 0;
      return '<button type="button" class="item" data-act="openLift" data-ex="' + id + '"><span class="stack" style="gap:0"><span style="font-weight:600">' + esc(ex.name) + '</span><span class="tiny">' + ser.length + (ser.length === 1 ? " session" : " sessions") + (ser.length > 1 ? (diff > 0.01 ? ", up since " : diff < -0.01 ? ", down since " : ", level since ") + U.short(first.date) : "") + '</span></span><span class="v">' + esc(T.wLabel(last.w, ex)) + " &times; " + last.r + "</span></button>";
    }).join("") + "</section>";
  }
  App.view("progress", () => '<div class="head"><div><span class="kicker">' + esc(U.nice(U.today())) + '</span><h1 class="title">Progress</h1></div></div>' + weekCard() + liftsCard() + historyCard());

  function setText(x, ex, light) { return T.wLabel(x.w || 0, ex, light) + " &times; " + x.r + (x.rir == null ? "" : ' <span class="tiny">(' + (x.rir >= 4 ? "4+" : x.rir) + " left)</span>"); }
  function openSession(id) {
    const x = st().sessions[id]; if (!x || x.del) return;
    let h = '<div class="between"><div class="stack" style="gap:0"><h2 class="h2">' + esc(P().sessions[x.key].name) + (x.easy ? " (easy)" : "") + '</h2><span class="small">' + esc(U.nice(x.date)) + ", " + esc(T.summary(x)) + '</span></div><button type="button" class="btn" data-act="closeSheet">Close</button></div>' +
      (x.note ? '<p class="small sessnote">' + esc(x.note) + "</p>" : "") + '<div class="placard">';
    const fix = x.end ? '<button type="button" class="btn" data-act="fixSession" data-id="' + esc(x.id) + '">Fix a set in this session</button>' : "";
    h += x.items.map((it) => {
      const ex = P().exercises[it.ex] || { name: it.ex, equip: "machine" }, sets = E.doneSets(it);
      return '<div class="item" style="align-items:flex-start"><span class="stack" style="gap:2px;min-width:0"><span style="font-weight:600">' + esc(ex.name) + "</span>" + (it.note ? '<span class="tiny">' + esc(it.note) + "</span>" : "") + '</span><span class="stack" style="gap:2px;align-items:flex-end;text-align:right;flex:none;white-space:nowrap">' +
        (sets.map((z) => '<span class="num" style="font-size:17px">' + setText(z, ex, it.kind === "prep") + "</span>").join("") + (it.skip ? '<span class="small">' + (sets.length ? "Rest skipped" : "Skipped") + "</span>" : sets.length ? "" : '<span class="small">No sets</span>')) + "</span></div>";
    }).join("") + "</div>";
    h += fix + '<button type="button" class="btn quiet" data-act="sessionDelete" data-id="' + id + '">Delete this session</button>';
    App.sheet(h);
  }
  App.on("openSession", (el) => openSession(el.dataset.id));

  /* One muscle: what it does, what trains it in the plan (plan.muscleInfo), and this week's exercises for it. */
  function openMuscle(m) {
    if (P().muscles.indexOf(m) < 0) return;
    const s = st(), d = U.today(), mon = U.monday(d), o = { extraSets: s.settings.extraSets };
    const info = (P().muscleInfo || {})[m] || {};
    const done = E.muscleSets(s, mon)[m] || 0, plan = E.plannedMuscleSets(d, o)[m] || 0;
    const rows = [];
    for (let i = 0; i < 7; i++) {
      const day = U.addDays(mon, i), key = E.sessionKeyFor(day);
      if (!key) continue;
      E.build(key, day, o).slots.forEach((sl) => {
        const ex = P().exercises[sl.ex];
        if (!ex || sl.kind === "prep") return;
        const main = (ex.main || []).indexOf(m) >= 0;
        if (!main && (ex.help || []).indexOf(m) < 0) return;
        rows.push({ day: U.DAYS[U.dow(day)].slice(0, 3), name: ex.name, sets: sl.sets, main });
      });
    }
    let h = '<div class="between"><h2 class="h2">' + esc(m) + '</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>';
    if (info.does) h += '<span class="lab">What it does</span><p class="muscletext">' + esc(info.does) + "</p>";
    if (info.plan) h += '<span class="lab">What trains it in your plan</span><p class="muscletext">' + esc(info.plan) + "</p>";
    h += '<span class="lab">This week: ' + U.num(done, 1) + " of " + U.num(plan, 1) + " hard sets done</span>";
    h += rows.length ? '<div class="placard">' + rows.map((r) => '<div class="item"><span class="stack" style="gap:0;min-width:0"><span style="font-weight:600">' + esc(r.name) + '</span><span class="tiny">' + r.day + (r.main ? "" : ", as a helper: each set counts a half") + '</span></span><span class="v">' + r.sets + (r.sets === 1 ? " set" : " sets") + "</span></div>").join("") + "</div>"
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

  App.on("openLift", (el) => {
    const id = el.dataset.ex, ex = P().exercises[id], ser = E.series(st(), id);
    if (!ser.length) return;
    const body = T.isBody(ex) && ser.every((x) => !x.w);
    const pts = ser.map((x) => [U.daysBetween(ser[0].date, x.date), body ? x.r : x.e1]);
    let h = '<div class="between"><h2 class="h2">' + esc(ex.name) + '</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>';
    if (ser.length > 1) h += App.chart({ series: [{ kind: "line", pts }, { kind: "dots", pts }], from: U.short(ser[0].date), to: U.short(ser[ser.length - 1].date), label: ex.name + " over time", minPad: 1, dp: body ? 0 : 1 }) +
      '<span class="tiny">' + (body ? "Best set's reps each session." : "Strength estimate from each session's best set (weight and reps together), so more reps at the same weight still shows as progress.") + "</span>";
    h += '<table class="t"><thead><tr><th>Date</th><th>Sets</th></tr></thead><tbody>' + ser.slice().reverse().slice(0, 20).map((x) => "<tr><td>" + U.short(x.date) + '</td><td class="num" style="font-size:16px">' + x.sets.map((z) => T.wLabel(z.w || 0, ex).replace(" kg", "") + " &times; " + z.r).join(", ") + "</td></tr>").join("") + "</tbody></table>";
    App.sheet(h);
  });

  window.RCProgress = { openSession, openMuscle };
})();

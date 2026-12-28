/*
  Today: what the Train tab shows when no session is open. It answers one question: what do I do now? From the top: the
  day and whether the log is saved, anything that needs care, the morning weight, the day's session, today's jobs, the
  week, food and phase, and starting a different session.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, T = window.RCTrain;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;
  const { active, leftOpen, lastLogged, doneCount, summary, Sound, Alert, Wake, sendTold } = T;

  const GYM = ["thu", "fri", "sun"];
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const place = (t) => t.replace(/^Either/, "either").replace(/^At /, "at "); // a gym's name keeps its capital
  /* Which gym sessions have been done in the week of a date. A Sunday session made up on the Monday counts for the week
     it was missed in, unless that week already has one. */
  function doneThisWeek(s, d) {
    const mon = U.monday(d), weeks = {};
    E.sessionsSorted(s).forEach((x) => {
      if (!x.end) return;
      const wk = U.monday(x.date), prev = U.addDays(wk, -7), late = U.dow(x.date) === 1 && (P().sessions[x.key] || {}).day === 0 && !(weeks[prev] || {})[x.key], to = late ? prev : wk;
      (weeks[to] = weeks[to] || {})[x.key] = true;
    });
    return weeks[mon] || {};
  }
  /* The gym sessions that count for that week. The Plan tab counts with this too. */
  const gymDone = (s, d) => { const wk = doneThisWeek(s, d); return GYM.filter((k) => wk[k]); };

  /* ---------- the lifts of a session, with the weights the lift cards will show ---------- */
  const setsOf = (sl, ex) => (sl.reps === "max" ? sl.sets + (sl.sets === 1 ? " set" : " sets") + ", as many as you can" : T.setsLine(sl.sets, sl, ex));
  /* Set 1's weight from the coach, for the lift he will start on (a swap he keeps counts). Nothing is worked out here. */
  function planned(key, d, sl) {
    const want = (st().settings.swap || {})[key + ":" + sl.i], id = want && sl.alts.indexOf(want) >= 0 ? want : sl.ex, ex = P().exercises[id];
    const c = E.coach(st(), key, sl, id, null, d), w = (c.targets[0] || {}).w;
    const text = sl.kind === "prep" && !w ? "Light" : T.isBody(ex) ? (w > 0 ? "+" + U.num(w) + " kg" : sl.reps === "max" ? "" : "Body weight") : w == null ? "You choose" : U.num(w) + " kg" + (ex.each ? " each" : "");
    return { ex, text, why: c.kind === "up" || c.kind === "down" || c.flag ? c.title : "" };
  }
  const liftRow = (key, d, sl, full) => {
    const x = planned(key, d, sl);
    return '<div class="item"><span>' + esc(x.ex.name) + (sl.kind === "prep" ? ", warm-up" : "") + '<br><span class="small">' + esc(setsOf(sl, x.ex)) + (full && x.why ? "<br>" + esc(x.why) : "") + "</span></span>" + (x.text ? '<span class="v">' + esc(x.text) + "</span>" : "") + "</div>";
  };
  const slotList = (plan, key, d) => plan.slots.map((sl) => liftRow(key || plan.key, d || U.today(), sl, true)).join("");
  /* The plan's own line on how to warm up for this session. */
  const warmLine = (plan) => (plan.warmup ? '<span class="small">' + esc(plan.warmup) + "</span>" : "");
  const planOn = (key, d) => E.build(key, d, { extraSets: st().settings.extraSets });
  /* The first three lifts, then a row that opens all of them. */
  function lifts(key, d) {
    const plan = planOn(key, d), main = plan.slots.filter((x) => x.kind !== "prep"), n = plan.slots.length;
    return '<div class="lifts">' + main.slice(0, 3).map((sl) => liftRow(key, d, sl)).join("") +
      (n > 3 ? '<button type="button" class="item" data-act="dayLifts" data-key="' + key + '" data-day="' + d + '"><span>All ' + n + " lifts</span></button>" : "") + "</div>";
  }
  const sheetHead = (title) => '<div class="shead"><h2 class="h2">' + esc(title) + '</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>';
  App.on("dayLifts", (el) => {
    const key = el.dataset.key, d = el.dataset.day, plan = planOn(key, d);
    App.sheet(sheetHead(plan.name) + '<span class="small">' + esc(U.nice(d) + ", " + place(plan.where)) + '</span><div class="placard">' + slotList(plan, key, d) + "</div>" + warmLine(plan));
  });

  /* ---------- the top: the day, the saved line, anything that needs care ---------- */
  const oneline = (cls, title, text, btn) => '<div class="' + cls + '"><span class="grow"><b>' + esc(title) + "</b><br>" + esc(text) + "</span>" + btn + "</div>";
  const btn = (act, text, more) => '<button type="button" class="btn" data-act="' + act + '"' + (more || "") + ">" + esc(text) + "</button>";
  function savedHtml() {
    const Sy = window.RCSync, l = Sy && Sy.line();
    if (!l || l.kind === "full") return ""; // a phone that can't save has its own message on every tab
    if (l.kind === "new") return oneline("placard oneline", "Turn on backup", "Sign in once and every session is kept in your OneDrive.", btn("signIn", "Sign in"));
    if (l.kind === "stopped") return oneline("flag rowx", l.text, window.RCAuth.signedIn() ? "It is safe on this phone." : "It is safe on this phone. Sign in once and it saves to OneDrive again.", window.RCAuth.signedIn() ? btn("syncNow", "Try again") : btn("signIn", "Sign in"));
    return '<button type="button" class="saved" data-act="settings">' + App.icon(l.kind === "ok" ? "check" : "cloud") + "<span>" + esc(l.text) + "</span></button>";
  }
  /* The line changes by itself, without redrawing the screen under his finger. */
  if (window.RCSync) window.RCSync.onChange(() => { const el = document.getElementById("saved"); if (el && P()) { const h = savedHtml(); if (el.innerHTML !== h) el.innerHTML = h; } });

  /* ---------- a session left open ---------- */
  const clock = (ms) => { const d = new Date(ms), h = d.getHours(); return (h % 12 || 12) + ":" + U.pad(d.getMinutes()) + (h < 12 ? " am" : " pm"); };
  function openCard(z, d) {
    const any = z.items.some((it) => doneCount(it) > 0), n = E.workSets(z), t = lastLogged(z), today = z.date === d, day = U.nice(z.date);
    const far = U.daysBetween(z.date, d) > 6, name = far ? day.replace(/^\S+ /, "") : U.dayName(z.date);
    const title = today ? "Today's session is still open" : far ? "Your " + name + " session is still open" : name + "'s session is still open";
    const line = !any ? "Nothing was logged in it." : !n ? "Only the warm-up is logged, at " + clock(t) + "." : n === 1 ? "1 set logged, at " + clock(t) + "." : n + " sets logged. The last was at " + clock(t) + ".";
    const b = (act, text, go) => '<button type="button" class="btn' + (go ? " big go" : "") + '" data-act="' + act + '" data-id="' + esc(z.id) + '">' + esc(text) + "</button>";
    const shut = b("openClose", !any ? "Close it" : today ? "Finish it" : "Finish " + (far ? "it" : name + "'s session"), !today || !any) + (any ? '<span class="small">It ends at your last set, so the length is right.</span>' : "");
    const carry = b("openCarry", "Carry on with it", today) + (today ? "" : '<span class="small">New sets count for ' + esc(day) + ".</span>");
    return '<section class="placard" id="left-open"><div class="strip"><h2 class="h2">' + esc(title) + '</h2><span class="sub">' + esc(line) + '</span></div><div class="cardfoot">' + (!any ? shut : today ? carry + shut : shut + carry) + "</div></section>";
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

  /* ---------- the day's card ---------- */
  const strip = (title, sub) => '<div class="strip"><h2 class="h2">' + esc(title) + "</h2>" + (sub ? '<span class="sub">' + esc(sub) + "</span>" : "") + "</div>";
  function sessionCard(key, d) {
    const plan = planOn(key, d), n = plan.slots.length, top = key === "topup", first = !E.sessionsSorted(st()).length;
    const start = '<button type="button" class="btn' + (top ? "" : " big go") + '" data-act="start" data-key="' + key + '">' + (top ? "Start top-up" : "Start session") + "</button>";
    const body = first ? '<div class="lifts"><div class="item"><span>The app fills in weights as it learns them from your sets.</span></div><button type="button" class="item" data-act="dayLifts" data-key="' + key + '" data-day="' + d + '"><span>See the ' + n + " lifts</span></button></div>" : lifts(key, d);
    return '<section class="placard" id="day-card">' + strip(first ? "Your first session" : plan.name, top ? "Optional, about 6 minutes" : first ? plan.name + ", " + n + " lifts" : plan.where + ", " + n + " lifts") + body +
      '<div class="cardfoot">' + start + (top ? "" : '<button type="button" class="btn quiet" data-act="startEasy" data-key="' + key + '">Joints aching or reps dropping? Easy session</button>') + "</div></section>";
  }
  /* The next gym session after a date: its name, then the day and the place. */
  function nextRow(d) {
    const nx = E.nextGym(U.addDays(d, 1)), z = nx && P().sessions[nx.key];
    return z ? '<div class="item"><span>Next: ' + esc(low(z.name)) + '<br><span class="small">' + esc(U.nice(nx.date) + ", " + place(z.where)) + "</span></span></div>" : "";
  }
  function doneCard(done, d, due) {
    const last = done[done.length - 1];
    return '<section class="placard" id="done-card">' + strip(P().sessions[last.key].name + ": done", summary(last)) + '<div class="lifts">' + (due ? "" : nextRow(d)) + "</div>" +
      '<div class="cardfoot">' + done.slice().reverse().map((x) => btn("openSession", done.length > 1 ? "See " + low(P().sessions[x.key].name) : "See the session", ' data-id="' + esc(x.id) + '"')).join("") + "</div></section>";
  }
  function restCard(d) {
    const label = ((P().week[U.dow(d)] || {}).label || "").replace(/,? ?optional top-up,? ?/i, ""), nx = E.nextGym(U.addDays(d, 1));
    return '<section class="placard" id="day-card">' + strip("Rest day", /^(work|rest day)?$/i.test(label) ? "" : label) +
      (nx ? '<div class="ptitle"><h3 class="h3">Next up, ' + U.dayName(nx.date) + ": " + esc(low(P().sessions[nx.key].name)) + "</h3></div>" + lifts(nx.key, nx.date) : "") + "</section>";
  }
  /* A gym day he missed yesterday. Said on Friday and Monday only, once he has started using the app, and not if he made it
     up that week or has trained today. */
  function missed(d, doneToday) {
    const was = U.addDays(d, -1), key = E.sessionKeyFor(was), all = E.sessionsSorted(st()).filter((x) => x.end);
    if ([5, 1].indexOf(U.dow(d)) < 0 || GYM.indexOf(key) < 0 || doneToday.length || !all.some((x) => x.date < was) || doneThisWeek(st(), was)[key]) return "";
    return '<section class="placard oneline" id="missed"><span><b>You missed ' + esc(low(P().sessions[key].name)) + " on " + U.dayName(was) + ".</b><br>Do it today, or carry on as planned.</span>" + btn("startOther", "Do it today", ' data-key="' + key + '"') + "</section>";
  }

  /* ---------- the week, food and phase ---------- */
  function weekCard(d) {
    const s = st(), mon = U.monday(d), wk = doneThisWeek(s, d), n = gymDone(s, d).length, left = GYM.filter((k) => !wk[k]);
    const all = E.sessionsSorted(s), before = (k) => all.some((x) => x.date < k), opened = (k) => all.some((x) => !x.end && x.date === k);
    let days = "";
    for (let i = 0; i < 7; i++) {
      const k = U.addDays(mon, i), key = E.sessionKeyFor(k), did = all.some((x) => x.end && x.date === k), gym = GYM.indexOf(key) >= 0;
      const c = did ? "done" : gym && wk[key] ? "free" : gym ? (k >= d || opened(k) ? "plan" : before(k) ? "miss" : "free") : key === "topup" && k >= d ? "extra" : "free";
      const say = { done: "trained", free: "no gym session", miss: "missed", plan: "gym day to come", extra: "optional top-up" }[c];
      days += '<div class="' + (k === d ? "now" : "") + '">' + U.DAYS[U.dow(k)].slice(0, 3) + '<i class="' + c + '" role="img" aria-label="' + say + '">' + (did ? App.icon("check") : "") + "</i></div>";
    }
    return '<section class="placard" id="week"><div class="ptitle"><h2 class="h2">This week</h2><span class="fact">' + n + " of 3 gym days</span></div><div class=\"week\">" + days + "</div>" +
      '<p class="weeknote small" id="weekleft">' + (left.length ? "Still to do this week: " + esc(U.list(left.map((k) => low(P().sessions[k].short)))) + "." : "All three sessions are done this week.") + "</p></section>";
  }
  function phaseName(ph, d) {
    const week = Math.floor(U.daysBetween(ph.from, d) / 7) + 1, of = ph.id === "after" ? 0 : Math.ceil((U.daysBetween(ph.from, ph.to) + 1) / 7);
    return ph.name + (of > 1 ? ", week " + week + " of " + of : "");
  }
  const firstLine = (t) => (/^.*?[.!?](?=\s|$)/.exec(t || "") || [t || ""])[0];
  function dayFacts(d) {
    const f = E.foodOn(d), ph = E.phaseOn(d);
    const r = (title, text, act) => '<button type="button" class="item" data-act="' + act + '"><span><b>' + esc(title) + '</b><br><span class="small">' + esc(text) + "</span></span></button>";
    return '<section class="placard">' + r("Food today", f.kcal.toLocaleString("en-AU") + " calories, " + P().food.protein + " g protein, " + f.shakes + (f.shakes === 1 ? " shake" : " shakes"), "foodToday") + r(phaseName(ph, d), firstLine(ph.note), "phaseNow") + "</section>";
  }
  App.on("phaseNow", () => { const d = U.today(), ph = E.phaseOn(d); App.sheet(sheetHead(phaseName(ph, d)) + "<p>" + esc(ph.note) + "</p>" + (ph.from && ph.to ? '<span class="small">' + U.short(ph.from) + " to " + U.short(ph.to) + "</span>" : "")); });

  function home() {
    const open = leftOpen(), s = st(), d = U.today(), key = E.sessionKeyFor(d), cd = E.goalCountdown(d), B = window.RCBody;
    const doneToday = E.sessionsSorted(s).filter((x) => x.date === d && x.end), doneKeys = doneToday.map((x) => x.key), due = key && doneKeys.indexOf(key) < 0;
    let h = '<div class="today-head"><div class="line"><span class="kicker">' + esc(U.nice(d)) + "</span><span>" + (cd.days > 0 ? cd.weeks + (cd.weeks === 1 ? " week" : " weeks") + " to " + esc(cd.name) : esc(cd.name) + " time") + '</span></div><h1 class="title">Today</h1></div>' +
      '<div id="saved">' + savedHtml() + "</div>";
    if (open) h += openCard(open, d);
    if (B) h += B.weigh(d);
    if (!open) {
      h += missed(d, doneToday);
      if (due) h += sessionCard(key, d);
      if (doneToday.length) h += doneCard(doneToday, d, due);
      if (!due && !doneToday.length) h += restCard(d);
    }
    if (B) h += B.jobs(d);
    h += weekCard(d) + dayFacts(d);
    const others = GYM.concat("topup").filter((k) => !(due && k === key) && doneKeys.indexOf(k) < 0), wk = doneThisWeek(s, d);
    if (others.length) h += '<section class="stack"><span class="lab">Start a different session</span><div class="wrap">' + others.map((k) => '<button type="button" class="btn" data-act="startOther" data-key="' + k + '">' + esc(P().sessions[k].short) + (wk[k] && k !== "topup" ? App.icon("check") : "") + "</button>").join("") + "</div></section>";
    return h;
  }

  /* ---------- starting ---------- */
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
  App.on("start", (el) => start(el.dataset.key, false));
  App.on("startEasy", (el) => {
    App.sheet('<h2 class="h2">Easy session</h2><p>Half the sets, and every set stops 3 reps short of failure. The plan says to take one only if your joints ache or your reps drop two sessions in a row.</p>' +
      '<button type="button" class="btn big go" data-act="startEasyGo" data-key="' + el.dataset.key + '">Start the easy session</button><button type="button" class="btn" data-act="closeSheet">Cancel</button>');
  });
  App.on("startEasyGo", (el) => start(el.dataset.key, true));
  App.on("startOther", (el) => {
    const key = el.dataset.key, plan = E.build(key, U.today(), { extraSets: st().settings.extraSets });
    App.sheet('<h2 class="h2">' + esc(plan.name) + '</h2><div class="placard">' + slotList(plan, key) + "</div>" + warmLine(plan) +
      '<button type="button" class="btn big go" data-act="start" data-key="' + key + '">Start it today</button>' +
      (key === "topup" ? "" : '<button type="button" class="btn" data-act="startEasyGo" data-key="' + key + '">Start it as an easy session</button>') +
      '<button type="button" class="btn quiet" data-act="closeSheet">Cancel</button>');
  });

  T.start = start;
  window.RCToday = { home, slotList, warmLine, gymDone };
})();

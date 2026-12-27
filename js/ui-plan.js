/*
  The Plan tab: where you are on the road to the goal date, this week, the food targets and the rules. Settings is a page
  of its own (ui-settings.js). Also the set-up screen shown until a plan is on the phone.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, A = window.RCAuth, Sync = window.RCSync;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;

  const title = (name, fact) => '<div class="ptitle"><h2 class="h2">' + name + "</h2>" + (fact ? '<span class="fact">' + esc(fact) + "</span>" : "") + "</div>";
  const btn = (act, text) => '<button type="button" class="btn" data-act="' + act + '">' + esc(text) + "</button>";
  const sheetHead = (name) => '<div class="shead"><h2 class="h2">' + esc(name) + '</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>';
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1), long = (d) => U.nice(d).replace(/^\S+ /, ""), cals = (n) => n.toLocaleString("en-AU");
  const span = (p) => long(p.from) + " to " + long(p.to);

  function timeline() {
    const d = U.today(), ph = P().phases, cur = E.phaseOn(d), goal = P().goal, left = U.daysBetween(d, goal.date), at = ph.findIndex((p) => p.id === cur.id);
    return '<section class="placard"><div class="strip"><h2 class="h2">The road to ' + esc(goal.name) + '</h2><span class="sub">' + (left > 0 ? left + (left === 1 ? " day" : " days") + ". You fly " : "You flew ") + esc(U.nice(goal.date)) + " " + goal.date.slice(0, 4) + '</span></div><div class="pad">' +
      '<div class="phases" role="img" aria-label="' + ph.length + " phases." + (at < 0 ? "" : " You are in number " + (at + 1) + ", " + esc(cur.name)) + '">' + ph.map((p) => '<i class="' + (p.to < d ? "past" : p.id === cur.id ? "now" : "") + '" style="flex:' + (U.daysBetween(p.from, p.to) + 1) + '"></i>').join("") + "</div>" +
      '<div class="road"><span>' + U.short(ph[0].from) + "</span><span>" + U.short(goal.date) + "</span></div>" +
      "<div><b>Now: " + esc(low(cur.name)) + (cur.to ? ", until " + long(cur.to) : "") + "</b><br>" + esc(cur.note) + "</div>" + btn("phases", "All " + (["", "one", "two", "three", "four", "five", "six", "seven"][ph.length] || ph.length) + " phases") + "</div></section>";
  }
  App.on("phases", () => {
    const d = U.today(), cur = E.phaseOn(d);
    App.sheet(sheetHead("The road to " + P().goal.name) + "<div>" + P().phases.map((p) => '<div class="phase"><b>' + esc(p.name) + "</b>" + (p.id === cur.id ? ' <span class="tag">Now</span>' : "") + '<br><span class="soft">' + span(p) + "</span><br>" + esc(p.note) + "</div>").join("") + "</div>");
  });
  function weekCard() {
    const d = U.today(), mon = U.monday(d), all = E.sessionsSorted(st()).filter((x) => x.end), gym = [];
    let rows = "";
    for (let i = 0; i < 7; i++) {
      const k = U.addDays(mon, i), w = P().week[U.dow(k)] || { label: "" }, key = E.sessionKeyFor(k), did = all.filter((x) => x.date === k);
      did.forEach((x) => { if (x.key !== "topup" && gym.indexOf(x.key) < 0) gym.push(x.key); });
      // The tick means "trained that day". If it wasn't the session the plan lists for the day, say which it was.
      const other = did.length && !did.some((x) => x.key === key) ? did.map((x) => (P().sessions[x.key] || {}).name || "a session").join(" and ") : "";
      const label = w.session === "topup" && !key ? w.label.replace(/,? ?[Oo]ptional top-up,? ?/, "") || "Work" : w.label;
      rows += '<div class="day"><b>' + U.DAYS[U.dow(k)].slice(0, 3) + "</b><span>" + (k === d ? "<b>Today:</b> " : "") + esc(label.charAt(0).toUpperCase() + label.slice(1)) + (other ? '<br><span class="small">You did ' + esc(low(other)) + " instead</span>" : "") + "</span>" +
        (did.length ? '<span class="box on" role="img" aria-label="Trained">' + App.icon("check") + "</span>" : "") + "</div>";
    }
    return '<section class="placard">' + title("This week", gym.length + " of 3 gym days").replace('class="ptitle"', 'class="ptitle" style="padding-bottom:6px"') + rows + "</section>";
  }
  /* What a food day holds, when the plan spells it out: a row per meal. */
  const mealsHtml = (day) => (day.meals && day.meals.length ? "<div>" + day.meals.map((m) => '<div class="meal"><b>' + esc(m[0]) + "</b><span>" + esc(m[1]) + "</span></div>").join("") + "</div>" : P().food.note ? "<span>" + esc(P().food.note) + "</span>" : "");
  function foodHtml(day, today) {
    const f = P().food;
    return (today.run && day.high ? "<span>" + f.protein + " g of protein. " + esc(today.run.name) + ": eat at this level every day until " + long(today.run.to) + ".</span>" : "<span>" + f.protein + " g of protein.</span>") + mealsHtml(day) +
      (f.serve && !day.high ? "<span><b>" + esc(f.serve.title) + "</b><br>" + esc(f.serve.text) + (f.serve.note ? '<br><span class="soft">' + esc(f.serve.note) + "</span>" : "") + "</span>" : "");
  }
  /* The other kind of day: Monday to Thursday when today is a higher day, and the other way round. */
  function otherDay() { const f = P().food, t = E.foodOn(U.today()); return t.high ? Object.assign({}, f.low, { high: false }) : Object.assign({}, f.high, { high: true }); }
  function foodCard() {
    const t = E.foodOn(U.today()), o = otherDay();
    return '<section class="placard">' + title("Food today", cals(t.kcal) + " calories") + '<div class="pad">' + foodHtml(t, t) + btn("otherDay", (o.name || (o.high ? "Friday to Sunday" : "Monday to Thursday")) + ": " + cals(o.kcal)) + "</div></section>";
  }
  const foodSheet = (name, day) => App.sheet(sheetHead(name) + "<b>" + cals(day.kcal) + " calories</b>" + foodHtml(day, E.foodOn(U.today())));
  App.on("otherDay", () => { const o = otherDay(); foodSheet(o.name || "The other days", o); });
  App.on("foodToday", () => foodSheet("Food today", E.foodOn(U.today()))); // from Today
  const rule = (r) => "<span><b>" + esc(r[0]) + "</b> " + esc(r[1]) + "</span>";
  function rulesCard() {
    const r = P().rules || [];
    // the ones he may need at a glance: when to go up, and the two safety rules
    const first = r.filter((x, i) => i === 0 || /shoulder|back/i.test(x[0])), few = r.length > first.length;
    return '<section class="placard">' + title("How to progress") + '<div class="pad">' + first.map(rule).join("") + '<div class="wrap">' + (few ? btn("rules", "All " + (["", "", "two", "three", "four", "five", "six", "seven", "eight"][r.length] || r.length) + " rules") : "") +
      (P().doc ? '<a class="btn" href="' + esc(P().doc) + '" target="_blank" rel="noopener">Open the full plan</a>' : "") + "</div></div></section>";
  }
  App.on("rules", () => App.sheet(sheetHead("How to progress") + (P().rules || []).map(rule).join("")));
  App.view("plan", () => window.RCSettings.page() || '<div class="head"><h1 class="title">Plan</h1><button type="button" class="btn" data-act="settings">Settings</button></div>' +
    timeline() + weekCard() + foodCard() + rulesCard());

  /* Shown until a plan is on the phone. */
  App.setup = () => {
    const signed = A.signedIn(), s = Sync.status(), u = A.user();
    return '<div class="head"><div><span class="kicker">Set-up</span><h1 class="title">Recomp</h1></div></div>' +
      '<section class="placard"><div class="strip"><h2 class="h2">Load your plan</h2><span class="sub">It lives in your OneDrive, not in the app</span></div><div class="pad">' +
      (signed
        ? "<span>Signed in" + (u && u.hint ? " as " + esc(u.hint) : "") + ". " + (s.kind === "busy" ? "Looking for your plan in OneDrive." : "No plan was found at Apps, Recomp, data, plan.json in your OneDrive. Tell Claude, then try again.") + '</span><button type="button" class="btn big go" data-act="syncNow">Look again</button><button type="button" class="btn" data-act="signOut">Sign out</button>'
        : '<span>Sign in once and the app fetches your plan, then keeps your log backed up to OneDrive.</span>' + (A.configured() ? '<button type="button" class="btn big go" data-act="signIn">Sign in with Microsoft</button>' : "")) +
      '<span class="small">Or load the plan file yourself: in OneDrive it is Apps, Recomp, data, plan.json.</span><button type="button" class="btn" data-act="loadPlan">Load a plan file</button></div></section>' +
      '<span class="tiny">Exercise data by RepDB (repdb.co).</span>';
  };
})();

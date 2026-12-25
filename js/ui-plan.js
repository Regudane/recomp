/*
  The Plan tab: where you are on the road to the goal date, this week, the food targets and the rules, plus
  backup, settings and credits. Also the set-up screen shown until a plan is on the phone.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, A = window.RCAuth, Sync = window.RCSync;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;

  function timeline() {
    const d = U.today(), ph = P().phases, total = U.daysBetween(ph[0].from, P().goal.date), cur = E.phaseOn(d);
    const pos = U.clamp((U.daysBetween(ph[0].from, d) / total) * 100, 0, 100);
    let h = '<section class="placard"><div class="strip line"><h2 class="h2">The road to ' + esc(P().goal.name) + '</h2><span class="chip">' + Math.max(0, U.daysBetween(d, P().goal.date)) + " days</span></div><div class=\"pad\">" +
      '<div class="phases" role="img" aria-label="Plan phases with today marked">' + ph.map((p) => '<i class="' + (p.to < d ? "past" : p.id === cur.id ? "now" : "") + '" style="width:' + (((U.daysBetween(p.from, p.to) + 1) / total) * 100).toFixed(2) + '%"></i>').join("") + '<b style="left:calc(' + pos.toFixed(2) + '% - 1.5px)"></b></div>' +
      '<div class="between tiny"><span>' + U.short(ph[0].from) + "</span><span>Fly " + U.shortY(P().goal.date) + "</span></div>";
    h += '<table class="t"><tbody>' + ph.map((p) => '<tr><td style="white-space:nowrap' + (p.id === cur.id ? ";font-weight:700" : "") + '">' + esc(p.name) + (p.id === cur.id ? ' <span class="tag">Now</span>' : "") + '<br><span class="tiny">' + U.short(p.from) + " to " + U.short(p.to) + '</span></td><td class="small">' + esc(p.note) + "</td></tr>").join("") + "</tbody></table></div></section>";
    return h;
  }
  function weekCard() {
    const d = U.today(), mon = U.monday(d), s = st();
    let rows = "";
    for (let i = 0; i < 7; i++) {
      const k = U.addDays(mon, i), w = P().week[U.dow(k)], key = E.sessionKeyFor(k);
      const did = E.sessionsSorted(s).filter((x) => x.date === k && x.end), done = did.length > 0;
      // The tick means "trained that day". If it wasn't the session the plan lists for the day, say which it was.
      const other = done && !did.some((x) => x.key === key) ? did.map((x) => (P().sessions[x.key] || {}).name || "a session").join(" and ") : "";
      const label = w.session === "topup" && !key ? w.label.replace(/,? ?[Oo]ptional top-up,? ?/, "").replace(/^Work$/, "Work") || "Work" : w.label;
      rows += '<div class="item' + (k < d && !done ? " done" : "") + '"><span class="stack" style="gap:0"><span style="font-weight:' + (k === d ? 700 : 600) + '">' + U.DAYS[U.dow(k)] + (k === d ? ' <span class="tag">Today</span>' : "") + '</span><span class="small">' + esc(label.charAt(0).toUpperCase() + label.slice(1)) + (key && key !== "topup" ? ", " + esc(P().sessions[key].where.replace(/^Either/, "either")) : "") + "</span>" + (other ? '<span class="small" style="font-weight:600">You did ' + esc(other.charAt(0).toLowerCase() + other.slice(1)) + " instead</span>" : "") + "</span>" +
        (done ? '<span class="box on">' + App.icon("check") + "</span>" : "") + "</div>";
    }
    return '<section class="placard"><div class="strip"><h2 class="h2">This week</h2></div>' + rows + "</section>";
  }
  /* What a food day holds, when the plan spells it out: a row per meal. Today's kind of day is listed first. */
  function foodDayBlock(kind, isToday) {
    if (!kind.meals || !kind.meals.length) return "";
    return '<div class="stack" style="gap:2px"><span class="lab">' + esc(kind.name || "") + (isToday ? ' <span class="tag">Today</span>' : "") + '</span><table class="t"><tbody>' +
      kind.meals.map((m) => '<tr><td style="white-space:nowrap;font-weight:600">' + esc(m[0]) + '</td><td class="small">' + esc(m[1]) + "</td></tr>").join("") + "</tbody></table></div>";
  }
  function foodCard() {
    const f = P().food, d = U.today(), today = E.foodOn(d);
    const days = today.high ? foodDayBlock(f.high, true) + foodDayBlock(f.low, false) : foodDayBlock(f.low, true) + foodDayBlock(f.high, false);
    return '<section class="placard"><div class="strip line"><h2 class="h2">Food</h2><span class="chip">Today ' + today.kcal.toLocaleString("en-AU") + " kcal</span></div><div class=\"pad\">" +
      '<div class="grid3"><div class="stack" style="gap:0"><span class="lab">Mon to Thu</span><span class="num" style="font-size:24px">' + f.low.kcal.toLocaleString("en-AU") + '</span></div><div class="stack" style="gap:0"><span class="lab">Fri to Sun</span><span class="num" style="font-size:24px">' + f.high.kcal.toLocaleString("en-AU") + '</span></div><div class="stack" style="gap:0"><span class="lab">Protein, daily</span><span class="num" style="font-size:24px">' + f.protein + " g+</span></div></div>" +
      (today.run ? '<span class="small" style="font-weight:600">' + esc(today.run.name) + ": eat at the Friday to Sunday level every day until " + U.short(today.run.to) + ".</span>" : "") +
      days +
      (f.serve ? '<div class="stack" style="gap:2px"><span class="lab">' + esc(f.serve.title) + '</span><span style="font-size:14.5px">' + esc(f.serve.text) + "</span>" + (f.serve.note ? '<span class="small">' + esc(f.serve.note) + "</span>" : "") + "</div>" : "") +
      (!days && f.note ? '<span class="small">' + esc(f.note) + "</span>" : "") + "</div></section>";
  }
  function rulesCard() {
    return '<section class="placard"><div class="strip"><h2 class="h2">How to progress</h2></div><div class="pad small">' +
      (P().rules || []).map((r) => "<span><strong>" + esc(r[0]) + "</strong> " + esc(r[1]) + "</span>").join("") +
      (P().doc ? '<a class="btn" href="' + esc(P().doc) + '" target="_blank" rel="noopener">Open the full plan</a>' : "") + "</div></section>";
  }
  function backupCard() {
    const s = Sync.status(), u = A.user();
    let h = '<section class="placard"><div class="strip"><h2 class="h2">Backup</h2><span class="sub">OneDrive, Apps, Recomp. It\'s also how Claude reads your log at check-ins.</span></div><div class="pad">' +
      '<span>' + esc(s.text) + (u && A.signedIn() ? ' <span class="tiny">Signed in as ' + esc(u.hint || u.name) + ".</span>" : "") + "</span>";
    if (S.isFull()) h += '<div class="flag">Not saved on this phone. Sign in so it saves to OneDrive, then tell Claude.</div>';
    h += S.notices().map((x) => '<div class="flag">' + esc(x) + "</div>").join("");
    h += '<div class="wrap">';
    if (!A.configured()) h += "";
    else if (!A.signedIn()) h += '<button type="button" class="btn go" data-act="signIn">' + App.icon("cloud") + "<span>Sign in with Microsoft</span></button>";
    else h += '<button type="button" class="btn" data-act="syncNow">Save to OneDrive now</button><button type="button" class="btn" data-act="signOut">Sign out</button>';
    h += '<button type="button" class="btn" data-act="exportLog">Download a copy</button><button type="button" class="btn" data-act="importLog">Load a copy</button></div></div></section>';
    return h;
  }
  /* Rest alerts on the lock screen (js/push.js). */
  function alertCard() {
    const Pu = window.RCPush;
    if (!Pu) return "";
    const s = Pu.status();
    let body = "";
    if (s.state === "on") {
      body = "<span><strong>On.</strong> When a rest ends, the phone shows \u201cRest over\u201d on the lock screen and taps your watch. It needs signal at the gym.</span>" +
        (s.last && !s.last.ok && s.last.msg ? '<div class="flag">Last rest: ' + esc(s.last.msg) + "</div>" : "") +
        '<div class="wrap"><button type="button" class="btn" data-act="pushTest">Send a test in 10 seconds</button><button type="button" class="btn" data-act="pushOff">Turn off</button></div>';
    } else if (s.state === "off") {
      body = "<span>Off. Turn it on and the phone asks once whether Recomp may send notifications. Tap Allow.</span>" +
        '<button type="button" class="btn big go" data-act="pushOn">Turn on lock-screen alerts</button>';
    } else if (s.state === "denied") {
      body = "<span>Notifications are turned off for Recomp on this phone. Open the iPhone\u2019s Settings, then Notifications, then Recomp, and turn on Allow Notifications. Then come back here.</span>";
    } else if (s.state === "norelay") {
      body = "<span>Not ready yet. The small relay that sends the alert on time isn\u2019t set up. Claude does that with you once, after you\u2019ve made a free Cloudflare account.</span>";
    } else if (s.state === "noconfig") {
      body = A.signedIn() ? "<span>Not ready yet. Tap \u201cSave to OneDrive now\u201d above so the app can fetch its alert settings.</span>" : "<span>Sign in above first. The alert\u2019s settings are kept in your OneDrive.</span>";
    } else {
      body = "<span>This only works when Recomp is opened from its Home Screen icon on the iPhone.</span>";
    }
    return '<section class="placard" id="alert-card"><div class="strip"><h2 class="h2">Rest alert on the lock screen</h2><span class="sub">For when the phone is locked or you\u2019re in another app</span></div><div class="pad">' + body + "</div></section>";
  }
  function settingsCard() {
    const x = st().settings;
    const tog = (key, label, on) => '<button type="button" class="toggle' + (on ? " on" : "") + '" data-act="setting" data-key="' + key + '" aria-pressed="' + (on ? "true" : "false") + '"><span class="box">' + (on ? App.icon("check") : "") + "</span><span>" + label + "</span></button>";
    return '<section class="placard"><div class="strip"><h2 class="h2">Settings</h2></div><div class="pad">' +
      '<div class="wrap">' + tog("sound", "Beep when rest ends", x.sound !== false) + tog("extraSets", esc(P().extraSetsLabel || "Extra sets in the later block"), x.extraSets !== false) + "</div>" +
      '<div class="field"><label for="set-creatine">Creatine start date (it joins the daily tick from that day)</label><input id="set-creatine" type="date" data-chg="creatineDate" value="' + esc(x.creatineStart || "") + '"></div>' +
      '<span class="tiny">The beep only plays while the app is open on screen, and the screen stays awake during a session. For a locked phone, use the rest alert above.</span></div></section>';
  }
  function aboutCard() {
    return '<section class="placard"><div class="pad small"><span><strong>Recomp ' + esc((window.RC_CONFIG || {}).version || "") + "</strong>, plan " + esc(P().version) + ". Built by Claude" + (P().owner ? " for " + esc(P().owner) : "") + ".</span>" +
      '<span>Exercise data by <a href="https://repdb.co" target="_blank" rel="nofollow noopener">RepDB (repdb.co)</a>.</span>' +
      "<span>Typeface: Barlow, under the SIL Open Font License.</span>" + (window.RCApp.updateReady ? '<button type="button" class="btn go" data-act="updateApp">Update the app</button>' : "") + "</div></section>";
  }
  App.view("plan", () => '<div class="head"><div><span class="kicker">' + esc(U.nice(U.today())) + '</span><h1 class="title">Plan</h1></div></div>' +
    timeline() + weekCard() + foodCard() + rulesCard() + backupCard() + alertCard() + settingsCard() + aboutCard());

  App.on("signIn", () => { if (window.RC_PLAN && window.RCTrain.active()) return App.toast("Finish your session first. Signing in reloads the app."); A.signIn().catch((e) => App.toast((e && e.message) || "Sign-in couldn't start.")); });
  App.on("signOut", () => { A.signOut(); App.render(); App.toast("Signed out. Your log stays on this phone."); });
  App.on("syncNow", async () => { App.toast(window.RC_PLAN ? "Saving to OneDrive." : "Looking in OneDrive."); await Sync.run({ plan: true }); App.render(); if (window.RC_PLAN) App.toast(Sync.status().text, 3500); });
  // enable() has to be the first thing the tap does: the phone only asks about notifications in answer to a tap.
  App.on("pushOn", () => {
    window.RCPush.enable().then(() => { App.render(); App.toast("Lock-screen alerts are on. Send a test to see one.", 4000); })
      .catch((e) => { App.render(); App.toast((e && e.message) || "That didn\u2019t work. Try again.", 5000); });
  });
  App.on("pushOff", async () => { await window.RCPush.disable(); App.render(); App.toast("Lock-screen alerts are off."); });
  App.on("pushTest", async () => {
    const ok = await window.RCPush.schedule({ at: Date.now() + 10000, title: "Rest over", body: "Test alert from Recomp" });
    if (!ok) { const l = window.RCPush.status().last; App.render(); return App.toast((l && l.msg) || "The test couldn\u2019t be set.", 5000); }
    App.toast("Lock the phone now. The test arrives in 10 seconds.", 6000);
    setTimeout(async () => {
      const r = await window.RCPush.lastResult();
      if (!r || !r.status) return;
      App.toast(r.status >= 200 && r.status < 300 ? "The test was handed to the phone\u2019s notification service." : "The notification service refused the test (" + r.status + "). Tell Claude.", 6000);
    }, 16000);
  });
  if (window.RCPush) window.RCPush.onChange(() => { const a = document.activeElement; if (App.tab === "plan" && window.RC_PLAN && !App.sheetOpen() && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) App.render(); });
  App.on("setting", (el) => { const k = el.dataset.key; S.change((x) => { x.settings[k] = x.settings[k] === false; x.settings.u = S.now(); }, { quiet: true }); App.render(); });
  App.onChange("creatineDate", (el) => { S.change((x) => { x.settings.creatineStart = el.value || null; x.settings.u = S.now(); }, { quiet: true }); App.toast(el.value ? "Creatine goes on the daily tick from " + U.short(el.value) + "." : "Creatine taken off the daily tick."); });
  App.on("exportLog", () => {
    const blob = new Blob([JSON.stringify(S.exportLog(), null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "recomp-log-" + U.today() + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
  let pickFor = "log";
  const pick = (what) => { pickFor = what; const p = document.getElementById("pick-file"); p.value = ""; p.click(); };
  App.on("importLog", () => pick("log"));
  App.on("loadPlan", () => pick("plan"));
  document.addEventListener("change", async (e) => {
    if (e.target.id !== "pick-file") return;
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (pickFor === "plan") { window.RCPlan.set(obj); App.go("train"); App.toast("Plan loaded."); return; }
      const r = S.importLog(obj); App.render(); App.toast(r.took ? "Loaded. Newer entries from that copy were added." : "Nothing in that copy was newer than what's here.");
    } catch (err) { App.toast(/JSON/.test(String(err && err.message)) ? "That file couldn't be read." : (err && err.message) || "That file couldn't be read."); }
  });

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
  App.on("updateApp", () => { if (window.RCApp.applyUpdate) window.RCApp.applyUpdate(); });
})();

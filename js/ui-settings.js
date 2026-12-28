/*
  Settings: a page inside the Plan tab, opened from the saved line on Today or the button on Plan. It holds the look,
  backup, sound, the rest alert, his own choices, the comments he sent, what's new and the credits.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, A = window.RCAuth, Sync = window.RCSync;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;
  const VERSION = () => (window.RC_CONFIG || {}).version || "";

  /* ---------- which page is showing ---------- */
  let page = null, from = "plan"; // page: null (Plan itself), "settings" or "look". from: the tab he came from
  function open(what) { page = what; App.closeSheet(); App.go("plan"); }
  App.on("settings", () => { from = App.tab; open("settings"); });
  App.on("settingsBack", () => { page = null; if (from === "plan") App.go("plan"); else App.go(from); });
  // a tap on a tab always opens that tab itself
  document.addEventListener("click", (e) => { if (e.target.closest('[data-act="tab"]')) page = null; }, true);

  /* ---------- parts ---------- */
  const card = (title, body, id) => '<section class="placard"' + (id ? ' id="' + id + '"' : "") + '><div class="ptitle" style="padding-bottom:4px"><h2 class="h2">' + title + "</h2></div>" + body + "</section>";
  const row = (label, value, act) => '<button type="button" class="item" data-act="' + act + '"><span>' + label + "</span>" + (value ? '<span class="v" style="font-size:var(--t-lead)">' + esc(value) + "</span>" : "") + "</button>";
  const flag = (t) => '<div class="flag">' + esc(t) + "</div>";
  const back = (title, to, act) => '<div><button type="button" class="pageback" data-act="' + act + '">' + App.icon("back") + to + '</button><h1 class="title">' + title + "</h1></div>";
  const sheetHead = (title) => '<div class="shead"><h2 class="h2">' + title + '</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>';

  function backupCard() {
    const s = Sync.status(), l = Sync.line(), u = A.user(), signed = A.signedIn();
    const say = !A.configured() ? s.text : !signed ? (u ? "Microsoft wants you to sign in again." + (S.isFull() ? "" : " Your log is safe on this phone.") : "Your log is on this phone only. Sign in once and it saves to OneDrive.")
      : s.kind === "error" ? s.text : l.text + "." + (l.kind === "ok" ? " Claude reads your log from there." : "");
    let h = '<div class="pad"><span id="backup-line">' + esc(say) + "</span>";
    if (S.isFull()) h += flag("Not saved on this phone. Sign in so it saves to OneDrive, then tell Claude.");
    h += S.notices().map(flag).join("");
    if (A.configured() && !signed) h += '<button type="button" class="btn big go" data-act="signIn">Sign in with Microsoft</button>';
    h += '<div class="wrap">' + (signed ? '<button type="button" class="btn" data-act="syncNow">Save now</button>' : "") +
      '<button type="button" class="btn" data-act="exportLog">Download a copy</button><button type="button" class="btn" data-act="importLog">Load a copy</button>' +
      (signed ? '<button type="button" class="btn quiet" data-act="signOut">Sign out</button>' : "") + "</div>" +
      (signed && u ? '<span class="tiny">Signed in as ' + esc(u.hint || u.name) + "</span>" : "") + "</div>";
    return card("Backup", h);
  }
  function duringCard() {
    const x = st().settings;
    // the whole row is the button, so it is 52 px high; the switch in it only shows the state
    const sw = (text, key) => { const on = x[key] !== false; return '<button type="button" class="set" style="width:100%;border-left:0;border-right:0;border-bottom:0;background:none;text-align:left" data-act="setting" data-key="' + key + '" aria-pressed="' + on + '"><span>' + esc(text) + '</span><i class="switch" aria-hidden="true" aria-pressed="' + on + '"></i></button>'; };
    return card("During a session", sw("Beep when the rest ends", "sound") + sw(P().extraSetsLabel || "Extra sets in the later block", "extraSets"));
  }
  /* Rest alerts on the lock screen (js/push.js). */
  function alertCard() {
    const Pu = window.RCPush;
    if (!Pu) return "";
    const s = Pu.status();
    let b;
    if (s.state === "on") b = "<span><b>On.</b> When a rest ends, the phone shows \u201cRest over\u201d on the lock screen and taps your watch. It needs signal at the gym.</span>" + (s.last && !s.last.ok && s.last.msg ? flag("Last rest: " + s.last.msg) : "") +
      '<div class="wrap"><button type="button" class="btn" data-act="pushTest">Send a test in 10 seconds</button><button type="button" class="btn" data-act="pushOff">Turn off</button></div>';
    else if (s.state === "off") b = '<span>Off. Turn it on and the phone asks once whether Recomp may send notifications. Tap Allow.</span><button type="button" class="btn" data-act="pushOn">Turn on</button>';
    else if (s.state === "denied") b = "<span>Notifications are turned off for Recomp on this phone. Open the iPhone\u2019s Settings, then Notifications, then Recomp, and turn on Allow Notifications. Then come back here.</span>";
    else if (s.state === "norelay") b = "<span>Not ready yet. It waits for your free Cloudflare account. Claude sets it up with you once.</span>";
    else if (s.state === "noconfig") b = A.signedIn() ? "<span>Not ready yet. Tap \u201cSave now\u201d above so the app can fetch its alert settings.</span>" : "<span>Sign in above first. The alert\u2019s settings are kept in your OneDrive.</span>";
    else b = "<span>This only works when Recomp is opened from its Home Screen icon on the iPhone.</span>";
    return card("Rest alert on a locked phone", '<div class="pad">' + b + "</div>", "alert-card");
  }

  /* ---------- his own choices: weight steps, swaps, creatine ---------- */
  const steps = () => Object.keys(st().settings.inc || {}).filter((id) => st().settings.inc[id] > 0 && P().exercises[id]);
  /* Swaps he keeps, as [{ k: "fri:2", now, plan, where }]. The key is the session and the place in it. */
  function swaps() {
    const kept = st().settings.swap || {};
    return Object.keys(kept).map((k) => {
      const at = k.split(":"), z = P().sessions[at[0]], x = P().exercises[kept[k]];
      const slot = z && x ? E.build(at[0], U.today(), {}).slots.concat(E.build(at[0], U.today(), {}).extras).find((s) => String(s.i) === at[1]) : null;
      return slot && P().exercises[slot.ex] ? { k, now: x.name, plan: P().exercises[slot.ex].name, where: z.name } : null;
    }).filter(Boolean);
  }
  const changed = (n, none) => (n ? n + " changed" : none);
  function choicesCard() {
    const c = st().settings.creatineStart;
    return card("Your choices", row("Weight steps", changed(steps().length, "Plan's"), "setSteps") + row("Swaps you keep", String(swaps().length || "None"), "setSwaps") + row("Creatine start", c ? U.short(c) : "Not set", "setCreatine"));
  }
  const keptRow = (name, sub, act, key, text) => '<div class="item"><span>' + esc(name) + '<br><span class="small">' + esc(sub) + '</span></span><button type="button" class="btn" data-act="' + act + '" data-key="' + esc(key) + '">' + text + "</button></div>";
  function stepsSheet() {
    const l = steps();
    App.sheet(sheetHead("Weight steps") + (l.length ? '<div class="placard">' + l.map((id) => keptRow(P().exercises[id].name, U.num(st().settings.inc[id]) + " kg steps", "stepsPlan", id, "Use the plan's")).join("") + "</div>" : "<p>Every lift uses the plan's steps.</p>") +
      '<p class="small">To change one, open the lift in a session, then More.</p>');
  }
  App.on("setSteps", stepsSheet);
  App.on("stepsPlan", (el) => { S.change((x) => { delete x.settings.inc[el.dataset.key]; x.settings.u = S.now(); }, { quiet: true }); App.render(); stepsSheet(); });
  function swapsSheet() {
    const l = swaps();
    App.sheet(sheetHead("Swaps you keep") + (l.length ? '<div class="placard">' + l.map((x) => keptRow(x.now, "Instead of " + x.plan.charAt(0).toLowerCase() + x.plan.slice(1) + ", " + x.where.toLowerCase(), "swapPlan", x.k, "Plan's pick")).join("") + "</div>" : "<p>None. Every session starts on the plan's picks.</p>") +
      '<p class="small">To keep one, tap Swap on the lift, then From now on.</p>');
  }
  App.on("setSwaps", swapsSheet);
  App.on("swapPlan", (el) => { S.change((x) => { delete x.settings.swap[el.dataset.key]; x.settings.u = S.now(); }, { quiet: true }); App.render(); swapsSheet(); });
  App.on("setCreatine", () => {
    App.sheet(sheetHead("Creatine start") + '<div class="field"><label for="set-creatine">It joins the daily tick from this day</label><input id="set-creatine" type="date" data-chg="creatineDate" value="' + esc(st().settings.creatineStart || "") + '"></div>' +
      '<button type="button" class="btn big solid" data-act="closeSheetRender">Done</button>');
  });

  /* ---------- the comments he sent ---------- */
  const sent = () => Object.values(st().comments).filter((c) => c && !c.del && c.text).sort((a, b) => (b.at || 0) - (a.at || 0));
  function about(c) {
    const z = c.session && st().sessions[c.session], x = c.ex && P().exercises[c.ex], day = c.date ? U.dayName(c.date).slice(0, 3) + " " + U.short(c.date) : "";
    const name = z && !z.del && P().sessions[z.key] ? P().sessions[z.key].name : "";
    return [x ? x.name : "Whole session" + (name ? ", " + name : ""), day, c.at ? clock(c.at) : ""].filter(Boolean).join(", ");
  }
  const clock = (ms) => { const d = new Date(ms), h = d.getHours(); return (h % 12 || 12) + ":" + U.pad(d.getMinutes()) + (h < 12 ? " am" : " pm"); };
  /* In OneDrive once a save has finished since he wrote it. */
  const upThere = (c) => { const m = st().meta; return !!m.lastSync && (!m.dirty || (c.at || 0) <= m.lastSync); };
  App.on("comments", () => {
    const l = sent();
    App.sheet(sheetHead("Comments you sent") + (l.length
      ? '<div class="placard">' + l.map((c) => '<div class="note"><span style="white-space:pre-line">' + esc(c.text) + '</span><span class="soft">' + esc(about(c)) + "</span>" + (upThere(c) ? "" : "<b>" + (A.signedIn() ? "On this phone only. Backs up when there is signal." : "On this phone only. Sign in so Claude can read it.") + "</b>") + "</div>").join("") + '</div><span class="soft">Claude reads these when a chat next opens your log.</span>'
      : "<p>None yet. In a session, tap <b>Tell Claude</b> under any lift to say what should change.</p>"));
  });

  /* ---------- what's new ---------- */
  const NEWS = [
    ["The bottom bar, when it floats", "If your iPhone opens the app with the bar in the middle of the screen, the app now tries to pull it back down."],
    ["Missed a session yesterday?", "Today can offer it the next day, in every part of the plan."],
    ["A session missed the day before, made up on Monday", "Today counts it for the week you missed it in."],
    ["Screen check", "At the end of Settings. Send Claude a screenshot if the bar moves again."],
  ];
  const seen = () => S.change((x) => { x.ui.news = VERSION(); }, { local: true, quiet: true });
  function news() {
    App.sheet('<div class="shead"><h2 class="h2">What\'s new in ' + esc(VERSION()) + '</h2></div><ul class="news">' + NEWS.map((n) => "<li><b>" + n[0] + '</b><span class="soft">' + n[1] + "</span></li>").join("") + "</ul>" +
      '<button type="button" class="btn big go" data-act="closeSheet">Got it</button><span class="soft">You can read this again in Settings.</span>');
    seen();
  }
  App.on("news", news);
  /* Once after an update: only on Today, with no session open and nothing else on screen. A phone that starts with no log
     has nothing to compare with, so there it is only marked as read. */
  function newPhone() { if (st().ui.news == null && !Object.keys(st().sessions).length) seen(); }
  function newsOnce() {
    if (!P() || st().ui.news === VERSION()) return;
    const a = document.activeElement, busy = App.sheetOpen() || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    if (App.tab !== "train" || window.RCTrain.active() || busy) return;
    news();
  }

  /* ---------- the page ---------- */
  function settings() {
    const looks = window.RCLook, now = looks && looks.themes.find((t) => t.id === looks.now());
    return back("Settings", from === "train" ? "Today" : from.charAt(0).toUpperCase() + from.slice(1), "settingsBack") +
      (now ? '<section class="placard"><button type="button" class="item" data-act="looks"><span><b>Look</b><br><span class="soft">' + now.name + '</span></span><span class="lookmini" aria-hidden="true"><b>1:42</b><i></i></span></button></section>' : "") +
      backupCard() + duringCard() + alertCard() + choicesCard() +
      '<section class="placard">' + row("Comments you sent", String(sent().length || "None"), "comments") + row("What's new", VERSION(), "news") + "</section>" +
      (App.updateReady ? '<button type="button" class="btn big" data-act="updateApp">Update the app</button>' : "") +
      '<p class="soft">Recomp ' + esc(VERSION()) + ", plan " + esc(P().version) + '. Exercise data by <a href="https://repdb.co" target="_blank" rel="nofollow noopener">RepDB (repdb.co)</a>. Typefaces under the SIL Open Font License.</p>' +
      card("Screen check", '<div class="pad" id="screen-check">' + screenHtml() + "</div>");
  }
  /* What js/viewport.js measured, in plain sight, so a screenshot of it says what the phone did. */
  function screenHtml() {
    const why = window.RCViewport && window.RCViewport.stopped;
    const first = why ? '<span><b>The guard stopped itself this time, so nothing is moved.</b></span><span class="small">' + esc(why) + "</span>" : "";
    try { return first + screenNumbers(!!why); } catch (e) { return first || "<span>Screen check is not available.</span>"; }
  }
  function screenNumbers(stopped) {
    const r = window.RCViewport.report(), m = r.m, x = r.more, n = (v) => (v == null ? "none" : U.num(v, 1)), l = r.last;
    const line = (k, v) => "<span>" + k + ": <b>" + esc(v) + "</b></span>";
    const p = r.pair, off = !r.gap && p && p.off, day = (q) => (isFinite(new Date(q.at)) && q.at ? U.short(U.ymd(new Date(q.at))) : "");
    const said = (q) => (q.off ? "off, " + day(q) : q.seen ? "seen, " + day(q) : "not answered");
    const offs = stopped ? [] : (m.pairs || []).filter((q) => q.off); // more than one is unlikely, but then each says which
    return (stopped ? "" : "<span><b>" + (r.gap ? "Tab bar moved down by " + n(r.gap) + ". " + (p && p.seen ? "You said you can see it." : "You have not said yet whether you can see it.")
      : off ? "You said the move hid the tab bar, on " + day(p) + ". Nothing is moved for this fault." : "Nothing moved.") + "</b></span>") +
      (l ? "<span>Last moved: " + esc(U.shortY(U.ymd(new Date(l.t))) + ", " + clock(l.t) + ", by " + n(l.gap) + ", from " + l.source) + ".</span>" : "<span>It has never been moved on this phone.</span>") +
      offs.map((q) => '<button type="button" class="btn" data-act="barAgain" data-key="' + q.short + '">Try the move again' + (offs.length > 1 ? ", " + n(q.short) + " to " + n(q.full) : "") + "</button>").join("") +
      '<div class="small" style="display:grid;grid-template-columns:1fr 1fr;gap:2px 12px">' +
      line("Home Screen app", m.standalone ? "yes" : "no") + line("screen", n(r.screenW) + " x " + n(m.screenH)) + line("fixedBottom", n(m.fixedBottom)) + line("inner", n(m.inner)) + line("visual", n(m.visual)) +
      line("scrollView", n(m.scrollView)) + line("lvh", n(m.lvh)) + line("gap", n(r.gap)) + line("source", r.source || "none") +
      line("clientHeight", n(x.clientHeight)) + line("dvh", n(x.dvh)) + line("svh", n(x.svh)) + line("safe top", n(x.safeTop)) + line("safe bottom", n(x.safeBottom)) + line("outer", n(x.outer)) + line("avail", n(x.avail)) +
      line("visual top", n(x.visualTop)) + line("scrollY", n(x.scrollY)) + line("scrollHeight", n(x.scrollHeight)) + "</div>" +
      '<span class="small">remembered: <b>' + ((m.pairs || []).map((p) => n(p.short) + " to " + n(p.full) + " (" + said(p) + ")").join(", ") || "none") + "</b></span>" +
      (!stopped && r.error ? '<span class="small">The guard last stopped itself on ' + esc(U.shortY(U.ymd(new Date(r.error.t))) + ", " + clock(r.error.t) + ". " + r.error.text) + "</span>" : "");
  }
  let drawnIn = null, drawn = ""; // drawn again only when something changed, so its button isn't swapped under his finger
  const screenAgain = () => {
    const el = document.getElementById("screen-check"), h = el && screenHtml();
    if (el && (el !== drawnIn || h !== drawn)) { el.innerHTML = h; drawnIn = el; drawn = h; }
  };
  if (window.RCViewport) window.RCViewport.onChange = screenAgain;
  App.on("barHidden", () => window.RCViewport.answer(false));
  App.on("barAgain", (el) => window.RCViewport.retry(Number(el.dataset.key)));
  let still = null; // scrollY as it is once he has scrolled down to the block
  window.addEventListener("scroll", () => { clearTimeout(still); if (document.getElementById("screen-check")) still = setTimeout(screenAgain, 200); }, { passive: true });

  /* ---------- Look: the ten themes ---------- */
  /* While the rest bar shows above the tabs, "Now using" sits above it. */
  const bar = document.getElementById("timer"), lift = () => document.getElementById("view").style.setProperty("--restbar", bar.hidden ? "0px" : "48px");
  new MutationObserver(lift).observe(bar, { attributes: true, attributeFilter: ["hidden"] });
  let before = null; // the one in use when he opened the page
  App.on("looks", () => { before = window.RCLook.now(); open("look"); });
  App.on("lookBack", () => open("settings"));
  /* look.js puts it on the page and remembers it on this phone. The copy in his settings goes to OneDrive with the rest:
     one added field, and no session is touched. */
  function useLook(id) { window.RCLook.use(id); S.change((x) => { x.settings.look = window.RCLook.now(); x.settings.u = S.now(); }, { quiet: true }); }
  /* A phone with no choice of its own takes the one in his settings: after adding the app again, or loading a copy. */
  function restoreLook() { const id = st() && st().settings.look; if (id && window.RCLook && !window.RCLook.kept()) window.RCLook.use(id); }
  S.sub((x, opts) => { if (opts.merged) restoreLook(); });
  function look() {
    const L = window.RCLook, on = L.now();
    const one = (t) => '<button type="button" class="look" role="radio" aria-checked="' + (t.id === on) + '" data-act="look" data-theme-id="' + t.id + '"><span class="peek" data-theme="' + t.id + '" aria-hidden="true"><span class="p-name">Goblet squat</span><span class="p-rest"><b>1:42</b><i></i></span><span class="p-panel"><i>16 kg</i><i class="on">3</i></span></span>' +
      '<span class="look-name"><b>' + t.name + "</b>" + (t.id === on ? '<span class="rowx" style="gap:2px;font-size:var(--t-body)">' + App.icon("check") + "In use</span>" : "") + '</span><span class="look-line">' + esc(t.line) + "</span></button>";
    return back("Look", "Settings", "lookBack") + '<p class="small">Tap one to use it. Nothing else changes, and every button stays where it is.</p>' +
      '<div class="looks" style="flex:none" role="radiogroup" aria-label="Look">' + L.themes.map(one).join("") + "</div>" + // in the designers' order
      (before && before !== on ? '<div class="placard oneline" role="status" style="position:sticky;bottom:calc(var(--tabs) + env(safe-area-inset-bottom, 0px) + var(--restbar, 0px) + var(--s2));box-shadow:0 0 0 2px var(--ink)"><span><b>Now using ' + L.themes.find((t) => t.id === on).name + '</b></span><button type="button" class="btn" data-act="lookUndo">Undo</button></div>' : "");
  }
  App.on("look", (el) => { useLook(el.dataset.themeId); App.render(); });
  App.on("lookUndo", () => { useLook(before); App.render(); });

  /* ---------- what the buttons do ---------- */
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
  App.onChange("creatineDate", (el) => { S.change((x) => { x.settings.creatineStart = el.value || null; x.settings.u = S.now(); }, { quiet: true }); App.render(); App.toast(el.value ? "Creatine goes on the daily tick from " + U.short(el.value) + "." : "Creatine taken off the daily tick."); });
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
  App.on("updateApp", () => { if (App.applyUpdate) App.applyUpdate(); });

  window.RCSettings = { restoreLook, newPhone, page: () => (page === "look" && window.RCLook ? look() : page ? settings() : ""), newsOnce, comments: () => sent().length };
})();

/*
  Keeps the bottom bar at the bottom. Opened from the Home Screen, an iPhone sometimes gives the page a box that is
  shorter than the screen, and everything pinned to the bottom then floats too high. This measures the box and, only
  when the page itself scrolls against a taller screen (now, or an earlier time with the same short box), moves the
  pinned things down: --vb is how far, --vfull the full height. When the iPhone corrects itself, both go away again.
  No one can tell from here whether the iPhone draws anything below its short box, so the first move for each fault is
  followed by a question at the top of the screen. A tap on any tab keeps it: a bar he can tap is a bar he can see. The
  one button undoes it, and that fault is left alone until he asks for another try in Settings.
  If anything in here goes wrong, it undoes its move and stops until the app is next opened: it must never break the app.
  Anywhere but a Home Screen app on an iPhone it does nothing.
  Loaded in the head, so a fault it has seen before is put right before anything is drawn.
*/
(function () {
  "use strict";
  const G = typeof window !== "undefined" ? window : globalThis;
  const LEAST = 24, MOST = 0.45; // a smaller gap is not this fault, and a bigger one can't be trusted
  const isNum = (n) => typeof n === "number" && isFinite(n);

  const zoomed = (s) => !(s == null || (s >= 0.99 && s <= 1.01));
  const near = (pair, f) => !!pair && isNum(pair.short) && Math.abs(pair.short - f) <= 2;

  /* The rule, with no page in it. m: what was measured. m.pairs: faults seen before on this screen, as { short, full }.
     How far the page scrolls decides. Only when that isn't known may an earlier fault with the same short box confirm one.
     A pair marked off (he said the move hid the bar) blocks every move for that short box.
     inner, visual and lvh never move anything. full is the real height, or fixedBottom when nothing moves. */
  function gapFor(m) {
    const f = m.fixedBottom, none = { gap: 0, full: isNum(f) ? f : 0, source: "" };
    if (!m.standalone || m.focused || zoomed(m.scale) || !isNum(f)) return none;
    const same = (m.pairs || []).filter((p) => near(p, f));
    if (same.some((p) => p.off)) return none;
    const seen = isNum(m.scrollView) ? null : same.find((p) => isNum(p.full));
    const full = seen ? seen.full : m.scrollView, gap = full - f;
    return isNum(full) && gap >= LEAST && gap <= MOST * full && full <= m.screenH + 1 ? { gap, full, source: seen ? "remembered" : "scrollView" } : none;
  }

  const api = { gapFor, onChange: null, stopped: "" }; // stopped: the error, once the guard has stopped itself
  G.RCViewport = api;
  if (typeof document === "undefined") return; // a test, not a page

  /* Everything the guard runs by itself goes through safe(). */
  let dead = false;
  const safe = (fn) => (...a) => { if (dead) return undefined; try { return fn(...a); } catch (e) { stop(e); return undefined; } };
  function stop(e) {
    dead = true;
    const quiet = (fn) => { try { fn(); } catch (err) {} };
    api.stopped = "Error";
    quiet(() => { api.stopped = (((e && e.name) || "Error") + ": " + ((e && e.message) || e)).slice(0, 300); });
    quiet(() => root.style.removeProperty("--vb"));
    quiet(() => root.style.removeProperty("--vfull"));
    quiet(() => { const el = document.getElementById("barask"); if (el) { el.hidden = true; el.innerHTML = ""; } });
    quiet(() => { using = { gap: 0, full: 0, source: "" }; later.forEach(clearTimeout); clearTimeout(soon); });
    quiet(() => { if (!made) { kept.error = { t: Date.now(), text: api.stopped }; keep(); } });
    quiet(() => { if (api.onChange) api.onChange(); });
  }

  const root = document.documentElement, KEY = "rc.viewport.v1", on = navigator.standalone === true;
  /* What is remembered on this phone: the faults met on each screen and way up, and the last move. A fault is
     { short, full }, with seen: true or off: true and at (when) once he has answered the question about it. */
  let kept = { pairs: {}, last: null };
  try {
    const k = JSON.parse(localStorage.getItem(KEY));
    if (k && typeof k === "object") kept = { pairs: k.pairs && typeof k.pairs === "object" ? k.pairs : {}, last: k.last && isNum(k.last.t) ? k.last : null };
    if (k && k.error && isNum(k.error.t) && typeof k.error.text === "string") kept.error = k.error; // the last time it stopped itself
  } catch (e) {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) {} };

  let using = { gap: 0, full: 0, source: "" }, made = null; // made: made-up measures, from test() only
  const way = () => ((screen.orientation && screen.orientation.type) || (matchMedia("(orientation: portrait)").matches ? "portrait" : "landscape")).split("-")[0];
  const sizeKey = () => screen.width + "x" + screen.height + ":" + way();
  const pairs = () => { const p = made ? made.pairs : kept.pairs[sizeKey()]; return Array.isArray(p) ? p.filter((x) => x && isNum(x.short)) : []; };
  const setPairs = (list) => { if (made) made.pairs = list; else { kept.pairs[sizeKey()] = list; keep(); } };
  const typing = () => { const a = document.activeElement; return !!(a && a.matches && a.matches("textarea, select, input:not([type=file]):not([type=button]):not([type=checkbox]):not([type=radio])")); };

  function probe(css, read) {
    const el = document.createElement("div");
    el.style.cssText = "position:fixed;left:0;width:1px;visibility:hidden;pointer-events:none;" + css;
    root.appendChild(el);
    try { return read(el.getBoundingClientRect()); } finally { el.remove(); }
  }
  const tall = (css) => probe("top:0;height:" + css, (r) => r.height);
  function measure() {
    const v = window.visualViewport;
    return {
      standalone: on, focused: typing(), scale: v ? v.scale : 1,
      fixedBottom: probe("bottom:0;height:1px", (r) => r.bottom), scrollView: null, pairs: pairs(), screenH: screen.height,
      inner: window.innerHeight, visual: v ? v.height : null, lvh: tall("100lvh") || null,
    };
  }

  /* The height the page really scrolls against: go to the end, see how far that was, and come straight back, before
     anything is drawn. A page that can't scroll says nothing. The answer is kept until another measure changes. */
  let first = true, known = null, touching = false, moved = 0;
  const same = (m) => [m.fixedBottom, m.inner, m.visual, m.lvh].join();
  function busy() {
    const S = window.RCStore, s = S && S.get(), sheet = document.getElementById("sheet");
    return !!(s && s.ui.timer) || !!(sheet && sheet.firstChild) || touching || Date.now() - moved < 300;
  }
  function scrollView(m) {
    const id = same(m);
    if (m.focused || zoomed(m.scale)) return null;
    if (known && known.id === id) return known.v;
    const hint = [m.inner, m.visual, m.lvh, m.screenH].some((v) => isNum(v) && v - m.fixedBottom >= LEAST);
    if (!(hint || first) || busy() || !(root.scrollHeight > m.fixedBottom)) return null;
    first = false;
    const x = window.scrollX, y = window.scrollY;
    let most = 0;
    try { window.scrollTo(0, 1e7); most = window.scrollY; } finally { window.scrollTo(x, y); }
    if (!(most > 0)) return null;
    known = { id, v: root.scrollHeight - most };
    return known.v;
  }

  function apply(m) {
    if (!m.focused) use(gapFor(m)); // nothing jumps while he types
  }
  function use(next) {
    const was = using;
    using = next;
    if (using.gap === was.gap && (using.full === was.full || !using.gap)) return;
    if (using.gap) {
      root.style.setProperty("--vb", using.gap + "px"); root.style.setProperty("--vfull", using.full + "px");
      kept.last = { t: Date.now(), gap: using.gap, source: using.source };
      if (!made) keep();
    } else { root.style.removeProperty("--vb"); root.style.removeProperty("--vfull"); }
  }
  /* A fault the page itself has shown is remembered. Once the page says the same box is right after all, it is forgotten.
     One he has turned off stays as it is. */
  function remember(m) {
    if (!isNum(m.scrollView) || m.focused) return;
    const f = m.fixedBottom, old = pairs(), fault = using.source === "scrollView";
    if (old.some((p) => near(p, f) && p.off)) return;
    if (!fault && m.scrollView - f >= LEAST) return;
    const now = old.filter((p) => !near(p, f));
    if (fault) now.push(Object.assign({}, old.find((p) => near(p, f)), { short: f, full: using.full })); // his answer stays with it
    if (JSON.stringify(now) !== JSON.stringify(old)) setPairs(now);
  }

  /* The question, while a move he has not answered for is in use. Not while a sheet covers the tabs, while he types, or
     before there are tabs to tap. Drawn once, so a check never swaps a button under his finger. */
  const mine = () => (using.gap ? pairs().find((p) => near(p, using.full - using.gap)) : null);
  function ask() {
    const el = document.getElementById("barask");
    if (!el) return; // still in the head
    const p = mine(), show = !!using.gap && !(p && p.seen) && !document.getElementById("sheet").firstChild && !typing() && !document.querySelector(".tabbar").hidden;
    if (el.hidden === !show) return;
    el.innerHTML = show ? '<span><b>The tab bar was moved back to the bottom of the screen. Tap any tab down there to keep it.</b></span><button type="button" class="btn" data-act="barHidden">Can\'t see it, put it back</button>' : "";
    el.hidden = !show;
  }
  /* His answer. Yes: that fault is put right without a word from now on. No: undone at once, and left alone. */
  api.answer = safe((yes) => {
    if (!using.gap) return;
    const f = using.full - using.gap, p = mine();
    setPairs(pairs().filter((x) => !near(x, f)).concat([{ short: p ? p.short : f, full: using.full, [yes ? "seen" : "off"]: true, at: Date.now() }]));
    if (!yes) use({ gap: 0, full: f, source: "" });
    ask();
    if (api.onChange) api.onChange();
  });
  /* After a no: forget that fault, so it may be moved and asked about again. */
  api.retry = safe((short) => {
    setPairs(pairs().filter((p) => p.short !== short));
    if (made) { apply(made); remember(made); ask(); } else if (on) { known = null; checks(); }
    if (api.onChange) api.onChange();
  });
  const check = safe(() => {
    if (made && made.fail === true) throw new Error("made to fail by the test");
    if (made || document.visibilityState === "hidden" || typing()) return;
    const m = measure();
    m.scrollView = scrollView(m);
    apply(m);
    remember(m);
    ask();
    if (api.onChange) api.onChange();
  });
  /* Now, and three more times, because the iPhone can correct itself late. */
  let later = [];
  function checks() {
    later.forEach(clearTimeout);
    check();
    if (!dead) later = [250, 1000, 3000].map((ms) => setTimeout(check, ms));
  }

  /* Watches the page: a sheet that opens takes the question away, and once one closes or the screen changes everything is
     checked again, because the scroll test may not have had its chance yet. Also hears the tap on a tab that means yes. */
  let watching = false, place = "", soon = null;
  function watch() {
    if (watching) return;
    watching = true;
    const sheet = document.getElementById("sheet"), view = document.getElementById("view");
    const where = () => { const t = view.querySelector(".title"); return [(window.RCApp || {}).tab, view.classList.contains("lift"), t ? t.textContent : ""].join("|"); };
    const again = () => { clearTimeout(soon); soon = setTimeout(safe(() => { ask(); if (on) checks(); }), 60); };
    place = where();
    new MutationObserver(safe(() => { if (sheet.firstChild) ask(); else again(); })).observe(sheet, { childList: true });
    new MutationObserver(safe(() => { const now = where(); if (now !== place) { place = now; again(); } })).observe(view, { childList: true });
    document.addEventListener("focusin", safe(ask));
    document.addEventListener("focusout", safe(() => setTimeout(safe(ask), 300)));
    // On the window, so after the app has dealt with the tap. One it ignored as the second of a double tap proves nothing.
    window.addEventListener("click", safe((e) => {
      const el = document.getElementById("barask");
      if (!el.hidden && !e.defaultPrevented && e.target.closest('[data-act="tab"]') && e.composedPath().indexOf(document.querySelector(".tabbar")) >= 0) api.answer(true);
    }));
  }

  const start = safe(() => {
    const afresh = safe(() => { known = null; checks(); }), again = safe(checks);
    checks();
    document.addEventListener("DOMContentLoaded", safe(() => { watch(); afresh(); })); // the first screen has just been drawn, so the page can scroll
    window.addEventListener("pageshow", afresh);
    document.addEventListener("visibilitychange", safe(() => { if (document.visibilityState === "visible") afresh(); }));
    window.addEventListener("orientationchange", afresh);
    window.addEventListener("resize", again);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", again);
    document.addEventListener("focusout", safe(() => setTimeout(again, 300)));
    const touch = safe((e) => { touching = e.touches.length > 0; });
    ["touchstart", "touchend", "touchcancel"].forEach((t) => document.addEventListener(t, touch, { passive: true, capture: true }));
    window.addEventListener("scroll", () => { moved = Date.now(); }, { passive: true });
  });
  if (on) start();

  /* For Settings: the measures, a few more that only help to explain a fault, the gap in use and the last move. Measures
     afresh, but never scrolls the page. */
  api.report = () => {
    if (made && made.fail === "report") throw new Error("made to fail by the test");
    const m = made || measure(), v = window.visualViewport;
    if (!made) m.scrollView = known && known.id === same(m) ? known.v : null;
    return { m, pair: pairs().find((p) => near(p, m.fixedBottom)) || null, gap: using.gap, source: using.source, last: kept.last, error: kept.error || null, screenW: screen.width,
      more: { clientHeight: root.clientHeight, dvh: tall("100dvh"), svh: tall("100svh"), safeTop: tall("env(safe-area-inset-top, 0px)"), safeBottom: tall("env(safe-area-inset-bottom, 0px)"),
        outer: window.outerHeight, avail: screen.availHeight, visualTop: v ? v.offsetTop : null, scrollY: window.scrollY, scrollHeight: root.scrollHeight } };
  };
  /* For testing only: forces the guard on with made-up measures, for example
     RCViewport.test({ fixedBottom: 702, scrollView: 932, screenH: 932 }). Only what is given counts, and nothing is
     stored. It shows the question too. A tap on a tab is the yes, the button is the no, and "Try the move again" in
     Settings works: the answer is then in RCViewport.report().m.pairs, to pass on as pairs in the next test.
     fail: true makes the next check, a second later, throw, so the guard stops itself. fail: "report" makes report()
     throw. RCViewport.test(null) ends it, and starts the guard again if only a test had stopped it. */
  let failing = null, real = null; // the true last move, put back when the test ends
  api.test = (m) => {
    if ((!m && !made) || (dead && !made)) return using;
    if (dead) { dead = false; api.stopped = ""; }
    if (m && !made) real = kept.last;
    watch();
    made = m ? Object.assign({ standalone: true, focused: false, scale: 1 }, m, { pairs: (m.pairs || []).filter((p) => p && isNum(p.short)) }) : null;
    apply(made || { standalone: false });
    if (made) remember(made);
    ask();
    clearTimeout(failing);
    if (made && made.fail === true) failing = setTimeout(check, 1000);
    if (!made) { kept.last = real; if (on) checks(); }
    if (api.onChange) api.onChange();
    return using;
  };
})();

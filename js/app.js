/*
  The frame every screen sits in: four tabs, one place where taps are handled, bottom sheets and short messages.
  A screen is a function that returns HTML. Buttons say what they do with data-act="name"; the screen files
  register what each name does with RCApp.on(name, fn).
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore;
  const NOTE_MAX = 2000;
  const views = {}, acts = {}, chgs = {}, after = [];
  const I = {
    train: '<path d="M6 8v8"/><path d="M3 10v4"/><path d="M18 8v8"/><path d="M21 10v4"/><path d="M6 12h12"/>',
    progress: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15l4-5 3 3 5-7"/>',
    body: '<rect x="3" y="8" width="18" height="8" rx="1.5"/><path d="M7 8v3"/><path d="M11 8v4"/><path d="M15 8v3"/><path d="M19 8v4"/>',
    plan: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16"/><path d="M8 3v4"/><path d="M16 3v4"/>',
    camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    up: '<path d="M12 19V6"/><path d="M6 12l6-6 6 6"/>',
    same: '<path d="M5 9h14"/><path d="M5 15h14"/>',
    star: '<path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>',
    swap: '<path d="M4 8h13"/><path d="M14 5l3 3-3 3"/><path d="M20 16H7"/><path d="M10 13l-3 3 3 3"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    list: '<path d="M8 7h12"/><path d="M8 12h12"/><path d="M8 17h12"/><path d="M4 7h.01"/><path d="M4 12h.01"/><path d="M4 17h.01"/>',
    cloud: '<path d="M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 18z"/>',
    x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  };
  const icon = (name, cls) => '<svg class="icon' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (I[name] || "") + "</svg>";
  const TABS = [["train", "Train"], ["progress", "Progress"], ["body", "Body"], ["plan", "Plan"]];

  const App = {
    tab: "train",
    icon,
    view: (name, fn) => (views[name] = fn),
    on: (name, fn) => (acts[name] = fn),
    onChange: (name, fn) => (chgs[name] = fn),
    afterRender: (fn) => after.push(fn),
    render() {
      const el = document.getElementById("view");
      let html;
      const ready = !!window.RC_PLAN, a = document.activeElement;
      if (a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur(); // what he typed is read before the screen is drawn, not after
      document.querySelector(".tabbar").hidden = !ready;
      try { html = !ready ? (App.setup ? App.setup() : "") : views[App.tab] ? views[App.tab]() : ""; }
      catch (e) { console.error(e); html = '<div class="flag">This screen hit a problem: ' + U.esc(e.message) + ". Your log is safe. Close and reopen the app, and tell Claude what you tapped.</div>"; }
      el.innerHTML = html;
      el.classList.toggle("lift", !!el.querySelector(".lift-top"));
      document.getElementById("tabs").innerHTML = !ready ? "" : TABS.map((t) => '<button type="button" class="tab" data-act="tab" data-tab="' + t[0] + '"' + (App.tab === t[0] ? ' aria-current="page"' : "") + "><span>" + icon(t[0]) + "<span>" + t[1] + "</span></span></button>").join("");
      App.filled(el);
    },
    /* Runs what every newly drawn piece of screen needs (pictures and clips from the phone's own store). */
    filled(root) { after.forEach((f) => { try { f(root); } catch (e) { console.error(e); } }); },
    has: (name) => !!acts[name],
    go(tab, keep) {
      const t = document.getElementById("toast"); if (tab !== App.tab && t.classList.contains("undo")) App.toastOff(); // it would sit over the next screen's top buttons
      App.tab = tab;
      S.change((s) => { s.ui.tab = tab; }, { local: true, quiet: true });
      if (!keep) window.scrollTo(0, 0);
      App.render();
    },
    /* foot: buttons that stay at the bottom of a long sheet. */
    sheet(html, foot) {
      const host = document.getElementById("sheet");
      host.innerHTML = '<div class="veil" data-act="veil"><div class="sheet' + (foot ? " tall" : "") + '" role="dialog" aria-modal="true">' + html + (foot ? '<div class="foot">' + foot + "</div>" : "") + "</div></div>";
      App.filled(host);
    },
    /* A box he is still typing in is read before the sheet goes. */
    closeSheet() { const a = document.activeElement; if (a && a.blur && a.closest && a.closest("#sheet")) a.blur(); document.getElementById("sheet").innerHTML = ""; if (App.stale) { App.stale = false; App.render(); } },
    stale: false, // something changed in a sheet that the screen behind it shows
    sheetOpen: () => !!document.getElementById("sheet").firstChild,
    toast(msg, ms) {
      const t = document.getElementById("toast");
      t.classList.remove("undo"); t.textContent = msg; t.hidden = false;
      clearTimeout(App._tt);
      App._tt = setTimeout(() => { t.hidden = true; }, ms || 2600);
    },
    /* After a set: what was logged, with Undo beside it. It covers the top line only. */
    toastUndo(msg, d) {
      App.toast(msg, 5000);
      const t = document.getElementById("toast");
      t.classList.add("undo");
      t.innerHTML = "<span>" + U.esc(msg) + '</span><button type="button" class="btn" data-act="undoLast" data-sid="' + U.esc(d.sid) + '" data-at="' + d.at + '" data-t="' + d.t + '">Undo</button>';
    },
    toastOff() { clearTimeout(App._tt); document.getElementById("toast").hidden = true; },
    /* Reads every named field inside a container: <input name="waist"> -> { waist: "84" } */
    fields(root) {
      const out = {};
      root.querySelectorAll("[name]").forEach((el) => { out[el.name] = el.type === "checkbox" ? el.checked : el.value; });
      return out;
    },
    /* A note box: holds 2,000 letters, and counts down the last 100 under it. attrs go on the box itself. */
    noteBox(attrs, text) {
      return "<textarea " + attrs + ' maxlength="' + NOTE_MAX + '">' + U.esc(text || "") + '</textarea><span class="small" data-left role="status"></span>';
    },
    numOf(v) { const n = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isFinite(n) ? n : null; },
  };

  /*
    A button tapped twice. The first tap often puts another button under his finger (Done after Done, Next lift, Undo set,
    Swap, a sheet closing), and the second tap is not meant for that one. So for a second after a tap, nothing new in the
    same place answers, unless he has typed or tapped elsewhere since. The same button still does (plus and minus, +30,
    Next lift past finished lifts), but Done never logs twice.
  */
  let last = null;
  function secondTap(e, el, name) {
    if (e.isTrusted === false) return false; // the app's own click, not his. Nothing else is let off: phones differ in what they say about a tap
    const r = el.getBoundingClientRect(), p = last, near = 24;
    const on = (e.clientX || e.clientY) && e.clientX >= r.left - near && e.clientX <= r.right + near && e.clientY >= r.top - near && e.clientY <= r.bottom + near;
    const x = on ? e.clientX : (r.left + r.right) / 2, y = on ? e.clientY : (r.top + r.bottom) / 2; // a key press may not say where: take the middle of the button. A finger can be reported just off its edge
    if (p && Date.now() - p.t < 1000 && x >= p.l && x <= p.r && y >= p.top && y <= p.b && el !== p.el && (name !== p.name || name === "doneSet")) return true;
    const veil = name === "veil"; // it is the whole screen, so only where he touched
    last = { t: Date.now(), el, name, l: veil ? x - 30 : r.left, r: veil ? x + 30 : r.right, top: veil ? y - 30 : r.top, b: veil ? y + 30 : r.bottom };
    return false;
  }
  document.addEventListener("input", () => { last = null; }, true);
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const name = el.dataset.act;
    if (secondTap(e, el, name)) { e.preventDefault(); return; }
    if (name === "veil") { if (e.target === el) { const f = el.querySelector('[data-act="oddFix"]'); if (f) f.click(); else App.closeSheet(); } return; }
    if (name === "tab") { App.go(el.dataset.tab); return; }
    if (name === "closeSheet") { App.closeSheet(); return; }
    const fn = acts[name];
    if (!fn) return;
    e.preventDefault();
    // On a phone the cursor stays in a number box when he taps a button. Its number is read first, for the set it was typed on.
    const a = document.activeElement;
    if (a && a !== el && a.matches && a.matches("#view input[data-chg]") && !el.contains(a)) a.blur();
    try { fn(el, e); } catch (err) { console.error(err); App.toast("That didn't work: " + err.message); }
  });
  document.addEventListener("change", (e) => {
    const el = e.target.closest("[data-chg]");
    if (!el) return;
    const fn = chgs[el.dataset.chg];
    if (fn) { try { fn(el, e); } catch (err) { console.error(err); App.toast("That didn't work: " + err.message); } }
  });
  document.addEventListener("input", (e) => {
    const el = e.target, line = el.tagName === "TEXTAREA" && el.nextElementSibling;
    if (!line || !line.hasAttribute("data-left")) return;
    const left = NOTE_MAX - el.value.length;
    line.classList.toggle("limit", left <= 0);
    line.textContent = left <= 0 ? "That's the limit: 2,000 letters." : left <= 100 ? left + (left === 1 ? " letter left" : " letters left") : "";
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && App.sheetOpen()) App.closeSheet(); });
  /* Number boxes: pressing Enter (or Done on the phone keyboard) leaves the box, which saves it. */
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches && e.target.matches("input[inputmode]")) e.target.blur(); });

  /*
    Number boxes: the first number typed after tapping into a box replaces what was there. The text is selected, but
    an iPhone can drop that selection as the tap ends, so the first character typed also clears the old number by
    itself. A second tap in the same box places the cursor, for changing one digit.
  */
  const isNum = (el) => !!(el && el.matches && el.matches("input[inputmode]"));
  let fresh = null, tapped = false;
  document.addEventListener("focusin", (e) => { fresh = isNum(e.target) ? e.target : null; tapped = false; });
  document.addEventListener("focusout", () => { fresh = null; });
  document.addEventListener("click", (e) => {
    if (!isNum(e.target) || e.target !== fresh) return;
    if (tapped) { fresh = null; return; }
    tapped = true;
    const el = e.target, all = () => { if (fresh === el) try { el.setSelectionRange(0, el.value.length); } catch (err) {} };
    all(); setTimeout(all, 0);
  });
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el !== fresh) return;
    fresh = null;
    if (e.inputType === "insertText" && e.data && el.value.length > e.data.length) el.value = e.data;
  }, true);

  /* Photos and clips live in the phone's database, so their addresses are filled in after a screen is drawn. */
  App.afterRender((root) => {
    root.querySelectorAll("[data-file]").forEach(async (el) => {
      const path = el.dataset.file;
      let url = await S.fileUrl(path);
      if (!url && window.RCSync) { await window.RCSync.fetchFile(path); url = await S.fileUrl(path); }
      if (!url) { el.dispatchEvent(new CustomEvent("nofile", { bubbles: true })); return; }
      if (el.dataset.file !== path) return;
      el.src = url;
      if (el.tagName === "VIDEO") { el.muted = true; const p = el.play(); if (p && p.catch) p.catch(() => {}); }
    });
  });

  /* The phone couldn't keep the last change: say so on every tab until a save works. */
  S.onSaveState((failed) => {
    const el = document.getElementById("notsaved");
    el.hidden = !failed;
    el.innerHTML = failed ? "<span>Not saved on this phone. Keep Recomp open, or you could lose what you just logged.</span>" +
      '<div class="wrap"><button type="button" class="btn" data-act="saveAgain">Try again</button><button type="button" class="btn" data-act="exportLog">Download a copy</button></div>' : "";
    document.body.classList.toggle("nosave", failed);
    document.body.style.setProperty("--ns", el.offsetHeight + "px");
  });
  App.on("saveAgain", () => { if (S.retrySave()) App.toast("Saved."); });

  window.RCApp = App;
})();

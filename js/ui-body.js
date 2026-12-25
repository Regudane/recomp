/*
  The Body tab: morning weight with weekly averages, the daily tick, tape measure, progress photos and DEXA.
  Also the "Today's jobs" card on the Train tab and the fortnightly check-in.
*/
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;

  /* Redraw shortly, but never while a number box is in use (that would take the keyboard away). */
  let rt = null;
  function soft() {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !App.sheetOpen()) return soft();
      if (!App.sheetOpen()) App.render();
    }, 350);
  }

  /* ---------- a small line chart ---------- */
  function chart(o) {
    const W = 340, H = 132, L = 38, R = 6, T = 8, B = 24;
    const all = [].concat.apply([], o.series.map((s) => s.pts));
    if (!all.length) return "";
    let x0 = Math.min.apply(null, all.map((p) => p[0])), x1 = Math.max.apply(null, all.map((p) => p[0]));
    let y0 = Math.min.apply(null, all.map((p) => p[1])), y1 = Math.max.apply(null, all.map((p) => p[1]));
    if (x1 === x0) x1 = x0 + 1;
    const padY = Math.max((y1 - y0) * 0.15, o.minPad || 0.3);
    y0 -= padY; y1 += padY;
    const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R), Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
    let g = "";
    for (let i = 0; i < 3; i++) {
      const v = y0 + ((y1 - y0) * (i + 0.5)) / 3, y = Y(v);
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#C9CED3" stroke-width="1"/>' +
        '<text x="' + (L - 5) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#454B52">' + U.num(v, o.dp == null ? 1 : o.dp) + "</text>";
    }
    if (o.band) {
      g += '<rect x="' + L + '" width="' + (W - L - R) + '" y="' + Y(Math.min(y1, o.band[1])).toFixed(1) + '" height="' + Math.max(0, Y(Math.max(y0, o.band[0])) - Y(Math.min(y1, o.band[1]))).toFixed(1) + '" fill="#FFF1B0"/>';
    }
    for (const s of o.series) {
      if (s.kind === "line" && s.pts.length > 1) g += '<polyline fill="none" stroke="#16181B" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + s.pts.map((p) => X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join(" ") + '"/>';
      if (s.kind === "dots" || s.pts.length === 1) g += s.pts.map((p) => '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="' + (s.r || 3) + '" fill="' + (s.fill || "#F6C400") + '" stroke="#16181B" stroke-width="1.5"/>').join("");
    }
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="#16181B" stroke-width="2"/>';
    g += '<text x="' + L + '" y="' + (H - 7) + '" font-size="11" fill="#454B52">' + esc(o.from || "") + '</text><text x="' + (W - R) + '" y="' + (H - 7) + '" text-anchor="end" font-size="11" fill="#454B52">' + esc(o.to || "") + "</text>";
    return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label || "Chart") + '">' + g + "</svg>";
  }
  App.chart = chart;

  /* ---------- weight ---------- */
  function weightBox(date, id) {
    const v = E.weightOn(st(), date);
    return '<input class="inp numi" id="' + id + '" inputmode="decimal" autocomplete="off" placeholder="kg" value="' + (v ? U.num(v, 2) : "") + '" data-chg="weighIn" data-date="' + date + '" aria-label="Weight in kilograms">';
  }
  /*
    Saved as he types, a moment after he stops, and at once if the app is put away: closing the app doesn't leave the
    box first. Nothing is said or redrawn until he leaves the box, which goes through "weighIn" below as before.
  */
  let typing = null, typed = null;
  function keepTyped() {
    clearTimeout(typing);
    const el = typed; typed = null;
    if (!el) return;
    const date = el.dataset.date, v = App.numOf(el.value), n = v == null ? 0 : Math.round(v * 100) / 100;
    if (n >= 30 && n <= 250 && E.weightOn(st(), date) !== n) S.change((x) => { x.weights[date] = { v: n, u: S.now() }; }, { quiet: true });
  }
  document.addEventListener("input", (e) => {
    if (!e.target.matches || !e.target.matches('[data-chg="weighIn"]')) return;
    typed = e.target; clearTimeout(typing); typing = setTimeout(keepTyped, 700);
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") keepTyped(); });
  window.addEventListener("pagehide", keepTyped);
  App.onChange("weighIn", (el) => {
    clearTimeout(typing); typed = null;
    const date = el.dataset.date, raw = el.value.trim();
    if (raw === "") {
      if (st().weights[date]) S.change((x) => { x.weights[date] = { v: 0, del: true, u: S.now() }; }, { quiet: true });
      return soft();
    }
    const v = App.numOf(raw);
    if (v == null || v < 30 || v > 250) { App.toast("That doesn't look like a weight in kg."); el.value = ""; return; }
    S.change((x) => { x.weights[date] = { v: Math.round(v * 100) / 100, u: S.now() }; }, { quiet: true });
    const a = E.sevenDay(st(), date);
    App.toast("Saved. 7-day average " + U.num(a.avg, 1) + " kg (" + a.n + (a.n === 1 ? " weigh-in" : " weigh-ins") + ").");
    soft();
  });
  function weightCard() {
    const s = st(), d = U.today(), a = E.sevenDay(s, d), wk = E.weeks(s), v = E.scaleVerdict(s, d);
    let h = '<section class="placard"><div class="strip line"><h2 class="h2">Weight</h2>' + (a ? '<span class="chip">7-day average ' + U.num(a.avg, 1) + " kg</span>" : "") + "</div>" +
      '<div class="pad"><div class="grid2"><div class="field"><label for="w-body">This morning, kg</label>' + weightBox(d, "w-body") + '</div><div class="field"><span class="lab">How</span><span class="small">After the toilet, before food or drink.</span></div></div>';
    const days = Object.keys(s.weights).filter((k) => E.weightOn(s, k)).sort();
    if (days.length >= 2) {
      const from = days.length > 70 ? days[days.length - 70] : days[0];
      const idx = (k) => U.daysBetween(from, k);
      const dots = days.filter((k) => k >= from).map((k) => [idx(k), E.weightOn(s, k)]);
      const line = [];
      for (let k = from; k <= d; k = U.addDays(k, 1)) { const z = E.sevenDay(s, k); if (z && z.n >= 3) line.push([idx(k), z.avg]); }
      h += chart({ series: [{ kind: "dots", pts: dots, r: 2.6, fill: "#FBFBF8" }, { kind: "line", pts: line }], from: U.short(from), to: U.short(d), label: "Morning weights with the 7-day average" });
      h += '<span class="tiny">Dots are mornings. The line is your 7-day average.</span>';
    }
    if (wk.length) {
      h += '<table class="t"><thead><tr><th>Week of</th><th class="r">Average</th><th class="r">Change</th><th class="r">Weigh-ins</th></tr></thead><tbody>' +
        wk.slice(-5).reverse().map((w) => "<tr><td>" + U.short(w.mon) + '</td><td class="r num">' + U.num(w.avg, 2) + '</td><td class="r num">' + (w.change == null ? "" : (w.change > 0 ? "+" : "") + U.num(w.change, 2)) + '</td><td class="r">' + w.n + "</td></tr>").join("") + "</tbody></table>";
    }
    h += '<span class="small">' + esc(v.text) + "</span>" +
      '<div class="wrap"><button type="button" class="btn" data-act="scaleRules">What the plan says</button><button type="button" class="btn" data-act="weighOther">Add or fix another day</button></div></div></section>';
    return h;
  }
  App.on("scaleRules", () => {
    const r = P().scale;
    App.sheet('<h2 class="h2">Reading the scale</h2><p class="small">' + esc(r.before) + "</p>" +
      '<table class="t"><thead><tr><th>What your weekly average does</th><th>What to do</th></tr></thead><tbody>' + r.rows.map((x) => "<tr><td>" + esc(x[0]) + "</td><td>" + esc(x[1]) + "</td></tr>").join("") + "</tbody></table>" +
      '<button type="button" class="btn solid" data-act="closeSheet">Close</button>');
  });
  App.on("weighOther", () => {
    const s = st(), days = Object.keys(s.weights).filter((k) => E.weightOn(s, k)).sort().reverse().slice(0, 21);
    App.sheet('<h2 class="h2">Another day</h2><div class="grid2"><div class="field"><label for="wo-d">Date</label><input id="wo-d" type="date" name="date" max="' + U.today() + '" value="' + U.addDays(U.today(), -1) + '"></div>' +
      '<div class="field"><label for="wo-v">Weight, kg</label><input id="wo-v" name="v" inputmode="decimal" autocomplete="off"></div></div>' +
      '<button type="button" class="btn big go" data-act="weighOtherSave">Save</button>' +
      (days.length ? '<div class="placard">' + days.map((k) => '<div class="item"><span>' + esc(U.nice(k)) + '</span><span class="rowx"><span class="v">' + U.num(E.weightOn(s, k), 2) + '</span><button type="button" class="btn quiet" data-act="weighDel" data-date="' + k + '">Remove</button></span></div>').join("") + "</div>" : "") +
      '<button type="button" class="btn" data-act="closeSheet">Close</button>');
  });
  App.on("weighOtherSave", (el) => {
    const f = App.fields(el.closest(".sheet")), v = App.numOf(f.v);
    if (!f.date || f.date > U.today()) return App.toast("Pick a date up to today.");
    if (v == null || v < 30 || v > 250) return App.toast("That doesn't look like a weight in kg.");
    S.change((x) => { x.weights[f.date] = { v: Math.round(v * 100) / 100, u: S.now() }; }, { quiet: true });
    App.closeSheet(); App.render(); App.toast("Saved for " + U.short(f.date) + ".");
  });
  App.on("weighDel", (el) => { S.change((x) => { x.weights[el.dataset.date] = { v: 0, del: true, u: S.now() }; }, { quiet: true }); App.render(); acts.weighOther(); });
  const acts = { weighOther: () => document.querySelector('[data-act="weighOther"]') ? document.querySelector('[data-act="weighOther"]').click() : App.closeSheet() };

  /* ---------- daily tick ---------- */
  const foodDay = (date) => E.foodOn(date);
  function creatineOn(date) { const c = st().settings.creatineStart; return !!c && date >= c; }
  function tickScore(date) {
    const t = st().ticks[date] || {}, f = P().food;
    // The plan's count of shakes is the target: one on a weekday, two on a Friday to Sunday day.
    const parts = [!!t.template, (t.shakes || 0) >= (foodDay(date).shakes || 1), (t.steps || 0) >= f.steps[0], (t.sleep || 0) >= f.sleep];
    if (creatineOn(date)) parts.push(!!t.creatine);
    return { done: parts.filter(Boolean).length, of: parts.length, any: !!(t.template || t.shakes || t.steps || t.sleep || t.creatine) };
  }
  function tickControls(date) {
    const t = st().ticks[date] || {}, fd = foodDay(date), f = P().food;
    const tog = (key, label, on) => '<button type="button" class="toggle' + (on ? " on" : "") + '" data-act="tick" data-key="' + key + '" data-date="' + date + '" aria-pressed="' + (on ? "true" : "false") + '"><span class="box">' + (on ? App.icon("check") : "") + "</span><span>" + label + "</span></button>";
    return '<div class="stack"><div class="wrap">' + tog("template", "Meals to the template", !!t.template) + (creatineOn(date) ? tog("creatine", "Creatine", !!t.creatine) : "") + "</div>" +
      '<div class="step"><span class="lab">Protein shakes today (plan: ' + fd.shakes + ')</span><div class="opts">' +
      [0, 1, 2, 3].map((n) => '<button type="button" class="opt' + ((t.shakes || 0) === n ? " on" : "") + '" data-act="tickShakes" data-n="' + n + '" data-date="' + date + '">' + n + "</button>").join("") + "</div></div>" +
      '<div class="grid2"><div class="field"><label for="tk-steps-' + date + '">Steps (aim ' + f.steps[0].toLocaleString("en-AU") + " to " + f.steps[1].toLocaleString("en-AU") + ')</label><input id="tk-steps-' + date + '" class="inp" inputmode="numeric" autocomplete="off" data-chg="tickNum" data-key="steps" data-date="' + date + '" value="' + (t.steps || "") + '"></div>' +
      '<div class="field"><label for="tk-sleep-' + date + '">Sleep, hours (aim ' + f.sleep + ' or more)</label><input id="tk-sleep-' + date + '" class="inp" inputmode="decimal" autocomplete="off" data-chg="tickNum" data-key="sleep" data-date="' + date + '" value="' + (t.sleep || "") + '"></div></div></div>';
  }
  function setTick(date, fn) { S.change((x) => { const t = Object.assign({}, x.ticks[date] || {}); fn(t); t.u = S.now(); x.ticks[date] = t; }, { quiet: true }); }
  App.on("tick", (el) => {
    setTick(el.dataset.date, (t) => { t[el.dataset.key] = !t[el.dataset.key]; });
    const on = !!(st().ticks[el.dataset.date] || {})[el.dataset.key];
    el.classList.toggle("on", on); el.setAttribute("aria-pressed", on ? "true" : "false");
    el.querySelector(".box").innerHTML = on ? App.icon("check") : "";
    soft();
  });
  App.on("tickShakes", (el) => {
    setTick(el.dataset.date, (t) => { t.shakes = Number(el.dataset.n); });
    el.parentNode.querySelectorAll(".opt").forEach((b) => b.classList.toggle("on", b === el));
    soft();
  });
  App.onChange("tickNum", (el) => {
    const v = App.numOf(el.value), key = el.dataset.key;
    if (el.value.trim() !== "" && (v == null || v < 0 || (key === "sleep" && v > 24) || (key === "steps" && v > 100000))) { App.toast("That number doesn't look right."); el.value = ""; return; }
    setTick(el.dataset.date, (t) => { t[key] = v == null ? null : key === "steps" ? Math.round(v) : Math.round(v * 4) / 4; });
    soft();
  });
  function tickCard() {
    const d = U.today(), fd = foodDay(d);
    let dots = "";
    for (let i = 6; i >= 0; i--) { const k = U.addDays(d, -i), sc = tickScore(k); dots += '<i class="' + (sc.done === sc.of ? "on" : sc.any ? "half" : "") + '" title="' + U.short(k) + '"></i>'; }
    return '<section class="placard"><div class="strip line"><h2 class="h2">Daily tick</h2><span class="chip">' + fd.kcal.toLocaleString("en-AU") + " kcal day</span></div>" +
      '<div class="pad">' + tickControls(d) + '<div class="between"><span class="tiny">Last 7 days. Black is a full day, yellow is part of one.</span><span class="dots">' + dots + "</span></div>" +
      (st().settings.creatineStart ? "" : '<button type="button" class="btn quiet" data-act="creatineStart">I started creatine today</button>') + "</div></section>";
  }
  App.on("creatineStart", () => { S.change((x) => { x.settings.creatineStart = U.today(); x.settings.u = S.now(); }, { quiet: true }); App.render(); App.toast("Creatine is on the daily tick from today."); });

  /* ---------- tape ---------- */
  const TAPE = [["waist", "Waist"], ["chest", "Chest"], ["arm", "Upper arm"], ["thigh", "Thigh"], ["hips", "Hips"]];
  App.onChange("tape", (el) => {
    const date = el.dataset.date, key = el.dataset.key, v = App.numOf(el.value);
    if (el.value.trim() !== "" && (v == null || v < 10 || v > 250)) { App.toast("That doesn't look like a measurement in cm."); el.value = ""; return; }
    S.change((x) => { const m = Object.assign({}, x.measures[date] || {}); if (v == null) delete m[key]; else m[key] = Math.round(v * 10) / 10; m.u = S.now(); x.measures[date] = m; }, { quiet: true });
    if (v != null) App.toast("Saved.");
    soft();
  });
  function tapeBox(date, key, id) {
    const m = st().measures[date] || {};
    return '<input class="inp numi" id="' + id + '" inputmode="decimal" autocomplete="off" placeholder="cm" value="' + (m[key] ? U.num(m[key], 1) : "") + '" data-chg="tape" data-key="' + key + '" data-date="' + date + '">';
  }
  function tapeCard() {
    const s = st(), d = U.today(), ws = E.waistSeries(s);
    let h = '<section class="placard"><div class="strip"><h2 class="h2">Tape measure</h2><span class="sub">Waist every Sunday morning, level with your belly button, relaxed</span></div><div class="pad">' +
      '<div class="grid2"><div class="field"><label for="tp-waist">Waist today, cm</label>' + tapeBox(d, "waist", "tp-waist") + '</div><div class="field"><span class="lab">Last</span><span class="num" style="font-size:24px">' +
      (ws.length ? U.num(ws[ws.length - 1].v, 1) + " cm" : "None yet") + '</span><span class="tiny">' + (ws.length ? U.short(ws[ws.length - 1].date) + (ws.length > 1 ? ", " + (ws[ws.length - 1].v - ws[0].v > 0 ? "+" : "") + U.num(ws[ws.length - 1].v - ws[0].v, 1) + " cm since " + U.short(ws[0].date) : "") : "") + "</span></div></div>";
    if (ws.length >= 2) h += chart({ series: [{ kind: "line", pts: ws.map((x) => [U.daysBetween(ws[0].date, x.date), x.v]) }, { kind: "dots", pts: ws.map((x) => [U.daysBetween(ws[0].date, x.date), x.v]) }], from: U.short(ws[0].date), to: U.short(ws[ws.length - 1].date), label: "Waist over time", minPad: 0.5 });
    h += '<button type="button" class="btn" data-act="tapeMore">Other measurements</button></div></section>';
    return h;
  }
  App.on("tapeMore", () => {
    const s = st(), d = U.today();
    const dates = Object.keys(s.measures).filter((k) => TAPE.some((t) => s.measures[k][t[0]] > 0)).sort().reverse().slice(0, 8);
    App.sheet('<h2 class="h2">Tape measure, today</h2><p class="small">All in centimetres. Measure the same spot each time: chest at the nipple line, upper arm and thigh at the thickest point, hips at the widest.</p><div class="grid2">' +
      TAPE.map((t) => '<div class="field"><label for="tm-' + t[0] + '">' + t[1] + "</label>" + tapeBox(d, t[0], "tm-" + t[0]) + "</div>").join("") + "</div>" +
      (dates.length ? '<table class="t"><thead><tr><th>Date</th>' + TAPE.map((t) => '<th class="r">' + t[1].split(" ").pop() + "</th>").join("") + "</tr></thead><tbody>" +
        dates.map((k) => "<tr><td>" + U.short(k) + "</td>" + TAPE.map((t) => '<td class="r num">' + (s.measures[k][t[0]] ? U.num(s.measures[k][t[0]], 1) : "") + "</td>").join("") + "</tr>").join("") + "</tbody></table>" : "") +
      '<button type="button" class="btn solid" data-act="closeSheetRender">Done</button>');
  });
  App.on("closeSheetRender", () => { App.closeSheet(); App.render(); });

  /* ---------- progress photos ---------- */
  const POSES = [["front", "Front"], ["side", "Side"], ["back", "Back"]];
  const livePhotos = () => Object.values(st().photos).filter((p) => p && !p.del && p.path);
  function photoDates() { return Array.from(new Set(livePhotos().map((p) => p.date))).sort(); }
  function photoFor(date, pose) { return livePhotos().filter((p) => p.date === date && p.pose === pose).sort((a, b) => (b.u || 0) - (a.u || 0))[0] || null; }
  function photoRow(date, canAdd) {
    return '<div class="photos">' + POSES.map((po) => {
      const p = photoFor(date, po[0]);
      if (p) return '<figure><button type="button" data-act="photoOpen" data-id="' + p.id + '" style="border:0;padding:0;background:none;display:block;width:100%;height:100%" aria-label="' + po[1] + " photo, " + U.short(date) + '"><img data-file="' + esc(p.path) + '" alt=""></button><figcaption><span class="tag">' + po[1] + "</span></figcaption></figure>";
      return canAdd ? '<button type="button" class="add" data-act="photoAdd" data-pose="' + po[0] + '" data-date="' + date + '">' + App.icon("camera") + "<span>" + po[1] + "</span></button>" : '<figure><figcaption><span class="tag">' + po[1] + "</span></figcaption></figure>";
    }).join("") + "</div>";
  }
  function photosCard() {
    const d = U.today(), dates = photoDates(), prev = dates.filter((k) => k !== d);
    let h = '<section class="placard"><div class="strip"><h2 class="h2">Progress photos</h2><span class="sub">Every second Sunday: front, side and back, same spot, same light</span></div><div class="pad">' +
      '<span class="lab">Today, ' + esc(U.short(d)) + "</span>" + photoRow(d, true);
    if (prev.length) h += '<span class="lab">Last time, ' + esc(U.short(prev[prev.length - 1])) + "</span>" + photoRow(prev[prev.length - 1], false);
    h += '<div class="wrap">' + (dates.length >= 2 ? '<button type="button" class="btn" data-act="photoCompare">Compare two dates</button>' : "") + (dates.length ? '<button type="button" class="btn" data-act="photoAll">All photos</button>' : "") + "</div>" +
      '<span class="tiny">Photos stay on this phone and in your OneDrive. Nowhere else.</span></div></section>';
    return h;
  }
  let photoFor2 = null;
  App.on("photoAdd", (el) => { photoFor2 = { pose: el.dataset.pose, date: el.dataset.date }; const p = document.getElementById("pick-photo"); p.value = ""; p.click(); });
  function shrink(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? res(b) : rej(new Error("The photo couldn't be saved."))), "image/jpeg", 0.86);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("The phone couldn't read that photo.")); };
      img.src = url;
    });
  }
  document.addEventListener("change", async (e) => {
    if (e.target.id !== "pick-photo" || !photoFor2) return;
    const f = e.target.files && e.target.files[0], want = photoFor2;
    photoFor2 = null;
    if (!f) return;
    try {
      const blob = await shrink(f), id = U.uid(), path = "photos/" + want.date + "-" + want.pose + "-" + id.slice(-5) + ".jpg";
      await S.putFile(path, blob);
      S.change((x) => { x.photos[id] = { id, date: want.date, pose: want.pose, path, size: blob.size, u: S.now() }; }, { quiet: true });
      if (App.sheetOpen()) App.closeSheet();
      App.render(); App.toast("Photo saved.");
    } catch (err) { App.toast(err.message || "The photo couldn't be saved."); }
  });
  App.on("photoOpen", (el) => {
    const p = st().photos[el.dataset.id]; if (!p) return;
    App.sheet('<div class="between"><h2 class="h2">' + esc((POSES.find((x) => x[0] === p.pose) || [0, ""])[1]) + ", " + esc(U.shortY(p.date)) + '</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>' +
      '<img data-file="' + esc(p.path) + '" alt="" style="width:100%;border:2px solid #16181B;border-radius:10px;display:block">' +
      '<button type="button" class="btn quiet" data-act="photoDelete" data-id="' + p.id + '">Delete this photo</button>');
  });
  App.on("photoDelete", (el) => {
    const p = st().photos[el.dataset.id]; if (!p) return;
    S.dropUrl(p.path); S.delFile(p.path);
    S.change((x) => { x.photos[p.id] = { id: p.id, del: true, u: S.now() }; }, { quiet: true });
    App.closeSheet(); App.render(); App.toast("Photo deleted from this phone. Remove it from OneDrive too if you want it gone everywhere.");
  });
  App.on("photoAll", () => {
    const dates = photoDates().reverse();
    App.sheet('<div class="between"><h2 class="h2">All photos</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>' + dates.map((k) => '<span class="lab">' + esc(U.shortY(k)) + "</span>" + photoRow(k, false)).join(""));
  });
  function compareHtml(a, b, pose) {
    const dates = photoDates(), opt = (sel) => dates.map((k) => '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + U.shortY(k) + "</option>").join("");
    const pic = (k) => { const p = photoFor(k, pose); return '<figure style="margin:0;aspect-ratio:3/4;background:#C9CED3;border:2px solid #16181B;border-radius:8px;overflow:hidden">' + (p ? '<img data-file="' + esc(p.path) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block">' : "") + "</figure>"; };
    return '<div class="between"><h2 class="h2">Compare</h2><button type="button" class="btn" data-act="closeSheet">Close</button></div>' +
      '<div class="opts">' + POSES.map((po) => '<button type="button" class="opt' + (po[0] === pose ? " on" : "") + '" data-act="cmpPose" data-pose="' + po[0] + '">' + po[1] + "</button>").join("") + "</div>" +
      '<div class="grid2"><div class="field"><label for="cmp-a">Before</label><select id="cmp-a" data-chg="cmp">' + opt(a) + '</select></div><div class="field"><label for="cmp-b">After</label><select id="cmp-b" data-chg="cmp">' + opt(b) + "</select></div></div>" +
      '<div class="grid2">' + pic(a) + pic(b) + "</div>";
  }
  let cmp = null;
  App.on("photoCompare", () => { const d = photoDates(); cmp = { a: d[0], b: d[d.length - 1], pose: "front" }; App.sheet(compareHtml(cmp.a, cmp.b, cmp.pose)); });
  App.on("cmpPose", (el) => { if (!cmp) return; cmp.pose = el.dataset.pose; App.sheet(compareHtml(cmp.a, cmp.b, cmp.pose)); });
  App.onChange("cmp", () => { if (!cmp) return; cmp.a = document.getElementById("cmp-a").value; cmp.b = document.getElementById("cmp-b").value; App.sheet(compareHtml(cmp.a, cmp.b, cmp.pose)); });

  /* ---------- DEXA ---------- */
  const scans = () => Object.values(st().dexa).filter((x) => x && !x.del).sort((a, b) => (a.date < b.date ? -1 : 1));
  function dexaCard() {
    const list = scans(), pl = P().dexa;
    let h = '<section class="placard"><div class="strip"><h2 class="h2">DEXA scans</h2></div><div class="pad">';
    if (!list.length) {
      h += '<span>No scan entered yet. When you have one, add its numbers here and they get charted.</span>' +
        '<span class="small">The plan has three, each on a Thursday morning: by ' + pl.planned.map((k) => U.short(k)).join(", then ").replace(/, then ([^,]*)$/, " and $1") + ". " + esc(pl.how) + "</span>";
    } else {
      const first = list[0], last = list[list.length - 1];
      h += '<table class="t"><thead><tr><th>Date</th><th class="r">Weight</th><th class="r">Fat %</th><th class="r">Fat kg</th><th class="r">Lean kg</th></tr></thead><tbody>' +
        list.map((x) => '<tr><td><button type="button" class="btn quiet" style="min-height:0;padding:0" data-act="dexaEdit" data-id="' + x.id + '">' + U.shortY(x.date) + '</button></td><td class="r num">' + U.num(x.weight, 1) + '</td><td class="r num">' + U.num(x.fatPct, 1) + '</td><td class="r num">' + U.num(x.fatKg, 1) + '</td><td class="r num">' + U.num(x.leanKg, 1) + "</td></tr>").join("") + "</tbody></table>";
      if (list.length > 1 && first.fatKg != null && last.fatKg != null) {
        const df = last.fatKg - first.fatKg, dl = (last.leanKg || 0) - (first.leanKg || 0);
        h += '<span class="small">Since ' + U.short(first.date) + ": fat " + (df > 0 ? "+" : "") + U.num(df, 1) + " kg" + (first.leanKg != null && last.leanKg != null ? ", lean " + (dl > 0 ? "+" : "") + U.num(dl, 1) + " kg" : "") + ". Creatine and extra carbs can lift the lean reading without new muscle, so let Claude read the comparison.</span>";
      } else h += '<span class="small">Send Claude this result and it sets your target weight.</span>';
    }
    h += '<button type="button" class="btn" data-act="dexaAdd">Add a scan</button></div></section>';
    return h;
  }
  function dexaForm(x) {
    x = x || { date: U.today() };
    const f = (name, label, v, mode) => '<div class="field"><label for="dx-' + name + '">' + label + '</label><input id="dx-' + name + '" name="' + name + '" inputmode="' + (mode || "decimal") + '" autocomplete="off" value="' + (v == null ? "" : esc(v)) + '"></div>';
    App.sheet('<h2 class="h2">' + (x.id ? "Change a scan" : "Add a scan") + '</h2><p class="small">Copy the numbers from the report\'s summary page.</p>' +
      '<div class="field"><label for="dx-date">Scan date</label><input id="dx-date" name="date" type="date" max="' + U.today() + '" value="' + esc(x.date) + '"></div><div class="grid2">' +
      f("weight", "Total mass, kg", x.weight) + f("fatPct", "Body fat, %", x.fatPct) + f("fatKg", "Fat mass, kg", x.fatKg) + f("leanKg", "Lean mass, kg", x.leanKg) + "</div>" +
      '<div class="field"><label for="dx-note">Note</label><input id="dx-note" name="note" value="' + esc(x.note || "") + '" placeholder="Clinic, anything unusual that morning"></div>' +
      '<button type="button" class="btn big go" data-act="dexaSave" data-id="' + (x.id || "") + '">Save scan</button>' +
      (x.id ? '<button type="button" class="btn quiet" data-act="dexaDelete" data-id="' + x.id + '">Delete this scan</button>' : "") + '<button type="button" class="btn" data-act="closeSheet">Cancel</button>');
  }
  App.on("dexaAdd", () => dexaForm(null));
  App.on("dexaEdit", (el) => dexaForm(st().dexa[el.dataset.id]));
  App.on("dexaSave", (el) => {
    const f = App.fields(el.closest(".sheet"));
    if (!f.date || f.date > U.today()) return App.toast("Pick the scan date.");
    const n = (v) => App.numOf(v);
    const rec = { id: el.dataset.id || U.uid(), date: f.date, weight: n(f.weight), fatPct: n(f.fatPct), fatKg: n(f.fatKg), leanKg: n(f.leanKg), note: String(f.note || "").trim().slice(0, 200), u: S.now() };
    if (rec.fatPct == null && rec.fatKg == null && rec.leanKg == null) return App.toast("Enter at least the fat or lean numbers.");
    if ((rec.fatPct != null && (rec.fatPct < 2 || rec.fatPct > 70)) || (rec.weight != null && (rec.weight < 30 || rec.weight > 250))) return App.toast("One of those numbers doesn't look right.");
    S.change((x) => { x.dexa[rec.id] = rec; }, { quiet: true });
    App.closeSheet(); App.render(); App.toast("Scan saved.");
  });
  App.on("dexaDelete", (el) => { S.change((x) => { x.dexa[el.dataset.id] = { id: el.dataset.id, del: true, u: S.now() }; }, { quiet: true }); App.closeSheet(); App.render(); });

  /* ---------- check-in ---------- */
  function checkInText(date) {
    const c = E.checkInSummary(st(), date), L = [];
    L.push("Recomp check-in, " + U.nice(date));
    if (c.weeks.length) c.weeks.forEach((w) => L.push("Week of " + U.short(w.mon) + ": average " + U.num(w.avg, 2) + " kg from " + w.n + " weigh-ins" + (w.change == null ? "" : " (" + (w.change > 0 ? "+" : "") + U.num(w.change, 2) + " kg)")));
    else L.push("No weekly averages yet.");
    L.push(c.waist.length ? "Waist: " + c.waist.map((x) => U.num(x.v, 1) + " cm on " + U.short(x.date)).join(", then ") : "Waist: not measured yet.");
    L.push(c.stalled.length ? "Stalled lifts: " + c.stalled.map((x) => x.name + " (" + U.num(x.to.w) + " kg for " + x.to.r + ")").join("; ") : "Stalled lifts: none.");
    return L.join("\n");
  }
  App.on("checkIn", () => {
    const d = U.today(), signed = window.RCAuth && window.RCAuth.signedIn();
    App.sheet('<h2 class="h2">Check-in</h2><div class="placard"><div class="pad" style="white-space:pre-line;font-size:14.5px">' + esc(checkInText(d)) + "</div></div>" +
      '<span class="lab">Photos for today</span>' + photoRow(d, true) +
      '<p class="small">' + (signed ? esc(P().checkIn || "Tell Claude it's check-in day.") + " Claude reads this log from your OneDrive." : "You aren't signed in, so Claude can't read the log. Copy this summary and paste it into the chat.") + "</p>" +
      '<button type="button" class="btn big go" data-act="checkCopy">Copy the summary</button><button type="button" class="btn" data-act="closeSheetRender">Close</button>');
  });
  App.on("checkCopy", async () => {
    const text = checkInText(U.today());
    try { await navigator.clipboard.writeText(text); App.toast("Copied. Paste it into the chat with Claude."); }
    catch (e) { App.toast("Copying isn't allowed here. Read it out to Claude instead.", 4000); }
  });

  /* ---------- today's jobs (shown on the Train tab) ---------- */
  function jobs(d) {
    const s = st(), w = E.weightOn(s, d), sc = tickScore(d), sunday = U.dow(d) === 0, m = s.measures[d] || {};
    let h = '<section class="placard"><div class="strip"><h2 class="h2">Today\'s jobs</h2></div>' +
      '<div class="item"><label for="w-home">Morning weight</label><span class="rowx" style="width:132px">' + weightBox(d, "w-home") + (w ? '<span class="box on" style="flex:none">' + App.icon("check") + "</span>" : "") + "</span></div>" +
      '<button type="button" class="item" data-act="tickSheet"><span>Daily tick</span><span class="v">' + sc.done + " of " + sc.of + "</span></button>";
    if (sunday) h += '<div class="item"><label for="wa-home">Waist, cm</label><span class="rowx" style="width:132px">' + tapeBox(d, "waist", "wa-home") + (m.waist ? '<span class="box on" style="flex:none">' + App.icon("check") + "</span>" : "") + "</span></div>";
    if (E.isCheckIn(d)) h += '<button type="button" class="item" data-act="checkIn"><span>Check-in day: photos and summary</span><span class="v">Open</span></button>';
    return h + "</section>";
  }
  App.on("tickSheet", () => { App.sheet('<h2 class="h2">Daily tick</h2>' + tickControls(U.today()) + '<button type="button" class="btn big solid" data-act="closeSheetRender">Done</button>'); });

  App.view("body", () => '<div class="head"><div><span class="kicker">' + esc(U.nice(U.today())) + '</span><h1 class="title">Body</h1></div>' +
    (E.isCheckIn(U.today()) ? '<button type="button" class="chip" data-act="checkIn">Check-in day</button>' : '<button type="button" class="chip" data-act="checkIn">Check-in</button>') + "</div>" +
    weightCard() + tickCard() + tapeCard() + photosCard() + dexaCard());

  window.RCBody = { jobs, tickScore, checkInText };
})();

/* Small helpers shared by every screen: dates in the phone's own time zone, number formats, safe HTML. */
(function () {
  "use strict";
  const pad = (n) => String(n).padStart(2, "0");
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parse = (s) => { const p = String(s).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  let fake = null; // tests can pin "today"
  const now = () => (fake ? new Date(fake.getTime()) : new Date());
  const today = () => ymd(now());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const dow = (s) => parse(s).getDay();
  const monday = (s) => addDays(s, -((dow(s) + 6) % 7));
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const dayName = (s) => DAYS[dow(s)];
  const nice = (s) => { const d = parse(s); return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()]; };
  const short = (s) => { const d = parse(s); return d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3); };
  const shortY = (s) => short(s) + " " + String(parse(s).getFullYear());
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /* 22.5 -> "22.5", 20 -> "20", 70.44 -> "70.4" */
  const num = (n, dp) => { if (n == null || isNaN(n)) return ""; const f = Math.pow(10, dp == null ? 2 : dp); return String(Math.round(Number(n) * f) / f); };
  const kg = (n) => num(n, 2) + " kg";
  const mmss = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + pad(sec % 60); };
  const mins = (ms) => Math.max(1, Math.round(ms / 60000));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const list = (arr) => arr.length < 2 ? arr.join("") : arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1];
  const U = { pad, DAYS, MONTHS, ymd, parse, now, today, addDays, dow, monday, daysBetween, dayName, nice, short, shortY, esc, num, kg, mmss, mins, uid, clamp, list,
    setNow: (d) => { fake = d ? new Date(d) : null; } };
  (typeof window !== "undefined" ? window : globalThis).RCU = U;
})();

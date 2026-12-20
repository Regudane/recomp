/*
  Recomp relay.

  It does one job: hold a ready-made push message and pass it to the phone maker's push service at the time
  asked. That is how a rest-over alert reaches a locked iPhone: a web app can't set a notification for later
  by itself, so something has to send it at the right moment.

  What it can't do: read the message (the phone encrypts it for itself before it gets here) or sign anything
  (the phone signs the request; this only checks the signature against the app's public key). It keeps no
  secrets. It only ever forwards to the push services of phone and browser makers.
*/
const PUSH_HOSTS = ["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"];
const MAX_AHEAD = 2 * 3600 * 1000;

const bytes = (s) => { const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/")); const out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
const list = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);
const reply = (obj, status, headers) => new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ "content-type": "application/json" }, headers || {}) });

function cors(req, env) {
  const origin = req.headers.get("Origin") || "", h = { Vary: "Origin" };
  if (list(env.ALLOW_ORIGINS).includes(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "content-type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}
function pushHost(url, env) {
  let u;
  try { u = new URL(url); } catch (e) { return false; }
  if (list(env.TEST_PUSH_HOSTS).includes(u.host)) return true; // set only in local tests
  if (u.protocol !== "https:") return false;
  return PUSH_HOSTS.includes(u.hostname) || u.hostname.endsWith(".push.apple.com") || u.hostname.endsWith(".notify.windows.com");
}
/* The token must be signed with one of the app's keys, be in date, and be meant for `aud`. Returns null when it is good. */
async function check(token, key, aud, env) {
  if (!list(env.VAPID_PUBLIC_KEYS).includes(key)) return "unknown key";
  const p = String(token || "").split(".");
  if (p.length !== 3) return "bad token";
  let claims;
  try { claims = JSON.parse(new TextDecoder().decode(bytes(p[1]))); } catch (e) { return "bad token"; }
  const now = Date.now() / 1000;
  if (!(claims.exp > now) || claims.exp > now + 24 * 3600 + 60) return "token out of date";
  if (claims.aud !== aud) return "token is for somewhere else";
  try {
    const pub = await crypto.subtle.importKey("raw", bytes(key), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, bytes(p[2]), new TextEncoder().encode(p[0] + "." + p[1]));
    return good ? null : "bad signature";
  } catch (e) { return "bad signature"; }
}
const goodId = (id) => typeof id === "string" && /^[\w-]{8,64}$/.test(id);

export default {
  async fetch(req, env) {
    const url = new URL(req.url), h = cors(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (url.pathname === "/" || url.pathname === "/health") return reply({ ok: true, name: "recomp-relay", v: 1 }, 200, h);
    if (req.method !== "POST") return reply({ error: "POST only" }, 405, h);
    let b;
    try { b = await req.json(); } catch (e) { return reply({ error: "That isn't JSON." }, 400, h); }
    if (!b || !goodId(b.id)) return reply({ error: "Bad id." }, 400, h);
    const timer = env.TIMER.get(env.TIMER.idFromName(b.id));

    if (url.pathname === "/schedule") {
      const m = /^vapid t=([\w-]+\.[\w-]+\.[\w-]+), k=([\w-]+)$/.exec(String(b.authorization || ""));
      if (!m) return reply({ error: "Bad authorisation." }, 400, h);
      if (!pushHost(b.endpoint, env)) return reply({ error: "That isn't a push service." }, 403, h);
      const bad = await check(m[1], m[2], new URL(b.endpoint).origin, env);
      if (bad) return reply({ error: "Not allowed: " + bad + "." }, 401, h);
      const now = Date.now(), sent = Number(b.now);
      let at = Number(b.at);
      // If the phone's clock and this one disagree, go by how long the phone asked for instead of the clock time.
      if (Number.isFinite(sent) && Number.isFinite(at) && (now - sent < -1500 || now - sent > 5000)) at = now + (at - sent);
      if (!Number.isFinite(at) || at < now - 5000 || at > now + MAX_AHEAD) return reply({ error: "The time is out of range." }, 400, h);
      if (typeof b.body !== "string" || b.body.length > 6000 || !/^[\w-]*$/.test(b.body)) return reply({ error: "Bad message." }, 400, h);
      const job = { seq: Number(b.seq) || 0, at, endpoint: b.endpoint, authorization: b.authorization, ttl: Math.min(3600, Math.max(0, Number(b.ttl) || 60)),
        urgency: ["very-low", "low", "normal", "high"].includes(b.urgency) ? b.urgency : "normal", topic: /^[\w-]{1,32}$/.test(b.topic || "") ? b.topic : "", body: b.body };
      const r = await timer.fetch("https://timer/schedule", { method: "POST", body: JSON.stringify(job) });
      return new Response(r.body, { status: r.status, headers: Object.assign({ "content-type": "application/json" }, h) });
    }
    if (url.pathname === "/cancel" || url.pathname === "/last") {
      const bad = await check(b.token, b.k, url.origin, env);
      if (bad) return reply({ error: "Not allowed: " + bad + "." }, 401, h);
      const r = await timer.fetch("https://timer" + url.pathname, { method: "POST", body: JSON.stringify({ seq: Number(b.seq) || 0 }) });
      return new Response(r.body, { status: r.status, headers: Object.assign({ "content-type": "application/json" }, h) });
    }
    return reply({ error: "Not found." }, 404, h);
  },
};

/* One of these per phone. It holds at most one waiting message and an alarm for when to send it. */
export class Timer {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(req) {
    const path = new URL(req.url).pathname, store = this.ctx.storage, b = await req.json();
    if (path === "/last") return reply({ ok: true, last: (await store.get("last")) || null, waiting: !!(await store.get("job")) });
    // Requests can arrive out of order (a skip sent just after a start). The newest one wins.
    const seen = (await store.get("seq")) || 0;
    if (b.seq && b.seq < seen) return reply({ ok: true, ignored: true });
    if (b.seq) await store.put("seq", b.seq);
    if (path === "/cancel") {
      await store.delete("job");
      await store.deleteAlarm();
      return reply({ ok: true, cancelled: true });
    }
    await store.put("job", b);
    await store.setAlarm(Math.max(Date.now() + 20, b.at));
    return reply({ ok: true, at: b.at });
  }
  async alarm() {
    const store = this.ctx.storage, job = await store.get("job");
    if (!job) return;
    await store.delete("job");
    const headers = { Authorization: job.authorization, TTL: String(job.ttl), Urgency: job.urgency, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream" };
    if (job.topic) headers.Topic = job.topic;
    let status = 0, text = "";
    try {
      const r = await fetch(job.endpoint, { method: "POST", headers, body: bytes(job.body) });
      status = r.status;
      if (status >= 400) text = (await r.text()).slice(0, 300);
    } catch (e) { text = String((e && e.message) || e).slice(0, 300); }
    // A rest alert that arrives late is worse than none, so there is no retry.
    await store.put("last", { due: job.at, sent: Date.now(), status, text });
  }
}

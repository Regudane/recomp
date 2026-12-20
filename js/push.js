/*
  Lock-screen rest alerts.

  An iPhone only lets a web app reach the lock screen (and the Apple Watch) through a push notification, and a
  push has to be handed to Apple at the moment it is due. A phone can't set one for later by itself. So when a
  rest starts, this file prepares the whole notification on the phone: encrypted so that only this phone can read
  it (RFC 8291) and signed with the app's own key (RFC 8292). It then gives the sealed message to a small relay,
  which does one thing: pass it to Apple at the time asked. The relay can't read the message and keeps no secrets.

  The app's key and the relay's address are not in this code. They live in the signed-in person's OneDrive, in
  Apps/Recomp/data/push.json, and are fetched after sign-in.
*/
(function () {
  "use strict";
  const KEY = "rc.push";
  const enc = new TextEncoder();
  const HOME = () => (window.RCAuth && window.RCAuth.home ? window.RCAuth.home() : location.origin + location.pathname);
  const b64u = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64u = (str) => { const s = atob(String(str).replace(/-/g, "+").replace(/_/g, "/")); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
  const cat = (...parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  const ready = (c) => !!(c && c.pub && c.jwk && c.relay);
  const listeners = [];
  const tell = () => listeners.forEach((f) => { try { f(); } catch (e) {} });
  function note(ok, msg) { const c = read(); c.last = { at: Date.now(), ok: !!ok, msg: msg || "" }; write(c); tell(); }

  async function hkdf(salt, ikm, info, len) {
    const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
  }
  /* Seals a message so that only this phone's push subscription can open it (aes128gcm, one record). */
  async function encrypt(sub, bytes) {
    const ua = unb64u(sub.p256dh), auth = unb64u(sub.auth);
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const as = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, pair.privateKey, 256));
    const ikm = await hkdf(auth, secret, cat(enc.encode("WebPush: info\0"), ua, as), 32);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
    const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(bytes, new Uint8Array([2]))));
    return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, sealed);
  }
  /* A short-lived token signed with the app's key. aud says who it is for. */
  async function token(cfg, aud, seconds) {
    const key = await crypto.subtle.importKey("jwk", cfg.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + seconds, sub: HOME() })));
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claims));
    return head + "." + claims + "." + b64u(sig);
  }

  function supported() { return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
  /* unsupported | noconfig | norelay | denied | off | on */
  function status() {
    const c = read();
    if (!supported()) return { state: "unsupported" };
    if (!c.pub || !c.jwk) return { state: "noconfig" };
    if (!c.relay) return { state: "norelay" };
    if (Notification.permission === "denied") return { state: "denied" };
    return { state: c.on && c.sub ? "on" : "off", last: c.last || null };
  }

  /* The key and the relay's address, from OneDrive. Asked for at most every few hours. */
  async function pullConfig(force) {
    const c = read();
    if (!window.RCAuth || !window.RCAuth.signedIn() || !window.RCGraph) return false;
    if (!force && c.fetched && Date.now() - c.fetched < 6 * 3600000 && ready(c)) return false;
    let r = null;
    try { r = await window.RCGraph.readJson(((window.RCSync && window.RCSync.root()) || "Apps/Recomp") + "/data/push.json"); } catch (e) { return false; }
    const d = r && r.data;
    const now = read();
    now.fetched = Date.now();
    if (d && d.publicKey && d.privateJwk) {
      if (now.pub && now.pub !== d.publicKey) { now.sub = null; now.on = false; } // a new key: the phone has to subscribe again
      now.pub = d.publicKey; now.jwk = d.privateJwk; now.relay = String(d.relay || "").replace(/\/+$/, "");
    }
    const changed = JSON.stringify([c.pub, c.relay]) !== JSON.stringify([now.pub, now.relay]);
    write(now);
    if (changed) tell();
    return changed;
  }

  /* Call straight from a tap: the phone only shows its permission question in answer to one. */
  async function enable() {
    const c = read();
    if (!supported()) throw new Error("This only works from the Home Screen app.");
    if (!ready(c)) throw new Error("The alert isn't set up yet.");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error(perm === "denied" ? "Notifications are turned off for Recomp in the iPhone's Settings." : "The phone didn't give permission.");
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub) { const k = sub.options && sub.options.applicationServerKey; if (!k || b64u(k) !== c.pub) { try { await sub.unsubscribe(); } catch (e) {} sub = null; } }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(c.pub) });
    const j = sub.toJSON();
    const now = read();
    now.sub = { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth };
    now.id = now.id || b64u(crypto.getRandomValues(new Uint8Array(16)));
    now.on = true;
    write(now); tell();
    return true;
  }
  async function disable() {
    try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
    const c = read(); c.on = false; c.sub = null; write(c); tell();
  }

  /* On start-up: make sure the phone still holds the subscription this app thinks it has. */
  async function verify() {
    const c = read();
    if (!c.on || !supported()) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = Notification.permission === "granted" ? await reg.pushManager.getSubscription() : null;
      const now = read();
      if (!sub) { now.on = false; now.sub = null; write(now); tell(); return; }
      const j = sub.toJSON();
      if (!now.sub || now.sub.endpoint !== j.endpoint) { now.sub = { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }; write(now); }
    } catch (e) {}
  }

  let seq = 0;
  const nextSeq = () => (seq = Math.max(seq + 1, Date.now()));
  async function post(path, body) {
    const c = read();
    let r;
    try { r = await fetch(c.relay + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }); }
    catch (e) { throw new Error("No signal, so there was no lock-screen alert for that rest."); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error("The relay turned the alert down: " + ((j && j.error) || "it answered " + r.status + "."));
    return j || {};
  }
  /* Ask for a notification at a time. A newer request replaces an older one. o = { at (ms), title, body } */
  async function schedule(o) {
    const c = read();
    if (!c.on || !c.sub || !ready(c)) return false;
    const mine = nextSeq();
    try {
      const msg = { web_push: 8030, notification: { title: o.title || "Recomp", body: o.body || "", navigate: HOME(), tag: "rest", lang: "en-AU", dir: "ltr", silent: false } };
      const sealed = await encrypt(c.sub, enc.encode(JSON.stringify(msg)));
      const auth = "vapid t=" + (await token(c, new URL(c.sub.endpoint).origin, 12 * 3600)) + ", k=" + c.pub;
      if (mine !== seq) return false; // overtaken while it was being sealed
      await post("/schedule", { id: c.id, seq: mine, at: Math.round(o.at), now: Date.now(), endpoint: c.sub.endpoint, authorization: auth, ttl: 90, urgency: "high", topic: "rest", body: b64u(sealed) });
      const d = read(); d.armed = Math.round(o.at); d.last = { at: Date.now(), ok: true, msg: "" }; write(d);
      return true;
    } catch (e) {
      note(false, (e && e.message) || "The alert couldn't be set.");
      return false;
    }
  }
  /* Call off whatever is waiting. */
  async function cancel() {
    const c = read();
    if (!c.on || !c.sub || !ready(c)) return false;
    if (!c.armed || c.armed < Date.now() - 3000) return false; // nothing is waiting
    const mine = nextSeq();
    c.armed = 0; write(c);
    try {
      await post("/cancel", { id: c.id, seq: mine, k: c.pub, token: await token(c, new URL(c.relay).origin, 300) });
      return true;
    } catch (e) { return false; }
  }
  /* What the push service said to the last alert (for the test button). */
  async function lastResult() {
    const c = read();
    if (!ready(c) || !c.id) return null;
    try { return (await post("/last", { id: c.id, k: c.pub, token: await token(c, new URL(c.relay).origin, 300) })).last || null; } catch (e) { return null; }
  }

  window.RCPush = { supported, status, pullConfig, enable, disable, verify, schedule, cancel, lastResult, onChange: (f) => listeners.push(f), _test: { encrypt, token, b64u, unb64u } };
})();

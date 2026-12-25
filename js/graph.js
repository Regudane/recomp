/*
  OneDrive through Microsoft Graph (taken from the Loose Ends phone app, with file uploads added for photos
  and clips). Only paths in the signed-in person's own OneDrive ("me/drive"). File contents are read from
  Graph's short-lived download link, which needs no sign-in header and so works from a web page.
*/
(function () {
  "use strict";
  const G = "https://graph.microsoft.com/v1.0";
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const enc = (path) => String(path).split("/").filter(Boolean).map(encodeURIComponent).join("/");

  async function call(method, url, opts) {
    opts = opts || {};
    for (let attempt = 0; ; attempt++) {
      const token = await window.RCAuth.token();
      let r;
      try {
        r = await fetch(/^https:/.test(url) ? url : G + url, {
          method, cache: "no-store", body: opts.body,
          headers: Object.assign({ Authorization: "Bearer " + token }, opts.headers || {}),
        });
      } catch (e) { throw { code: "offline", message: "No connection to OneDrive." }; }
      if (r.status === 401 && attempt === 0) { window.RCAuth.expire(); continue; }
      if ((r.status === 429 || r.status === 503 || r.status === 504) && attempt < 2) {
        await wait(Math.min((Number(r.headers.get("Retry-After")) || 1.5) * 1000, 8000));
        continue;
      }
      return r;
    }
  }
  async function problem(r) {
    let j = {};
    try { j = await r.json(); } catch (e) {}
    const e = (j && j.error) || {};
    const code = r.status === 404 ? "missing" : r.status === 412 ? "changed" : r.status === 409 ? "exists" : r.status === 403 ? "denied" : (e.code || "http_" + r.status);
    return { code, status: r.status, message: e.message || "OneDrive said " + r.status + "." };
  }
  /* One file or folder's details (with a fresh download link), or null if it isn't there. */
  async function item(path) {
    const r = await call("GET", "/me/drive/root:/" + enc(path));
    if (r.status === 404) return null;
    if (!r.ok) throw await problem(r);
    return r.json();
  }
  async function fetchLink(it) {
    const link = it && it["@microsoft.graph.downloadUrl"];
    if (!link) throw { code: "missing", message: "OneDrive gave no way to read that file." };
    let r;
    try { r = await fetch(link, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }); }
    catch (e) { throw { code: "offline", message: "No connection to OneDrive." }; }
    if (!r.ok) throw await problem(r);
    return r;
  }
  const parse = (t) => JSON.parse(String(t).replace(/^﻿/, ""));
  /* A JSON file: { data, eTag, text }, or null if it isn't there. Throws { code: "corrupt", text, eTag } if it won't read as JSON. */
  async function readJson(path) {
    const it = await item(path);
    if (!it) return null;
    const t = await (await fetchLink(it)).text();
    try { return { data: parse(t), eTag: it.eTag, text: t }; } catch (e) { throw { code: "corrupt", text: t, eTag: it.eTag, message: path.split("/").pop() + " won't read as JSON." }; }
  }
  /* Writes a JSON file. opts.ifMatch: only if it hasn't changed since (its eTag). opts.create: only if it isn't there yet. */
  const putJson = (path, obj, opts) => putText(path, JSON.stringify(obj, null, 1) + "\n", opts);
  async function putText(path, text, opts) {
    opts = opts || {};
    const headers = { "Content-Type": "application/json" };
    if (opts.ifMatch) headers["If-Match"] = opts.ifMatch;
    const q = opts.create ? "?@microsoft.graph.conflictBehavior=fail" : "";
    const r = await call("PUT", "/me/drive/root:/" + enc(path) + ":/content" + q, { headers, body: text });
    if (!r.ok) throw await problem(r);
    return r.json();
  }
  /* A photo or clip, read back as a Blob (null if it isn't there). */
  async function getBlob(path) {
    const it = await item(path);
    if (!it) return null;
    return (await fetchLink(it)).blob();
  }
  /* Saves a photo or clip. Small files go up in one request; anything over 4 MB goes up in pieces. */
  const PIECE = 327680 * 10;
  async function putBlob(path, blob) {
    if (blob.size <= 4 * 1024 * 1024) {
      const r = await call("PUT", "/me/drive/root:/" + enc(path) + ":/content", { headers: { "Content-Type": blob.type || "application/octet-stream" }, body: blob });
      if (!r.ok) throw await problem(r);
      return r.json();
    }
    const s = await call("POST", "/me/drive/root:/" + enc(path) + ":/createUploadSession", {
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }),
    });
    if (!s.ok) throw await problem(s);
    const url = (await s.json()).uploadUrl;
    let last = null;
    for (let from = 0; from < blob.size; from += PIECE) {
      const to = Math.min(from + PIECE, blob.size);
      let r;
      try { r = await fetch(url, { method: "PUT", headers: { "Content-Range": "bytes " + from + "-" + (to - 1) + "/" + blob.size }, body: blob.slice(from, to) }); }
      catch (e) { throw { code: "offline", message: "The upload was cut off." }; }
      if (!r.ok) throw await problem(r);
      last = r;
    }
    return last ? last.json().catch(() => ({})) : {};
  }
  async function remove(path) {
    const r = await call("DELETE", "/me/drive/root:/" + enc(path));
    if (!r.ok && r.status !== 404) throw await problem(r);
  }
  window.RCGraph = { item, readJson, putJson, putText, getBlob, putBlob, remove, parse };
})();

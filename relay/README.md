# Recomp relay

A small Cloudflare Worker that makes lock-screen rest alerts possible for the Recomp web app.

An iPhone only lets a web app reach the lock screen through a push notification, and a push has to be handed to
Apple at the moment it is due. So when a rest starts, the phone builds the whole notification itself (encrypted
for that phone, signed with the app's key) and gives it to this relay with a time. The relay passes it on at
that time. It can't read the message, keeps no secrets, and only forwards to phone and browser makers' push
services.

- `POST /schedule` `{ id, seq, at, endpoint, authorization, ttl, urgency, topic, body }`: hold one message for a phone and send it at `at`. A newer request replaces an older one.
- `POST /cancel` `{ id, seq, k, token }`: call off the waiting message.
- `POST /last` `{ id, k, token }`: what the push service answered last time.
- `GET /health`

Every request must carry a token signed with a key listed in `VAPID_PUBLIC_KEYS`. Only pages listed in
`ALLOW_ORIGINS` can call it from a browser.

Deploy: Cloudflare dashboard, Workers and Pages, import this repository with the root directory set to `relay`.
It runs on the free plan (one Durable Object class with alarms).

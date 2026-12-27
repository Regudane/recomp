# Recomp

A gym log and body tracker built around a training plan. It is a home-screen web app:
open its address in Safari on the iPhone, then Share, Add to Home Screen.

- **Code only.** Nothing personal lives in this repository: not the training plan, not the log. The plan
  (`data/plan.json`), the log (`data/log.json`), photos and clips stay on the phone and in the signed-in
  person's OneDrive (`Apps/Recomp`).
- **Sign-in** uses the same Microsoft registration as the Loose Ends and HSK phone apps (PKCE, no secret).
  The app's address has to be listed there as a single-page-app redirect address.
- **Works offline.** `sw.js` keeps the app's files and every exercise picture on the phone. Change `VERSION`
  in `sw.js` (and `version` in `config.js`) with every release.
- **Updates itself.** A phone downloads a new version in the background and switches to it without being
  asked. The open page reloads onto it at once if nothing is going on; during a session, or while something
  is being typed, it waits until the app is next brought to the front (`js/boot.js`).
- **The icon is a dark tile on purpose.** An iPhone set to Dark icons swaps a bright icon background for a
  dark one and leaves the glyph alone, so a yellow tile with a black dumbbell came out black on black. A web
  app can't supply a separate dark icon, so the one icon has to work in every appearance. An iPhone also
  keeps the icon it was given when the app was added to the Home Screen: to show a new one, the app has to
  be removed and added again, which is why the Home Screen icon has its own file name (`icons/app-180.png`).
- **The plan** is `Apps/Recomp/data/plan.json` in OneDrive. The app fetches it at sign-in and keeps it on the
  phone. `js/plan.js` only loads it; it holds no plan of its own. A slot in a session can carry a dated change
  (`then: { from, ex, ... }`), which is how an exercise comes back into the plan on a set day.
- **A muscle guide.** The Progress tab counts hard sets per muscle for the week (1 for an exercise's main
  muscle, a half for a helper). Tapping a muscle shows what it does, what trains it in the plan, and this
  week's exercises for it. The words come from the plan file (`muscleInfo`), the list from the plan's sessions.
  A muscle the plan's `muscles` list doesn't name is left out of the count.
- **Food days.** The plan file says what a weekday and a Friday to Sunday day hold (`food.low.meals`,
  `food.high.meals`, a row per meal), what one serve of the week's batch meal is (`food.serve`), and any dated
  run where every day eats at the higher level (`food.highRuns`, such as a holiday break). The Plan tab lists
  them with today's kind of day first, and the daily tick takes its calories and its count of shakes from the
  same place (`foodOn` in `js/engine.js`). A plan without those fields shows its one-line `food.note` instead.
- **Two copies of a session.** When the phone and OneDrive both hold a session, every set logged in either is kept
  (`mergeSession` in `js/store.js`). `gone` lists the times of sets that were undone, and `e` on a set is when it was
  corrected. A record the app can't read moves to `aside` in the log and is never deleted.
- **Comments.** "Tell Claude" on the session screen adds to the log's own `comments` list, apart from the sessions.
- **Lifts on hold.** `hold: { lifts, until, tag }` in the plan file puts a tag on lifts the plan leaves out for now.
- **Rest alerts on the lock screen.** An iPhone only lets a web app reach the lock screen through a push
  notification, and a push has to be handed to Apple at the moment it is due. So when a rest starts, the phone
  builds the notification itself (`js/push.js`: encrypted for that phone, signed with the app's key) and gives
  it to the small relay in `relay/`, which passes it on at the right time. The signing key and the relay's
  address are not in this repository: they are in `Apps/Recomp/data/push.json` in OneDrive
  (`{ publicKey, privateJwk, relay }`). The relay trusts only the public key named in `relay/wrangler.jsonc`.
  See `relay/README.md`.

Files: `index.html`, `css/app.css`, `config.js`, `js/util.js` (dates, formats), `js/plan.js` (plan loader),
`js/engine.js` (the plan's rules: phases, set counts, targets, weight verdicts), `js/store.js` (the log on the
phone), `js/auth.js`, `js/graph.js`, `js/sync.js` (Microsoft sign-in and OneDrive), `js/push.js` (lock-screen
rest alerts), `js/app.js` (tabs, sheets),
`js/ui-train.js`, `js/ui-body.js`, `js/ui-progress.js`, `js/ui-plan.js` (the four tabs), `js/boot.js`, `sw.js`,
`manifest.webmanifest`, `fonts/`, `icons/`, `media/`, `relay/` (the Cloudflare Worker for rest alerts).

Tests check the personal plan's numbers, so they live with it in OneDrive (`Apps/Recomp/dev`), not here.

## Credits

Exercise data by [RepDB](https://repdb.co) (free tier, used in-app with this credit, as its licence asks).

Typefaces, all under the SIL Open Font License 1.1 (its text and the copyright lines are in `fonts/OFL.txt`), from the @fontsource packages: Barlow, Barlow Condensed, Fira Sans, Jost,
Baloo 2, Caprasimo, Caveat Brush, Big Shoulders Display, Squada One and Anton.

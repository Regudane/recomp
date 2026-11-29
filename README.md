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
- **The plan** is `Apps/Recomp/data/plan.json` in OneDrive. The app fetches it at sign-in and keeps it on the
  phone. `js/plan.js` only loads it; it holds no plan of its own.

Files: `index.html`, `css/app.css`, `config.js`, `js/util.js` (dates, formats), `js/plan.js` (plan loader),
`js/engine.js` (the plan's rules: phases, set counts, targets, weight verdicts), `js/store.js` (the log on the
phone), `js/auth.js`, `js/graph.js`, `js/sync.js` (Microsoft sign-in and OneDrive), `js/app.js` (tabs, sheets),
`js/ui-train.js`, `js/ui-body.js`, `js/ui-progress.js`, `js/ui-plan.js` (the four tabs), `js/boot.js`, `sw.js`,
`manifest.webmanifest`, `fonts/`, `icons/`, `media/`.

Tests check the personal plan's numbers, so they live with it in OneDrive (`Apps/Recomp/dev`), not here.

## Credits

Exercise data by [RepDB](https://repdb.co) (free tier, used in-app with this credit, as its licence asks).

Typeface: Barlow and Barlow Condensed, SIL Open Font License 1.1.

/*
  The training plan the app follows. The plan itself is personal (dates, places, targets), so it is NOT part of
  the app's code: it lives in the signed-in person's OneDrive (Apps/Recomp/data/plan.json) and is kept on the
  phone once loaded. Until a plan is on the phone, the app shows a set-up screen.
*/
(function () {
  "use strict";
  const KEY = "rc.plan";
  const G = typeof window !== "undefined" ? window : globalThis;
  const valid = (p) => !!(p && typeof p === "object" && p.version && p.sessions && p.exercises && Array.isArray(p.phases) && p.phases.length && p.week && p.start && p.goal && p.food && p.scale);
  let plan = null;
  try { plan = JSON.parse(G.localStorage.getItem(KEY)); } catch (e) { plan = null; }
  G.RC_PLAN = valid(plan) ? plan : null;
  G.RCPlan = {
    valid,
    has: () => !!G.RC_PLAN,
    /* Puts a plan on the phone. Throws if it doesn't look like one. Returns true if it differs from the one in use. */
    set(p) {
      if (!valid(p)) throw new Error("That isn't a Recomp plan file.");
      const changed = !G.RC_PLAN || JSON.stringify(G.RC_PLAN) !== JSON.stringify(p);
      try { G.localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
      G.RC_PLAN = p;
      return changed;
    },
  };
})();

/* Finishing a session: the question if lifts are left, and the summary of the session just saved. */
(function () {
  "use strict";
  const U = window.RCU, S = window.RCStore, E = window.RCE, App = window.RCApp, T = window.RCTrain;
  const P = () => window.RC_PLAN;
  const st = () => S.get();
  const esc = U.esc;
  const { active, lastLogged, doneCount, Sound, Alert, Wake, sendTold, QUIET } = T;

  /* The finished session: how much, then every lift beside last time, what went up, and what comes next. */
  function summaryHtml(sess) {
    const rows = E.review(st(), sess), line = window.RCProgress.setsLine, stat = (n, what) => '<div><span class="stat">' + n + '</span><span class="soft">' + what + "</span></div>", n = E.workSets(sess), mins = sess.end && sess.start ? U.mins(sess.end - sess.start) : null, lifts = rows.filter((r) => r.sets.length).length;
    return '<div class="shead"><h2 class="h2">' + esc(P().sessions[sess.key].name) + ': done</h2></div><div class="stats">' + stat(n, n === 1 ? "set" : "sets") + (mins == null ? "" : stat(mins, mins === 1 ? "minute" : "minutes")) + stat(lifts, lifts === 1 ? "lift" : "lifts") + '</div><div class="placard">' +
      rows.map((r) => {
        const ex = P().exercises[r.ex] || { name: r.ex, equip: "machine" }, last = r.last ? "Last time " + line(r.last.sets, ex, true) + "." : r.sets.length ? "First time." : "";
        return '<div class="sumrow" data-ex="' + esc(r.ex) + '"><b>' + esc(ex.name) + '</b><span class="num">' + (r.sets.length ? esc(line(r.sets, ex)) : r.skip ? "Skipped" : "No sets") + '</span><span class="soft">' + esc(last) + (r.best ? " <b>New best.</b>" : r.up ? " <b>Up on last time.</b>" : "") + (r.skip && r.sets.length ? " Other sets skipped." : "") + "</span></div>";
      }).join("") + "</div>";
  }
  /* The bottom of the summary, always in view: what comes next, where the log is, and Done. */
  function footHtml(sess) {
    const d = U.today(), key = E.sessionKeyFor(d), due = key && key !== "topup" && !E.sessionsSorted(st()).some((x) => x.date === d && x.key === key && x.end);
    const next = E.nextGym(due ? d : U.addDays(d, 1)), at = window.RCSync && window.RCSync.line ? window.RCSync.line() : null, saved = at ? at.text : "";
    return '<div class="between"><span>' + (next ? "<b>" + esc(next.date === d ? "Today" : U.dayName(next.date)) + ": " + esc(P().sessions[next.key].name.toLowerCase()) + "</b>" : "") + (saved ? '<br><span class="soft" id="sum-saved">' + esc(saved) + "</span>" : "") +
      '</span><button type="button" class="btn go" style="min-height:58px;min-width:120px;font:700 26px/1 var(--cond)" data-act="closeSheet">Done</button></div>';
  }
  function finish() {
    const sess = active();
    if (!sess) return;
    const any = sess.items.some((it) => doneCount(it) > 0);
    Sound.cancel(); Wake.off();
    const told = sendTold(sess.id);
    if (!any) {
      S.change((x) => { delete x.sessions[sess.id]; x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
      App.closeSheet(); App.render(); App.toast(told ? "Nothing was logged. " + told : "Nothing was logged, so nothing was saved.", told ? 4000 : 0);
      return;
    }
    Alert.cancel();
    S.change((x) => { const z = x.sessions[sess.id]; const t = lastLogged(z); z.end = z.endWas || (Date.now() - t >= QUIET ? t : Date.now()); delete z.endWas; z.u = S.now(); x.ui.active = null; x.ui.timer = null; x.ui.edit = null; }, { quiet: true });
    const done = st().sessions[sess.id];
    App.render();
    App.sheet(summaryHtml(done), footHtml(done));
    if (told) App.toast(told, 4000);
    if (window.RCSync) window.RCSync.soon(800);
  }

  // "Saving to OneDrive" turns into "Saved" while he reads the summary
  if (window.RCSync) window.RCSync.onChange(() => { const el = document.getElementById("sum-saved"), l = el && window.RCSync.line && window.RCSync.line(); if (l) el.textContent = l.text; });

  App.on("finish", () => {
    const sess = active(); if (!sess) return;
    const left = sess.items.filter((it) => !it.skip && it.kind !== "prep" && doneCount(it) < it.planned).length;
    if (!left) return finish();
    App.sheet('<h2 class="h2">Finish now?</h2><p>' + left + (left === 1 ? " lift still has" : " lifts still have") + " sets to do. What you've logged is kept either way.</p>" +
      '<button type="button" class="btn big solid" data-act="finishGo">Finish the session</button><button type="button" class="btn" data-act="closeSheet">Keep going</button>');
  });
  App.on("finishGo", () => { App.closeSheet(); finish(); });

  window.RCFinish = { finish };
})();

/*
  The ten themes: which one is in use. Loaded in the head, after the style sheets, so the right one is there before
  anything is drawn. A theme is values only (css/themes.css), chosen by data-theme on the page.
  The phone keeps the choice under rc.look, because it is needed before the log is loaded. The Settings page keeps a
  backup copy in his settings. Nothing here reads or writes the log.
*/
(function () {
  "use strict";
  const themes = [
    ["placard", "Placard", "light", "A gym warning sign"],
    ["scoreboard", "Scoreboard", "dark", "Lit numbers on a court wall"],
    ["night-shift", "Night shift", "dark", "Hi-vis tape in the dark"],
    ["ocean-pool", "Ocean pool", "light", "Lane ropes and salt water"],
    ["bali", "Bali", "light", "Rice terraces and temple cloth"],
    ["latte", "Latte", "light", "Your morning coffee"],
    ["iron", "Iron", "dark", "Cast plates and a green ten"],
    ["chalk", "Chalk", "dark", "Tally marks on a board"],
    ["logbook", "Logbook", "light", "Blue ink on squared paper"],
    ["full-sun", "Full sun", "light", "Black and white for glare"],
  ].map((t) => ({ id: t[0], name: t[1], dark: t[2] === "dark", line: t[3] }));
  const KEY = "rc.look", known = (id) => (themes.some((t) => t.id === id) ? id : "placard"), root = document.documentElement;

  function show(id) {
    root.dataset.theme = known(id);
    // the strip behind the clock and battery follows the page
    const meta = document.querySelector('meta[name="theme-color"]'), ground = getComputedStyle(root).getPropertyValue("--ground").trim();
    if (meta && ground) meta.content = ground;
  }
  const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const now = () => root.dataset.theme || "placard";
  /* Has he picked one on this phone? */
  const kept = () => !!read();
  /* Use a theme from now on. A name it does not know means Placard. */
  function use(id) {
    show(id);
    try { localStorage.setItem(KEY, now()); } catch (e) {}
  }
  show(read());
  window.RCLook = { themes, now, use, kept };
})();

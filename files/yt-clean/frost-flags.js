// Publishes the effective Frost Helper switches as html[data-frost-off="a b c"] so CSS and page scripts
// (including the MAIN-world ones) react live, without a reload. Absent attribute = everything on.
(() => {
  if (self.__frostFlags) return;
  self.__frostFlags = true;
  const C = self.FrostCfg;
  let cur = {};
  self.__frostSet = patch => chrome.storage.local.get(C.KEY)
    .then(r => chrome.storage.local.set({ [C.KEY]: { ...(r[C.KEY] || {}), ...patch } })).catch(() => {});

  const apply = s => {
    cur = s || {};
    const el = document.documentElement;
    if (el) {
      const v = C.offList(cur).join(' ');
      if (v) { if (el.getAttribute('data-frost-off') !== v) el.setAttribute('data-frost-off', v); } else el.removeAttribute('data-frost-off');
    }
  };
  const start = () => {
    try {
      chrome.storage.local.get(C.KEY).then(r => apply(r[C.KEY]), () => {});
      chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[C.KEY]) apply(ch[C.KEY].newValue); });
    } catch { /* extension reloaded */ }
  };
  // YouTube, WhatsApp, X and Twitch need the switches from the start. Every other page (only the windowed-fullscreen
  // script reads them there) waits for its first sign of life, or a player frame asking, instead of reading storage on every page load.
  if (/(^|\.)(youtube\.com|whatsapp\.com|x\.com|twitch\.tv)$/.test(location.hostname)) start();
  else {
    let began = false;
    const go = () => { if (began) return; began = true; for (const t of EV) window.removeEventListener(t, go, true); start(); };
    const EV = ['pointermove', 'pointerdown', 'keydown', 'focus', 'touchstart', 'ocw-wfs-m'];
    for (const t of EV) window.addEventListener(t, go, { capture: true, passive: true });
  }
})();

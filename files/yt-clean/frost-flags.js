// Publishes the effective Frost Helper switches as html[data-frost-off="a b c"] so CSS and page scripts
// (including the MAIN-world ones) react live, without a reload. Absent attribute = everything on.
(() => {
  if (self.__frostFlags) return;
  self.__frostFlags = true;
  const C = self.FrostCfg;
  let cur = {};
  const isWa = location.hostname === 'web.whatsapp.com';
  const ls = () => { try { return localStorage.getItem('ocw-wa-bubbles'); } catch { return null; } };
  const lsSet = v => { try { if (localStorage.getItem('ocw-wa-bubbles') !== v) localStorage.setItem('ocw-wa-bubbles', v); } catch { /* storage blocked */ } };

  self.__frostSet = patch => chrome.storage.local.get(C.KEY)
    .then(r => chrome.storage.local.set({ [C.KEY]: { ...(r[C.KEY] || {}), ...patch } })).catch(() => {});

  const apply = s => {
    cur = s || {};
    const el = document.documentElement;
    if (el) {
      const v = C.offList(cur).join(' ');
      if (v) { if (el.getAttribute('data-frost-off') !== v) el.setAttribute('data-frost-off', v); } else el.removeAttribute('data-frost-off');
    }
    if (isWa) {
      // Message bubbles: wa-notify.js (page world) and the in-page toggle read this localStorage key.
      // One-time adoption of a choice made with the in-page toggle before this option existed.
      if (!cur.waMig) { self.__frostSet(ls() === 'off' ? { waBubbles: false, waMig: true } : { waMig: true }); return; }
      lsSet(C.isOn(cur, 'waBubbles') ? 'on' : 'off');
    }
  };
  try {
    chrome.storage.local.get(C.KEY).then(r => apply(r[C.KEY]), () => {});
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[C.KEY]) apply(ch[C.KEY].newValue); });
  } catch { /* extension reloaded */ }
})();

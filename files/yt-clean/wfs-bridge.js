// Windowed fullscreen (isolated world): chrome.runtime bridge for wfs-main.js.
// Caches the window's maximized state for the MAIN script and tells the background
// when this page or a player frame inside it enters/leaves windowed fullscreen (so the Vivaldi bar can hide).
(() => {
  if (window.__ocwWfsB) return;
  window.__ocwWfsB = true;
  let max = null, tiled = false, on = false, armed = false;
  const toMain = m => { try { document.dispatchEvent(new CustomEvent('ocw-wfs-i', { detail: JSON.stringify(m) })); } catch { /* ignore */ } };
  const push = () => { if (max !== null) toMain({ t: 'max', max, tiled }); };
  const ask = () => { try { chrome.runtime.sendMessage({ type: 'wfs-max?' }, r => { if (chrome.runtime.lastError || !r) return; max = !!r.max; tiled = !!r.tiled; push(); }); } catch { /* extension reloaded */ } };
  const tell = v => { on = v; try { chrome.runtime.sendMessage({ type: 'wfs', on: v }, () => void chrome.runtime.lastError); } catch { /* ignore */ } };

  document.addEventListener('ocw-wfs-m', e => {
    let m; try { m = JSON.parse(e.detail); } catch { return; }
    if (!m) return;
    if (m.t === 'hello') { armed = true; push(); ask(); }
    else if (m.t === 'fresh') fresh();
    else if (m.t === 'on') tell(true);
    else if (m.t === 'off') tell(false);
  });
  chrome.runtime.onMessage.addListener(msg => { if (msg && msg.type === 'wfs-max') { max = !!msg.max; tiled = !!msg.tiled; push(); } });
  // Pushes from the background do not always reach every frame, so refresh (throttled) while the user is active in this one.
  let last = 0;
  const fresh = () => { if (!armed) return; const n = Date.now(); if (n - last > 800) { last = n; ask(); } };
  for (const t of ['pointerdown', 'keydown', 'focus']) window.addEventListener(t, fresh, { capture: true, passive: true });
  let rt = 0;
  window.addEventListener('resize', () => { if (!armed) return; clearTimeout(rt); rt = setTimeout(ask, 200); });
  document.addEventListener('visibilitychange', () => { if (armed && !document.hidden) ask(); });
  window.addEventListener('pagehide', () => { if (on) tell(false); });
})();

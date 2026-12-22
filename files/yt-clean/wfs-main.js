// Windowed fullscreen (MAIN world, every frame, document_start).
// A page-requested fullscreen fills the browser window instead of the whole screen when the
// window is not maximized. Inert until Element.requestFullscreen is called.
// Real fullscreen is kept when the window is maximized/fullscreen or Shift was held.
(() => {
  if (window.__ocwWfs) return;
  const EL = Element.prototype, DOC = Document.prototype;
  const origReq = EL.requestFullscreen || EL.webkitRequestFullscreen;
  if (!origReq) return;
  const origExit = DOC.exitFullscreen || DOC.webkitExitFullscreen;
  const desc = (o, k) => Object.getOwnPropertyDescriptor(o, k);
  const realFsEl = desc(DOC, 'fullscreenElement') || desc(DOC, 'webkitFullscreenElement');

  let winMax = null;        // cached by the isolated bridge (background asks chrome.windows)
  let tiled = false;        // split view: fullscreen stays inside the tile, even in a maximized window
  let wfsEl = null;         // element that is "fullscreen" in this document (own request or expanded iframe)
  let ownRequest = false;   // true when wfsEl was requested here, false when it is an expanded iframe
  let childWin = null;      // contentWindow of an expanded iframe
  let aliveTimer = 0;
  let sheet = null, sheetRoot = null, pop = false, hint = null, hintTimer = 0;
  let lastShift = false, lastShiftAt = 0;
  let maxAtInput = null;    // was the window maximized at the last input? (a native fullscreen changes the answer)
  let realWanted = false;   // the next real fullscreen was let through on purpose
  const T = 'ocw-wfs-v1';

  // ---- bridge to the isolated world (custom events carry JSON strings) ----
  // Only the top page has one. Frames ask the top page, so a page full of iframes loads nothing else per frame.
  const isTop = window.top === window;
  const askers = new Set(); // frames that asked, answered again whenever the state changes
  let frameOff = '';        // frames: the switches as the top page last reported them
  const post = (win, m) => { try { win.postMessage({ [T]: 1, ...m }, '*'); } catch { /* frame gone */ } };
  const answer = win => post(win, { t: 'state', tiled, off: document.documentElement.getAttribute('data-frost-off') || '' });
  const toBridge = m => { try { document.dispatchEvent(new CustomEvent('ocw-wfs-m', { detail: JSON.stringify(m) })); } catch { /* ignore */ } };
  document.addEventListener('ocw-wfs-i', e => {
    try { const m = JSON.parse(e.detail); if (m && m.t === 'max') { winMax = !!m.max; tiled = !!m.tiled; for (const w of askers) answer(w); } } catch { /* ignore */ }
  });
  // Ask the isolated bridge for the window state only once this frame sees real input (or a fullscreen request),
  // not on every page load.
  let helloSent = false;
  const hello = () => { if (!isTop) return post(window.top, { t: 'ask' }); if (!helloSent) { helloSent = true; toBridge({ t: 'hello' }); } };

  // Frost Helper switches: html[data-frost-off="..."], published by frost-flags.js (absent = on).
  const frostOff = k => ((isTop ? document.documentElement.getAttribute('data-frost-off') : frameOff) || '').split(' ').includes(k);
  // The cached answer can be stale in a frame (pushes do not reach every one), so the size decides:
  // smaller than its screen is not maximized, filling it is. The cache settles what is in between and split view.
  const isMax = () => {
    let gapW = 0, gapH = 0;
    try { gapW = screen.availWidth - outerWidth; gapH = screen.availHeight - outerHeight; } catch { /* keep 0 */ }
    if (tiled || gapW > 40 || gapH > 40) return false;
    return (gapW <= 8 && gapH <= 8) || !!winMax;
  };

  // Shift at request time: remember the modifier of the most recent trusted input.
  const noteShift = e => { if (e.isTrusted) { lastShift = !!e.shiftKey; lastShiftAt = Date.now(); if (!realActive()) maxAtInput = isMax(); hello(); } };
  for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click', 'keydown', 'keyup']) window.addEventListener(t, noteShift, true);
  const shiftNow = () => lastShift && Date.now() - lastShiftAt < 1500;

  // ---- styling ----
  const CSS = '[data-ocw-wfs]{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;background:#000!important;z-index:2147483647!important;object-fit:contain!important;box-sizing:border-box!important;overflow:hidden!important;display:block!important;visibility:visible!important;opacity:1!important}';
  const fixInline = (el, on) => {
    const props = ['position:fixed', 'inset:0', 'width:100vw', 'height:100vh', 'max-width:none', 'max-height:none', 'margin:0', 'padding:0', 'border:0', 'background:#000', 'z-index:2147483647', 'object-fit:contain', 'overflow:hidden'];
    if (on) { el.__ocwSt = el.getAttribute('style'); for (const p of props) { const [k, v] = p.split(':'); el.style.setProperty(k, v, 'important'); } }
    else if (el.__ocwSt === null) el.removeAttribute('style'); else if (el.__ocwSt !== undefined) el.setAttribute('style', el.__ocwSt);
  };
  const style = (el, on) => {
    const root = el.getRootNode();
    if (on) {
      try {
        sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]; sheetRoot = root;
      } catch { sheet = null; fixInline(el, true); }
    } else {
      if (sheet && sheetRoot) { try { sheetRoot.adoptedStyleSheets = sheetRoot.adoptedStyleSheets.filter(s => s !== sheet); } catch { /* ignore */ } }
      else fixInline(el, false);
      sheet = null; sheetRoot = null;
    }
  };
  const isPage = el => el === document.documentElement || el === document.body;

  // The top layer escapes ancestors that trap position:fixed (transform, contain, filter).
  const topLayer = el => {
    if (el.hasAttribute('popover') || typeof el.showPopover !== 'function') return false;
    try { el.setAttribute('popover', 'manual'); el.showPopover(); return true; } catch { el.removeAttribute('popover'); return false; }
  };
  const untopLayer = el => {
    try { el.hidePopover(); } catch { /* not open */ }
    el.removeAttribute('popover');
  };

  const retarget = el => {
    let e = el;
    for (;;) { const r = e.getRootNode(); if (r instanceof ShadowRoot) e = r.host; else return e; }
  };

  const fire = el => {
    setTimeout(() => {
      for (const n of ['fullscreenchange', 'webkitfullscreenchange']) {
        try { (el.isConnected ? el : document).dispatchEvent(new Event(n, { bubbles: true, composed: true })); } catch { /* ignore */ }
      }
    }, 0);
  };

  // ---- hint pill (shadow DOM so site CSS cannot touch it) ----
  const showHint = () => {
    if (frostOff('wfsHint')) return;
    hideHint(true);
    const host = document.createElement('div');
    host.setAttribute('style', 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important;background:none!important;border:0!important;margin:0!important;padding:0!important;overflow:visible!important');
    const root = host.attachShadow({ mode: 'closed' });
    // DOM API only: innerHTML is blocked by Trusted Types on sites such as YouTube.
    const st = document.createElement('style');
    st.textContent = ':host{all:initial}' +
      '.p{position:fixed;top:18px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:rgba(18,19,24,.78);color:#e6e8ee;font:500 13px/1 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.1);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);white-space:nowrap;opacity:0;transition:opacity .2s ease}' +
      '.p.on{opacity:1}' +
      'b{font:600 12px/1 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;padding:4px 8px;border-radius:6px;background:rgba(255,255,255,.14);box-shadow:inset 0 -1px 0 rgba(255,255,255,.12);color:#fff}' +
      'i{font-style:normal;color:#aeb2bf}' +
      '@media (prefers-reduced-motion:reduce){.p{transition:none}}';
    const pill = document.createElement('div');
    pill.className = 'p';
    for (const [tag, text] of [['b', 'Esc'], ['span', 'exit'], ['i', '\u00b7'], ['b', 'Shift'], ['span', '+ click = full screen']]) {
      const n = document.createElement(tag); n.textContent = text; pill.appendChild(n);
    }
    root.append(st, pill);
    const where = document.documentElement;
    where.appendChild(host);
    try { host.setAttribute('popover', 'manual'); host.showPopover(); } catch { host.removeAttribute('popover'); }
    const p = root.querySelector('.p');
    hint = host;
    requestAnimationFrame(() => p.classList.add('on'));
    hintTimer = setTimeout(() => {
      p.classList.remove('on');
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => { if (hint === host) hideHint(true); }, reduce ? 0 : 220);
    }, 2000);
  };
  const hideHint = quick => {
    clearTimeout(hintTimer);
    if (hint) { try { hint.hidePopover(); } catch { /* ignore */ } hint.remove(); hint = null; }
  };

  // ---- enter / exit ----
  const askFrame = e => { if (wfsEl === e.currentTarget) post(wfsEl.contentWindow, { t: 'still' }); else e.currentTarget.removeEventListener('load', askFrame); };
  const up = m => { if (window.parent !== window) { try { window.parent.postMessage({ [T]: 1, ...m }, '*'); } catch { /* ignore */ } } };

  const enter = (el, own, fromWin) => {
    if (wfsEl && wfsEl !== el) leave(true);
    if (wfsEl === el) return;
    wfsEl = el; ownRequest = own; childWin = fromWin || null;
    el.setAttribute('data-ocw-wfs', '');
    el.classList.add('ocw-wfs-el');
    if (!isPage(el)) { style(el, true); pop = topLayer(el); }
    fire(el);
    toBridge({ t: 'on' });
    // Browsers leave fullscreen when the element is removed; so does this.
    clearInterval(aliveTimer);
    aliveTimer = setInterval(() => { if (wfsEl && !wfsEl.isConnected) exitWfs(); }, 400);
    up({ t: 'child-on' });
    if (own) { try { showHint(); } catch { /* the hint is optional */ } }
  };

  function leave(quiet, tellChild) {
    const el = wfsEl;
    if (!el) return;
    const win = childWin;
    wfsEl = null; childWin = null;
    clearInterval(aliveTimer);
    hideHint(true);
    if (pop) { untopLayer(el); pop = false; }
    if (!isPage(el)) style(el, false);
    el.removeAttribute('data-ocw-wfs');
    el.classList.remove('ocw-wfs-el');
    fire(el);
    if (!quiet) { toBridge({ t: 'off' }); up({ t: 'child-off' }); } else toBridge({ t: 'off' });
    if (tellChild && win) { try { win.postMessage({ [T]: 1, t: 'exit' }, '*'); } catch { /* ignore */ } }
  }

  const exitWfs = () => { if (!wfsEl) return false; leave(false, true); return true; };

  // ---- patched API ----
  // Frames follow the browser's own rule (user gesture, and an iframe that allows fullscreen), so an ad cannot cover the
  // page. The big embeds are often pasted without that permission and are trusted with it.
  const KNOWN = /^(www\.youtube(-nocookie)?\.com|player\.vimeo\.com|(player|embed)\.twitch\.tv|(www|geo)\.dailymotion\.com)$/;
  const realEnabled = desc(DOC, 'fullscreenEnabled') || desc(DOC, 'webkitFullscreenEnabled');
  const allowed = () => window.parent === window || KNOWN.test(location.hostname) || !realEnabled || !!realEnabled.get.call(document);
  const frameAllowed = fr => {
    try { if (KNOWN.test(new URL(fr.src).hostname)) return true; } catch { /* about:blank, srcdoc */ }
    return fr.featurePolicy ? fr.featurePolicy.allowsFeature('fullscreen') : !!fr.allowFullscreen;
  };
  const gesture = () => !navigator.userActivation || navigator.userActivation.isActive;
  const nativeLike = (fn, name) => { try { Object.defineProperty(fn, 'name', { value: name }); } catch { /* ignore */ } return fn; };
  const realActive = () => { try { return !!(realFsEl && realFsEl.get.call(document)); } catch { return false; } };

  const request = nativeLike(function requestFullscreen() {
    const el = this;
    hello();
    if (frostOff('wfsEnabled') || isMax() || shiftNow() || realActive() || !(el instanceof Element) || !allowed() || !gesture()) {
      realWanted = true;
      const r = origReq.apply(el, arguments);
      r?.catch?.(() => { realWanted = false; });
      return r;
    }
    if (!el.isConnected) return Promise.reject(new TypeError('Element is not connected'));
    enter(el, true);
    return Promise.resolve();
  }, 'requestFullscreen');
  for (const k of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen']) {
    if (EL[k]) { try { Object.defineProperty(EL, k, { value: request, writable: true, configurable: true }); } catch { /* ignore */ } }
  }

  const exit = nativeLike(function exitFullscreen() {
    if (wfsEl) { exitWfs(); return Promise.resolve(); }
    return origExit ? origExit.apply(this, arguments) : Promise.resolve();
  }, 'exitFullscreen');
  for (const k of ['exitFullscreen', 'webkitExitFullscreen', 'webkitCancelFullScreen']) {
    if (DOC[k]) { try { Object.defineProperty(DOC, k, { value: exit, writable: true, configurable: true }); } catch { /* ignore */ } }
  }

  // The browser's own video controls (button, double click) never call the patched API. When they open a real
  // fullscreen that should have been windowed, swap it; pressed again while windowed, they mean "exit".
  let swapping = false;
  window.addEventListener('fullscreenchange', e => {
    if (!e.isTrusted) return;
    if (swapping) { e.stopImmediatePropagation(); return; }
    let el = null;
    try { el = realFsEl && realFsEl.get.call(document); } catch { /* ignore */ }
    if (!el) { realWanted = false; return; }
    if (realWanted || el instanceof HTMLIFrameElement || maxAtInput !== false || shiftNow() || frostOff('wfsEnabled') || !origExit) return;
    e.stopImmediatePropagation();
    swapping = true;
    const again = wfsEl === el;
    Promise.resolve(origExit.call(document)).catch(() => {}).then(() => {
      // The exit's own change event may come right after the promise.
      requestAnimationFrame(() => { swapping = false; if (again) exitWfs(); else if (el.isConnected) enter(el, true); });
    });
  }, true);

  const getter = (proto, key, make) => {
    const d = desc(proto, key); if (!d || !d.get) return;
    try { Object.defineProperty(proto, key, { configurable: true, enumerable: d.enumerable, get: nativeLike(function () { return make(d.get, this); }, 'get ' + key) }); } catch { /* ignore */ }
  };
  const elGet = (g, self) => (self === document && wfsEl ? retarget(wfsEl) : g.call(self));
  const boolGet = (g, self) => (self === document && wfsEl ? true : g.call(self));
  getter(DOC, 'fullscreenElement', elGet);
  getter(DOC, 'webkitFullscreenElement', elGet);
  getter(DOC, 'webkitCurrentFullScreenElement', elGet);
  getter(DOC, 'fullscreen', boolGet);
  getter(DOC, 'webkitIsFullScreen', boolGet);
  getter(DOC, 'fullscreenEnabled', (g, self) => g.call(self) || (self === document && allowed() && !isMax()));
  getter(DOC, 'webkitFullscreenEnabled', (g, self) => g.call(self) || (self === document && allowed() && !isMax()));

  // ---- Esc, navigation, frame chain ----
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !e.isTrusted || !wfsEl) return;
    e.preventDefault(); e.stopImmediatePropagation();
    exitWfs();
  }, true);
  window.addEventListener('pagehide', () => { if (wfsEl) leave(false, false); }, true);

  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d[T] !== 1) return;
    if (d.t === 'ask' && isTop && e.source && e.source !== window) {
      if (askers.size > 50) askers.clear();
      askers.add(e.source); hello(); toBridge({ t: 'fresh' }); answer(e.source);
    } else if (d.t === 'state' && !isTop && e.source === window.top) {
      tiled = !!d.tiled; frameOff = String(d.off || '');
    } else if (d.t === 'child-on' && e.source !== window) {
      // A frame inside us went windowed: expand its iframe the same way.
      let fr = null;
      for (const f of document.querySelectorAll('iframe,frame')) { if (f.contentWindow === e.source) { fr = f; break; } }
      if (fr && frameAllowed(fr)) {
        enter(fr, false, e.source);
        // A frame that moves to another page may not get its goodbye through, so ask whatever loaded.
        fr.addEventListener('load', askFrame);
      }
    } else if (d.t === 'still' && e.source === window.parent) {
      if (!wfsEl) up({ t: 'child-off' });
    } else if (d.t === 'child-off' && wfsEl && !ownRequest && e.source === childWin) {
      leave(false, false);
    } else if (d.t === 'exit' && e.source === window.parent && wfsEl) {
      leave(false, true);
    }
  });

  window.__ocwWfs = { active: () => !!wfsEl, exit: exitWfs, max: isMax };
})();

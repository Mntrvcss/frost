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
  let wfsEl = null;         // element that is "fullscreen" in this document (own request or expanded iframe)
  let ownRequest = false;   // true when wfsEl was requested here, false when it is an expanded iframe
  let childWin = null;      // contentWindow of an expanded iframe
  let sheet = null, sheetRoot = null, pop = false, hint = null, hintTimer = 0;
  let lastShift = false, lastShiftAt = 0;
  const T = 'ocw-wfs-v1';

  // ---- bridge to the isolated world (custom events carry JSON strings) ----
  const toBridge = m => { try { document.dispatchEvent(new CustomEvent('ocw-wfs-m', { detail: JSON.stringify(m) })); } catch { /* ignore */ } };
  document.addEventListener('ocw-wfs-i', e => {
    try { const m = JSON.parse(e.detail); if (m && m.t === 'max') winMax = !!m.max; } catch { /* ignore */ }
  });
  // Ask the isolated bridge for the window state only once this frame sees real input (or a fullscreen request),
  // not on every page load.
  let helloSent = false;
  const hello = () => { if (!helloSent) { helloSent = true; toBridge({ t: 'hello' }); } };

  // Frost Helper switches: html[data-frost-off="..."], published by frost-flags.js (absent = on).
  const frostOff = k => (document.documentElement.getAttribute('data-frost-off') || '').split(' ').includes(k);
  const isMax = () => {
    if (winMax !== null) return winMax;
    try { return outerWidth >= screen.availWidth - 8 && outerHeight >= screen.availHeight - 8; } catch { return true; }
  };

  // Shift at request time: remember the modifier of the most recent trusted input.
  const noteShift = e => { if (e.isTrusted) { lastShift = !!e.shiftKey; lastShiftAt = Date.now(); hello(); } };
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
    up({ t: 'child-on' });
    if (own) { try { showHint(); } catch { /* the hint is optional */ } }
  };

  function leave(quiet, tellChild) {
    const el = wfsEl;
    if (!el) return;
    const win = childWin;
    wfsEl = null; childWin = null;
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
  const nativeLike = (fn, name) => { try { Object.defineProperty(fn, 'name', { value: name }); } catch { /* ignore */ } return fn; };
  const realActive = () => { try { return !!(realFsEl && realFsEl.get.call(document)); } catch { return false; } };

  const request = nativeLike(function requestFullscreen() {
    const el = this;
    hello();
    if (frostOff('wfsEnabled') || isMax() || shiftNow() || realActive() || !(el instanceof Element)) return origReq.apply(el, arguments);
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
  getter(DOC, 'fullscreenEnabled', (g, self) => g.call(self) || (self === document && !isMax()));
  getter(DOC, 'webkitFullscreenEnabled', (g, self) => g.call(self) || (self === document && !isMax()));

  // ---- Esc, navigation, frame chain ----
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !e.isTrusted || !wfsEl) return;
    e.preventDefault(); e.stopImmediatePropagation();
    exitWfs();
  }, true);
  window.addEventListener('pagehide', () => { if (wfsEl) leave(true, false); }, true);

  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d[T] !== 1) return;
    if (d.t === 'child-on' && e.source !== window) {
      // A frame inside us went windowed: expand its iframe the same way.
      let fr = null;
      for (const f of document.querySelectorAll('iframe,frame')) { if (f.contentWindow === e.source) { fr = f; break; } }
      if (fr) enter(fr, false, e.source);
    } else if (d.t === 'child-off' && wfsEl && !ownRequest && e.source === childWin) {
      leave(false, false);
    } else if (d.t === 'exit' && e.source === window.parent && wfsEl) {
      leave(false, true);
    }
  });

  window.__ocwWfs = { active: () => !!wfsEl, exit: exitWfs, max: isMax };
})();

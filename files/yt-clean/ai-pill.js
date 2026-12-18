// Frost AI: a small pill under selected page text (Ask AI / Explain / Summarize / Translate / Copy).
// It only reports the click to the Frost Helper background worker, which hands it to the browser UI;
// nothing is sent to any AI service from here and nothing is submitted for you.
(() => {
  if (window.top !== window || window.__frostAiPill) return;
  window.__frostAiPill = true;
  const C = self.FrostCfg;
  let enabled = false;
  const sync = s => { enabled = C.isOn(s || {}, 'aiPill'); if (enabled) bind(); else { hide(); unbind(); } };
  chrome.storage.local.get(C.KEY).then(r => sync(r[C.KEY]), () => {});
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[C.KEY]) sync(ch[C.KEY].newValue); });

  let host, bar;
  function mount() {
    host = document.createElement('frost-ai-pill');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;display:none';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = '<style>' +
      '.p{display:flex;gap:2px;padding:4px;border-radius:12px;background:#1b1c24;border:1px solid rgba(255,255,255,.12);box-shadow:0 8px 24px rgba(0,0,0,.45);font:500 12.5px/1 "Segoe UI",Inter,system-ui,sans-serif;color:#e6e7ee;user-select:none;-webkit-user-select:none}' +
      'button{all:unset;box-sizing:border-box;padding:7px 10px;border-radius:8px;cursor:pointer;white-space:nowrap;color:inherit}' +
      'button:hover{background:rgba(255,255,255,.08)}' +
      'button.a{background:rgba(169,184,255,.16);color:#dfe5ff;font-weight:600}button.a:hover{background:rgba(169,184,255,.26)}' +
      '</style><div class="p"><button class="a" data-m="ask">✦ Ask AI</button><button data-m="explain">Explain</button><button data-m="summarize">Summarize</button><button data-m="translate">Translate</button><button data-m="copy">Copy</button></div>';
    bar = root.querySelector('.p');
    bar.addEventListener('mousedown', e => e.preventDefault()); // keep the page selection
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || !text) return;
      const mode = b.dataset.m, t = text;
      if (mode === 'copy') {
        let ok = false;
        try { ok = document.execCommand('copy'); } catch { /* ignore */ }
        if (!ok) { try { navigator.clipboard.writeText(t); ok = true; } catch { /* ignore */ } }
        b.textContent = ok ? 'Copied' : 'Copy';
        setTimeout(() => { hide(); b.textContent = 'Copy'; }, 700);
        return;
      }
      try { chrome.runtime.sendMessage({ type: 'ai-ask', mode, text: t.slice(0, 6000), lang: chrome.i18n.getUILanguage() }); } catch { /* extension reloaded */ }
      hide();
    });
  }
  let text = '';

  function hide() { if (host) host.style.display = 'none'; text = ''; }
  const editable = n => {
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!el) return false;
    if (el.isContentEditable) return true;
    return !!el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]');
  };
  function check() {
    if (!enabled) return hide();
    const ae = document.activeElement;
    if (ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) return hide();
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return hide();
    const t = sel.toString().trim();
    if (t.length < 2 || editable(sel.anchorNode) || editable(sel.focusNode)) return hide();
    let rect;
    try { rect = sel.getRangeAt(0).getBoundingClientRect(); } catch { return hide(); }
    if (!rect || (!rect.width && !rect.height)) return hide();
    if (!host) mount();
    text = t;
    if (!host.isConnected) (document.documentElement || document.body).appendChild(host);
    host.style.display = 'block';
    const w = bar.offsetWidth || 330;
    let x = Math.min(Math.max(8, rect.left), innerWidth - w - 8);
    let y = rect.bottom + 8;
    if (y + 44 > innerHeight) y = Math.max(8, rect.top - 48);
    host.style.left = Math.round(x) + 'px';
    host.style.top = Math.round(y) + 'px';
  }
  let timer = 0;
  const later = () => { if (!enabled) return; clearTimeout(timer); timer = setTimeout(check, 30); };
  // Listeners exist only while the pill is switched on.
  const onUp = e => { if (host && e.composedPath().includes(host)) return; later(); };
  const onKeyUp = e => { if (e.shiftKey || e.key === 'Shift' || e.ctrlKey) later(); else if (e.key === 'Escape') hide(); };
  const onDown = e => { if (host && !e.composedPath().includes(host)) hide(); };
  const onScroll = () => { if (host && host.style.display !== 'none') hide(); };
  let bound = false;
  function bind() {
    if (bound) return; bound = true;
    document.addEventListener('mouseup', onUp, true);
    document.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('resize', hide);
  }
  function unbind() {
    if (!bound) return; bound = false;
    document.removeEventListener('mouseup', onUp, true);
    document.removeEventListener('keyup', onKeyUp, true);
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('scroll', onScroll, true);
    removeEventListener('resize', hide);
  }
})();

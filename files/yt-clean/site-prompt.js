// Frost site-style prompt: a small card shown once per site (X, WhatsApp, YouTube, Twitch) that flips that site's
// Frost skin on/off live. It uses the same switch as Settings (chrome.storage.local["frostHelper"][<site master>]),
// so frost-flags.js repaints the page without a reload. "Seen" lives in chrome.storage.local["frostSitePrompt"].
(() => {
  if (window.top !== window || window.__frostSitePrompt) return;
  window.__frostSitePrompt = true;
  const C = self.FrostCfg;
  const SITES = { 'x.com': ['x', 'X'], 'web.whatsapp.com': ['whatsapp', 'WhatsApp'], 'www.youtube.com': ['youtube', 'YouTube'], 'www.twitch.tv': ['twitch', 'Twitch'] };
  const site = SITES[location.hostname];
  if (!site || !C) return;
  const [key, name] = site;
  const SEEN = 'frostSitePrompt';
  const FALLBACK = [18, 20, 38]; // #121426
  const MARK = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 1.75v12.5M2.6 4.88l10.8 6.24M2.6 11.12l10.8-6.24"/></svg>';
  const CLOSE = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9"/></svg>';
  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;margin:0}
    .c{--fg:240 241 248;--ac:169 184 255;--on:18 20 38;width:340px;max-width:calc(100vw - 24px);padding:16px;border-radius:16px;
      font:400 13px/1.35 "Segoe UI",Inter,system-ui,sans-serif;color:rgb(var(--fg));background:rgb(18 20 38/.85);
      -webkit-backdrop-filter:blur(24px) saturate(150%);backdrop-filter:blur(24px) saturate(150%);border:1px solid rgb(255 255 255/.1);
      box-shadow:0 12px 36px rgb(0 0 0/.35);opacity:0;transform:translateY(8px);
      transition:opacity 160ms ease,transform 160ms ease,background-color 150ms ease,color 150ms ease,border-color 150ms ease}
    .c.in{opacity:1;transform:none}.c.out{opacity:0;transform:translateY(8px)}
    h2{font-size:15px;font-weight:650;padding-right:24px}
    p{margin-top:2px;color:rgb(var(--fg)/.68)}
    .row{display:flex;gap:10px;align-items:center;margin-top:14px}
    button{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:9px;
      transition:background-color 150ms ease,color 150ms ease}
    button:focus-visible{outline:2px solid rgb(var(--ac));outline-offset:2px}
    .seg{flex:1;display:flex;padding:3px;border-radius:12px;background:rgb(var(--fg)/.1)}
    .seg button{flex:1;padding:7px 8px;font-weight:600;color:rgb(var(--fg)/.72)}
    .seg button[aria-checked=true]{background:rgb(var(--fg)/.18);color:rgb(var(--fg))}
    .done{padding:8px 16px;font-weight:650;background:rgb(var(--ac));color:rgb(var(--on))}
    .done:hover{filter:brightness(1.08)}
    .x{position:absolute;top:10px;right:10px;width:26px;height:26px;color:rgb(var(--fg)/.6)}
    .x:hover{background:rgb(var(--fg)/.12);color:rgb(var(--fg))}
    .c{position:relative}
    @media (prefers-reduced-motion:reduce){.c,.c.in,.c.out,button{transition:none;transform:none}}`;

  const rd = async () => (await chrome.storage.local.get([C.KEY, SEEN]));
  const wr = async patch => { const r = await chrome.storage.local.get(C.KEY); await chrome.storage.local.set({ [C.KEY]: { ...(r[C.KEY] || {}), ...patch } }); };
  const markSeen = async () => { const r = await chrome.storage.local.get(SEEN); await chrome.storage.local.set({ [SEEN]: { ...(r[SEEN] || {}), [key]: true } }); };

  const rgb = s => { const n = (s || '').match(/[\d.]+/g); return n && n.length >= 3 ? [+n[0], +n[1], +n[2], n.length > 3 ? +n[3] : 1] : null; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };

  const mount = async () => {
    const r = await rd();
    if (r[SEEN]?.[key] || !document.body) return;
    let frost = C.isOn(r[C.KEY] || {}, key);
    const host = document.createElement('frost-site-prompt');
    host.style.cssText = 'all:initial!important;position:fixed!important;right:20px!important;bottom:20px!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${CSS}</style><div class="c" role="dialog" aria-label="Site style" tabindex="-1">
      <button class="x" aria-label="Close">${CLOSE}</button><h2></h2><p>Try both, it switches instantly.</p>
      <div class="row"><div class="seg" role="radiogroup" aria-label="Site style">
        <button role="radio" data-v="1">${MARK}Frost</button><button role="radio" data-v="0">Original</button></div>
        <button class="done">Done</button></div></div>`;
    root.querySelector('h2').textContent = `How should ${name} look?`;
    const card = root.querySelector('.c'), radios = [...root.querySelectorAll('[role=radio]')];
    const paintSel = () => radios.forEach(b => { const on = (b.dataset.v === '1') === frost; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });

    // Fondo fundido: take the page's own background under the card, tint the card with it, pick text by luminance.
    const tint = () => {
      const b = host.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      let c = null;
      try { for (const e of [...document.elementsFromPoint(x, y), document.body, document.documentElement]) { if (e === host) continue; const v = rgb(getComputedStyle(e).backgroundColor); if (v && v[3] >= .6) { c = v; break; } } } catch { /* detached */ }
      c = c || FALLBACK;
      const light = lum(c) > .5, st = card.style;
      st.background = `rgb(${c[0]} ${c[1]} ${c[2]}/.85)`;
      st.borderColor = light ? 'rgb(0 0 0/.12)' : 'rgb(255 255 255/.1)';
      st.setProperty('--fg', light ? '20 21 31' : '240 241 248');
      st.setProperty('--ac', light ? '63 79 208' : '169 184 255');
      st.setProperty('--on', light ? '255 255 255' : '18 20 38');
    };
    const retint = () => { setTimeout(tint, 120); setTimeout(tint, 700); }; // the skin repaints a beat after the switch
    const choose = async v => {
      if (v === frost) return;
      frost = v; paintSel();
      const cfg = (await chrome.storage.local.get(C.KEY))[C.KEY] || {};
      await wr(v && cfg.everything === false ? { [key]: true, everything: true } : { [key]: v });
      retint();
    };
    let closed = false;
    const close = async () => {
      if (closed) return; closed = true;
      chrome.storage.onChanged.removeListener(sync);
      card.classList.replace('in', 'out'); setTimeout(() => host.remove(), 170);
      try { await markSeen(); } catch { /* extension reloaded */ }
    };
    // Another tab (or Settings) changed the switch or dismissed the card.
    const sync = (ch, area) => {
      if (area !== 'local') return;
      if (ch[SEEN]?.newValue?.[key]) { closed = true; chrome.storage.onChanged.removeListener(sync); host.remove(); return; }
      if (ch[C.KEY]) { frost = C.isOn(ch[C.KEY].newValue || {}, key); paintSel(); retint(); }
    };
    chrome.storage.onChanged.addListener(sync);

    radios.forEach(b => b.addEventListener('click', () => choose(b.dataset.v === '1')));
    card.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && e.target.getAttribute?.('role') === 'radio') {
        e.preventDefault(); const v = !frost; choose(v); radios.find(b => (b.dataset.v === '1') === v).focus();
      }
    });
    root.querySelector('.done').addEventListener('click', close);
    root.querySelector('.x').addEventListener('click', close);
    for (const t of ['keyup', 'keypress']) card.addEventListener(t, e => e.stopPropagation()); // keep typing keys away from the site

    paintSel();
    document.documentElement.appendChild(host);
    tint();
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('in')));
  };

  // After the page has painted: load + a short pause, so the card never competes with first paint.
  const go = () => setTimeout(() => { (document.body ? mount() : Promise.resolve()).catch(() => {}); }, 1200);
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
})();

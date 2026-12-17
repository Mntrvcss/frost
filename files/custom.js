// Vivaldi — Frost, layout B: tab dots inside the floating bar, and auto-hide.
// Diagnostics: if this script fails on someone else's setup, show the error on screen
// (bottom-left) so it can be reported, instead of failing silently.
(() => {
  if (window.__ocwDiag) return;
  window.__ocwDiag = (err, where) => {
    try {
      const msg = (err && (err.stack || err.message)) || String(err);
      let box = document.getElementById('ocw-diag');
      if (!box) {
        box = document.createElement('div');
        box.id = 'ocw-diag';
        box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;max-width:520px;padding:10px 12px;border-radius:10px;background:#2a1418;color:#f6c2c8;font:12px/1.4 ui-monospace,Consolas,monospace;white-space:pre-wrap;box-shadow:0 8px 24px rgb(0 0 0/.5);cursor:pointer';
        box.title = 'Click to dismiss';
        box.onclick = () => box.remove();
        (document.body || document.documentElement).appendChild(box);
      }
      box.textContent = 'Frost error' + (where ? ' (' + where + ')' : '') + ' — Vivaldi ' + (navigator.userAgent.match(/Chrome\/[\d.]+/) || [''])[0] + '\n' + msg.split('\n').slice(0, 4).join('\n');
    } catch { /* never let diagnostics break the UI */ }
  };
  window.addEventListener('error', e => { if (/ocw-custom\.js/.test(e.filename || '')) window.__ocwDiag(e.error || e.message, 'runtime'); });
  window.addEventListener('unhandledrejection', e => { const s = String((e.reason && e.reason.stack) || ''); if (/ocw-custom\.js/.test(s)) window.__ocwDiag(e.reason, 'async'); });
})();
(() => { try { return (() => {
  if (window.__ocwCleanup) window.__ocwCleanup();
  // Remove leftovers from a run that failed before it could register its cleanup.
  document.querySelectorAll('.ocw-dots, .ocw-sep, .ocw-winctl, .ocw-hot-zone, .ocw-switcher, .ocw-start, .ocw-title, .ocw-load, .ocw-dl, .ocw-more, .ocw-shield, .ocw-pop, .ocw-split-head, .ocw-sp-pick, .ocw-qs, .ocw-qw, .ocw-qw-catch, .ocw-ed-dd, .ocw-ed-ic, .ocw-ed-right, .ocw-num, .ocw-peek, .ocw-us-toast, .ocw-us-strip, .ocw-us-dim, .ocw-us-edwrap, .ocw-perm-text, .addressfield-popup-header > .ocw-perm-note').forEach(e => e.remove());
  const disposers = [];
  // Register teardown first: if a later module throws, the next injection can still undo
  // everything this run already set up, instead of leaving an orphan copy running.
  window.__ocwCleanup = () => {
    window.__ocwCleanup = null;
    for (const f of disposers.splice(0)) { try { f(); } catch (e) { console.warn('[ocw] cleanup step failed', e); } }
  };
  // A previous failed run may have left its error box and flag behind.
  document.getElementById('ocw-diag')?.remove();
  document.documentElement.classList.remove('ocw-failed');
  const qspSfx = /\s+[-\u2013\u2014|\/\u00b7]\s+(YouTube|YouTube Music|Spotify|X|Twitter|Gmail|Google|Google Search|Discord|WhatsApp|Reddit|GitHub|Wikipedia|Twitch|Netflix|Instagram|Facebook|LinkedIn|Amazon|Notion|Figma)\s*$/i;
  const qspClean = s => { const a = String(s || '').replace(/^\s*\(\d+\+?\)\s+/, ''); const b = a.replace(qspSfx, ''); return b.trim() ? b : a; };

  // ---- Tab dots -----------------------------------------------------------
  let windowId = null;
  let tabsById = new Map();
  chrome.windows.getCurrent(w => { windowId = w && w.id; render(); });

  const dots = document.createElement('div');
  dots.className = 'ocw-dots';
  dots.setAttribute('role', 'tablist');
  dots.setAttribute('aria-label', 'Open tabs');

  // Layout V3: the field shows the page title; the real URL appears on focus.
  const title = document.createElement('div');
  title.className = 'ocw-title';
  title.setAttribute('aria-hidden', 'true');

  // 1px divider between the tab row and the bar buttons.
  const sep = document.createElement('span');
  sep.className = 'ocw-sep';
  sep.setAttribute('aria-hidden', 'true');
  disposers.push(() => sep.remove());

  const HOME_SVG = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 6.5 7 2.8l4.5 3.7V11a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8z"/><path d="M5.6 11.8V8.6h2.8v3.2"/></svg>';
  const GRID_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="4.6" height="4.6" rx="1.3"/><rect x="8.9" y="2.5" width="4.6" height="4.6" rx="1.3"/><rect x="2.5" y="8.9" width="4.6" height="4.6" rx="1.3"/><rect x="8.9" y="8.9" width="4.6" height="4.6" rx="1.3"/></svg>';

  let lastExt = 0;
  function mount() {
    const bar = document.querySelector('#browser .mainbar .toolbar-mainbar');
    if (!bar) return;
    // Tail of the bar, in order: tabs, downloads (only while active), menu.
    const tail = [dots, sep, ...(dlShown ? [dlBtn] : []), ...(shieldShown ? [shieldBtn] : []), moreBtn];
    if (!dlShown && dlBtn.parentElement) dlBtn.remove();
    if (!shieldShown && shieldBtn.parentElement) shieldBtn.remove();
    const last = [...bar.children].slice(-tail.length);
    if (tail.some((el, i) => last[i] !== el)) for (const el of tail) bar.appendChild(el);
    const mainbar = bar.closest('.mainbar');
    if (mainbar && loadIn.parentElement !== mainbar) mainbar.appendChild(loadIn);
    // Revealed native extension buttons share the bar with the tabs.
    const ext = bar.querySelectorAll('.toolbar-extensions button').length;
    if (ext !== lastExt) { lastExt = ext; render(); }
    scheduleSplitSync();
    const field = bar.querySelector('.UrlBar-AddressField');
    if (field && title.parentElement !== field) field.appendChild(title);
    if (field && window.__ocwWsEl && window.__ocwWsEl.nextSibling !== title) field.insertBefore(window.__ocwWsEl, title);
    // A stale copy from an earlier, crashed run can keep re-inserting its own
    // elements; hide anything that is not ours (style only, so it cannot loop).
    for (const el of document.querySelectorAll('.ocw-dots, .ocw-title')) {
      if (el !== dots && el !== title && el.style.display !== 'none') el.style.display = 'none';
    }
  }

  // Stable color per site, so each dot keeps its hue across sessions.
  const PALETTE = ['#f28b95', '#a9b8ff', '#86e0bc', '#d3b3ff', '#f2c98b', '#8fd8e8'];
  function siteColor(url) {
    let host = '';
    try { host = new URL(url).hostname; } catch { host = url || ''; }
    let h = 0;
    for (const ch of host) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  // https shows a quiet lock, plain http a warning chip; internal pages and localhost show nothing.
  function secureState(url) {
    try {
      const u = new URL(url);
      if (u.protocol === 'https:') return 'secure';
      if (u.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) return 'insecure';
    } catch { /* not a URL */ }
    return '';
  }

  // Title block: favicon (home glyph on the Start Page), title, then the site-info lock/chip after it.
  function renderTitle(tab) {
    title.textContent = '';
    if (!tab) return;
    const url = tab.pendingUrl || tab.url || '';
    const isStart = /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(url);
    if (isStart) {
      const g = document.createElement('span');
      g.className = 'ocw-title-home';
      g.innerHTML = HOME_SVG;
      title.appendChild(g);
    } else if (favOf(tab)) {
      const img = document.createElement('img');
      img.src = favOf(tab);
      img.alt = '';
      // Some sites serve dynamic favicons (e.g. WhatsApp's unread badge) that do not
      // load here: fall back to Vivaldi's favicon cache before giving up.
      img.onerror = () => {
        const u = tab.pendingUrl || tab.url || '';
        const cached = 'chrome://favicon2/?size=32&fallback_to_host=true&pageUrl=' + encodeURIComponent(u);
        if (/^https?:/.test(u) && img.src !== cached) img.src = cached; else img.remove();
      };
      title.appendChild(img);
    }
    const text = document.createElement('span');
    text.className = 'ocw-title-text';
    // Internal pages have no useful title; name them instead of showing the raw URL.
    const t = tab.title && tab.title !== url ? tab.title : '';
    text.textContent = (isStart ? 'Start Page' : '') || (t && qspClean(t)) || url;
    title.appendChild(text);
    const sec = secureState(url);
    if (sec) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ocw-site ocw-site-' + sec;
      b.title = sec === 'secure' ? 'Connection is secure' : 'Connection is not secure';
      b.setAttribute('aria-label', 'Site information');
      b.innerHTML = sec === 'secure'
        ? '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="3" y="6.2" width="8" height="5.6" rx="1.4"/><path d="M4.8 6.2V4.6a2.2 2.2 0 0 1 4.4 0v1.6"/></svg>'
        : '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2.4 12.2 11.4H1.8z"/><path d="M7 6v2.5M7 9.9v.1"/></svg><span>Not secure</span>';
      b.addEventListener('mousedown', e => e.stopPropagation());
      // Vivaldi's own site-info popup is the real thing; trigger its (hidden) button.
      b.addEventListener('click', e => { e.stopPropagation(); clickNative('.UrlBar-AddressField .SiteInfoButton > button'); });
      title.appendChild(b);
    }
    // Fade the end only when the title is actually cut off.
    requestAnimationFrame(() => text.classList.toggle('ocw-fade', text.scrollWidth > text.clientWidth));
  }

  // Proxy for a native control that the layout hides; falls back when it is missing.
  // New tab the way Vivaldi does it (its own button, so the user's new tab setting applies).
  // A bare chrome.tabs.create() opens chrome://newtab/ as a plain web view, which shows a
  // blank white page instead of the Start Page, so the fallback names the Start Page URL.
  const newTab = () => clickNative('.button-toolbar.newtab button', () => chrome.tabs.create({ windowId, url: 'chrome://vivaldi-webui/startpage' }));
  function clickNative(selector, fallback) {
    const el = document.querySelector(selector);
    if (!el) { if (fallback) fallback(); return; }
    // Vivaldi's buttons react to the full pointer sequence, not to a bare click().
    const o = { bubbles: true, cancelable: true, button: 0, view: window };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { ...o, pointerType: 'mouse' }) : new MouseEvent(type, o));
    }
  }

  // Window controls (minimize, maximize/restore, close) for the floating bar.
  const controls = document.createElement('div');
  controls.className = 'ocw-winctl';
  // Same glyphs as the Frost window controls; maximize swaps to restore when maximized.
  for (const [cls, label, glyph] of [
    ['window-minimize', 'Minimize', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7"/></svg>'],
    ['window-maximize', 'Maximize', '<svg class="ocw-g-max" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="2.5" width="7" height="7" rx="1.5"/></svg><svg class="ocw-g-restore" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="4" width="5.5" height="5.5" rx="1.2"/><path d="M4.5 2.5h3.5a1.5 1.5 0 0 1 1.5 1.5v3.5"/></svg>'],
    ['window-close', 'Close window', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>'],
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ocw-winbtn ocw-' + cls;
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = glyph;
    b.addEventListener('click', () => clickNative('.window-buttongroup .' + cls));
    controls.appendChild(b);
  }

  // Native tiling data lives in the tab's vivExtData JSON.
  function tilingOf(t) {
    try { const g = JSON.parse(t.vivExtData || '{}').tiling; return g && g.id ? g : null; } catch { return null; }
  }

  // render() is coalesced: any number of requests in one frame run a single tab query + rebuild.
  let renderRaf = 0;
  function render() {
    if (renderRaf) return;
    renderRaf = requestAnimationFrame(() => { renderRaf = 0; renderNow(); });
  }
  disposers.push(() => cancelAnimationFrame(renderRaf));
  let shownIds = new Set();
  function renderNow() {
    if (windowId == null) return;
    chrome.tabs.query({ windowId }, tabs => {
      dots.textContent = '';
      // Vivaldi keeps panels and other internal views as tabs too.
      const pagesRaw = tabs.filter(t => !(t.url && t.url.startsWith('chrome-extension://')) && (!window.__ocwWsShow || window.__ocwWsShow(t)));
      tabsById = new Map(tabs.map(t => [t.id, t]));
      // Tiled tabs sit together (left tile first), so a split pair reads as one group.
      const pages = [];
      const placed = new Set();
      for (const t of pagesRaw) {
        if (placed.has(t.id)) continue;
        const tg = tilingOf(t);
        const members = tg ? pagesRaw.filter(p => { const x = tilingOf(p); return x && x.id === tg.id; }).sort((a, b) => tilingOf(a).index - tilingOf(b).index) : [t];
        for (const m of members) { placed.add(m.id); pages.push(m); }
      }
      const activeTg = (pagesRaw.find(t => t.active) && tilingOf(pagesRaw.find(t => t.active))) || null;
      let pair = null;
      // The active tab lives in the title block. The row holds the 4 nearest other tabs by
      // index (following ones win ties), in natural order; a split partner always makes the cut.
      const MAX_TILES = 4;
      const activeTab = pages.find(t => t.active);
      const p = Math.max(0, pages.findIndex(t => t.active));
      const others = pages.filter(t => !t.active);
      const dist = new Map(others.map((t, i) => [t.id, i >= p ? i - p + 1 : p - i + 0.5]));
      const partnerId = activeTg ? (others.find(t => { const x = tilingOf(t); return x && x.id === activeTg.id; }) || {}).id : null;
      const picked = others.slice().sort((a, b) => (a.id === partnerId ? -1 : b.id === partnerId ? 1 : dist.get(a.id) - dist.get(b.id))).slice(0, MAX_TILES);
      const pickedIds = new Set(picked.map(t => t.id));
      const shownTabs = others.filter(t => pickedIds.has(t.id));
      shownIds = new Set([...pickedIds, ...(activeTab ? [activeTab.id] : [])]);
      if (activeTab) renderTitle(activeTab);
      for (const t of shownTabs) {
        const d = document.createElement('div');
        d.className = 'ocw-dot';
        d.setAttribute('role', 'tab');
        d.setAttribute('aria-selected', String(t.active));
        d.dataset.active = String(t.active);
        const tgd = tilingOf(t);
        d.dataset.pairActive = String(!!tgd && !!activeTg && tgd.id === activeTg.id);
        // Hover shows our preview card instead of the native tooltip.
        d.setAttribute('aria-label', t.title || t.url || '');
        d.addEventListener('mouseenter', () => peekSoon(t, d));
        d.addEventListener('mouseleave', peekHide);
        const letter = () => Object.assign(document.createElement('span'), {
          className: 'ocw-letter',
          textContent: ((t.title || t.url || '?').replace(/^https?:\/\/(www\.)?/, '')[0] || '?').toUpperCase(),
          style: '--dot:' + siteColor(t.pendingUrl || t.url),
        });
        // Start Page: a home glyph instead of a letter from its internal URL.
        const home = () => Object.assign(document.createElement('span'), {
          className: 'ocw-home',
          innerHTML: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 6.5 7 2.8l4.5 3.7V11a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8z"/><path d="M5.6 11.8V8.6h2.8v3.2"/></svg>',
        });
        if (/^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(t.pendingUrl || t.url || '')) d.appendChild(home());
        else if (favOf(t)) {
          const img = Object.assign(document.createElement('img'), { src: favOf(t), alt: '' });
          img.onerror = favRetry(img, t, () => img.replaceWith(letter()));
          d.appendChild(img);
        } else d.appendChild(letter());
        // Audio badge: accent while playing, grey while muted; clicking it toggles mute without switching tabs.
        const muted = !!(t.mutedInfo && t.mutedInfo.muted);
        if (muted || t.audible) {
          const bd = document.createElement('span');
          bd.className = 'ocw-aud' + (muted ? ' ocw-aud-muted' : '');
          bd.title = muted ? 'Unmute tab' : 'Mute tab';
          bd.innerHTML = muted
            ? '<svg viewBox="0 0 10 10" aria-hidden="true"><path class="f" d="M1.2 3.8h1.5L4.8 2v6L2.7 6.2H1.2z"/><path d="M6.4 3.7l2.4 2.6M8.8 3.7 6.4 6.3"/></svg>'
            : '<span class="ocw-aud-eq" aria-hidden="true"><i></i><i></i><i></i></span>';
          bd.addEventListener('mousedown', e => e.stopPropagation());
          bd.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); chrome.tabs.update(t.id, { muted: !muted }); });
          d.appendChild(bd);
        }
        d.dataset.dist = String(dist.get(t.id));
        d.addEventListener('click', () => { peekHide(); chrome.tabs.update(t.id, { active: true }); closeSwitcher(); });
        d.addEventListener('auxclick', e => { if (e.button === 1) chrome.tabs.remove(t.id); });
        if (tgd) {
          if (!pair || pair.dataset.tid !== tgd.id) {
            pair = document.createElement('div');
            pair.className = 'ocw-pair';
            pair.dataset.tid = tgd.id;
            dots.appendChild(pair);
          }
          pair.appendChild(d);
        } else { pair = null; dots.appendChild(d); }
      }
      // Sound mixer speaker (only while a tab plays).
      if (window.__ocwArchBtn) dots.appendChild(window.__ocwArchBtn);
      if (window.__ocwSndBtn) { window.__ocwSndSync(pages); dots.appendChild(window.__ocwSndBtn); }
      // New tab button right after the tiles.
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'ocw-grid ocw-plus';
      plus.title = 'New tab';
      plus.setAttribute('aria-label', 'New tab');
      plus.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
      plus.addEventListener('click', () => newTab());
      dots.appendChild(plus);
      // The grid button opens the tab switcher.
      const grid = document.createElement('button');
      grid.type = 'button';
      grid.className = 'ocw-grid';
      grid.title = 'All tabs (' + pages.length + ')';
      grid.setAttribute('aria-label', grid.title);
      grid.innerHTML = GRID_SVG;
      grid.addEventListener('click', () => { if (sw.hidden) openSwitcher(); else closeSwitcher(); });
      dots.appendChild(grid);
      mount();
      scheduleSplitSync();
      fitTiles();
    });
  }

  // Keep the title at least ~180px wide: drop the farthest tiles first when the bar is crowded.
  function fitTiles() {
    requestAnimationFrame(() => {
      const field = document.querySelector('#browser .mainbar .UrlBar-AddressField');
      if (!field) return;
      const tiles = [...dots.querySelectorAll('.ocw-dot')].sort((a, b) => Number(b.dataset.dist) - Number(a.dataset.dist));
      for (const el of tiles) el.style.display = '';
      for (const el of tiles) {
        if (field.getBoundingClientRect().width >= 180) break;
        el.style.display = 'none';
      }
      const text = title.querySelector('.ocw-title-text');
      if (text) text.classList.toggle('ocw-fade', text.scrollWidth > text.clientWidth);
    });
  }
  window.addEventListener('resize', fitTiles);
  disposers.push(() => window.removeEventListener('resize', fitTiles));

  const events = ['onCreated', 'onRemoved', 'onActivated', 'onMoved', 'onAttached', 'onDetached'];
  const onTabs = () => render();
  for (const e of events) chrome.tabs[e].addListener(onTabs);
  disposers.push(() => { for (const e of events) chrome.tabs[e].removeListener(onTabs); });
  // onUpdated fires for every title/favicon/status tick: only rebuild for fields the bar draws,
  // and for background tabs only when they are on screen or their tiling changed.
  const RENDER_KEYS = ['title', 'url', 'pendingUrl', 'favIconUrl', 'audible', 'mutedInfo', 'vivExtData', 'discarded'];
  const onTabUpdated = (id, change, t) => {
    if (!RENDER_KEYS.some(k => k in change)) return;
    if (t && !t.active && !shownIds.has(id) && !('vivExtData' in change)) return;
    render();
  };
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  disposers.push(() => chrome.tabs.onUpdated.removeListener(onTabUpdated));

  // One shared observer for every UI watcher. Its callback only schedules a single frame
  // flush; the registered watchers then run once per frame and start with a cheap check.
  const uiWatchers = [];
  let uiRaf = 0;
  const uiWatch = fn => { uiWatchers.push(fn); };
  const uiFlush = () => {
    uiRaf = 0;
    for (const fn of uiWatchers) { try { fn(); } catch (e) { console.warn('ocw watcher', e); } }
  };
  const uiMo = new MutationObserver(() => { if (!uiRaf) uiRaf = requestAnimationFrame(uiFlush); });
  uiMo.observe(document.body, { childList: true, subtree: true });
  disposers.push(() => { uiMo.disconnect(); cancelAnimationFrame(uiRaf); uiRaf = 0; uiWatchers.length = 0; });
  // Vivaldi re-renders its toolbar; keep the dots attached.
  uiWatch(mount);

  // ---- Auto-hide ----------------------------------------------------------
  // Hidden after a moment of inactivity; shown when the pointer nears the bottom edge.
  let timer = null;
  // The first ~5px sit off-screen when maximized, so the zone must be deeper than that.
  const SHOW_ZONE = 10;
  // Pinned layout (Figma "Top C"): the bar is always visible and the page starts below it.
  // Auto-hide is off: no ocw-autohide class, and hideSoon never hides.
  document.documentElement.classList.add('ocw-pinned');
  disposers.push(() => document.documentElement.classList.remove('ocw-pinned'));
  const hideSoon = () => {
    clearTimeout(timer);
    // Never hide while the tab switcher is open.
    timer = setTimeout(() => {
      const r = document.documentElement.classList;
      // Stay visible while the switcher is open or the pointer rests on the bar or its reveal zone.
      if (r.contains('ocw-pinned') || r.contains('ocw-sw-open') || r.contains('ocw-pop-open') || r.contains('ocw-bar-hover') || r.contains('ocw-zone-hover')) return;
      r.add('ocw-bar-hidden');
    }, 300);
  };
  const show = () => { document.documentElement.classList.remove('ocw-bar-hidden'); hideSoon(); };
  // The bar lives at the top: show it when the pointer nears the top edge.
  // Deliberate reveal: the pointer must rest at the very top edge for a moment,
  // so heading for a site's own top-center search box does not pop the bar.
  const DWELL = 100;
  let dwellTimer = null;
  const armDwell = () => { clearTimeout(dwellTimer); dwellTimer = setTimeout(show, DWELL); };
  const cancelDwell = () => clearTimeout(dwellTimer);
  disposers.push(cancelDwell);
  // Only the top-center edge (the width of the bar) reveals it.
  const inCenter = x => Math.abs(x - window.innerWidth / 2) <= Math.min(310, (window.innerWidth - 260) / 2);
  const onMove = e => { if (e.clientY <= SHOW_ZONE && inCenter(e.clientX)) { if (!dwellTimer || e.clientY === 0) armDwell(); } else { cancelDwell(); dwellTimer = null; } };
  document.addEventListener('mousemove', onMove, true);
  disposers.push(() => document.removeEventListener('mousemove', onMove, true));
  // The page is a separate guest view, so the UI gets no pointer events over it.
  // A thin strip along the bottom edge catches the pointer there.
  const zone = document.createElement('div');
  zone.className = 'ocw-hot-zone';
  zone.addEventListener('mouseenter', () => { document.documentElement.classList.add('ocw-zone-hover'); armDwell(); });
  zone.addEventListener('mouseleave', () => { document.documentElement.classList.remove('ocw-zone-hover'); cancelDwell(); hideSoon(); });
  disposers.push(() => document.documentElement.classList.remove('ocw-zone-hover'));
  document.body.appendChild(zone);
  disposers.push(() => zone.remove());
  const bar = () => document.querySelector('#browser .mainbar');
  const onBarEnter = e => { if (e.target === bar()) show(); };
  // Track hover ourselves: CSS :hover can stay stuck when the pointer leaves the
  // bar straight into the page (a separate guest view sends no leave event).
  const root = document.documentElement;
  const setHover = on => { root.classList.toggle('ocw-bar-hover', on); if (!on) hideSoon(); };
  const onOver = e => { if (bar()?.contains(e.target)) { root.classList.add('ocw-bar-hover'); show(); } };
  const onOut = e => { const b = bar(); if (b && b.contains(e.target) && !b.contains(e.relatedTarget)) setHover(false); };
  document.addEventListener('mouseout', onOut, true);
  disposers.push(() => { document.removeEventListener('mouseout', onOut, true); root.classList.remove('ocw-bar-hover'); });
  document.addEventListener('mouseover', onOver, true);
  disposers.push(() => document.removeEventListener('mouseover', onOver, true));
  hideSoon();
  disposers.push(() => { clearTimeout(timer); document.documentElement.classList.remove('ocw-bar-hidden'); });

  // ---- Tab switcher (Figma "Tabs C2 - Spotlight with previews") -----------
  const COLS = 3;
  const thumbs = new Map(); // tabId -> { url, src }
  const sw = document.createElement('div');
  sw.className = 'ocw-switcher';
  sw.hidden = true;
  sw.innerHTML = `
    <div class="ocw-sw-panel" role="dialog" aria-label="Switch tab">
      <label class="ocw-sw-search">
        <svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="6.2" cy="6.2" r="3.7"/><path d="M9 9l2.5 2.5"/></svg>
        <input type="text" placeholder="Search tabs…" aria-label="Search tabs" spellcheck="false">
      </label>
      <div class="ocw-sw-grid" role="listbox" aria-label="Open tabs"></div>
      <div class="ocw-sw-hint"><span><kbd>↑↓←→</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl W</kbd> close</span><span><kbd>Ctrl N</kbd> new window</span><span><kbd>Esc</kbd> close</span></div>
    </div>`;
  document.body.appendChild(sw);
  disposers.push(() => sw.remove());
  const input = sw.querySelector('input');
  const grid = sw.querySelector('.ocw-sw-grid');
  let list = [];
  let sel = 0;

  const isPage = t => !(t.url || '').startsWith('chrome-extension://');
  const label = t => {
    const url = t.pendingUrl || t.url || '';
    if (/^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(url)) return 'Start Page';
    return t.title && t.title !== url ? t.title : url;
  };
  const host = t => { if (/^(chrome|vivaldi):/.test(t.url || '')) return ''; try { return new URL(t.url).hostname.replace(/^www\./, ''); } catch { return ''; } };

  // Tabs restored after a restart or put to sleep by hibernation have no live favicon or
  // page to capture. Favicons come from Vivaldi's favicon cache by URL, and the last
  // capture of each page is kept in storage so the preview survives restarts.
  function favOf(t) {
    if (t.favIconUrl) return t.favIconUrl;
    const u = t.pendingUrl || t.url || '';
    return /^https?:/.test(u) ? 'chrome://favicon2/?size=32&fallback_to_host=true&pageUrl=' + encodeURIComponent(u) : '';
  }
  // Dynamic favicons (e.g. WhatsApp's unread badge) can fail to load in the UI:
  // retry once from Vivaldi's favicon cache, then run the caller's fallback.
  function favRetry(img, t, giveUp) {
    const u = (t && (t.pendingUrl || t.url)) || '';
    const cached = 'chrome://favicon2/?size=32&fallback_to_host=true&pageUrl=' + encodeURIComponent(u);
    return () => { if (/^https?:/.test(u) && !img.src.startsWith('chrome://favicon2/')) img.src = cached; else giveUp(); };
  }
  const SHOT_KEY = 'ocw-shots';
  const SHOT_MAX = 40;
  let shotStore = null;
  const shotsReady = new Promise(res => {
    try { chrome.storage.local.get(SHOT_KEY, v => { shotStore = (v && v[SHOT_KEY]) || {}; res(); }); }
    catch (e) { shotStore = {}; res(); }
  });
  function saveShot(url, src) {
    if (!shotStore || !url) return;
    shotStore[url] = { src, ts: Date.now() };
    const keys = Object.keys(shotStore);
    if (keys.length > SHOT_MAX) keys.sort((a, b) => shotStore[a].ts - shotStore[b].ts).slice(0, keys.length - SHOT_MAX).forEach(k => delete shotStore[k]);
    try { chrome.storage.local.set({ [SHOT_KEY]: shotStore }); } catch (e) {}
  }

  // ---- Tab preview on hover (tile row) ----
  let peekEl = null;
  let peekTimer = null;
  function peekHide() {
    clearTimeout(peekTimer);
    if (peekEl) peekEl.classList.remove('ocw-peek-on');
  }
  function peekSoon(t, tileEl) {
    clearTimeout(peekTimer);
    // Instant when moving between tiles while a preview is already showing.
    const delay = peekEl && peekEl.classList.contains('ocw-peek-on') ? 0 : 400;
    peekTimer = setTimeout(() => peekShow(t, tileEl), delay);
  }
  function peekShow(t, tileEl) {
    if (!tileEl.isConnected) return;
    if (!peekEl) {
      peekEl = document.createElement('div');
      peekEl.className = 'ocw-peek';
      peekEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(peekEl);
    }
    const url = t.pendingUrl || t.url || '';
    const internal = /^(chrome|vivaldi):/.test(url);
    let host = '';
    try { host = internal ? '' : new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
    peekEl.innerHTML = '';
    const pv = document.createElement('div');
    pv.className = 'ocw-peek-pv';
    // Hibernated tabs cannot be captured: the site icon stays as the placeholder.
    if (!internal) pv.appendChild(Object.assign(document.createElement('img'), { className: 'ocw-peek-fav', alt: '', src: 'chrome://favicon2/?size=64&pageUrl=' + encodeURIComponent(url) }));
    if (internal) pv.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 6.5 7 2.8l4.5 3.7V11a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8z"/><path d="M5.6 11.8V8.6h2.8v3.2"/></svg>';
    const img = document.createElement('img');
    img.alt = '';
    img.hidden = true;
    pv.appendChild(img);
    const sites = window.__ocwSites ? window.__ocwSites.list() : [];
    const site = host ? sites.find(s => host === s.host || host.endsWith('.' + s.host)) : null;
    if (t.discarded) pv.classList.add('ocw-peek-asleep');
    const meta = h('div', 'ocw-peek-meta');
    const head = h('div', 'ocw-peek-head');
    if (!internal) head.append(Object.assign(document.createElement('img'), { alt: '', src: 'chrome://favicon2/?size=32&pageUrl=' + encodeURIComponent(url) }));
    head.append(Object.assign(h('span', 'ocw-peek-title'), { textContent: internal ? 'Start Page' : qspClean(t.title || url) }));
    meta.append(head);
    if (host) meta.append(Object.assign(h('span', 'ocw-peek-host'), { textContent: host }));
    const chip = (txt, dot) => h('span', 'ocw-peek-chip', (dot ? '<i class="ocw-peek-dot ocw-peek-dot-' + dot + '"></i>' : '') + txt);
    const chips = [];
    if (t.audible) chips.push(chip('Playing', 'on'));
    if (t.mutedInfo && t.mutedInfo.muted) chips.push(chip('Muted'));
    if (t.discarded) chips.push(chip('Asleep \u00b7 saving memory', 'off'));
    if (!chips.length && !t.active && t.lastAccessed) {
      const mins = Math.max(0, Math.round((Date.now() - t.lastAccessed) / 60000));
      chips.push(chip('Open ' + (mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : mins < 1440 ? Math.round(mins / 60) + ' h ago' : Math.round(mins / 1440) + ' d ago')));
    }
    if (chips.length) { const cr = h('div', 'ocw-peek-chips'); cr.append(...chips); meta.append(cr); }
    const foot = h('div', 'ocw-peek-foot');
    const hint = (k, label, acc) => '<span class="ocw-peek-hint"><kbd' + (acc ? ' class="ocw-peek-acc"' : '') + '>' + k + '</kbd>' + label + '</span>';
    foot.innerHTML = (site ? hint('Alt ' + site.key, 'jump', true) : '') + (t.audible ? hint('Click sound icon', 'mute') : '') + (t.discarded ? hint('Click', 'wake up') : '') + hint('Middle click', 'close');
    peekEl.append(pv, meta, foot);
    capture(t, img);
    const r = tileEl.getBoundingClientRect();
    const w = 260;
    peekEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    peekEl.style.top = (r.bottom + 14) + 'px';
    peekEl.classList.add('ocw-peek-on');
  }
  disposers.push(() => { clearTimeout(peekTimer); if (peekEl) peekEl.remove(); peekEl = null; });

  function capture(t, img) {
    // Internal pages capture as a blank white frame; keep the placeholder instead.
    if (/^(chrome|vivaldi):/.test(t.pendingUrl || t.url || '')) return;
    const hit = thumbs.get(t.id);
    if (hit && hit.url === t.url) { img.src = hit.src; img.hidden = false; return; }
    const fromStore = () => shotsReady.then(() => {
      const st = shotStore && shotStore[t.url];
      if (st && img.hidden) { img.src = st.src; img.hidden = false; }
    });
    if (t.discarded || t.status === 'unloaded') { fromStore(); return; }
    try {
      vivaldi.thumbnails.captureTab(t.id, { width: 360, height: 208, encodeFormat: 'jpg', encodeQuality: 72 }, src => {
        if (chrome.runtime.lastError || typeof src !== 'string' || !src) { fromStore(); return; }
        thumbs.set(t.id, { url: t.url, src });
        while (thumbs.size > 40) thumbs.delete(thumbs.keys().next().value);
        saveShot(t.url, src);
        img.src = src;
        img.hidden = false;
      });
    } catch { /* no preview: the card keeps its favicon placeholder */ }
  }

  function draw() {
    const q = input.value.trim().toLowerCase();
    const shown = q ? list.filter(t => (label(t) + ' ' + (t.url || '')).toLowerCase().includes(q)) : list;
    sel = Math.max(0, Math.min(sel, shown.length - 1));
    grid.textContent = '';
    shown.forEach((t, i) => {
      const card = document.createElement('div');
      card.className = 'ocw-sw-card';
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', String(i === sel));
      card.dataset.active = String(t.active);
      card.title = t.url || '';
      const pv = document.createElement('div');
      pv.className = 'ocw-sw-preview';
      if (favOf(t)) pv.appendChild(Object.assign(document.createElement('img'), { className: 'ocw-sw-ph', src: favOf(t), alt: '' }));
      const img = Object.assign(document.createElement('img'), { className: 'ocw-sw-shot', alt: '', hidden: true });
      pv.appendChild(img);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'ocw-sw-close';
      x.setAttribute('aria-label', 'Close tab');
      x.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5"/></svg>';
      x.addEventListener('click', e => { e.stopPropagation(); closeTab(t.id); });
      pv.appendChild(x);
      // Split: tile this tab with the current one.
      if (!t.active) {
        const sp = document.createElement('button');
        sp.type = 'button';
        sp.className = 'ocw-sw-split';
        sp.title = 'Open side by side with the current tab';
        sp.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="2.5" width="10" height="9" rx="1.8"/><path d="M7 2.5v9"/></svg><span>Split</span>';
        sp.addEventListener('click', async e => {
          e.stopPropagation();
          const cur = await currentTab();
          closeSwitcher();
          if (cur) splitTabs(cur.id, t.id);
        });
        pv.appendChild(sp);
      }
      const meta = document.createElement('div');
      meta.className = 'ocw-sw-meta';
      const homeSvg = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 6.5 7 2.8l4.5 3.7V11a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8z"/><path d="M5.6 11.8V8.6h2.8v3.2"/></svg>';
      if (/^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(t.pendingUrl || t.url || '')) {
        // Start Page: home glyph in the meta row and a centered one in the preview.
        meta.appendChild(Object.assign(document.createElement('span'), { className: 'ocw-sw-fav ocw-sw-home', innerHTML: homeSvg }));
        pv.appendChild(Object.assign(document.createElement('span'), { className: 'ocw-sw-bighome', innerHTML: homeSvg }));
      } else if (favOf(t)) meta.appendChild(Object.assign(document.createElement('img'), { src: favOf(t), alt: '' }));
      else meta.appendChild(Object.assign(document.createElement('span'), { className: 'ocw-sw-fav' }));
      const swMt = document.createElement('div');
      swMt.className = 'ocw-sw-mt';
      swMt.append(Object.assign(document.createElement('span'), { className: 'ocw-sw-title', textContent: qspClean(label(t)) }), Object.assign(document.createElement('span'), { className: 'ocw-sw-num', textContent: host(t) }));
      meta.appendChild(swMt);
      if (t.audible || t.discarded) {
        const bd = document.createElement('div');
        bd.className = 'ocw-sw-badges';
        const badge = (txt, on) => Object.assign(document.createElement('span'), { className: 'ocw-sw-badge' + (on ? ' ocw-sw-on' : ''), innerHTML: '<i></i>' + txt });
        if (t.audible) bd.append(badge('Playing', true));
        if (t.discarded) { bd.append(badge('Asleep', false)); pv.classList.add('ocw-sw-asleep'); }
        pv.append(bd);
      }
      card.append(pv, meta);
      card.addEventListener('click', () => activate(t.id));
      card.addEventListener('auxclick', e => { if (e.button === 1) closeTab(t.id); });
      card.addEventListener('mousemove', () => { if (sel !== i) { sel = i; mark(); } });
      grid.appendChild(card);
      capture(t, img);
    });
    // Last row: new tab (Start Page) and new window, side by side.
    const action = (cls, label, keys, icon, run) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ocw-sw-card ocw-sw-new ' + cls;
      b.setAttribute('aria-label', label);
      b.innerHTML = '<span class="ocw-sw-new-ic"><svg viewBox="0 0 16 16" aria-hidden="true">' + icon + '</svg></span><span class="ocw-sw-new-tx">' + label + '</span><kbd class="ocw-sw-new-kbd">' + keys + '</kbd>';
      b.addEventListener('click', () => { closeSwitcher(); run(); });
      grid.appendChild(b);
    };
    action('ocw-sw-newtab', 'New tab', 'Ctrl T', '<path d="M8 3v10M3 8h10"/>', newTab);
    action('ocw-sw-newwin', 'New window', 'Ctrl N', '<rect x="2.5" y="3.5" width="11" height="9" rx="2"/><path d="M2.5 6.5h11"/>', () => chrome.windows.create({}));
    grid.dataset.empty = String(!shown.length);
    return shown;
  }
  let visible = [];
  const mark = () => [...grid.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === sel)));

  function load(focusId) {
    chrome.tabs.query({ windowId }, tabs => {
      list = tabs.filter(isPage);
      const want = focusId ?? list.find(t => t.active)?.id;
      sel = Math.max(0, list.findIndex(t => t.id === want));
      visible = draw();
      grid.children[sel]?.scrollIntoView({ block: 'nearest' });
    });
  }
  function openSwitcher(focusId) {
    if (windowId == null) return;
    closePop();
    sw.hidden = false;
    document.documentElement.classList.add('ocw-sw-open');
    document.documentElement.classList.remove('ocw-bar-hidden');
    input.value = '';
    load(focusId);
    requestAnimationFrame(() => input.focus());
  }
  function closeSwitcher() { document.documentElement.classList.remove('ocw-sw-open'); hideSoon(); sw.hidden = true; byHover = false; input.blur(); }
  function activate(id) { chrome.tabs.update(id, { active: true }); closeSwitcher(); }
  function closeTab(id) {
    thumbs.delete(id);
    chrome.tabs.remove(id, () => { list = list.filter(t => t.id !== id); visible = draw(); if (!list.length) closeSwitcher(); });
  }

  input.addEventListener('input', () => { sel = 0; visible = draw(); });
  sw.addEventListener('keydown', e => {
    const n = visible.length;
    const move = d => { e.preventDefault(); if (!n) return; sel = (sel + d + n) % n; mark(); grid.children[sel]?.scrollIntoView({ block: 'nearest' }); };
    if (e.key === 'Escape') { e.preventDefault(); closeSwitcher(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (visible[sel]) activate(visible[sel].id); }
    else if (e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowLeft') move(-1);
    else if (e.key === 'ArrowDown') move(COLS);
    else if (e.key === 'ArrowUp') move(-COLS);
    else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); e.stopPropagation(); closeSwitcher(); newTab(); }
    else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); e.stopPropagation(); closeSwitcher(); chrome.windows.create({}); }
    else if (e.key.toLowerCase() === 'w' && e.ctrlKey) { e.preventDefault(); e.stopPropagation(); if (visible[sel]) closeTab(visible[sel].id); }
  }, true);
  sw.addEventListener('mousedown', e => { if (e.target === sw) closeSwitcher(); });
  // Forget previews of closed tabs.
  const onRemoved = id => thumbs.delete(id);
  chrome.tabs.onRemoved.addListener(onRemoved);
  disposers.push(() => chrome.tabs.onRemoved.removeListener(onRemoved));
  // Hover-to-open: resting on the dots opens the switcher; moving the pointer
  // off the panel closes it again, unless you started typing a search.
  let hoverTimer = null;
  let byHover = false;
  const onDotsEnter = () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => { if (sw.hidden) { openSwitcher(); byHover = true; } }, 450);
  };
  const onDotsLeave = () => { if (sw.hidden) clearTimeout(hoverTimer); };
  // The switcher opens only from the grid button, so tiles can be clicked right away.
  void onDotsEnter; void onDotsLeave;
  const panel = sw.querySelector('.ocw-sw-panel');
  const keepOpen = () => clearTimeout(hoverTimer);
  panel.addEventListener('mouseenter', keepOpen);
  sw.addEventListener('mousemove', e => {
    if (!byHover || e.target !== sw || input.value) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => { if (byHover && !input.value) closeSwitcher(); }, 260);
  });
  input.addEventListener('input', () => { byHover = false; });
  sw.addEventListener('keydown', () => { byHover = false; });
  disposers.push(() => { clearTimeout(hoverTimer); document.documentElement.classList.remove('ocw-sw-open'); });

  window.__ocwOpenSwitcher = openSwitcher;
  disposers.push(() => { delete window.__ocwOpenSwitcher; });

  // ---- Popovers, loading line, downloads, main menu ------------------------
  const rootCls = document.documentElement.classList;
  const h = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const openUrl = url => chrome.tabs.create({ windowId, url });

  // Design system: one bottom-centre stack for every toast, prompt and tip (CSS .ocw-us-stack).
  function dsStack() {
    let s = document.querySelector('.ocw-us-stack');
    if (!s) { s = h('div', 'ocw-us-stack'); document.body.appendChild(s); }
    return s;
  }
  // Design system: overlays that close with the hidden attribute disappear instantly; leave a
  // fading copy behind for 120ms so exits match the 160ms entrances. Skipped for reduced motion.
  function dsExitInit() {
    const SEL = '.ocw-keys, .ocw-xp, .ocw-qs, .ocw-qw, .ocw-switcher, .ocw-ws-picker, .ocw-snd-panel, .ocw-arch-panel, .ocw-notes, .ocw-wc, .ocw-tour, .ocw-us-edwrap, .ocw-num, .ocw-ed-dd, .ocw-pop';
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mo = new MutationObserver(list => {
      if (reduce.matches) return;
      for (const m of list) {
        const el = m.target;
        if (m.oldValue !== null || !el.hidden || !el.isConnected || el.classList.contains('ocw-ds-ghost') || !el.matches(SEL)) continue;
        const g = el.cloneNode(true);
        g.hidden = false;
        g.removeAttribute('id');
        g.classList.add('ocw-ds-ghost');
        g.setAttribute('inert', '');
        g.setAttribute('aria-hidden', 'true');
        el.after(g);
        const done = () => g.remove();
        g.addEventListener('animationend', done, { once: true });
        setTimeout(done, 260);
      }
    });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
    disposers.push(() => { mo.disconnect(); document.querySelectorAll('.ocw-ds-ghost').forEach(e => e.remove()); });
  }
  dsExitInit();

  // One shared popover; only one owner (downloads or menu) at a time.
  const pop = h('div', 'ocw-pop');
  pop.hidden = true;
  pop.tabIndex = -1;
  pop.setAttribute('role', 'menu');
  document.body.appendChild(pop);
  disposers.push(() => pop.remove());
  let popOwner = null;
  let popAnchor = null;
  let hot = -1;
  const popRows = () => [...pop.querySelectorAll('.ocw-pop-row')];
  function setHot(i) {
    const rows = popRows();
    hot = i >= 0 && i < rows.length ? i : -1;
    rows.forEach((r, k) => r.dataset.hot = String(k === hot));
    if (hot >= 0) rows[hot].scrollIntoView({ block: 'nearest' });
  }
  function placePop() {
    if (!popAnchor) return;
    // The bar sits at top 14px and is 42px tall (see custom.css); the bar may still be sliding in, so do not measure it.
    const top = 14 + 42 + 8;
    const w = pop.offsetWidth;
    const r = popAnchor.getBoundingClientRect();
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  }
  function openPop(owner, anchor, width, fill) {
    if (!sw.hidden) closeSwitcher();
    if (popOwner) closePop();
    popOwner = owner;
    popAnchor = anchor;
    pop.style.width = width + 'px';
    pop.textContent = '';
    pop.hidden = false;
    anchor.classList.add('ocw-on');
    // Like the switcher, an open popover keeps the bar on screen.
    rootCls.add('ocw-pop-open');
    rootCls.remove('ocw-bar-hidden');
    fill();
    hot = -1;
    placePop();
    pop.focus({ preventScroll: true });
  }
  function closePop() {
    if (!popOwner) return;
    const was = popOwner;
    popAnchor && popAnchor.classList.remove('ocw-on');
    popOwner = null;
    popAnchor = null;
    pop.hidden = true;
    pop.textContent = '';
    rootCls.remove('ocw-pop-open');
    hideSoon();
    if (was === 'dl') syncDl();
  }
  const onPopDown = e => { if (popOwner && !pop.contains(e.target) && !popAnchor.contains(e.target)) closePop(); };
  const onPopKey = e => { if (popOwner && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); } };
  // A click on the page (a separate guest view) only shows up as the UI losing focus.
  const onPopBlur = () => closePop();
  document.addEventListener('mousedown', onPopDown, true);
  document.addEventListener('keydown', onPopKey, true);
  window.addEventListener('blur', onPopBlur);
  disposers.push(() => {
    document.removeEventListener('mousedown', onPopDown, true);
    document.removeEventListener('keydown', onPopKey, true);
    window.removeEventListener('blur', onPopBlur);
    rootCls.remove('ocw-pop-open');
  });
  pop.addEventListener('keydown', e => {
    const rows = popRows();
    if (!rows.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHot(hot < 0 ? 0 : (hot + 1) % rows.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHot(hot < 0 ? rows.length - 1 : (hot - 1 + rows.length) % rows.length); }
    else if (e.key === 'Enter' || e.key === ' ') { if (hot >= 0) { e.preventDefault(); rows[hot].click(); } }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && hot >= 0 && rows[hot].classList.contains('ocw-zoom')) {
      e.preventDefault();
      zoomBy(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  function menuRow(label, key, pick) {
    const r = h('button', 'ocw-pop-row');
    r.type = 'button';
    r.setAttribute('role', 'menuitem');
    r.append(Object.assign(h('span', 'ocw-pop-l'), { textContent: label }), Object.assign(h('span', 'ocw-pop-k'), { textContent: key || '' }));
    r.addEventListener('click', () => { closePop(); pick(); });
    r.addEventListener('mouseenter', () => setHot(popRows().indexOf(r)));
    return r;
  }

  // Bar buttons share one look: 28px, 1.3px line icons.
  function barButton(cls, label, svg) {
    const b = h('button', 'ocw-ibtn ' + cls, svg);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-haspopup', 'true');
    return b;
  }

  // ---- Loading line ----
  // The bar has no native progress element, so follow the active tab's status
  // and ease toward 90% until the page completes.
  const loadIn = h('span', 'ocw-load', '<i></i>');
  const loadTop = h('span', 'ocw-load ocw-load-top', '<i></i>');
  document.body.appendChild(loadTop);
  disposers.push(() => { loadIn.remove(); loadTop.remove(); });
  const loadEls = [loadIn, loadTop];
  let loading = false;
  let loadRaf = 0;
  let loadT0 = 0;
  let loadFade = 0;
  function paintLoad(p, op) {
    for (const el of loadEls) { el.firstChild.style.width = (p * 100).toFixed(1) + '%'; el.style.opacity = String(op); }
  }
  function loadTick() {
    if (!loading) return;
    paintLoad(0.9 * (1 - Math.exp(-(performance.now() - loadT0) / 2200)), 1);
    loadRaf = requestAnimationFrame(loadTick);
  }
  function startLoad() {
    if (loading) return;
    clearTimeout(loadFade);
    loading = true;
    loadT0 = performance.now();
    for (const el of loadEls) { el.firstChild.style.transition = 'none'; el.firstChild.style.width = '0'; }
    void loadIn.offsetWidth;
    for (const el of loadEls) el.firstChild.style.transition = '';
    loadTick();
  }
  function endLoad() {
    if (!loading) return;
    loading = false;
    cancelAnimationFrame(loadRaf);
    paintLoad(1, 1);
    // Let the line reach the end, fade it out, then reset it for the next load.
    clearTimeout(loadFade);
    loadFade = setTimeout(() => {
      paintLoad(1, 0);
      loadFade = setTimeout(() => {
        for (const el of loadEls) { el.firstChild.style.transition = 'none'; el.firstChild.style.width = '0'; }
        void loadIn.offsetWidth;
        for (const el of loadEls) el.firstChild.style.transition = '';
      }, 320);
    }, 200);
  }
  const onLoadUpdated = (id, info, t) => {
    if (!t.active || t.windowId !== windowId) return;
    if (info.status === 'loading') startLoad();
    else if (info.status === 'complete') endLoad();
  };
  const onLoadActivated = info => {
    if (info.windowId !== windowId) return;
    chrome.tabs.get(info.tabId, t => {
      if (chrome.runtime.lastError || !t) return;
      if (t.status === 'loading') startLoad(); else endLoad();
    });
  };
  chrome.tabs.onUpdated.addListener(onLoadUpdated);
  chrome.tabs.onActivated.addListener(onLoadActivated);
  disposers.push(() => {
    chrome.tabs.onUpdated.removeListener(onLoadUpdated);
    chrome.tabs.onActivated.removeListener(onLoadActivated);
    clearTimeout(loadFade);
    cancelAnimationFrame(loadRaf);
  });

  // ---- Downloads ----
  const dlBtn = barButton('ocw-dl', 'Downloads',
    '<svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ocw-ring-t" cx="14" cy="14" r="10.5"/>' +
    '<circle class="ocw-ring-a" cx="14" cy="14" r="10.5" pathLength="100" stroke-dasharray="0 100"/>' +
    '<path class="ocw-dl-arrow" d="M14 9.5v7M11 13.8l3 3 3-3"/><path class="ocw-dl-check" d="M10.3 14.3l2.5 2.5 4.9-5.2"/></svg>');
  dlBtn.dataset.state = 'idle';
  let dlShown = false;
  let dlDone = 0;
  let dlActive = 0;
  let dlDoneTimer = null;
  const ringArc = dlBtn.querySelector('.ocw-ring-a');
  const basename = it => (it.filename || '').split(/[\\/]/).pop() || (it.url || '').split('/').pop().split('?')[0] || 'download';
  function fmtBytes(n, unitOf) {
    const u = unitOf >= 1e9 ? [1e9, 'GB'] : unitOf >= 1e6 ? [1e6, 'MB'] : [1e3, 'KB'];
    return [(n / u[0]).toFixed(u[1] === 'KB' ? 0 : 1), u[1]];
  }
  function dlMeta(it) {
    if (it.paused) return 'Paused';
    const tot = it.totalBytes > 0 ? it.totalBytes : 0;
    let s;
    if (tot) { const a = fmtBytes(it.bytesReceived, tot); const b = fmtBytes(tot, tot); s = `${a[0]} of ${b[0]} ${b[1]}`; }
    else { const a = fmtBytes(it.bytesReceived, it.bytesReceived || 1e6); s = `${a[0]} ${a[1]}`; }
    const end = it.estimatedEndTime ? Date.parse(it.estimatedEndTime) : 0;
    if (end) {
      const sec = Math.max(0, Math.round((end - Date.now()) / 1000));
      s += ' · ' + (sec < 90 ? sec + ' s left' : Math.round(sec / 60) + ' min left');
    }
    return s;
  }
  function dlRow(it) {
    const r = h('div', 'ocw-pop-row ocw-dlr');
    r.setAttribute('role', 'menuitem');
    const name = basename(it);
    const ic = h('span', 'ocw-dl-ic');
    const letter = () => { ic.textContent = (name[0] || '?').toUpperCase(); };
    if (/^https?:/.test(it.url || '')) {
      const img = Object.assign(document.createElement('img'), { alt: '', src: 'chrome://favicon2/?size=32&pageUrl=' + encodeURIComponent(it.url) });
      img.onerror = () => { img.remove(); letter(); };
      ic.appendChild(img);
    } else letter();
    const body = h('span', 'ocw-dl-body');
    body.appendChild(Object.assign(h('span', 'ocw-dl-name'), { textContent: name }));
    const end = h('span', 'ocw-dl-end');
    if (it.state === 'in_progress') {
      const pct = it.totalBytes > 0 ? Math.min(100, it.bytesReceived / it.totalBytes * 100) : 0;
      const track = h('span', 'ocw-dl-track', '<i></i>');
      track.firstChild.style.width = pct.toFixed(1) + '%';
      body.append(track, Object.assign(h('span', 'ocw-dl-meta'), { textContent: dlMeta(it) }));
      const x = h('button', 'ocw-dl-x', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5"/></svg>');
      x.type = 'button';
      x.title = 'Cancel download';
      x.setAttribute('aria-label', 'Cancel download');
      x.addEventListener('click', e => { e.stopPropagation(); chrome.downloads.cancel(it.id, () => syncDl()); });
      end.appendChild(x);
    } else if (it.state === 'complete') {
      const sz = it.fileSize > 0 ? fmtBytes(it.fileSize, it.fileSize) : null;
      body.appendChild(Object.assign(h('span', 'ocw-dl-meta'), { textContent: it.exists === false ? 'File removed' : (sz ? sz[0] + ' ' + sz[1] : 'Done') }));
      end.innerHTML = '<svg class="ocw-dl-ok" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.4l2.3 2.3 4.7-5"/></svg>';
      if (it.exists !== false) {
        r.addEventListener('click', () => {
          closePop();
          try { chrome.downloads.open(it.id); } catch { chrome.downloads.show(it.id); }
        });
      }
    } else {
      body.appendChild(Object.assign(h('span', 'ocw-dl-meta'), { textContent: 'Interrupted' }));
    }
    r.append(ic, body, end);
    r.addEventListener('mouseenter', () => setHot(popRows().indexOf(r)));
    return r;
  }
  function drawDl() {
    chrome.downloads.search({ orderBy: ['-startTime'], limit: 5 }, items => {
      if (popOwner !== 'dl') return;
      const keep = hot;
      pop.textContent = '';
      if (!items || !items.length) pop.appendChild(h('div', 'ocw-pop-empty', 'No recent downloads'));
      else { for (const it of items) pop.appendChild(dlRow(it)); pop.appendChild(h('div', 'ocw-pop-sep')); }
      pop.appendChild(menuRow('Show all downloads', 'Ctrl J', () => openUrl('vivaldi://downloads')));
      setHot(keep);
      placePop();
    });
  }
  function syncDl() {
    chrome.downloads.search({ state: 'in_progress' }, items => {
      items = items || [];
      dlActive = items.length;
      const done = Date.now() < dlDone;
      const show = dlActive > 0 || done || popOwner === 'dl';
      dlBtn.dataset.state = dlActive ? 'active' : done ? 'done' : 'idle';
      const known = items.filter(i => i.totalBytes > 0);
      const tot = known.reduce((s, i) => s + i.totalBytes, 0);
      const got = known.reduce((s, i) => s + i.bytesReceived, 0);
      dlBtn.dataset.ind = String(dlActive > 0 && !tot);
      ringArc.setAttribute('stroke-dasharray', (done && !dlActive ? 100 : tot ? Math.max(2, got / tot * 100) : 25) + ' 100');
      if (show !== dlShown) {
        dlShown = show;
        if (!show) dlBtn.remove();
        mount();
        render();
      }
      if (popOwner === 'dl') drawDl();
      dlPollSync();
    });
  }
  dlBtn.addEventListener('click', () => {
    if (popOwner === 'dl') { closePop(); return; }
    openPop('dl', dlBtn, 300, () => {});
    drawDl();
  });
  const onDlChanged = d => {
    if (d.state && d.state.current === 'complete') {
      dlDone = Date.now() + 4000;
      clearTimeout(dlDoneTimer);
      dlDoneTimer = setTimeout(syncDl, 4100);
    }
    syncDl();
  };
  chrome.downloads.onCreated.addListener(syncDl);
  chrome.downloads.onChanged.addListener(onDlChanged);
  // Byte counts do not raise events, so poll, but only while something is downloading.
  let dlPoll = 0;
  function dlPollSync() {
    if (dlActive && !dlPoll) dlPoll = setInterval(syncDl, 1000);
    else if (!dlActive && dlPoll) { clearInterval(dlPoll); dlPoll = 0; }
  }
  disposers.push(() => {
    chrome.downloads.onCreated.removeListener(syncDl);
    chrome.downloads.onChanged.removeListener(onDlChanged);
    clearInterval(dlPoll);
    dlPoll = 0;
    clearTimeout(dlDoneTimer);
    dlBtn.remove();
  });
  syncDl();

  // ---- Ad and tracker shield (Vivaldi content blocker) ----
  const cbApi = vivaldi && vivaldi.contentBlocking;
  const cbCall = (name, ...args) => new Promise(res => {
    try { cbApi[name](...args, v => { void chrome.runtime.lastError; res(v); }); } catch { res(undefined); }
  });
  const SHIELD_PATH = 'M7 1.8 11.5 3.5v3.3c0 2.6-1.9 4.6-4.5 5.4C4.4 11.4 2.5 9.4 2.5 6.8V3.5z';
  const shieldBtn = barButton('ocw-shield', 'Ads and trackers',
    `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="${SHIELD_PATH}"/><path class="ocw-sh-strike" d="M2.5 2.5l9 9"/></svg><i class="ocw-sh-dot"></i>`);
  disposers.push(() => shieldBtn.remove());
  let shieldShown = false;
  let sh = { tabId: null, host: '', url: '', total: 0, ads: 0, trackers: 0, off: false, level: '' };
  let shToday = null;
  let levelNames = null;
  let shSeq = 0;
  async function loadLevels() {
    if (levelNames) return;
    const d = await cbCall('getBlockingCategoriesDetails', 'ad_blocking');
    levelNames = {};
    (d || []).forEach(x => { levelNames[x.blocking_category] = x.name; });
  }
  function setShield(show) {
    shieldBtn.dataset.off = String(sh.off);
    shieldBtn.dataset.hit = String(show && sh.total > 0 && !sh.off);
    shieldBtn.title = show ? (sh.off ? 'Blocking is off for ' + sh.host : sh.total + ' blocked on this page') : '';
    if (show !== shieldShown) {
      shieldShown = show;
      if (!show) {
        if (popOwner === 'shield') closePop();
        shieldBtn.remove();
      }
      mount();
      render();
    }
    if (show && popOwner === 'shield') drawShield();
  }
  async function refreshShield() {
    // The window id arrives asynchronously at startup.
    if (windowId == null) { clearTimeout(shTimer); shTimer = setTimeout(refreshShield, 150); return; }
    const my = ++shSeq;
    const t = await activeTab();
    // Only real web pages are filtered; internal, extension and file pages get no shield.
    if (!cbApi || !t || !/^https?:\/\//.test(t.url || '')) { sh.tabId = null; setShield(false); return; }
    const [info, eff] = await Promise.all([
      cbCall('getBlockedUrlsInfo', [t.id]),
      cbCall('getEffectiveBlockingCategories', t.url),
    ]);
    await loadLevels();
    if (my !== shSeq) return;
    const i = info && info[0];
    const total = (i && i.total_blocked_count) || 0;
    const ads = ((((i && i.total_blocked_per_purpose) || []).find(p => p.purpose === 'ads')) || {}).count || 0;
    const grp = (eff || []).find(g => g.group === 'ad_blocking');
    const cat = grp && grp.selected_category && grp.selected_category.blocking_category;
    sh = {
      tabId: t.id, url: t.url, host: new URL(t.url).hostname, total, ads, trackers: Math.max(0, total - ads),
      off: !!grp && !cat, level: (levelNames && levelNames[cat]) || '',
    };
    setShield(true);
  }
  let shTimer = null;
  const scheduleShield = () => { clearTimeout(shTimer); shTimer = setTimeout(refreshShield, 120); };
  async function toggleSite() {
    if (!sh.tabId) return;
    const { tabId, host } = sh;
    // Same calls as Vivaldi's own site-info "Off" choice: an empty category override switches blocking
    // off for this host only; omitting the category removes the override (back to the global level).
    if (sh.off) await cbCall('overrideBlockingCategoryForDomain', 'ad_blocking', host);
    else await cbCall('overrideBlockingCategoryForDomain', 'ad_blocking', host, {});
    sh.off = !sh.off;
    sh.total = sh.ads = sh.trackers = 0;
    setShield(true);
    chrome.tabs.reload(tabId);
  }
  async function drawShield() {
    const my = ++shSeq;
    const st = await cbCall('getAdBlockingStats', 1);
    if (my !== shSeq && popOwner !== 'shield') return;
    if (st && st.total_blocked_per_purpose) shToday = st.total_blocked_per_purpose.reduce((a, p) => a + p.count, 0);
    if (popOwner !== 'shield') return;
    const keep = hot;
    pop.textContent = '';
    const icon = `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="${SHIELD_PATH}"/><path class="ocw-sh-strike" d="M2.5 2.5l9 9"/></svg>`;
    const top = h('div', 'ocw-pop-row ocw-sh-top');
    top.dataset.off = String(sh.off);
    top.setAttribute('role', 'menuitemcheckbox');
    top.setAttribute('aria-checked', String(!sh.off));
    top.append(h('span', 'ocw-sh-ico', icon));
    const col = h('span', 'ocw-sh-col');
    col.append(Object.assign(h('span', 'ocw-sh-title'), { textContent: 'Blocking on ' + sh.host }),
      Object.assign(h('span', 'ocw-sh-sub'), { textContent: sh.off ? 'Off' : (sh.level || 'On') }));
    const tg = h('span', 'ocw-sh-toggle', '<i></i>');
    tg.dataset.on = String(!sh.off);
    top.append(col, tg);
    top.addEventListener('click', toggleSite);
    top.addEventListener('mouseenter', () => setHot(popRows().indexOf(top)));
    pop.appendChild(top);
    const big = h('div', 'ocw-sh-big');
    big.append(Object.assign(h('span', 'ocw-sh-num'), { textContent: String(sh.total) }),
      Object.assign(h('span', 'ocw-sh-numl'), { textContent: 'blocked on this page' }));
    pop.appendChild(big);
    // Vivaldi files every blocked request under one purpose, so no ads/trackers split is shown.
    pop.appendChild(h('div', 'ocw-pop-sep'));
    const td = h('div', 'ocw-sh-line');
    td.append(Object.assign(h('span', 'ocw-pop-l'), { textContent: 'Blocked today' }),
      Object.assign(h('span', 'ocw-sh-bn'), { textContent: shToday == null ? '\u2013' : String(shToday) }));
    pop.appendChild(td);
    const lv = menuRow('Blocking level', '', () => openUrl('vivaldi://settings/privacy'));
    lv.querySelector('.ocw-pop-k').textContent = sh.off ? 'Off' : (sh.level || '');
    lv.querySelector('.ocw-pop-k').classList.add('ocw-sh-lvl');
    lv.appendChild(h('span', 'ocw-sh-chev', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3l3 3-3 3"/></svg>'));
    pop.appendChild(lv);
    setHot(keep);
    placePop();
  }
  shieldBtn.addEventListener('click', () => {
    if (popOwner === 'shield') { closePop(); return; }
    openPop('shield', shieldBtn, 290, () => {});
    drawShield();
  });
  if (cbApi) {
    const onBlocked = ids => { if (Array.isArray(ids) ? ids.includes(sh.tabId) : true) scheduleShield(); };
    cbApi.onUrlsBlocked.addListener(onBlocked);
    cbApi.onBlockingCategoryOverrideChanged.addListener(scheduleShield);
    cbApi.onGlobalBlockingCategoryChanged.addListener(scheduleShield);
    const onShTab = (a, b, c) => {
      // onActivated(info) has no change object; onUpdated(id, change, tab) only matters for the active tab.
      if (b === undefined || c === undefined) { scheduleShield(); return; }
      if (c.active && (b.status || b.url)) scheduleShield();
    };
    chrome.tabs.onActivated.addListener(onShTab);
    chrome.tabs.onUpdated.addListener(onShTab);
    disposers.push(() => {
      cbApi.onUrlsBlocked.removeListener(onBlocked);
      cbApi.onBlockingCategoryOverrideChanged.removeListener(scheduleShield);
      cbApi.onGlobalBlockingCategoryChanged.removeListener(scheduleShield);
      chrome.tabs.onActivated.removeListener(onShTab);
      chrome.tabs.onUpdated.removeListener(onShTab);
      clearTimeout(shTimer);
    });
    refreshShield();
  }

  // ---- Main menu ----
  const moreBtn = barButton('ocw-more', 'Menu',
    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.2" cy="8" r="1.15"/><circle cx="8" cy="8" r="1.15"/><circle cx="12.8" cy="8" r="1.15"/></svg>');
  disposers.push(() => moreBtn.remove());
  // Chrome's zoom steps.
  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  const zoomLabel = z => Math.round(z * 100) + '%';
  async function zoomBy(dir, reset) {
    const t = await activeTab();
    if (!t) return;
    chrome.tabs.getZoom(t.id, z => {
      let next = 1;
      if (!reset) {
        let i = ZOOMS.findIndex(v => v >= z - 0.005);
        if (i < 0) i = ZOOMS.length - 1;
        const same = Math.abs(ZOOMS[i] - z) < 0.01;
        i = dir > 0 ? (same ? i + 1 : i) : i - 1;
        next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))];
      }
      chrome.tabs.setZoom(t.id, next, () => {
        const v = pop.querySelector('.ocw-zv');
        if (v) v.textContent = zoomLabel(next);
      });
    });
  }
  function zoomRow() {
    const r = h('div', 'ocw-pop-row ocw-zoom',
      '<span class="ocw-pop-l">Zoom</span><span class="ocw-zctl">' +
      '<button type="button" class="ocw-zb" data-d="-1" aria-label="Zoom out"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6h6"/></svg></button>' +
      '<button type="button" class="ocw-zv" title="Reset zoom">100%</button>' +
      '<button type="button" class="ocw-zb" data-d="1" aria-label="Zoom in"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6h6M6 3v6"/></svg></button></span>');
    r.setAttribute('role', 'menuitem');
    r.addEventListener('mouseenter', () => setHot(popRows().indexOf(r)));
    r.querySelectorAll('.ocw-zb').forEach(b => b.addEventListener('click', () => zoomBy(Number(b.dataset.d))));
    r.querySelector('.ocw-zv').addEventListener('click', () => zoomBy(0, true));
    activeTab().then(t => t && chrome.tabs.getZoom(t.id, z => { const v = r.querySelector('.ocw-zv'); if (v) v.textContent = zoomLabel(z); }));
    return r;
  }
  function drawMenu() {
    const add = (...a) => pop.appendChild(menuRow(...a));
    const sep = () => pop.appendChild(h('div', 'ocw-pop-sep'));
    add('New tab', 'Ctrl T', () => newTab());
    add('New window', 'Ctrl N', () => chrome.windows.create({}));
    add('New private window', 'Ctrl Shift N', () => chrome.windows.create({ incognito: true }));
    add('Reopen closed tab', 'Ctrl Shift T', () => chrome.sessions.restore());
    sep();
    add('History', 'Ctrl H', () => openUrl('vivaldi://history'));
    add('Downloads', 'Ctrl J', () => openUrl('vivaldi://downloads'));
    add('Bookmarks', 'Ctrl B', () => openUrl('vivaldi://bookmarks'));
    add('Extensions', '', () => (window.__ocwExt ? window.__ocwExt.open() : openUrl('vivaldi://extensions')));
    add('Ads and trackers…', '', () => { openPop('shield', document.querySelector('.ocw-more') || shieldBtn, 290, () => {}); drawShield(); });
    sep();
    pop.appendChild(zoomRow());
    add('Print…', 'Ctrl P', async () => {
      const t = await activeTab();
      // No print API in the UI; ask the page itself (fails quietly on internal or error pages).
      if (t) chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => window.print() }).catch(() => {});
    });
    add('Change wallpaper…', '', () => { const i = start.querySelector('.ocw-st-wallctl input'); if (i) i.click(); });
    add('All shortcuts', '?', () => { if (window.__ocwKeys) window.__ocwKeys.open(); });
    add('Settings', 'Ctrl F12', () => openUrl('vivaldi://settings'));
  }
  moreBtn.addEventListener('click', () => {
    if (popOwner === 'menu') { closePop(); return; }
    openPop('menu', moreBtn, 250, drawMenu);
  });

  // ---- Split view (Figma "Split B - Cards") ---------------------------------
  // Built on Vivaldi's native tiling: a tab is tiled when its vivExtData carries
  // { tiling: { id, layout, type, index } }; tabs sharing an id form one tile set.
  // Vivaldi renders the tiles; we only write that data and restyle the result as cards.
  const queryTabs = () => new Promise(r => chrome.tabs.query({ windowId }, t => r(t || [])));
  // The browser merges vivExtData by top-level key: send only the changed keys, and null to delete one.
  async function setExt(id, patch) {
    const body = {};
    for (const k of Object.keys(patch)) body[k] = patch[k] === undefined ? null : patch[k];
    await new Promise(r => chrome.tabs.update(id, { vivExtData: JSON.stringify(body) }, () => { void chrome.runtime.lastError; r(); }));
  }
  const groupOf = (tabs, tg) => tabs.filter(x => { const g = tilingOf(x); return g && g.id === tg.id; })
    .sort((a, b) => tilingOf(a).index - tilingOf(b).index);
  // Drop one tab from its tile set (or the whole set when only two remain).
  async function leaveTiles(tabs, id) {
    const t = tabs.find(x => x.id === id);
    const tg = t && tilingOf(t);
    if (!tg) return;
    const g = groupOf(tabs, tg);
    // Clear both halves together, as Vivaldi does; one tab alone left tiled would be re-indexed by the UI.
    if (g.length <= 2) { await Promise.all(g.map(x => setExt(x.id, { tiling: undefined }))); return; }
    await setExt(id, { tiling: undefined });
    let i = 0;
    for (const x of g.filter(y => y.id !== id)) await setExt(x.id, { tiling: { ...tilingOf(x), index: i++ } });
  }
  async function splitTabs(leftId, rightId) {
    if (leftId == null || rightId == null || leftId === rightId) return false;
    let tabs = await queryTabs();
    await leaveTiles(tabs, leftId);
    tabs = await queryTabs();
    await leaveTiles(tabs, rightId);
    const tid = crypto.randomUUID();
    await setExt(leftId, { tiling: { layout: 'row', type: 'selection', id: tid, index: 0 } });
    await setExt(rightId, { tiling: { layout: 'row', type: 'selection', id: tid, index: 1 } });
    chrome.tabs.update(leftId, { active: true });
    return true;
  }
  async function currentTab() { return (await queryTabs()).find(t => t.active); }
  // Most recently used other tab, tracked from activation order.
  let mru = [];
  // While a Ctrl+Tab session runs (and while Vivaldi's own cycling lands) activations are not real use.
  const onMru = info => { if (info.windowId === windowId && !(qw.session || Date.now() < qw.t0 + 400)) mru = [info.tabId, ...mru.filter(x => x !== info.tabId)].slice(0, 20); };
  chrome.tabs.onActivated.addListener(onMru);
  const onMruGone = id => { mru = mru.filter(x => x !== id); };
  chrome.tabs.onRemoved.addListener(onMruGone);
  disposers.push(() => { chrome.tabs.onActivated.removeListener(onMru); chrome.tabs.onRemoved.removeListener(onMruGone); });
  async function splitWithRecent() {
    const tabs = await queryTabs();
    const cur = tabs.find(t => t.active);
    if (!cur) return false;
    const curTg = tilingOf(cur);
    const ok = t => t.id !== cur.id && !(t.url || '').startsWith('chrome-extension://') && !(curTg && tilingOf(t) && tilingOf(t).id === curTg.id);
    let other = mru.map(id => tabs.find(t => t.id === id)).find(t => t && ok(t));
    if (!other) other = tabs.find(t => t.index === cur.index + 1 && ok(t)) || tabs.find(t => t.index === cur.index - 1 && ok(t));
    return other ? splitTabs(cur.id, other.id) : false;
  }
  async function closeSplit() {
    const cur = await currentTab();
    const tg = cur && tilingOf(cur);
    if (!tg) return false;
    const tabs = await queryTabs();
    await Promise.all(groupOf(tabs, tg).map(x => setExt(x.id, { tiling: undefined })));
    return true;
  }
  // x on a card: that half leaves the split and the other tab stays active.
  async function closeHalf(id) {
    const tabs = await queryTabs();
    const t = tabs.find(x => x.id === id);
    const tg = t && tilingOf(t);
    if (!tg) return;
    const other = groupOf(tabs, tg).find(x => x.id !== id);
    await leaveTiles(tabs, id);
    if (other) chrome.tabs.update(other.id, { active: true });
  }
  async function swapSides(id) {
    const tabs = await queryTabs();
    const t = tabs.find(x => x.id === id);
    const tg = t && tilingOf(t);
    if (!tg) return;
    const g = groupOf(tabs, tg);
    if (g.length !== 2) return;
    const [a, b] = g;
    await setExt(a.id, { tiling: { ...tilingOf(a), index: tilingOf(b).index } });
    await setExt(b.id, { tiling: { ...tilingOf(b), index: tilingOf(a).index } });
  }
  // Put another tab into this tab's slot of the split; the old tab leaves the split untouched.
  async function replaceHalf(oldId, newId) {
    if (oldId === newId) return;
    let tabs = await queryTabs();
    if (tilingOf(tabs.find(x => x.id === newId) || {})) { await leaveTiles(tabs, newId); tabs = await queryTabs(); }
    const old = tabs.find(x => x.id === oldId);
    const tg = old && tilingOf(old);
    if (!tg) return;
    // Write both at once so the set never holds a lone tiled tab.
    await Promise.all([setExt(newId, { tiling: { ...tg } }), setExt(oldId, { tiling: undefined })]);
    chrome.tabs.update(newId, { active: true });
  }
  // Tab picker for one half of the split: type to filter, Enter or click to put it there.
  let spPick = null;
  function closeSpPick() {
    if (!spPick) return;
    spPick.el.remove();
    document.removeEventListener('mousedown', spPick.out, true);
    spPick = null;
  }
  async function openSpPick(id, anchor) {
    closeSpPick();
    const tabs = await queryTabs();
    const me = tabs.find(x => x.id === id);
    const tg = me && tilingOf(me);
    if (!tg) return;
    const inSet = new Set(groupOf(tabs, tg).map(x => x.id));
    const rank = x => { const i = mru.indexOf(x.id); return i < 0 ? 999 + x.index : i; };
    const pool = tabs.filter(x => !inSet.has(x.id) && !(x.url || '').startsWith('chrome-extension://')).sort((a, b) => rank(a) - rank(b));
    const el = h('div', 'ocw-sp-pick');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Choose a tab for this side');
    const input = Object.assign(document.createElement('input'), { className: 'ocw-sp-pick-in', placeholder: 'Put a tab here…', spellcheck: false });
    const list = h('div', 'ocw-sp-pick-list');
    list.setAttribute('role', 'listbox');
    el.append(input, list);
    let shown = [], sel = 0;
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = pool.filter(x => !q || (label(x) + ' ' + (x.url || '')).toLowerCase().includes(q)).slice(0, 12);
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.textContent = '';
      if (!shown.length) { list.appendChild(h('div', 'ocw-sp-pick-empty', 'No other tabs')); return; }
      shown.forEach((x, i) => {
        const row = h('div', 'ocw-sp-pick-row');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(i === sel));
        const fav = favOf(x);
        if (fav) row.appendChild(Object.assign(document.createElement('img'), { src: fav, alt: '' }));
        row.appendChild(Object.assign(document.createElement('span'), { textContent: label(x) }));
        row.addEventListener('mouseenter', () => { sel = i; [...list.children].forEach((c, j) => c.setAttribute('aria-selected', String(j === sel))); });
        row.addEventListener('click', () => { closeSpPick(); replaceHalf(id, x.id); });
        list.appendChild(row);
      });
    };
    input.addEventListener('input', () => { sel = 0; draw(); });
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); closeSpPick(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; draw(); } }
      else if (e.key === 'Enter') { e.preventDefault(); const x = shown[sel]; if (x) { closeSpPick(); replaceHalf(id, x.id); } }
    });
    draw();
    document.body.appendChild(el);
    // Open above the anchor (the card's bottom-right header), kept inside the window.
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, ht = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    el.style.top = Math.max(8, r.top - ht - 6) + 'px';
    const out = e => { if (!el.contains(e.target)) closeSpPick(); };
    document.addEventListener('mousedown', out, true);
    spPick = { el, out };
    window.focus();
    input.focus({ preventScroll: true });
  }
  disposers.push(closeSpPick);
  // Ctrl+Alt+S: split with the recent tab; when already split, pick what goes in the other half.
  async function splitOrPick() {
    const tabs = await queryTabs();
    const cur = tabs.find(t => t.active);
    const tg = cur && tilingOf(cur);
    if (!tg) return splitWithRecent();
    const other = groupOf(tabs, tg).find(x => x.id !== cur.id);
    const head = other && document.querySelector(`.ocw-split-head[data-id="${other.id}"]`);
    if (head) openSpPick(other.id, head);
    return true;
  }
  async function focusSide(dir) {
    const tabs = await queryTabs();
    const cur = tabs.find(t => t.active);
    const tg = cur && tilingOf(cur);
    if (!tg) return false;
    const g = groupOf(tabs, tg);
    const i = g.findIndex(x => x.id === cur.id) + dir;
    if (i < 0 || i >= g.length) return false;
    chrome.tabs.update(g[i].id, { active: true });
    return true;
  }
  window.__ocwSplit = { split: splitTabs, splitWithRecent, splitOrPick, replace: replaceHalf, pick: openSpPick, close: closeSplit, closeHalf, swap: swapSides, focus: focusSide, mru: () => mru.slice() };
  disposers.push(() => { delete window.__ocwSplit; });

  // Shortcuts. Ctrl+Shift+S is taken by Vivaldi (Toggle Footer), so the split combo is Ctrl+Alt+S.
  // With the page focused the UI sees no key events; Vivaldi forwards every combo through
  // tabsPrivate.onKeyboardShortcut, so listen to both and de-duplicate.
  const SPLIT_KEYS = {
    'Ctrl+Alt+S': () => splitOrPick(),
    'Ctrl+Shift+X': () => closeSplit(),
    'Ctrl+Alt+Left': () => focusSide(-1),
    'Ctrl+Alt+Right': () => focusSide(1),
  };
  let lastKey = { combo: '', at: 0 };
  function runCombo(combo) {
    const fn = SPLIT_KEYS[combo];
    if (!fn) return false;
    const now = Date.now();
    if (lastKey.combo === combo && now - lastKey.at < 250) return true;
    lastKey = { combo, at: now };
    fn();
    return true;
  }
  const comboOf = e => {
    if (!e.ctrlKey || e.metaKey) return '';
    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key.replace(/^Arrow/, '');
    return 'Ctrl+' + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
  };
  const onSplitKey = e => { if (runCombo(comboOf(e))) { e.preventDefault(); e.stopPropagation(); } };
  document.addEventListener('keydown', onSplitKey, true);
  const onVivKey = (win, combo) => { if (win === windowId) runCombo(combo); };
  try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onVivKey); } catch { /* no forwarded shortcuts */ }
  disposers.push(() => {
    document.removeEventListener('keydown', onSplitKey, true);
    try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onVivKey); } catch { /* ignore */ }
  });
  window.__ocwSplitKeys = Object.keys(SPLIT_KEYS);
  disposers.push(() => { delete window.__ocwSplitKeys; });

  // Mini header floating at the bottom-right of each card.
  const SP_SWAP = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 5h8.5M9 3l2 2-2 2M11.5 9H3M5 7 3 9l2 2"/></svg>';
  const SP_X = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M4 4l6 6M10 4l-6 6"/></svg>';
  function splitHead() {
    const head = h('div', 'ocw-split-head',
      `<button type="button" class="ocw-sp-name" data-act="pick" title="Change tab on this side" aria-label="Change tab on this side"><img class="ocw-sp-fav" alt=""><span class="ocw-sp-title"></span><svg class="ocw-sp-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 6.2 5 3.8l2.5 2.4"/></svg></button>` +
      `<button type="button" class="ocw-sp-btn" data-act="swap" title="Swap sides" aria-label="Swap sides">${SP_SWAP}</button>` +
      `<button type="button" class="ocw-sp-btn" data-act="close" title="Close split for this page" aria-label="Close split for this page">${SP_X}</button>`);
    head.querySelector('img').onerror = e => { e.target.style.display = 'none'; };
    head.addEventListener('mousedown', e => e.stopPropagation());
    head.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      e.stopPropagation();
      const id = Number(head.dataset.id);
      if (b.dataset.act === 'pick') openSpPick(id, head);
      else if (b.dataset.act === 'swap') swapSides(id); else closeHalf(id);
    });
    return head;
  }
  const SPLIT_VIEW = '#webpage-stack > .tiled.visible .webpageview.tiled[data-id]';
  let splitRaf = 0;
  function scheduleSplitSync() {
    if (splitRaf) return;
    splitRaf = requestAnimationFrame(() => { splitRaf = 0; syncSplit(); });
  }
  function syncSplit() {
    for (const v of document.querySelectorAll(SPLIT_VIEW)) {
      let head = v.querySelector(':scope > .ocw-split-head');
      if (!head) { head = splitHead(); v.appendChild(head); }
      const id = Number(v.dataset.id);
      const t = tabsById.get(id);
      if (head.dataset.id !== String(id)) head.dataset.id = String(id);
      if (!t) continue;
      const name = label(t);
      const tt = head.querySelector('.ocw-sp-title');
      if (tt.textContent !== name) tt.textContent = name;
      const img = head.querySelector('img');
      const src = t.favIconUrl || '';
      if (img.getAttribute('src') !== src) { img.style.display = src ? '' : 'none'; if (src) img.src = src; else img.removeAttribute('src'); }
    }
    for (const hd of document.querySelectorAll('.ocw-split-head')) {
      if (!hd.parentElement || !hd.parentElement.matches('#webpage-stack > .tiled.visible .webpageview.tiled')) hd.remove();
    }
  }
  disposers.push(() => { cancelAnimationFrame(splitRaf); document.querySelectorAll('.ocw-split-head').forEach(x => x.remove()); });
  scheduleSplitSync();

  // Window controls live in the top edge of the frame, beside the drag strip.
  document.body.appendChild(controls);
  disposers.push(() => controls.remove());

  // ---- Start page (Figma "Start S4 - Minimal + continue") -----------------
  // Vivaldi draws its start page inside this same UI document, so we lay our own
  // view over it and keep the native one mounted (hidden) as a data source.
  const start = document.createElement('div');
  start.className = 'ocw-start';
  start.innerHTML = `
    <div class="ocw-st-inner">
      <p class="ocw-st-clock" aria-hidden="true"><span class="ocw-st-time"></span><span class="ocw-st-ampm"></span></p>
      <p class="ocw-st-meta"></p>
      <form class="ocw-st-search" role="search">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 13.5 13.5"/></svg>
        <input type="text" name="q" placeholder="Search or type a URL" aria-label="Search or type a URL" spellcheck="false" autocomplete="off">
        <span class="ocw-st-kbd" aria-hidden="true">Ctrl K</span>
      </form>
      <section class="ocw-st-continue" aria-labelledby="ocw-st-continue-h">
        <h2 id="ocw-st-continue-h">Continue</h2>
        <div class="ocw-st-list"></div>
      </section>
    </div>
    <div class="ocw-st-wallctl">
      <button type="button" class="ocw-st-wallbtn" data-act="pick" aria-label="Change wallpaper" title="Change wallpaper">Change wallpaper</button>
      <button type="button" class="ocw-st-wallbtn" data-act="none" aria-label="Remove wallpaper" title="Remove wallpaper">Remove</button>
      <input type="file" accept="image/*" hidden>
    </div>`;
  const stForm = start.querySelector('form');
  const stInput = start.querySelector('input');
  const favicon = url => 'chrome://favicon2/?size=32&pageUrl=' + encodeURIComponent(url);
  const activeTab = () => new Promise(r => chrome.tabs.query({ windowId, active: true }, t => r(t[0])));
  async function go(url, background) {
    if (background) { chrome.tabs.create({ windowId, url, active: false }); return; }
    const t = await activeTab();
    if (t) chrome.tabs.update(t.id, { url });
  }
  const looksLikeUrl = q => /^[a-z][a-z0-9+.-]*:\/\//i.test(q) || /^(localhost|[^\s/]+\.[a-z]{2,})(:\d+)?(\/\S*)?$/i.test(q);
  stForm.addEventListener('submit', async e => {
    e.preventDefault();
    const q = stInput.value.trim();
    if (!q) return;
    if (looksLikeUrl(q)) { go(/^[a-z][a-z0-9+.-]*:\/\//i.test(q) ? q : 'https://' + q); return; }
    try {
      const engines = await vivaldi.searchEngines.getTemplateUrls();
      const req = await vivaldi.searchEngines.getSearchRequest(engines.defaultSpeeddials, q);
      go(req.url);
    } catch { go('https://www.startpage.com/do/search?q=' + encodeURIComponent(q)); }
  });

  // Wallpaper: a user image (stored downscaled in chrome.storage.local), the bundled
  // default (ocw-wallpaper.jpg next to window.html), or none.
  // The UI document has no localStorage; chrome.storage.local is async, so keep a copy.
  const WALL_KEY = 'ocw-wallpaper';
  let wallValue = null;
  const setWall = v => { wallValue = v; chrome.storage.local.set({ [WALL_KEY]: v }); applyWall(); };
  function applyWall() {
    const v = wallValue;
    const src = v === 'none' ? '' : (v || 'ocw-wallpaper.jpg');
    start.style.setProperty('--ocw-wall', src ? `url("${src}")` : 'none');
    start.classList.toggle('ocw-has-wall', !!src);
  }
  function downscale(file) {
    return new Promise((ok, ko) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 2560 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        ok(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = ko;
      img.src = URL.createObjectURL(file);
    });
  }
  const wallInput = start.querySelector('.ocw-st-wallctl input');
  start.querySelector('[data-act="pick"]').addEventListener('click', () => wallInput.click());
  start.querySelector('[data-act="none"]').addEventListener('click', () => setWall('none'));
  wallInput.addEventListener('change', async () => {
    const f = wallInput.files && wallInput.files[0];
    wallInput.value = '';
    if (!f) return;
    try { setWall(await downscale(f)); }
    catch { /* unreadable image: keep the current wallpaper */ }
  });
  applyWall();
  chrome.storage.local.get(WALL_KEY, r => { wallValue = (r && r[WALL_KEY]) || null; applyWall(); });

  function renderMeta() {
    // Big clock (Figma 114:351 D2): 12-hour time with a small AM/PM.
    const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date());
    start.querySelector('.ocw-st-time').textContent = parts.filter(p => p.type !== 'dayPeriod').map(p => p.value).join('').trim();
    start.querySelector('.ocw-st-ampm').textContent = (parts.find(p => p.type === 'dayPeriod') || {}).value || '';
    const date = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
    // Read the temperature from Vivaldi's own (hidden) weather widget.
    const w = document.querySelector('.startpage .Dashboard-WeatherWidget');
    // Use the element that holds only the temperature; the widget's full text runs the date into it.
    const el = w && [...w.querySelectorAll('*')].find(e => !e.children.length && /^-?\d+\s*°\s*[CF]$/.test(e.textContent.trim()));
    const m = el && el.textContent.trim().match(/(-?\d+)/);
    start.querySelector('.ocw-st-meta').textContent = m ? `${date}  ·  ${m[1]}°` : date;
  }

  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'now';
    if (m < 60) return m + ' min';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' h';
    const d = Math.round(h / 24);
    return d === 1 ? 'yesterday' : d + ' days';
  }
  function renderContinue() {
    chrome.tabs.query({ windowId }, tabs => {
      const open = new Set(tabs.map(t => (t.url || '').split('#')[0]));
      chrome.history.search({ text: '', startTime: Date.now() - 14 * 864e5, maxResults: 80 }, items => {
        const seen = new Set();
        const picks = (items || [])
          .filter(i => /^https?:/.test(i.url))
          .sort((a, b) => b.lastVisitTime - a.lastVisitTime)
          .filter(i => { const u = i.url.split('#')[0]; if (open.has(u) || seen.has(u)) return false; seen.add(u); return true; })
          .slice(0, 3);
        const sec = start.querySelector('.ocw-st-continue');
        const list = start.querySelector('.ocw-st-list');
        list.textContent = '';
        sec.hidden = !picks.length;
        for (const i of picks) {
          const a = document.createElement('a');
          a.className = 'ocw-st-row';
          a.href = i.url;
          let host = '';
          try { host = new URL(i.url).hostname.replace(/^www\./, ''); } catch {}
          a.append(
            Object.assign(document.createElement('img'), { src: favicon(i.url), alt: '' }),
            Object.assign(document.createElement('span'), { className: 'ocw-st-t', textContent: qspClean(i.title || host) || host }),
            Object.assign(document.createElement('span'), { className: 'ocw-st-h', textContent: host }),
            Object.assign(document.createElement('span'), { className: 'ocw-st-ago', textContent: ago(i.lastVisitTime) }),
          );
          a.addEventListener('click', e => { e.preventDefault(); go(i.url, e.ctrlKey || e.metaKey); });
          a.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); go(i.url, true); } });
          list.appendChild(a);
        }
      });
    });
  }

  // Normally the block goes inside Vivaldi's internal start page. When the new tab is
  // set to a blank page (or the start page renders as a plain web view), lay it over
  // the active page view instead, as long as that tab is on a start/new tab URL.
  const START_RE = /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/;
  function mountStart() {
    let sp = window.__ocwNoNativeStart ? null : document.querySelector('#webpage-stack .webpageview.active.internal .startpage') || document.querySelector('.startpage:not(#webpage-stack .startpage)');
    if (!sp) {
      const t = [...tabsById.values()].find(x => x.active);
      if (t && START_RE.test(t.pendingUrl || t.url || '')) sp = document.querySelector('#webpage-stack .webpageview.active');
    }
    if (!sp) {
      if (start.isConnected && !start.parentElement.classList.contains('startpage')) start.remove();
      return;
    }
    if (start.parentElement !== sp) {
      // A re-injection while the start page was unmounted can leave an old overlay behind.
      sp.querySelectorAll('.ocw-start').forEach(o => { if (o !== start) o.remove(); });
      sp.appendChild(start);
      stInput.value = '';
      renderMeta(); renderContinue();
    }
  }
  // Weather/clock line refresh runs only while the start page is on screen.
  let metaTimer = 0;
  function metaSync() {
    if (start.isConnected && !metaTimer) metaTimer = setInterval(() => { if (start.isConnected) renderMeta(); else metaSync(); }, 10000); // 10 s keeps the clock within a few seconds of the minute
    else if (!start.isConnected && metaTimer) { clearInterval(metaTimer); metaTimer = 0; }
  }
  // One cheap lookup per frame: mountStart bails out unless the start page needs our block.
  uiWatch(() => { mountStart(); metaSync(); });
  const onStartActivated = () => { mountStart(); if (start.isConnected) { renderMeta(); renderContinue(); } };
  // Keep the fallback overlay in step with navigation without waiting for a bar render.
  const onStartUpdated = (id, change, tab) => { if (tab && tab.windowId === windowId && ('url' in change || 'status' in change)) { tabsById.set(id, tab); mountStart(); } };
  chrome.tabs.onUpdated.addListener(onStartUpdated);
  disposers.push(() => chrome.tabs.onUpdated.removeListener(onStartUpdated));
  chrome.tabs.onActivated.addListener(onStartActivated);
  // The weather widget fills in after the page mounts; refresh the line once it does.
  disposers.push(() => { chrome.tabs.onActivated.removeListener(onStartActivated); clearInterval(metaTimer); metaTimer = 0; start.remove(); });
  setTimeout(() => { if (start.isConnected) renderMeta(); }, 1500);
  mountStart();
  metaSync();

  // ---- Quick search (Ctrl K) and quick switch (Ctrl Tab) --------------------
  // Both are centered overlays over a scrim. A focused web page swallows key events, so Vivaldi's
  // forwarded shortcuts (tabsPrivate.onKeyboardShortcut) start them; once open, focus moves to
  // the UI document and plain DOM key events take over.
  const QI = {
    search: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.5 10.5 14 14"/></svg>',
    enter: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 3.5v5H3.5M6.5 5.5l-3 3 3 3"/></svg>',
    clock: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.9v3.3l2.1 1.3"/></svg>',
    star: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.3l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.6l4-.6z"/></svg>',
    globe: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M2.4 8h11.2M8 2.4c1.8 1.6 2.6 3.5 2.6 5.6S9.8 12 8 13.6C6.2 12 5.4 10.1 5.4 8S6.2 4 8 2.4z"/></svg>',
  };
  const kbd = t => `<kbd>${t}</kbd>`;
  const pagesOf = tabs => tabs.filter(t => isPage(t) && (!window.__ocwWsShow || window.__ocwWsShow(t)));
  const onlyPages = async () => pagesOf(await queryTabs());
  // Seed the recent-use order so the very first Ctrl+Tab already has a "previous tab".
  chrome.tabs.query({ currentWindow: true }, tabs => {
    const seeded = pagesOf(tabs || []).sort((a, b) => (b.active - a.active) || ((b.lastAccessed || 0) - (a.lastAccessed || 0))).map(t => t.id);
    mru = [...mru, ...seeded.filter(id => !mru.includes(id))].slice(0, 30);
  });

  // -- Palette actions (Figma 123:351 · 3): commands matched fuzzily, shown above tabs. --
  const AI = {
    plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>',
    win: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="9" rx="2"/><path d="M2.5 6.5h11"/></svg>',
    undo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.6-3.4"/><path d="M3.5 3v3h3"/></svg>',
    split: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="9" rx="2"/><path d="M8 3.5v9"/></svg>',
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/></svg>',
    pin: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.5h4l-.7 4 2.2 2.2h-7l2.2-2.2z"/><path d="M8 8.7v4.8"/></svg>',
    mute: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z"/><path d="m11 6 3.5 4M14.5 6 11 10"/></svg>',
    spk: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z"/><path d="M11 6a2.8 2.8 0 0 1 0 4"/><path d="M12.8 4.2a5.4 5.4 0 0 1 0 7.6"/></svg>',
    out: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="4.5" width="9" height="9" rx="1.8"/><path d="M9 2.5h4.5V7M13.5 2.5 8 8"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    grid: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1.2"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1.2"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1.2"/><rect x="9" y="9" width="4.5" height="4.5" rx="1.2"/></svg>',
    gear: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><path d="M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M3.8 12.2l1.1-1.1M11.1 4.9l1.1-1.1"/></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg>',
    note: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h6l2.5 2.5v8.5h-8.5z"/><path d="M9.5 2.5v3h3M6 8.5h4.5M6 11h3"/></svg>',
    archive: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="3.5" rx="1"/><path d="M3.3 6.5v6.2h9.4V6.5M6.5 9.3h3"/></svg>',
    puzzle: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5.5h2.5a1.5 1.5 0 1 1 3 0H11V8a1.5 1.5 0 1 1 0 3v2.5H3z"/></svg>',
  };
  // Substring hits rank first (earlier and word-start is better), then in-order letter matches.
  function fuzzy(q, s) {
    q = q.toLowerCase(); s = s.toLowerCase();
    const i = s.indexOf(q);
    if (i >= 0) return 200 - i + (i === 0 || s[i - 1] === ' ' ? 50 : 0);
    let j = 0, score = 0, last = -2;
    for (let k = 0; k < s.length && j < q.length; k++) {
      if (s[k] !== q[j]) continue;
      score += (k === last + 1 ? 3 : 1) + (k === 0 || s[k - 1] === ' ' ? 4 : 0);
      last = k; j++;
    }
    return j === q.length ? score : 0;
  }
  const keys = s => s ? `<span class="ocw-qs-keys">${s.split(' ').map(k => kbd(k)).join('')}</span>` : '';
  // Palette text helpers: leading notification counters, clean URLs, matched-letter ranges.
  function qspUrl(u) {
    u = String(u || '');
    if (!/^https?:\/\//i.test(u)) return { host: u, path: '' };
    const s = u.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    const i = s.search(/[/?#]/);
    if (i < 0) return { host: s, path: '' };
    const path = s.slice(i);
    return { host: s.slice(0, i), path: path === '/' ? '' : path };
  }
  function qspRanges(q, s) {
    if (!q || !s) return [];
    const lq = q.toLowerCase(), ls = s.toLowerCase();
    if (ls.length !== s.length) return [];
    const i = ls.indexOf(lq);
    if (i >= 0) return [[i, i + lq.length]];
    const out = [];
    let j = 0;
    for (let k = 0; k < ls.length && j < lq.length; k++) {
      if (ls[k] !== lq[j]) continue;
      const last = out[out.length - 1];
      if (last && last[1] === k) last[1] = k + 1; else out.push([k, k + 1]);
      j++;
    }
    return j === lq.length ? out : [];
  }
  // Built with DOM nodes, so the title text is never parsed as HTML.
  function qspHl(el, text, q) {
    let at = 0;
    for (const [a, b] of qspRanges(q, text)) {
      if (a > at) el.append(document.createTextNode(text.slice(at, a)));
      el.append(Object.assign(document.createElement('mark'), { className: 'ocw-qs-hl', textContent: text.slice(a, b) }));
      at = b;
    }
    if (at < text.length) el.append(document.createTextNode(text.slice(at)));
  }
  const qspKey = (t, acc) => `<span class="ocw-qs-keys"><kbd${acc ? ' class="ocw-qs-acc"' : ''}>${t}</kbd></span>`;
  async function paletteActions(q, tabsIn) {
    const tabs = tabsIn || await queryTabs();
    const cur = tabs.find(t => t.active);
    const inSplit = !!(cur && tilingOf(cur));
    const anyAudible = tabs.some(t => t.audible && !t.mutedInfo?.muted);
    const sndBtn = window.__ocwSndBtn;
    const A = [
      { id: 'newtab', icon: AI.plus, title: 'New tab', kw: 'open blank', keys: 'Ctrl T', run: () => newTab() },
      { id: 'newwin', icon: AI.win, title: 'New window', kw: 'open', keys: 'Ctrl N', run: () => chrome.windows.create({}) },
      { id: 'reopen', icon: AI.undo, title: 'Reopen closed tab', kw: 'restore undo last', keys: 'Ctrl Shift T', run: () => { chrome.sessions.restore(); if (window.__ocwSites) window.__ocwSites.tip('reopen'); } },
      { id: 'split', icon: AI.split, title: inSplit ? 'Change the other side…' : 'Split with recent tab', sub: inSplit ? 'Pick a tab for the other half' : 'Tile the last used tab beside this one', kw: 'split tile side by side', run: () => (inSplit ? splitOrPick() : splitWithRecent()) },
      { id: 'all', icon: AI.grid, title: 'All tabs', kw: 'switcher overview grid', run: () => openSwitcher() },
      cur && { id: 'dup', icon: AI.copy, title: 'Duplicate tab', kw: 'copy clone', run: () => chrome.tabs.duplicate(cur.id, d => { if (d && window.__ocwSites) window.__ocwSites.skipDup(d.id); }) },
      cur && { id: 'pin', icon: AI.pin, title: cur.pinned ? 'Unpin tab' : 'Pin tab', kw: 'pin keep', run: () => chrome.tabs.update(cur.id, { pinned: !cur.pinned }) },
      cur && { id: 'mute', icon: cur.mutedInfo?.muted ? AI.spk : AI.mute, title: cur.mutedInfo?.muted ? 'Unmute tab' : 'Mute tab', kw: 'sound audio silence', run: () => chrome.tabs.update(cur.id, { muted: !cur.mutedInfo?.muted }) },
      { id: 'muteall', icon: anyAudible ? AI.mute : AI.spk, title: anyAudible ? 'Mute all tabs' : 'Unmute all tabs', kw: 'sound audio silence', run: () => tabs.forEach(t => chrome.tabs.update(t.id, { muted: anyAudible })) },
      sndBtn && !sndBtn.hidden && { id: 'mixer', icon: AI.spk, title: 'Sound mixer', kw: 'volume boost audio', run: () => sndBtn.click() },
      cur && { id: 'copyurl', icon: AI.copy, title: 'Copy page link', kw: 'url address clipboard share', run: () => navigator.clipboard.writeText(cur.url || '') },
      cur && { id: 'detach', icon: AI.out, title: 'Move tab to new window', kw: 'detach pop out', run: () => chrome.windows.create({ tabId: cur.id }) },
      cur && { id: 'close', icon: AI.x, title: 'Close tab', kw: 'remove', keys: 'Ctrl W', run: () => chrome.tabs.remove(cur.id) },
      { id: 'history', icon: QI.clock, title: 'History', kw: 'visited past', keys: 'Ctrl H', run: () => chrome.tabs.create({ windowId, url: 'vivaldi://history', active: true }) },
      { id: 'downloads', icon: AI.down, title: 'Downloads', kw: 'files', keys: 'Ctrl J', run: () => chrome.tabs.create({ windowId, url: 'vivaldi://downloads', active: true }) },
      { id: 'ext', icon: AI.puzzle, title: 'Extensions', kw: 'addons plugins', run: () => (window.__ocwExt ? window.__ocwExt.open() : chrome.tabs.create({ windowId, url: 'vivaldi://extensions', active: true })) },
      window.__ocwNotes && { id: 'notes', icon: AI.note, title: 'Notes', sub: 'Quick notes for this site', kw: 'note write jot memo', keys: 'Alt N', run: () => window.__ocwNotes.open() },
      window.__ocwArch && { id: 'later', icon: AI.archive, title: 'Read later', sub: 'Archived idle tabs', kw: 'archive saved closed idle', run: () => window.__ocwArch.open() },
      ...(window.__ocwWs ? window.__ocwWs.list().filter(w => w.id !== window.__ocwWs.active()).map(w => ({ id: 'ws:' + w.id, icon: AI.grid, title: 'Switch to ' + w.name, sub: 'Workspace', kw: 'workspace space ' + w.name, run: () => window.__ocwWs.switchTo(w.id) })) : []),
      ...(window.__ocwWs && cur ? window.__ocwWs.list().filter(w => w.id !== window.__ocwWs.wsOf(cur)).map(w => ({ id: 'mv:' + w.id, icon: AI.out, title: 'Move tab to ' + w.name, sub: 'Workspace', kw: 'workspace move send ' + w.name, run: () => window.__ocwWs.moveTab(cur, w.id) })) : []),
      window.__ocwWs && { id: 'newws', icon: AI.plus, title: 'New workspace…', sub: q && !/^new/i.test(q) ? 'Create "' + q + '"' : 'Name it in the switcher', kw: 'workspace space create group', run: () => (q && !/^new/i.test(q) ? window.__ocwWs.create(q) : window.__ocwWs.openPicker()) },
      window.__ocwWs && { id: 'wspick', icon: AI.grid, title: 'Workspaces', sub: 'Switch, rename or delete', kw: 'workspace space switcher', keys: 'Alt `', run: () => window.__ocwWs.openPicker() },
      window.__ocwTour && { id: 'tour', icon: AI.grid, title: 'Welcome tour', sub: '12 short pages about every feature', kw: 'tour help tutorial intro guide welcome', run: () => window.__ocwTour.open() },
      window.__ocwKeys && { id: 'sheet', icon: AI.grid, title: 'All shortcuts', sub: 'Keyboard shortcuts, grouped by task', kw: 'shortcuts keys help keyboard cheat sheet hotkeys', keys: '?', run: () => window.__ocwKeys.open() },
      window.__ocwSites && { id: 'sites', icon: AI.grid, title: 'Site shortcuts', sub: 'Choose which sites open on Alt + letter', kw: 'site shortcuts alt letter keys jump favorites edit hotkeys', run: () => window.__ocwSites.openEditor() },
      { id: 'settings', icon: AI.gear, title: 'Settings', kw: 'preferences options', run: () => chrome.tabs.create({ windowId, url: 'vivaldi://settings', active: true }) },
    ].filter(Boolean);
    // Notes whose text matches become actions that open them.
    if (q && q.length > 1 && window.__ocwNotes) {
      const all = window.__ocwNotes.all();
      for (const [s, n] of Object.entries(all)) {
        const line = n.text.split('\n').find(l => l.toLowerCase().includes(q.toLowerCase()));
        if (line) A.push({ id: 'note:' + s, icon: AI.note, title: line.trim().slice(0, 80), sub: 'Note · ' + (s || 'General'), kw: '', run: () => window.__ocwNotes.openSite(s) });
      }
    }
    const row = a => ({ key: 'act:' + a.id, icon: a.icon, title: a.title, hl: q, sub: a.sub || '', right: keys(a.keys), run: () => { closeQs(); a.run(); } });
    if (!q) return ['newtab', 'reopen', 'split', 'all'].map(id => A.find(a => a.id === id)).filter(Boolean).map(row);
    return A.map(a => [a, Math.max(fuzzy(q, a.title), fuzzy(q, a.kw) * 0.6)])
      .filter(([, s]) => s > (q.length < 3 ? 150 : 6))
      .sort((x, y) => y[1] - x[1]).slice(0, 4).map(([a]) => row(a));
  }

  // -- Quick search --
  const qs = h('div', 'ocw-qs');
  qs.hidden = true;
  qs.innerHTML = `<div class="ocw-qs-panel" role="dialog" aria-label="Quick search">
    <div class="ocw-qs-in">${QI.search}<input type="text" placeholder="Search tabs, actions, history, or type a URL" spellcheck="false" autocomplete="off" aria-label="Quick search">${kbd('Esc')}</div>
    <div class="ocw-qs-list" role="listbox"></div>
    <div class="ocw-qs-foot"><span>${kbd('↑↓')} move</span><span>${kbd('Enter')} open</span><span>${kbd('Alt Enter')} new tab</span></div>
  </div>`;
  document.body.appendChild(qs);
  disposers.push(() => qs.remove());
  const qsInput = qs.querySelector('input');
  const qsList = qs.querySelector('.ocw-qs-list');
  let qsEngine = 'default engine';

  const urlish = q => looksLikeUrl(q) ? (/^[a-z][a-z0-9+.-]*:\/\//i.test(q) ? q : 'https://' + q) : '';
  async function engineName() {
    try {
      const e = await vivaldi.searchEngines.getTemplateUrls();
      const d = (e.templateUrls || []).find(x => x.guid === e.defaultSpeeddials);
      return (d && d.name) || 'default engine';
    } catch { return 'default engine'; }
  }
  async function searchUrl(q) {
    try {
      const e = await vivaldi.searchEngines.getTemplateUrls();
      return (await vivaldi.searchEngines.getSearchRequest(e.defaultSpeeddials, q)).url;
    } catch { return 'https://www.google.com/search?q=' + encodeURIComponent(q); }
  }

  // Result list shared by the Ctrl+K palette and the address bar suggestions:
  // search/open row, open tabs, history and bookmarks, with a debounced, stale-guarded query.
  // opts: { limits: {tabs, hist, marks}, close(), emptyText, onRender(count) }.
  function makeResults(listEl, opts) {
    const st = { gen: 0, timer: 0, rows: [], sel: 0 };
    const nav = (url, alt) => { opts.close(); if (alt) chrome.tabs.create({ windowId, url, active: true }); else go(url); };
    function hot(i) {
      if (!st.rows.length) return;
      st.sel = (i + st.rows.length) % st.rows.length;
      st.rows.forEach((r, k) => r.el.classList.toggle('ocw-qs-hot', k === st.sel));
      st.rows[st.sel].el.scrollIntoView({ block: 'nearest' });
    }
    function rowEl(r) {
      const el = h('div', 'ocw-qs-row');
      el.setAttribute('role', 'option');
      const ic = h('span', 'ocw-qs-ic');
      if (r.icon && r.icon.startsWith('<')) ic.innerHTML = r.icon;
      else if (r.icon) { const im = Object.assign(document.createElement('img'), { src: r.icon, alt: '' }); im.onerror = () => { im.remove(); ic.innerHTML = QI.globe; }; ic.appendChild(im); }
      else ic.innerHTML = QI.globe;
      const tx = h('span', 'ocw-qs-tx');
      const tEl = h('span', 'ocw-qs-t');
      if (r.hl) qspHl(tEl, r.title, r.hl); else tEl.textContent = r.title;
      const sEl = h('span', 'ocw-qs-s');
      if (r.subUrl) { const cu = qspUrl(r.subUrl); sEl.append(Object.assign(h('span', 'ocw-qs-sh'), { textContent: cu.host }), Object.assign(h('span', 'ocw-qs-sp'), { textContent: cu.path })); } else sEl.textContent = r.sub || '';
      tx.append(tEl, sEl);
      const rt = h('span', 'ocw-qs-r');
      if (r.right && r.right.startsWith('<')) rt.innerHTML = r.right; else rt.textContent = r.right || '';
      el.append(ic, tx, rt);
      if (opts.palette) el.append(h('span', 'ocw-qs-open', `Open<kbd>${QI.enter}</kbd>`));
      el.addEventListener('mousemove', () => { const i = st.rows.findIndex(x => x.el === el); if (i !== st.sel) hot(i); });
      el.addEventListener('mousedown', e => e.preventDefault()); // keep focus where it is
      el.addEventListener('click', e => r.run(e.altKey));
      return el;
    }
    async function build(q, gen) {
      const lq = q.toLowerCase();
      const tabs = (await queryTabs()).filter(isPage); // every workspace: picking one switches there
      const byId = new Map(tabs.map(t => [t.id, t]));
      const lim = opts.limits;
      const openTabs = q
        ? tabs.map(t => [t, Math.max(fuzzy(q, label(t)), fuzzy(q, t.url || '') * 0.5)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, lim.tabs)
        : mru.map(id => byId.get(id)).filter(t => t && !t.active).slice(0, 5);
      let hist = [];
      let marks = [];
      if (q) {
        [hist, marks] = await Promise.all([
          new Promise(r => chrome.history.search({ text: q, maxResults: 20, startTime: 0 }, x => r(x || []))),
          new Promise(r => chrome.bookmarks.search(q, x => r(x || []))),
        ]);
      }
      const actRows = opts.actions ? await opts.actions(q) : [];
      if (gen !== st.gen) return; // a newer query superseded this one
      const openUrls = new Set(tabs.map(t => t.url));
      const seen = new Set();
      hist = hist.filter(i => i.url && !openUrls.has(i.url) && !seen.has(i.url) && seen.add(i.url)).slice(0, lim.hist);
      marks = marks.filter(b => b.url).slice(0, lim.marks);
      const rows = [];
      const secs = [];
      if (q) {
        // Row 0 mirrors what Enter does: with inline autocompletion that is the completed text.
        const f = (typeof st.first === 'function' ? st.first() : st.first) || q;
        const u = urlish(f);
        rows.push(u
          ? { icon: QI.globe, title: 'Open ' + u.replace(/^https?:\/\//, ''), sub: u, right: QI.enter, run: alt => nav(u, alt) }
          : { icon: QI.search, title: `Search "${f}"`, sub: qsEngine, right: QI.enter, run: async alt => nav(await searchUrl(f), alt) });
      }
      const add = (name, items) => { if (items.length) secs.push([name, items.map(r => rows.push(r) && r)]); };
      add('OPEN TABS', openTabs.map(t => ({ icon: favOf(t), title: label(t), sub: host(t) || t.url, right: 'Switch', run: () => { opts.close(); chrome.tabs.update(t.id, { active: true }); } })));
      add('HISTORY', hist.map(i => ({ icon: favicon(i.url), title: i.title || i.url, sub: i.url.replace(/^https?:\/\//, ''), right: QI.clock, run: alt => nav(i.url, alt) })));
      add('BOOKMARKS', marks.map(b => ({ icon: favicon(b.url), title: b.title || b.url, sub: b.url.replace(/^https?:\/\//, ''), right: QI.star, run: alt => nav(b.url, alt) })));
      listEl.textContent = '';
      st.rows = [];
      const put = r => { r.el = rowEl(r); listEl.appendChild(r.el); st.rows.push(r); };
      const sec = name => listEl.appendChild(Object.assign(h('div', 'ocw-qs-sec'), { textContent: name }));
      // Palette: matching actions lead (so Enter runs the command); with no query they trail the tabs.
      if (q && actRows.length) { sec('ACTIONS'); actRows.forEach(put); }
      if (q) put(rows[0]);
      for (const [name, items] of secs) { sec(name); items.forEach(put); }
      if (!q && actRows.length) { sec('ACTIONS'); actRows.forEach(put); }
      if (!st.rows.length && opts.emptyText) listEl.appendChild(Object.assign(h('div', 'ocw-qs-empty'), { textContent: opts.emptyText }));
      st.sel = 0;
      hot(0);
      if (opts.onRender) opts.onRender(st.rows.length);
    }
    // ---- Palette (Ctrl+K) rendering: local rows at once, history/bookmarks filled in later. ----
    function palRender(selKey) {
      const m = st.m;
      if (!m) return;
      const frag = document.createDocumentFragment();
      const rows = [];
      const put = r => { r.el = rowEl(r); frag.appendChild(r.el); rows.push(r); };
      const sec = name => frag.appendChild(Object.assign(h('div', 'ocw-qs-sec'), { textContent: name }));
      if (m.urlRow) put(m.urlRow);
      const groups = [[m.q ? 'OPEN TABS' : 'RECENT TABS', m.tabs], ['SITES', m.sites], ['ACTIONS', m.acts], ['HISTORY', m.hist], ['BOOKMARKS', m.marks]];
      for (const [name, items] of groups) { if (items.length) { sec(name); items.forEach(put); } }
      if (m.searchRow) put(m.searchRow);
      const top = listEl.scrollTop;
      st.rows = rows;
      listEl.replaceChildren(frag);
      if (!rows.length && opts.emptyText) listEl.appendChild(Object.assign(h('div', 'ocw-qs-empty'), { textContent: opts.emptyText }));
      const keep = selKey ? rows.findIndex(r => r.key === selKey) : -1;
      if (keep >= 0) listEl.scrollTop = top;
      st.sel = keep >= 0 ? keep : 0;
      hot(st.sel);
      if (opts.onRender) opts.onRender(rows.length);
    }
    function palAsyncRows(m, tabs) {
      const openUrls = new Set(tabs.map(t => t.url));
      const seen = new Set();
      m.hist = m.raw.hist.filter(i => i.url && !openUrls.has(i.url) && !seen.has(i.url) && seen.add(i.url)).slice(0, opts.limits.hist)
        .map(i => ({ key: 'h:' + i.url, icon: favicon(i.url), title: qspClean(i.title || i.url), hl: m.q, subUrl: i.url, right: QI.clock, run: alt => nav(i.url, alt) }));
      m.marks = m.raw.marks.filter(b => b.url).slice(0, opts.limits.marks)
        .map(b => ({ key: 'b:' + b.url, icon: favicon(b.url), title: qspClean(b.title || b.url), hl: m.q, subUrl: b.url, right: QI.star, run: alt => nav(b.url, alt) }));
    }
    async function palBuild(q, gen, fresh) {
      clearTimeout(st.hTimer);
      if (fresh || !st.tabs) {
        st.tabs = (await queryTabs()).filter(isPage);
        if (gen !== st.gen) return;
      } else queryTabs().then(t => { st.tabs = t.filter(isPage); });
      const tabs = st.tabs;
      const lim = opts.limits;
      const sites = window.__ocwSites ? window.__ocwSites.list() : [];
      const siteOf = t => { const hn = host(t); return hn ? sites.find(s => hn === s.host || hn.endsWith('.' + s.host)) : null; };
      const tabRow = t => {
        const s = siteOf(t);
        return { key: 'tab:' + t.id, icon: favOf(t), title: qspClean(label(t)), hl: q, subUrl: t.url || '', right: s ? qspKey('Alt ' + s.key) : 'Switch', run: () => { opts.close(); chrome.tabs.update(t.id, { active: true }); } };
      };
      let openTabs;
      if (q) {
        openTabs = tabs.map(t => [t, Math.max(fuzzy(q, qspClean(label(t))), fuzzy(q, t.url || '') * 0.5)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, lim.tabs);
      } else {
        const byId = new Map(tabs.map(t => [t.id, t]));
        openTabs = mru.map(id => byId.get(id)).filter(t => t && !t.active);
        if (openTabs.length < 2) openTabs = [...openTabs, ...tabs.filter(t => !t.active && !openTabs.includes(t)).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))];
        openTabs = openTabs.slice(0, 2);
      }
      const siteRows = !q ? [] : sites
        .map(s => [s, Math.max(fuzzy(q, s.name), fuzzy(q, s.host) * 0.8)])
        .filter(([, sc]) => sc > (q.length < 3 ? 150 : 6))
        .sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([s]) => ({ key: 'site:' + s.key, icon: favOf({ url: s.url }), title: s.name, hl: q, sub: 'Site shortcut', right: qspKey('Alt ' + s.key, true),
          run: alt => { opts.close(); if (alt) chrome.tabs.create({ windowId, url: s.url, active: true }); else window.__ocwSites.jump(s.key); } }));
      const f = (typeof st.first === 'function' ? st.first() : st.first) || q;
      const u = q ? urlish(opts.firstRow ? f : q) : '';
      const prev = st.m && st.m.raw;
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (title, url) => { const x = ((title || '') + ' ' + (url || '')).toLowerCase(); return words.every(w => x.includes(w)); };
      const m = {
        q, tabs: openTabs.map(tabRow), sites: siteRows, acts: [], hist: [], marks: [],
        raw: q && prev ? { hist: prev.hist.filter(i => hit(i.title, i.url)), marks: prev.marks.filter(b => hit(b.title, b.url)) } : { hist: [], marks: [] },
        urlRow: u ? { key: 'url', icon: QI.globe, title: 'Open ' + u.replace(/^https?:\/\//, ''), subUrl: u, right: QI.enter, run: alt => nav(u, alt) }
          : (q && opts.firstRow ? { key: 'first', icon: QI.search, title: `Search "${f}"` + (qsEngine !== 'default engine' ? ' on ' + qsEngine : ''), sub: '', right: QI.enter, run: async alt => nav(await searchUrl(f), alt) } : null),
        searchRow: q && !u && !opts.firstRow ? { key: 'search', icon: QI.search, title: `Search "${q}"` + (qsEngine !== 'default engine' ? ' on ' + qsEngine : ''), sub: '', run: async alt => nav(await searchUrl(q), alt) } : null,
      };
      palAsyncRows(m, tabs);
      st.m = m;
      try { m.acts = opts.actions ? await opts.actions(q, tabs) : []; } catch { m.acts = []; }
      if (gen !== st.gen) return;
      palRender(null);
      if (!q) return;
      st.hTimer = setTimeout(async () => {
        const [hist, marks] = await Promise.all([
          new Promise(r => chrome.history.search({ text: q, maxResults: 20, startTime: 0 }, x => r(x || []))),
          new Promise(r => chrome.bookmarks.search(q, x => r(x || []))),
        ]);
        if (gen !== st.gen) return; // the query changed meanwhile
        m.raw = { hist, marks };
        palAsyncRows(m, tabs);
        const cur = st.rows[st.sel];
        palRender(cur && cur.key);
      }, 60);
    }
    return {
      st,
      hot,
      run: alt => { const r = st.rows[st.sel]; if (r) r.run(alt); },
      now: q => (opts.palette ? palBuild(q, ++st.gen, true) : build(q, ++st.gen)),
      query: (q, delay = 80, first = '') => { st.first = first; if (opts.palette) { clearTimeout(st.timer); palBuild(q, ++st.gen, false); return; } clearTimeout(st.timer); const gen = ++st.gen; st.timer = setTimeout(() => build(q, gen), delay); },
      cancel: () => { clearTimeout(st.timer); clearTimeout(st.hTimer); st.gen++; st.m = null; st.tabs = null; },
    };
  }
  const qsR = makeResults(qsList, { palette: true, limits: { tabs: 3, hist: 4, marks: 3 }, actions: q => paletteActions(q), emptyText: 'No other open tabs', close: () => closeQs(), onRender: n => { qsList.hidden = !qsList.children.length; } });
  const qsFocus = () => { window.focus(); qsInput.focus({ preventScroll: true }); };
  async function openQs() {
    if (qw.session) cancelQw();
    closeSwitcher();
    if (!qs.hidden) { qsFocus(); return; }
    qsInput.value = '';
    qs.hidden = false;
    qsFocus();
    // Vivaldi's own Ctrl+K handler may grab focus a moment later; take it back.
    setTimeout(() => { if (!qs.hidden) qsFocus(); }, 60);
    setTimeout(() => { if (!qs.hidden) qsFocus(); }, 220);
    qsR.now(qsInput.value.trim()); // local rows show at once; the engine name only feeds the search row
    const qspEng = await engineName();
    if (qspEng !== qsEngine) { qsEngine = qspEng; if (!qs.hidden && qsInput.value.trim()) qsR.query(qsInput.value.trim()); }
  }
  function closeQs() { qsR.cancel(); qs.hidden = true; qsInput.blur(); }
  qsInput.addEventListener('input', () => qsR.query(qsInput.value.trim()));
  qs.addEventListener('mousedown', e => { if (e.target === qs) closeQs(); });
  const onQsBlur = () => setTimeout(() => { if (!qs.hidden && !qs.contains(document.activeElement)) closeQs(); }, 0);
  window.addEventListener('blur', onQsBlur);
  disposers.push(() => window.removeEventListener('blur', onQsBlur));

  // -- Quick switch --
  // Every open page is listed; the strip wraps into rows and scrolls past the cap.
  const QW_MAX = 60;
  const qw = { session: false, shown: false, list: [], idx: 0, origin: null, t0: 0, timer: 0, lastKey: 0 };
  const qwEl = h('div', 'ocw-qw');
  qwEl.hidden = true;
  qwEl.innerHTML = `<div class="ocw-qw-panel" role="dialog" aria-label="Quick switch"><div class="ocw-qw-head"><b>Switch tab</b><span class="ocw-qw-count"></span></div><div class="ocw-qw-strip"></div>
    <div class="ocw-qw-hints"><span>${kbd('Enter')} switch</span><span>${kbd('Tab')} next</span><span>${kbd('Shift Tab')} back</span><span>${kbd('W')} close</span><span>${kbd('T')} new tab</span><span>${kbd('Esc')} cancel</span></div></div>`;
  document.body.appendChild(qwEl);
  const qwCatch = h('input', 'ocw-qw-catch');
  qwCatch.setAttribute('aria-hidden', 'true');
  qwCatch.tabIndex = -1;
  document.body.appendChild(qwCatch);
  disposers.push(() => { qwEl.remove(); qwCatch.remove(); clearTimeout(qw.timer); });
  const qwStrip = qwEl.querySelector('.ocw-qw-strip');
  const qwCountEl = qwEl.querySelector('.ocw-qw-count');
  // Soft fade on the strip edges that still have tabs beyond them.
  function qwFade() {
    const l = qwStrip.scrollLeft > 2 ? 28 : 0;
    const r = qwStrip.scrollWidth - qwStrip.clientWidth - qwStrip.scrollLeft > 2 ? 28 : 0;
    qwStrip.style.setProperty('--qwl', l + 'px');
    qwStrip.style.setProperty('--qwr', r + 'px');
  }
  const qwCount = () => { qwCountEl.textContent = qw.list.length ? (qw.idx + 1) + ' of ' + qw.list.length : ''; };
  qwStrip.addEventListener('scroll', qwFade, { passive: true });
  // A click on the dimmed backdrop cancels, like Esc.
  qwEl.addEventListener('mousedown', e => { if (e.target === qwEl) cancelQw(); });
  const qwFocus = () => { window.focus(); qwCatch.focus({ preventScroll: true }); };

  function qwDraw() {
    qwStrip.textContent = '';
    qw.list.forEach((t, i) => {
      const card = h('div', 'ocw-qw-card');
      card.setAttribute('aria-selected', String(i === qw.idx));
      const pv = h('div', 'ocw-qw-pv');
      const isHome = /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(t.pendingUrl || t.url || '');
      const homeIcon = cls => Object.assign(document.createElement('span'), { className: cls, innerHTML: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 6.5 7 2.8l4.5 3.7V11a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8z"/><path d="M5.6 11.8V8.6h2.8v3.2"/></svg>' });
      if (isHome) pv.appendChild(homeIcon('ocw-qw-home ocw-qw-home-lg'));
      if (favOf(t)) pv.appendChild(Object.assign(document.createElement('img'), { className: 'ocw-qw-ph', src: favOf(t), alt: '' }));
      const shot = Object.assign(document.createElement('img'), { className: 'ocw-qw-shot', alt: '', hidden: true });
      pv.appendChild(shot);
      const meta = h('div', 'ocw-qw-meta');
      if (isHome) meta.appendChild(homeIcon('ocw-qw-home'));
      else if (favOf(t)) meta.appendChild(Object.assign(document.createElement('img'), { src: favOf(t), alt: '' }));
      const mt = h('div', 'ocw-qw-mt');
      mt.append(Object.assign(document.createElement('span'), { className: 'ocw-qw-tt', textContent: qspClean(label(t)) }), Object.assign(document.createElement('span'), { className: 'ocw-qw-hs', textContent: host(t) }));
      meta.appendChild(mt);
      const x = Object.assign(document.createElement('button'), { type: 'button', className: 'ocw-qw-x', title: 'Close tab', innerHTML: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>' });
      x.setAttribute('aria-label', 'Close tab');
      x.addEventListener('mousedown', e => e.stopPropagation());
      x.addEventListener('click', e => { e.stopPropagation(); qw.idx = i; closeQwTab(); qwFocus(); });
      if (t.audible || t.discarded) {
        const bd = h('div', 'ocw-qw-badges');
        const badge = (txt, on) => h('span', 'ocw-qw-badge' + (on ? ' ocw-qw-on' : ''), '<i></i>' + txt);
        if (t.audible) bd.append(badge('Playing', true));
        if (t.discarded) { bd.append(badge('Asleep', false)); pv.classList.add('ocw-qw-asleep'); }
        pv.append(bd);
      }
      pv.append(x);
      card.append(pv, meta);
      card.addEventListener('click', () => { qw.idx = i; commitQw(true); });
      // Middle click closes the tab, like on a tab strip.
      card.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); qw.idx = i; closeQwTab(); qwFocus(); } });
      card.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
      // While Ctrl is held the mouse can pick too: hovering moves the highlight.
      card.addEventListener('mouseenter', () => { if (qw.session && qw.idx !== i) { qw.idx = i; qwMark(); } });
      qwStrip.appendChild(card);
      capture(t, shot);
    });
    // Last card: open a new tab (not part of the Tab cycle; click or T).
    const add = h('button', 'ocw-qw-card ocw-qw-new');
    add.type = 'button';
    add.setAttribute('aria-label', 'New tab');
    add.innerHTML = '<div class="ocw-qw-pv"><span class="ocw-qw-new-ic"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg></span></div><div class="ocw-qw-meta"><div class="ocw-qw-mt"><span class="ocw-qw-tt">New tab</span><span class="ocw-qw-hs">T</span></div></div>';
    add.addEventListener('mousedown', e => e.stopPropagation());
    add.addEventListener('click', e => { e.stopPropagation(); endQw(); newTab(); });
    qwStrip.appendChild(add);
    qwCount();
    qwFade();
    requestAnimationFrame(qwFade);
  }
  // Live preview: the highlighted tab is shown behind the strip (debounced, so sweeping
  // across cards does not wake every hibernated tab). Esc returns to the origin tab.
  let qwLiveTimer = 0;
  function qwMark() {
    [...qwStrip.children].forEach((c, i) => { if (!c.classList.contains('ocw-qw-new')) c.setAttribute('aria-selected', String(i === qw.idx)); });
    const selCard = qwStrip.children[qw.idx];
    if (selCard) selCard.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    qwCount();
    qwFade();
    clearTimeout(qwLiveTimer);
    const t = qw.list[qw.idx];
    if (!qw.session || !t) return;
    qwLiveTimer = setTimeout(() => { if (qw.session && qw.list[qw.idx] === t) chrome.tabs.update(t.id, { active: true }); }, 120);
  }
  function showQw() {
    if (!qw.session || qw.shown) return;
    qw.shown = true;
    qwEl.hidden = false;
    qwDraw();
  }
  async function beginQw(dir) {
    const tabs = await onlyPages();
    const byId = new Map(tabs.map(t => [t.id, t]));
    const order = [...mru.filter(id => byId.has(id)), ...tabs.map(t => t.id).filter(id => !mru.includes(id))];
    const cur = tabs.find(t => t.active);
    if (cur) order.splice(0, order.length, cur.id, ...order.filter(id => id !== cur.id));
    qw.list = order.slice(0, QW_MAX).map(id => byId.get(id));
    if (qw.list.length < 2) return;
    qw.origin = qw.list[0].id;
    qw.idx = dir > 0 ? 1 : qw.list.length - 1;
    qw.session = true;
    qw.shown = false;
    qw.t0 = Date.now();
    closeQs();
    qwFocus();
    // The native Ctrl+Tab still cycles tabs underneath; take focus back once it has switched.
    setTimeout(() => { if (qw.session) qwFocus(); }, 40);
    setTimeout(() => { if (qw.session) qwFocus(); }, 120);
    clearTimeout(qw.timer);
    // Sticky: the strip shows at once and stays open until a click, Enter or Esc.
    showQw();
  }
  function stepQw(dir) {
    if (!qw.session) return;
    showQw();
    qw.idx = (qw.idx + dir + qw.list.length) % qw.list.length;
    qwMark();
  }
  function endQw() { clearTimeout(qw.timer); clearTimeout(qwLiveTimer); qw.session = false; qw.shown = false; qwEl.hidden = true; qwCatch.blur(); }
  function commitQw(now) {
    if (!qw.session) return;
    const target = qw.list[qw.idx];
    // Let Vivaldi's own cycling land first, so our switch is the last word.
    const wait = now ? 0 : Math.max(0, qw.t0 + 90 - Date.now());
    clearTimeout(qw.timer);
    setTimeout(() => {
      endQw();
      if (!target) return;
      mru = [target.id, ...mru.filter(x => x !== target.id)];
      chrome.tabs.update(target.id, { active: true });
      setTimeout(() => chrome.tabs.query({ windowId, active: true }, a => { if (a[0] && a[0].id !== target.id) chrome.tabs.update(target.id, { active: true }); }), 150);
    }, wait);
  }
  function cancelQw() {
    const origin = qw.origin;
    endQw();
    chrome.tabs.get(origin, t => { void chrome.runtime.lastError; if (t && !t.active) chrome.tabs.update(origin, { active: true }); });
  }
  function closeQwTab() {
    const t = qw.list[qw.idx];
    if (!t) return;
    chrome.tabs.remove(t.id);
    mru = mru.filter(x => x !== t.id);
    qw.list.splice(qw.idx, 1);
    if (qw.list.length < 2) { endQw(); return; }
    qw.idx = Math.min(qw.idx, qw.list.length - 1);
    qwDraw();
  }
  window.__ocwQuick = { palette: paletteActions, results: () => qsR, openSearch: openQs, closeSearch: closeQs, press: d => (qw.session ? stepQw(d) : beginQw(d)), commit: () => commitQw(true), cancel: cancelQw, state: () => ({ ...qw, list: qw.list.map(t => t.id), qsOpen: !qs.hidden }) };
  disposers.push(() => { delete window.__ocwQuick; });

  // Keys: DOM events when the UI has focus, Vivaldi's forwarded shortcuts when a page has it.
  let lastQDown = 0;
  const onQuickKey = e => {
    if (!qs.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeQs(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); qsR.hot(qsR.st.sel + (e.key === 'ArrowDown' ? 1 : -1)); return; }
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); qsR.run(e.altKey); return; }
    }
    if (qw.session) {
      const k = e.key;
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelQw(); return; }
      if (k === 'Tab') { e.preventDefault(); e.stopPropagation(); lastQDown = Date.now(); stepQw(e.shiftKey ? -1 : 1); return; }
      if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); stepQw(k === 'ArrowRight' ? 1 : -1); return; }
      if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); commitQw(true); return; }
      if ((k === 't' || k === 'T') && !e.altKey) { e.preventDefault(); e.stopPropagation(); endQw(); newTab(); return; }
      if ((k === 'w' || k === 'W') && !e.altKey) { e.preventDefault(); e.stopPropagation(); closeQwTab(); return; }
      return;
    }
    const combo = comboOf(e);
    if (combo === 'Ctrl+K') { e.preventDefault(); e.stopPropagation(); if (qs.hidden) openQs(); else closeQs(); }
    else if (combo === 'Ctrl+Tab' || combo === 'Ctrl+Shift+Tab') { e.preventDefault(); e.stopPropagation(); lastQDown = Date.now(); beginQw(e.shiftKey ? -1 : 1); }
  };
  document.addEventListener('keydown', onQuickKey, true);
  const onQuickViv = (win, combo) => {
    if (win !== windowId) return;
    if (combo === 'Ctrl+K') { if (qs.hidden) openQs(); else closeQs(); return; }
    if (combo === 'Ctrl+Tab' || combo === 'Ctrl+Shift+Tab') {
      if (Date.now() - lastQDown < 60) return; // the DOM keydown already handled this press
      const dir = combo === 'Ctrl+Tab' ? 1 : -1;
      if (qw.session) stepQw(dir); else beginQw(dir);
    }
  };
  try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onQuickViv); } catch { /* no forwarded shortcuts */ }
  // Key up/down reported by Vivaldi even while a web page has focus: the reliable Ctrl release.
  const onQuickKbd = (win, down, mods, keyCode) => {
    void win; void down; void mods; void keyCode; // Ctrl release no longer switches (sticky strip).
  };
  try { vivaldi.tabsPrivate.onKeyboardChanged.addListener(onQuickKbd); } catch { /* no key state events */ }
  disposers.push(() => { try { vivaldi.tabsPrivate.onKeyboardChanged.removeListener(onQuickKbd); } catch { /* ignore */ } });
  disposers.push(() => {
    document.removeEventListener('keydown', onQuickKey, true);
    try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onQuickViv); } catch { /* ignore */ }
  });

  // ---- Address bar editing state (Figma "Edit B - With suggestions") --------
  // While the native URL input has focus the bar shrinks to just the field (CSS, via .ocw-editing)
  // and our own dropdown, built by the same makeResults() as the Ctrl+K palette, replaces Vivaldi's.
  // Enter stays native unless the highlight moved off the first row; the input itself is never
  // rewritten, so React keeps owning it.
  const edField = () => document.querySelector('#browser .mainbar .UrlBar-AddressField');
  const edInput = () => document.querySelector('#browser .mainbar .UrlBar-UrlField');
  const isEdInput = el => !!el && el.matches && el.matches('#browser .mainbar .UrlBar-UrlField');
  const edDd = h('div', 'ocw-ed-dd');
  edDd.hidden = true;
  edDd.innerHTML = '<div class="ocw-qs-list"></div>';
  document.body.appendChild(edDd);
  const edIcon = h('span', 'ocw-ed-ic', QI.search);
  const edRight = h('div', 'ocw-ed-right', `<button type="button" class="ocw-ed-copy" aria-label="Copy page address"><svg viewBox="0 0 12 12" aria-hidden="true"><rect x="4" y="4" width="6.2" height="6.2" rx="1.4"/><path d="M8 4V3a1.2 1.2 0 0 0-1.2-1.2H3A1.2 1.2 0 0 0 1.8 3v3.8A1.2 1.2 0 0 0 3 8h1"/></svg><span>Copy</span></button>${kbd('Esc')}`);
  const edCopy = edRight.querySelector('.ocw-ed-copy');
  let edOn = false;
  let edPageUrl = '';
  const normUrl = u => (u || '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
  const edTouched = inp => normUrl(inp.value.trim()) !== normUrl(edPageUrl);
  // The text the user typed, without the inline autocompletion Vivaldi appends as a selection.
  const edTyped = inp => {
    let v = inp.value;
    if (inp.selectionStart !== inp.selectionEnd && inp.selectionEnd === v.length) v = v.slice(0, inp.selectionStart);
    return v.trim();
  };
  function edShow(on) {
    if (on) {
      const bar = document.querySelector('#browser .mainbar');
      if (!bar) return;
      const r = bar.getBoundingClientRect();
      const fr = (edField() || bar).getBoundingClientRect();
      const w = Math.min(r.width, Math.max(fr.width, 480));
      const l = Math.max(r.left, Math.min(r.right - w, fr.left + fr.width / 2 - w / 2));
      Object.assign(edDd.style, { left: l + 'px', top: (r.bottom + 6) + 'px', width: w + 'px' });
    }
    edDd.hidden = !on;
  }
  function edClose() { edR.cancel(); edShow(false); const i = edInput(); if (i) i.blur(); }
  const edR = makeResults(edDd.firstChild, { palette: true, firstRow: true, limits: { tabs: 2, hist: 3, marks: 1 }, emptyText: '', close: edClose, onRender: n => { if (edOn && edZeroOff) edShow(n > 0 && edTouched(edInput())); } });
  // Zero state (before anything is typed): YOUR SITES chips and the two most recent other tabs.
  const edZero = h('div', 'ocw-ed-zero');
  edDd.prepend(edZero);
  let edZeroGen = 0;
  async function edZeroDraw() {
    const gen = ++edZeroGen;
    const sites = ((window.__ocwSites && window.__ocwSites.list && window.__ocwSites.list()) || []).slice(0, 6);
    const tabs = (await queryTabs()).filter(isPage);
    if (gen !== edZeroGen) return;
    const byId = new Map(tabs.map(t => [t.id, t]));
    const rec = mru.map(id => byId.get(id)).filter(t => t && !t.active).slice(0, 2);
    edZero.textContent = '';
    const sec = n => edZero.appendChild(Object.assign(h('div', 'ocw-qs-sec'), { textContent: n }));
    if (sites.length) {
      sec('YOUR SITES');
      const chips = h('div', 'ocw-ed-chips');
      for (const s of sites) {
        const c = h('div', 'ocw-ed-chip');
        const im = Object.assign(document.createElement('img'), { alt: '', src: favOf({ url: s.url || ('https://' + (s.host || '') + '/') }) });
        im.onerror = () => im.remove();
        c.append(im, Object.assign(h('span', 'ocw-ed-cn'), { textContent: s.name || s.host || '' }), Object.assign(h('span', 'ocw-tk ocw-tk-a'), { textContent: 'Alt ' + String(s.key || '').toUpperCase() }));
        c.addEventListener('mousedown', e => e.preventDefault());
        c.addEventListener('click', () => { edClose(); if (window.__ocwSites && window.__ocwSites.jump) window.__ocwSites.jump(s.key); });
        chips.appendChild(c);
      }
      edZero.appendChild(chips);
    }
    if (rec.length) {
      sec('RECENT TABS');
      for (const t of rec) {
        const el = h('div', 'ocw-qs-row');
        el.setAttribute('role', 'option');
        const ic = h('span', 'ocw-qs-ic');
        const im = Object.assign(document.createElement('img'), { src: favOf(t), alt: '' });
        im.onerror = () => { im.remove(); ic.innerHTML = QI.globe; };
        ic.appendChild(im);
        const tx = h('span', 'ocw-qs-tx');
        tx.append(Object.assign(h('span', 'ocw-qs-t'), { textContent: qspClean(label(t)) }), Object.assign(h('span', 'ocw-qs-s'), { textContent: host(t) || t.url || '' }));
        el.append(ic, tx, Object.assign(h('span', 'ocw-qs-r'), { textContent: 'Switch' }));
        el.addEventListener('mousedown', e => e.preventDefault());
        el.addEventListener('click', () => { edClose(); chrome.tabs.update(t.id, { active: true }); });
        edZero.appendChild(el);
      }
    }
    edZero.hidden = !edZero.children.length;
    if (edOn && !edZeroOff) edShow(!edZero.hidden);
  }
  let edZeroOff = true; // true while typed text is showing normal results
  function edRefresh() {
    const inp = edInput();
    if (!inp || !edOn) return;
    const touched = edTouched(inp);
    edRight.classList.toggle('ocw-ed-touched', touched);
    const typed = edTyped(inp);
    if (touched && typed) {
      edZeroOff = true; edZeroGen++; edZero.hidden = true; edDd.classList.remove('ocw-ed-zeroed');
      edR.query(typed, 80, () => { const i = edInput(); return i ? i.value.trim() : ''; });
    } else {
      edR.cancel(); edZeroOff = false; edDd.classList.add('ocw-ed-zeroed');
      edShow(true); edZeroDraw();
    }
  }
  async function edEnter() {
    if (edOn) return;
    // Live preview can land on a Start Page, which focuses the address field on its own:
    // keep the quick switch open and take focus back instead of entering edit mode.
    if (qw.session) { const i = edInput(); if (i) i.blur(); qwFocus(); return; }
    edOn = true;
    closeQs();
    document.documentElement.classList.add('ocw-editing');
    const f = edField();
    if (f) { if (edIcon.parentElement !== f) f.append(edIcon, edRight); }
    edRight.classList.remove('ocw-ed-touched');
    const t = await activeTab();
    edPageUrl = (t && (t.pendingUrl || t.url)) || '';
    qsEngine = await engineName();
    edRefresh();
  }
  function edExit() {
    if (!edOn) return;
    edOn = false;
    edR.cancel();
    edZeroGen++; edZeroOff = true; edZero.hidden = true; edDd.classList.remove('ocw-ed-zeroed');
    edShow(false);
    document.documentElement.classList.remove('ocw-editing');
  }
  const onEdFocusIn = e => { if (isEdInput(e.target)) edEnter(); };
  // Focus can bounce while Vivaldi re-renders; judge by where it settles.
  const onEdFocusOut = e => { if (isEdInput(e.target)) setTimeout(() => { if (document.activeElement !== edInput()) edExit(); }, 0); };
  const onEdInput = e => { if (isEdInput(e.target)) edRefresh(); };
  const onEdKey = e => {
    if (!edOn || !isEdInput(e.target)) return;
    if (e.key === 'Escape') { edR.cancel(); edZeroGen++; edShow(false); setTimeout(() => { const i = edInput(); if (i && document.activeElement === i) i.blur(); }, 90); return; } // Vivaldi reverts the text and blurs; blur only as a fallback
    if (edDd.hidden || !edZeroOff) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); edR.hot(edR.st.sel + (e.key === 'ArrowDown' ? 1 : -1)); return; }
    // First row = what Vivaldi would do anyway, so leave Enter alone there.
    if (e.key === 'Enter' && edR.st.sel > 0) { e.preventDefault(); e.stopPropagation(); edR.run(e.altKey); }
  };
  edCopy.addEventListener('mousedown', e => e.preventDefault());
  edCopy.addEventListener('click', async () => {
    const lab = edCopy.querySelector('span');
    try { await navigator.clipboard.writeText(edPageUrl); }
    catch { const i = edInput(); if (i) { i.select(); document.execCommand('copy'); } }
    lab.textContent = 'Copied';
    edCopy.classList.add('ocw-ed-copied');
    setTimeout(() => { lab.textContent = 'Copy'; edCopy.classList.remove('ocw-ed-copied'); }, 1200);
  });
  edRight.addEventListener('mousedown', e => e.preventDefault());
  document.addEventListener('focusin', onEdFocusIn, true);
  document.addEventListener('focusout', onEdFocusOut, true);
  document.addEventListener('input', onEdInput, true);
  document.addEventListener('keydown', onEdKey, true);
  disposers.push(() => {
    document.removeEventListener('focusin', onEdFocusIn, true);
    document.removeEventListener('focusout', onEdFocusOut, true);
    document.removeEventListener('input', onEdInput, true);
    document.removeEventListener('keydown', onEdKey, true);
    edR.cancel();
    document.documentElement.classList.remove('ocw-editing');
    edDd.remove(); edIcon.remove(); edRight.remove();
  });
  if (isEdInput(document.activeElement)) edEnter();

  // ---- Ctrl+number strip (Figma "Num B - Numbered list") --------------------
  // Holding Ctrl alone for ~400ms shows what Ctrl+1..9 would jump to. Vivaldi reports key
  // state even while a page has focus (onKeyboardChanged), so no focus is taken. Any other key,
  // a click or a wheel turn cancels it, and it never comes back during the same Ctrl press.
  const NUM_MAX = 8;
  const numEl = h('div', 'ocw-num');
  numEl.hidden = true;
  numEl.setAttribute('role', 'toolbar');
  numEl.setAttribute('aria-label', 'Tabs by number');
  document.body.appendChild(numEl);
  disposers.push(() => numEl.remove());
  const num = { down: false, cancelled: false, timer: 0 };
  const numBlocked = () => qw.session || !qs.hidden || edOn;
  function numHide() { clearTimeout(num.timer); numEl.hidden = true; }
  function numCancel() { num.cancelled = true; numHide(); }
  async function numShow() {
    if (!num.down || num.cancelled || numBlocked()) return;
    const tabs = await onlyPages();
    if (!num.down || num.cancelled || numBlocked() || !tabs.length) return;
    const items = tabs.slice(0, NUM_MAX).map((t, i) => ({ n: i + 1, t, name: label(t) }));
    if (tabs.length > NUM_MAX) items.push({ n: 9, t: tabs[tabs.length - 1], name: 'Last' });
    numEl.textContent = '';
    for (const it of items) {
      const b = h('button', 'ocw-num-item');
      b.type = 'button';
      b.title = label(it.t);
      if (it.t.active) b.classList.add('ocw-num-cur');
      const top = h('span', 'ocw-num-top');
      top.append(Object.assign(document.createElement('kbd'), { textContent: String(it.n) }));
      if (/^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(it.t.pendingUrl || it.t.url || '')) top.appendChild(h('span', 'ocw-num-home', HOME_SVG));
      else if (favOf(it.t)) top.appendChild(Object.assign(document.createElement('img'), { src: favOf(it.t), alt: '', onerror() { this.remove(); } }));
      b.append(top, Object.assign(h('span', 'ocw-num-t'), { textContent: it.name }));
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('click', () => { numCancel(); chrome.tabs.update(it.t.id, { active: true }); });
      numEl.appendChild(b);
    }
    const bar = document.querySelector('#browser .mainbar');
    if (!bar) return;
    const r = bar.getBoundingClientRect();
    Object.assign(numEl.style, { left: (r.left + r.width / 2) + 'px', top: (r.bottom + 8) + 'px' });
    numEl.hidden = false;
  }
  function numCtrl(down) {
    if (down) {
      if (num.down) return; // key repeat or the duplicate report from the second channel
      num.down = true;
      num.cancelled = false;
      clearTimeout(num.timer);
      num.timer = setTimeout(numShow, 400);
    } else {
      num.down = false;
      num.cancelled = false;
      numHide();
    }
  }
  const onNumKbd = (win, down, mods, keyCode) => {
    if (win !== windowId) return;
    if (keyCode === 17) numCtrl(!!down);
    else if (down && num.down) numCancel();
  };
  try { vivaldi.tabsPrivate.onKeyboardChanged.addListener(onNumKbd); } catch { /* no key state events */ }
  const onNumKeyDown = e => { if (e.key === 'Control') { if (!e.repeat) numCtrl(true); } else if (num.down) numCancel(); };
  const onNumKeyUp = e => { if (e.key === 'Control') numCtrl(false); };
  const onNumPointer = e => { if (!numEl.hidden && !numEl.contains(e.target)) numCancel(); else if (num.down && numEl.hidden) num.cancelled = true; };
  document.addEventListener('keydown', onNumKeyDown, true);
  document.addEventListener('keyup', onNumKeyUp, true);
  document.addEventListener('mousedown', onNumPointer, true);
  document.addEventListener('wheel', onNumPointer, { capture: true, passive: true });
  // Ctrl+1..9 stay Vivaldi's own commands. They count tabs differently only when hidden panel
  // tabs sit among the first eight, so after the native jump check it against our numbering.
  const onNumShortcut = (win, combo) => {
    const m = win === windowId && /^Ctrl\+([1-9])$/.exec(combo);
    if (!m) return;
    numCancel();
    setTimeout(async () => {
      const tabs = await onlyPages();
      const want = m[1] === '9' ? tabs[tabs.length - 1] : tabs[Number(m[1]) - 1];
      if (want && !want.active) chrome.tabs.update(want.id, { active: true });
    }, 120);
  };
  try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onNumShortcut); } catch { /* no forwarded shortcuts */ }
  disposers.push(() => {
    clearTimeout(num.timer);
    try { vivaldi.tabsPrivate.onKeyboardChanged.removeListener(onNumKbd); } catch { /* ignore */ }
    try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onNumShortcut); } catch { /* ignore */ }
    document.removeEventListener('keydown', onNumKeyDown, true);
    document.removeEventListener('keyup', onNumKeyUp, true);
    document.removeEventListener('mousedown', onNumPointer, true);
    document.removeEventListener('wheel', onNumPointer, true);
  });

  // ---- Permission prompts (Figma "Permissions A · Card") ----
  // Rewrites Vivaldi's native prompt text into "<host> wants to …" with a hint,
  // swaps the icon for a line icon and relabels Deny as Block. Native buttons keep working.
  const PERM_ICONS = {
    devices: '<path d="M1.8 4h7.5v5.5H1.8zM4 11h3.2M5.6 9.5V11"/><rect x="10" y="5" width="2.6" height="6" rx=".7"/>',
    cam: '<rect x="2" y="4" width="7" height="6" rx="1.3"/><path d="m9 6.3 3-1.6v4.6L9 7.7"/>',
    mic: '<rect x="5.2" y="1.8" width="3.6" height="6.4" rx="1.8"/><path d="M3.5 6.8a3.5 3.5 0 0 0 7 0M7 10.3v2"/>',
    bell: '<path d="M7 2a3 3 0 0 0-3 3v2.5L3 9.5h8L10 7.5V5a3 3 0 0 0-3-3zM6 11.5a1 1 0 0 0 2 0"/>',
    loc: '<path d="M7 12.3s3.8-3.6 3.8-6.5a3.8 3.8 0 0 0-7.6 0c0 2.9 3.8 6.5 3.8 6.5z"/><circle cx="7" cy="5.8" r="1.3"/>',
    generic: '<rect x="3.5" y="6.3" width="7" height="5.2" rx="1.3"/><path d="M5 6.3V4.8a2 2 0 0 1 4 0v1.5"/>',
  };
  const PERM_RULES = [
    [/other (services|apps|devices) on this device|local network|devices on your local/i, 'devices', 'connect to apps on this device', 'Lets the site talk to apps installed on this computer. Safe to block if you only use the web.'],
    [/camera/i, 'cam', 'use your camera', 'You can change this anytime from the lock icon.'],
    [/microphone/i, 'mic', 'use your microphone', 'You can change this anytime from the lock icon.'],
    [/notification/i, 'bell', 'send notifications', 'Notifications can appear even when the tab is closed.'],
    [/location/i, 'loc', 'know your location', 'Used to show results near you.'],
  ];
  // React owns the native header, so we never edit its children: the native
  // title and icon are hidden by CSS, our text is appended after them and the
  // icon is drawn by CSS from data-ocw-perm on the popup.
  const permIconUrl = k => 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' + PERM_ICONS[k] + '</svg>') + '")';
  const decoratePerm = pop => {
    const header = pop.querySelector('.addressfield-popup-header');
    const h1 = header && header.querySelector('h1');
    if (!h1) return;
    const src = h1.textContent.trim();
    let box = header.querySelector('.ocw-perm-text');
    if (box && box.dataset.src === src) return;
    const urlMatch = src.match(/[\u201c"]([^\u201d"]+)[\u201d"]/);
    let host = urlMatch ? urlMatch[1] : '';
    try { host = new URL(host).hostname.replace(/^www\./, ''); } catch (e) {}
    const rule = PERM_RULES.find(r => r[0].test(src));
    const action = rule ? rule[2] : (src.split(/would like to\s+/i)[1] || src).replace(/\.$/, '');
    if (!box) { box = document.createElement('div'); box.className = 'ocw-perm-text'; header.appendChild(box); }
    box.dataset.src = src;
    box.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'ocw-perm-title';
    title.append(Object.assign(document.createElement('b'), { textContent: host || 'This site' }), ' wants to ' + action);
    box.append(title, Object.assign(document.createElement('div'), { className: 'ocw-perm-note', textContent: rule ? rule[3] : 'You can change this anytime from the lock icon.' }));
    pop.style.setProperty('--ocw-perm-icon', permIconUrl(rule ? rule[1] : 'generic'));
    pop.classList.add('ocw-perm');
    const deny = pop.querySelector('.permission-buttons input[value="Deny"]');
    if (deny) deny.value = 'Block';
  };
  const scanPerm = () => document.querySelectorAll('.addressfield-popup-container.permission-popup').forEach(decoratePerm);
  uiWatch(scanPerm);
  scanPerm();

  // ---- Seamless frame (Figma 5C): the window takes the page background ----
  // Samples the top rows of the visible page and paints the frame with that
  // color, so the page looks like it continues to the window edge.
  {
    const root = document.documentElement;
    let busy = false, busyAt = 0, lastKey = '';
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 8;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const apply = (r, g, b) => {
      const key = r + ',' + g + ',' + b;
      if (key === lastKey) return;
      lastKey = key;
      root.style.setProperty('--ocw-page', 'rgb(' + key + ')');
      root.classList.add('ocw-page-tinted');
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      root.classList.toggle('ocw-light', lum > 0.6);
    };
    let idleTicks = 0;
    const sample = (force) => {
      // At browser startup a capture callback can never arrive; don't let that freeze sampling.
      if (busy && Date.now() - busyAt > 4000) busy = false;
      if (busy || windowId == null || document.hidden) return;
      if (document.getElementById('browser')?.classList.contains('fullscreen')) return;
      busy = true; busyAt = Date.now();
      // The page, not this UI document, holds keyboard focus, so ask the window.
      chrome.windows.get(windowId, w => {
        if (chrome.runtime.lastError || !w || w.state === 'minimized') { busy = false; return; }
        // Unfocused but visible (e.g. side by side): sample every third tick.
        if (!w.focused && !force && (++idleTicks % 3)) { busy = false; return; }
        // Same color for a while: check every fourth tick (10s) until a tab event forces one.
        if (!force && stableRuns >= 3 && (++calmTicks % 4)) { busy = false; return; }
        capture();
      });
    };
    const capture = () => {
      try {
        // Only the top rows are read, so a low-quality capture is enough and decodes cheaply.
        chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 92 }, url => {
          if (chrome.runtime.lastError || !url) { busy = false; return; }
          const img = new Image();
          img.onload = () => {
            try {
              // The page background is the color that dominates its edges
              // (top row and left columns), not whatever sits at the
              // top center (headers, search boxes, frosted bands).
              // Only the top 4% of the page, scaled without blending in content further down;
              // high JPEG quality keeps the exact shade (q30 shifted dark grays by ~3 levels).
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(img, 0, 0, img.width, Math.max(8, Math.round(img.height * 0.04)), 0, 0, 256, 8);
              const d = ctx.getImageData(0, 0, 256, 8).data;
              const counts = new Map();
              const add = (x, y) => {
                const i = (y * 256 + x) * 4;
                const k = (d[i] >> 2) + ',' + (d[i + 1] >> 2) + ',' + (d[i + 2] >> 2);
                const v = counts.get(k);
                if (v) { v.n++; v.r += d[i]; v.g += d[i + 1]; v.b += d[i + 2]; }
                else counts.set(k, { n: 1, r: d[i], g: d[i + 1], b: d[i + 2] });
              };
              // Skip the right edge: it holds the page scrollbar while the window is visible.
              // Top band only: side columns land inside content (video players, images).
              for (let x = 2; x < 236; x++) { add(x, 0); add(x, 1); }
              let best = null;
              for (const v of counts.values()) if (!best || v.n > best.n) best = v;
              const m = [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
              const prevC = window.__ocwPageLast && window.__ocwPageLast.color;
              stableRuns = prevC && Math.abs(prevC[0] - m[0]) + Math.abs(prevC[1] - m[1]) + Math.abs(prevC[2] - m[2]) < 6 ? stableRuns + 1 : 0;
              window.__ocwPageLast = { color: m, share: best.n, at: Date.now() };
              apply(m[0], m[1], m[2]);
            } catch (e) { /* tainted or empty capture: keep the current color */ }
            img.src = ''; // drop the decoded frame right away
            busy = false;
          };
          img.onerror = () => { busy = false; };
          img.src = url;
        });
      } catch (e) { busy = false; }
    };
    let stableRuns = 0, calmTicks = 0;
    const soon = () => { stableRuns = 0; setTimeout(() => sample(true), 350); };
    const onPageTab = () => soon();
    const onPageUpdated = (id, info, tab) => { if (tab && tab.active && tab.windowId === windowId && (info.status === 'complete' || info.url)) soon(); };
    chrome.tabs.onActivated.addListener(onPageTab);
    chrome.tabs.onUpdated.addListener(onPageUpdated);
    window.addEventListener('focus', onPageTab);
    const pageTimer = setInterval(() => sample(false), 2500);
    soon();
    disposers.push(() => {
      chrome.tabs.onActivated.removeListener(onPageTab);
      chrome.tabs.onUpdated.removeListener(onPageUpdated);
      window.removeEventListener('focus', onPageTab);
      clearInterval(pageTimer);
      root.classList.remove('ocw-page-tinted', 'ocw-light');
      root.style.removeProperty('--ocw-page');
    });
  }

  // ---- WhatsApp chat head (Figma 104:351 A) ----
  // The YouTube Clean extension reports new WhatsApp messages; show a floating
  // avatar bottom-right (hover: name + message; click: open that chat).
  {
    let head = null, hideTimer = 0;
    const close = () => { clearTimeout(hideTimer); head?.classList.add('ocw-wab-out'); const h = head; head = null; setTimeout(() => h?.remove(), 180); };
    // The avatar ring fills over 9 s (CSS) and its animationend closes the head;
    // hovering pauses the ring. With reduced motion there is no ring animation, so use a timer.
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const arm = () => { clearTimeout(hideTimer); if (reduced.matches) hideTimer = setTimeout(close, 9000); };
    const show = (msg, relayId) => {
      head?.remove();
      head = document.createElement('div');
      head.className = 'ocw-wab';
      head.setAttribute('role', 'button');
      head.tabIndex = 0;
      head.setAttribute('aria-label', 'New WhatsApp message from ' + msg.name);
      const pill = document.createElement('div');
      pill.className = 'ocw-wab-pill';
      const nm = document.createElement('b'); nm.textContent = msg.name;
      const pv = document.createElement('span'); pv.textContent = msg.preview || '';
      pill.append(nm, pv);
      const av = document.createElement('div');
      av.className = 'ocw-wab-av';
      const initials = () => { av.textContent = (msg.name.split(/\s+/).map(w => (w.match(/\p{L}|\p{N}/u) || [''])[0]).filter(Boolean).slice(0, 2).join('') || '?').toUpperCase(); };
      if (msg.avatar) { const im = document.createElement('img'); im.alt = ''; im.src = msg.avatar; im.onerror = () => { im.remove(); initials(); }; av.append(im); } else initials();
      if (msg.count > 0) { const b = document.createElement('i'); b.className = 'ocw-wab-n'; b.textContent = msg.count > 99 ? '99+' : String(msg.count); av.append(b); }
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'ocw-wab-x'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '\u00d7';
      x.addEventListener('click', e => { e.stopPropagation(); close(); });
      av.addEventListener('animationend', e => { if (e.animationName === 'ocw-wab-count') close(); });
      head.append(pill, av, x);
      const open = () => {
        chrome.tabs.update(msg.tabId, { active: true });
        chrome.windows.update(msg.windowId, { focused: true });
        try { chrome.runtime.sendMessage(relayId, { type: 'wa-open', tabId: msg.tabId, name: msg.name }); } catch { /* relay gone */ }
        close();
      };
      head.addEventListener('click', open);
      head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } if (e.key === 'Escape') close(); });
      head.addEventListener('mouseenter', () => clearTimeout(hideTimer));
      head.addEventListener('mouseleave', arm);
      document.body.append(head);
      arm();
    };
    const onExternal = (msg, sender) => {
      if (!msg || msg.type !== 'wa-bubble' || typeof msg.name !== 'string' || !msg.tabId) return;
      chrome.tabs.get(msg.tabId, t => {
        if (chrome.runtime.lastError || !t) return;
        chrome.windows.get(t.windowId, w => {
          if (t.active && w && w.focused && w.state !== 'minimized') return; // already looking at WhatsApp
          show(msg, sender.id);
        });
      });
    };
    chrome.runtime.onMessageExternal.addListener(onExternal);
    disposers.push(() => { chrome.runtime.onMessageExternal.removeListener(onExternal); head?.remove(); clearTimeout(hideTimer); });
    window.__ocwTestBubble = msg => show({ tabId: 0, windowId, count: 3, ...msg }, chrome.runtime.id);
  }

  // ---- A8 windowed fullscreen: hide the bar while a page of the active tab fills the window ----
  {
    const wfsTabs = new Set();
    const wfsApply = () => {
      if (!wfsTabs.size) { document.documentElement.classList.remove('ocw-wfs'); return; }
      chrome.tabs.query({ active: true, windowId }, ts => {
        if (chrome.runtime.lastError) return;
        document.documentElement.classList.toggle('ocw-wfs', !!ts && ts.length > 0 && wfsTabs.has(ts[0].id));
      });
    };
    const wfsOnExternal = msg => {
      if (!msg || msg.type !== 'wfs' || msg.windowId !== windowId || !msg.tabId) return;
      if (msg.on) wfsTabs.add(msg.tabId); else wfsTabs.delete(msg.tabId);
      wfsApply();
    };
    const wfsOnRemoved = id => { if (wfsTabs.delete(id)) wfsApply(); };
    chrome.runtime.onMessageExternal.addListener(wfsOnExternal);
    chrome.tabs.onActivated.addListener(wfsApply);
    chrome.tabs.onRemoved.addListener(wfsOnRemoved);
    disposers.push(() => {
      chrome.runtime.onMessageExternal.removeListener(wfsOnExternal);
      chrome.tabs.onActivated.removeListener(wfsApply);
      chrome.tabs.onRemoved.removeListener(wfsOnRemoved);
      document.documentElement.classList.remove('ocw-wfs');
    });
  }

  // ---- B2 Frost settings: brand header, FROST group with "About Frost", page title ----
  // The settings page is rendered inside this UI document (.vivaldi-settings); CSS does the restyling,
  // this adds the few elements CSS cannot (brand, About Frost, title). Native controls are never touched.
  {
    const FROST_VERSION = '1.0.0';
    const RELEASES = 'https://github.com/Mntrvcss/frost/releases';
    const SNOW = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5M6.2 2.7 8 4.2l1.8-1.5M6.2 13.3 8 11.8l1.8 1.5"/></svg>';
    const LOGO = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><defs><linearGradient id="ocw-set-lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a3166"/><stop offset="1" stop-color="#0e1124"/></linearGradient></defs><rect width="28" height="28" rx="8" fill="url(#ocw-set-lg)"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" transform="translate(14 14)"><path d="M0-7.5v15M-6.5-3.75l13 7.5M-6.5 3.75l13-7.5"/></g></svg>';
    const added = [];
    const decorate = root => {
      if (root.dataset.ocwSet) return;
      const sb = root.querySelector('.settings-sidebar'), ct = root.querySelector('.settings-content');
      if (!sb || !ct) return;
      root.dataset.ocwSet = '1';
      const brand = h('div', 'ocw-set-brand', '<span class="ocw-set-logo">' + LOGO + '</span><b>Frost</b>');
      sb.prepend(brand);
      const grp = h('div', 'ocw-set-frost', '<div class="ocw-set-cap">FROST</div><button type="button" class="ocw-set-item"><span class="ocw-set-ic">' + SNOW + '</span><span>About Frost</span></button><button type="button" class="ocw-set-item ocw-set-helper"><span class="ocw-set-ic"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M6.5 2.5h3v1.6a1.2 1.2 0 1 0 2.4 0V2.5H13.5v3h-1.6a1.2 1.2 0 1 0 0 2.4h1.6v5.6h-11V8.9h1.6a1.2 1.2 0 1 0 0-2.4H2.5v-4h4z"/></svg></span><span>Frost Helper</span></button>');
      sb.append(grp);
      const title = h('h1', 'ocw-set-title', '');
      ct.prepend(title);
      const about = h('div', 'ocw-set-about', '');
      about.innerHTML = '<h1 class="ocw-set-title">About Frost</h1><section class="ocw-about-card"><div class="ocw-about-hero"><span class="ocw-about-logo">' + LOGO.replace('width="28" height="28"', 'width="56" height="56"') + '</span><div><b>Frost</b><span class="ocw-about-ver"></span></div></div>' +
        '<div class="ocw-about-row"><span>Browser engine</span><span class="ocw-about-viv"></span></div>' +
        '<div class="ocw-about-row"><span>Frost Helper</span><span class="ocw-about-helper"></span></div>' +
        '<div class="ocw-about-row"><span>Updates</span><button type="button" class="ocw-about-check">Check for updates</button></div></section>';
      ct.append(about);
      const fillViv = v => {
        about.querySelector('.ocw-about-ver').textContent = 'Frost ' + FROST_VERSION + (v ? ' \u2014 based on Vivaldi ' + v : '');
        about.querySelector('.ocw-about-viv').textContent = v ? 'Vivaldi ' + v : '';
      };
      fillViv('');
      try { vivaldi.utilities.getVersion().then(v => { if (v && v.vivaldiVersion) fillViv(v.vivaldiVersion); }, () => {}); } catch { /* older Vivaldi */ }
      try {
        chrome.management.getAll(l => {
          const e = (l || []).find(x => x.name === 'Frost Helper' || x.name === 'YouTube Clean');
          about.querySelector('.ocw-about-helper').textContent = e ? e.version + (e.enabled ? '' : ' (off)') : 'not installed';
        });
      } catch { about.querySelector('.ocw-about-helper').textContent = 'unknown'; }
      about.querySelector('.ocw-about-check').addEventListener('click', () => { try { chrome.tabs.create({ url: RELEASES }); } catch { /* ignore */ } });
      grp.querySelector('.ocw-set-helper').addEventListener('click', () => {
        try { chrome.management.getAll(l => { const e = (l || []).find(x => x.name === 'Frost Helper'); if (e && e.optionsUrl) chrome.tabs.create({ url: e.optionsUrl }); }); } catch { /* ignore */ }
      });
      const item = grp.querySelector('.ocw-set-item');
      const setAbout = on => { root.classList.toggle('ocw-about-on', on); item.classList.toggle('ocw-set-active', on); };
      item.addEventListener('click', () => setAbout(true));
      sb.querySelector('.settings-navigation')?.addEventListener('click', () => setAbout(false), true);
      added.push({ root, nodes: [brand, grp, title, about] });
      syncTitle(root);
    };
    const syncTitle = root => {
      const t = root.querySelector(':scope > .settings-content > .ocw-set-title');
      const sel = root.querySelector('.settings-navigation .category-selected');
      if (t && sel && t.textContent !== sel.textContent.trim()) t.textContent = sel.textContent.trim();
      const si = root.querySelector('.settings-search');
      if (si && si.placeholder === 'Search') si.placeholder = 'Search settings';
    };
    // Browser-name text: only these exact phrases, only in text nodes of labels and descriptions
    // (never inputs, options, links, account/legal text or the About page).
    const BRAND = [
      [/\bVivaldi (isn\u2019t|isn't|is) your default browser/g, 'Frost $1 your default browser'],
      [/\bupdates of Vivaldi\b/g, 'updates of Frost'],
      [/\bentire Vivaldi user interface\b/g, 'entire Frost user interface'],
      [/\bdefault Vivaldi icon set\b/g, 'default Frost icon set'],
      [/^(\s*)Vivaldi (Button Menu|Button|Icon|Welcome Tour|Help)(\s*)$/g, '$1Frost $2$3'],
      [/^(\s*)Share Vivaldi(\s*)$/g, '$1Share Frost$2'],
      [/^(\s*)Vivaldi currently stores/g, '$1Frost currently stores'],
      [/\bPrivacy in Vivaldi\b/g, 'Privacy in Frost'],
    ];
    const SKIP = /^(OPTION|SELECT|INPUT|TEXTAREA|A|SCRIPT|STYLE|SVG|CODE)$/;
    const brandText = el => {
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeValue.includes('Vivaldi') && n.parentElement && !SKIP.test(n.parentElement.tagName) && !n.parentElement.closest('a, .ocw-set-about, select') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
      const hit = [];
      for (let n = tw.nextNode(); n; n = tw.nextNode()) hit.push(n);
      for (const n of hit) {
        let t = n.nodeValue;
        for (const [re, to] of BRAND) t = t.replace(re, to);
        if (t !== n.nodeValue) n.nodeValue = t;
      }
    };
    let raf = 0;
    const dirty = new Set();
    const scan = () => {
      raf = 0;
      for (const r of document.querySelectorAll('.vivaldi-settings')) {
        const fresh = !r.dataset.ocwSet;
        decorate(r);
        if (!r.dataset.ocwSet) continue;
        syncTitle(r);
        const ct = r.querySelector(':scope > .settings-content');
        if (ct && fresh) brandText(ct);
      }
      for (const el of dirty) { if (el.isConnected) brandText(el); }
      dirty.clear();
    };
    const mo = new MutationObserver(recs => {
      for (const r of recs) {
        if (r.type === 'attributes') continue;
        const t = r.type === 'characterData' ? r.target.parentElement : r.target;
        if (t && t.closest && t.closest('.settings-content')) dirty.add(t);
      }
      if (!raf) raf = requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], characterData: true });
    scan();
    disposers.push(() => {
      mo.disconnect(); cancelAnimationFrame(raf);
      for (const a of added) { a.nodes.forEach(n => n.remove()); delete a.root.dataset.ocwSet; a.root.classList.remove('ocw-about-on'); }
    });
  }

  // ---- Workspaces (Figma 123:351 · 1): named, colored tab groups. Tabs are keyed by Vivaldi's
  // persistent ext_id; "Main" holds every unassigned tab. Only the active workspace shows in the
  // bar, Ctrl+Tab and the switcher; activating any tab moves to its workspace. Alt+1-9 jumps,
  // Alt+` opens the switcher. Idle tabs of other workspaces hibernate after 10 minutes. ----
  {
    const KEY = 'ocw-ws';
    const COLORS = ['#7ee2b0', '#f5c46b', '#ff8fa3', '#7cc8ff', '#c9a2ff', '#ffa86b'];
    const MAIN = { id: 'main', name: 'Main', color: '#a9b8ff' };
    // Display colour comes from the workspace's position (Main first), so nothing extra is stored.
    const wsCol = i => (i === 0 ? MAIN.color : COLORS[(i - 1) % COLORS.length]);
    let st = { list: [], map: {}, active: 'main' };
    const extId = t => { try { return JSON.parse(t.vivExtData || '{}').ext_id || ''; } catch { return ''; } };
    const all = () => [MAIN, ...st.list];
    const byId = id => all().find(w => w.id === id) || MAIN;
    const wsOf = t => { const w = st.map[extId(t)]; return w && st.list.some(x => x.id === w) ? w : 'main'; };
    const persist = () => chrome.storage.local.set({ [KEY]: st });
    // Used by the bar, Ctrl+Tab and the switcher to list only this workspace.
    window.__ocwWsShow = t => !st.list.length || t.active || wsOf(t) === st.active;

    const el = h('div', 'ocw-ws');
    el.hidden = true;
    window.__ocwWsEl = el;
    // The title overlay stops before the pills (right-aligned in the field) so the two never overlap (CSS .ocw-title uses --ocw-ws-w).
    const wsRo = new ResizeObserver(() => {
      const w = el.isConnected && !el.hidden ? Math.ceil(el.getBoundingClientRect().width) + 10 : 0;
      document.documentElement.style.setProperty('--ocw-ws-w', w + 'px');
    });
    wsRo.observe(el);
    function wsDraw() {
      el.hidden = !st.list.length;
      el.textContent = '';
      if (!st.list.length) return;
      all().forEach((w, i) => {
        const b = h('button', 'ocw-ws-pill' + (w.id === st.active ? ' ocw-ws-on' : ''));
        b.type = 'button';
        b.style.setProperty('--ws', wsCol(i));
        b.title = `${w.name}  (Alt ${i + 1})`;
        b.setAttribute('aria-label', `Workspace ${w.name}`);
        b.setAttribute('aria-pressed', String(w.id === st.active));
        b.innerHTML = '<i></i><span></span>';
        b.querySelector('span').textContent = w.name;
        b.addEventListener('click', e => { e.stopPropagation(); if (w.id === st.active) openPicker(); else switchTo(w.id); });
        el.appendChild(b);
      });
    }

    async function switchTo(id, keepTab) {
      if (!all().some(w => w.id === id)) return;
      st.active = id;
      persist();
      wsDraw();
      if (!keepTab) {
        const tabs = await queryTabs();
        const mine = tabs.filter(t => isPage(t) && wsOf(t) === id);
        const pick = mru.map(x => mine.find(t => t.id === x)).find(Boolean) || mine.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
        if (pick) chrome.tabs.update(pick.id, { active: true });
        else newTab();
      }
      render();
    }
    function wsCreate(name) {
      const w = { id: 'w' + Date.now().toString(36), name: name.trim().slice(0, 24) || 'Workspace', color: COLORS[st.list.length % COLORS.length] };
      st.list.push(w);
      switchTo(w.id);
      return w;
    }
    function wsRemove(id) {
      st.list = st.list.filter(w => w.id !== id);
      for (const k of Object.keys(st.map)) if (st.map[k] === id) delete st.map[k]; // its tabs go back to Main
      if (st.active === id) st.active = 'main';
      persist(); wsDraw(); render();
    }
    // Delete with undo: remember the workspace, its slot in the list, and which live tabs it held.
    async function wsDelete(id) {
      const idx = st.list.findIndex(x => x.id === id);
      if (idx < 0) return;
      const w = { ...st.list[idx] };
      const snap = { w, idx, wasActive: st.active === id, keys: (await queryTabs()).filter(t => extId(t) && st.map[extId(t)] === id).map(extId) };
      wsRemove(id);
      const lead = h('span', 'ocw-ws-toastbar');
      lead.style.setProperty('--ws', wsCol(idx + 1));
      if (window.__ocwSites && window.__ocwSites.toast) window.__ocwSites.toast({ slot: 'bottom', lead, title: 'Workspace "' + w.name + '" deleted', buttons: [{ label: 'Undo', primary: true, run: () => wsRestore(snap) }] });
    }
    async function wsRestore(snap) {
      if (st.list.some(x => x.id === snap.w.id)) return;
      st.list.splice(Math.min(snap.idx, st.list.length), 0, snap.w);
      const live = new Set((await queryTabs()).map(extId));
      for (const k of snap.keys) if (live.has(k)) st.map[k] = snap.w.id; // tabs closed meanwhile are skipped
      if (snap.wasActive) { switchTo(snap.w.id, true); return; }
      persist(); wsDraw(); render();
    }
    function wsRename(id, name) { const w = st.list.find(x => x.id === id); if (w && name.trim()) { w.name = name.trim().slice(0, 24); persist(); wsDraw(); } }
    async function moveTab(tab, id) {
      const k = extId(tab);
      if (!k) return;
      if (id === 'main') delete st.map[k]; else st.map[k] = id;
      persist(); render();
    }

    // New tabs join the opener's workspace, else the active one.
    const onCreated = t => {
      if (t.windowId !== windowId || !st.list.length) return;
      setTimeout(() => chrome.tabs.get(t.id, tab => {
        if (chrome.runtime.lastError || !tab) return;
        const opener = tab.openerTabId && tabsById.get(tab.openerTabId);
        const target = opener ? wsOf(opener) : st.active;
        if (target !== 'main' && extId(tab)) { st.map[extId(tab)] = target; persist(); render(); }
      }), 150);
    };
    // Activating a tab from another workspace (palette, link, Vivaldi) moves there.
    const onActivated = ({ tabId, windowId: w }) => {
      if (w !== windowId || !st.list.length) return;
      chrome.tabs.get(tabId, t => { if (!chrome.runtime.lastError && t && isPage(t) && wsOf(t) !== st.active) switchTo(wsOf(t), true); });
    };
    chrome.tabs.onCreated.addListener(onCreated);
    chrome.tabs.onActivated.addListener(onActivated);
    const onStore = (ch, area) => { if (area === 'local' && ch[KEY] && ch[KEY].newValue) { const a = st.active; st = { ...ch[KEY].newValue, active: a }; wsDraw(); render(); } };
    chrome.storage.onChanged.addListener(onStore);
    chrome.storage.local.get(KEY, r => { if (r && r[KEY]) st = { list: [], map: {}, active: 'main', ...r[KEY] }; wsDraw(); render(); });

    // Hibernate idle tabs outside the active workspace.
    // Other workspaces' tabs sleep after 10 minutes: handled by the single tab-sleep sweep (window.__ocwWs.other).

    // Switcher (click the active pill, Alt+`).
    const pk = h('div', 'ocw-ws-picker');
    pk.hidden = true;
    pk.setAttribute('role', 'dialog');
    pk.setAttribute('aria-label', 'Switch workspace');
    document.body.appendChild(pk);
    let pkSel = 0;
    async function drawPicker() {
      const tabs = (await queryTabs()).filter(isPage);
      pk.innerHTML = '<div class="ocw-ws-head"><b>Workspaces</b><span>Alt \u0060 or click the pill</span></div><div class="ocw-ws-rows"></div>';
      const rows = pk.querySelector('.ocw-ws-rows');
      all().forEach((w, i) => {
        const mine = tabs.filter(t => wsOf(t) === w.id);
        const idle = mine.filter(t => !t.active);
        const asleep = idle.length > 0 && idle.every(t => t.discarded);
        const seen = new Set();
        const favs = mine.filter(t => { const k = host(t) || t.url; return k && !seen.has(k) && seen.add(k); }).slice(0, 3);
        const r = h('div', 'ocw-ws-row' + (i === pkSel ? ' ocw-ws-hot' : '') + (w.id === st.active ? ' ocw-ws-cur' : ''));
        r.style.setProperty('--ws', wsCol(i));
        r.setAttribute('role', 'option');
        r.innerHTML = `<span class="ocw-ws-bar"></span><div class="ocw-ws-tx"><div class="ocw-ws-l1"><b></b>${w.id === st.active ? '<em class="ocw-ws-curtag">Current</em>' : ''}</div><div class="ocw-ws-l2"><span class="ocw-ws-favs"></span><span class="ocw-ws-n"></span></div></div>${w.id === 'main' ? '' : '<button type="button" class="ocw-ws-del" title="Delete workspace (tabs move to Main)" aria-label="Delete workspace">\u2715</button>'}${asleep ? '<span class="ocw-ws-zz">zz</span>' : ''}<span class="ocw-ws-key">Alt</span>${kbd(String(i + 1))}`;
        r.querySelector('b').textContent = w.name;
        const fv = r.querySelector('.ocw-ws-favs');
        for (const t of favs) { const im = Object.assign(document.createElement('img'), { alt: '', src: favOf(t) }); im.onerror = () => im.remove(); fv.appendChild(im); }
        fv.hidden = !favs.length;
        r.querySelector('.ocw-ws-n').textContent = `${mine.length} tab${mine.length === 1 ? '' : 's'}${asleep ? ' \u00b7 asleep' : ''}`;
        r.addEventListener('click', () => { closePicker(); switchTo(w.id); });
        r.addEventListener('mousemove', () => { if (pkSel !== i) { pkSel = i; pk.querySelectorAll('.ocw-ws-row').forEach((x, k) => x.classList.toggle('ocw-ws-hot', k === i)); } });
        if (w.id !== 'main') {
          r.querySelector('b').addEventListener('dblclick', e => { e.stopPropagation(); editName(r.querySelector('b'), w); });
          r.querySelector('.ocw-ws-del').addEventListener('click', e => { e.stopPropagation(); wsDelete(w.id).then(drawPicker); });
        }
        rows.appendChild(r);
      });
      const add = h('div', 'ocw-ws-add');
      add.innerHTML = '<span class="ocw-ws-plus">+</span><input type="text" placeholder="New workspace" maxlength="24" spellcheck="false" aria-label="New workspace name">' + kbd('N');
      const inp = add.querySelector('input');
      add.addEventListener('mousedown', e => { if (e.target !== inp) { e.preventDefault(); inp.focus(); } });
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && inp.value.trim()) { closePicker(); wsCreate(inp.value); } if (e.key === 'Escape') closePicker(); });
      pk.appendChild(add);
      pk.appendChild(h('div', 'ocw-ws-foot', `<span>${kbd('\u2191\u2193')} move</span><span>${kbd('Enter')} switch</span><span>${kbd('F2')} rename</span><span>${kbd('Del')} delete</span>`));
    }
    function editName(b, w) {
      const i = Object.assign(document.createElement('input'), { className: 'ocw-ws-edit', value: w.name, maxLength: 24 });
      b.replaceWith(i); i.focus(); i.select();
      const done = ok => { if (ok) wsRename(w.id, i.value); drawPicker(); };
      i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      i.addEventListener('blur', () => done(true));
    }
    function placePicker() {
      const a = el.isConnected && !el.hidden ? el.getBoundingClientRect() : null;
      pk.style.left = (a ? Math.max(8, a.left - 8) : (window.innerWidth - 400) / 2) + 'px';
      pk.style.top = (a ? a.bottom + 10 : 64) + 'px';
    }
    function openPicker() { pkSel = Math.max(0, all().findIndex(w => w.id === st.active)); pk.hidden = false; placePicker(); drawPicker(); window.focus(); }
    function closePicker() { pk.hidden = true; }
    const onDown = e => { if (!pk.hidden && !pk.contains(e.target) && !el.contains(e.target)) closePicker(); };
    const isAlt = e => e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey;
    const onKey = e => {
      if (!pk.hidden && document.activeElement?.tagName !== 'INPUT') {
        const n = all().length;
        if (e.key === 'Escape') { e.preventDefault(); closePicker(); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pkSel = (pkSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; pk.querySelectorAll('.ocw-ws-row').forEach((x, k) => x.classList.toggle('ocw-ws-hot', k === pkSel)); return; }
        if (e.key === 'Enter') { e.preventDefault(); const w = all()[pkSel]; closePicker(); if (w) switchTo(w.id); return; }
        const hotRow = pk.querySelectorAll('.ocw-ws-row')[pkSel];
        const hotWs = all()[pkSel];
        if (e.key === 'F2' && hotRow && hotWs && hotWs.id !== 'main') { e.preventDefault(); editName(hotRow.querySelector('b'), hotWs); return; }
        if (e.key === 'Delete' && hotWs && hotWs.id !== 'main') { e.preventDefault(); wsDelete(hotWs.id).then(() => { pkSel = Math.min(pkSel, all().length - 1); drawPicker(); }); return; }
        if ((e.key === 'n' || e.key === 'N') && !e.altKey && !e.ctrlKey && !e.metaKey) { const ni = pk.querySelector('.ocw-ws-add input'); if (ni) { e.preventDefault(); ni.focus(); } return; }
      }
      if (!isAlt(e)) return;
      if (e.code === 'Backquote') { e.preventDefault(); e.stopPropagation(); pk.hidden ? openPicker() : closePicker(); return; }
      const m = /^Digit([1-9])$/.exec(e.code);
      if (m && st.list.length) { const w = all()[Number(m[1]) - 1]; if (w) { e.preventDefault(); e.stopPropagation(); closePicker(); switchTo(w.id); } }
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    let lastViv = 0;
    const onViv = (win, combo) => {
      if (win !== windowId || Date.now() - lastViv < 150) return;
      if (combo === 'Alt+`') { lastViv = Date.now(); pk.hidden ? openPicker() : closePicker(); return; }
      const m = /^Alt\+([1-9])$/.exec(combo);
      if (m && st.list.length) { const w = all()[Number(m[1]) - 1]; if (w) { lastViv = Date.now(); switchTo(w.id); } }
    };
    try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onViv); } catch { /* no forwarded shortcuts */ }

    window.__ocwWs = { list: all, active: () => st.active, create: wsCreate, switchTo, moveTab, openPicker, wsOf, other: t => st.list.length > 0 && wsOf(t) !== st.active };
    disposers.push(() => {
      wsRo.disconnect(); document.documentElement.style.removeProperty('--ocw-ws-w');
      chrome.tabs.onCreated.removeListener(onCreated);
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.storage.onChanged.removeListener(onStore);
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onViv); } catch { /* ignore */ }
      el.remove(); pk.remove();
      delete window.__ocwWs; delete window.__ocwWsEl; delete window.__ocwWsShow;
    });
  }

  // ---- Tab sleep: background tabs unused for 15 minutes are discarded (they stay in the bar and
  // reload on click). Kept awake: the active tab, audible, pinned, split view, chat apps, tabs
  // that opted out of auto-discard, and tabs that are still loading. ----
  {
    const SLEEP_MIN = 15;
    const WS_SLEEP_MIN = 10;
    const sleepHost = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const AWAKE = /(^|\.)(web\.whatsapp\.com|discord\.com|app\.slack\.com|teams\.microsoft\.com|teams\.live\.com)$/;
    async function sleepSweep(dry) {
      const tabs = await new Promise(r => chrome.tabs.query({}, r));
      const limit = Date.now() - SLEEP_MIN * 60000;
      const idleAll = tabs.filter(t => /^https?:/.test(t.url || '') && !t.active && !t.discarded && !t.audible && !t.pinned
        && t.autoDiscardable !== false && t.status === 'complete' && !tilingOf(t)
        && t.lastAccessed && t.lastAccessed < limit && !AWAKE.test(sleepHost(t.url)));
      // Tabs of the other workspaces sleep sooner (10 min) with the lighter guards they always had.
      const wsx = window.__ocwWs;
      const wsLimit = Date.now() - WS_SLEEP_MIN * 60000;
      const idleWs = wsx ? tabs.filter(t => t.windowId === windowId && isPage(t) && !t.active && !t.audible && !t.discarded && !t.pinned && wsx.other(t) && (t.lastAccessed || 0) < wsLimit) : [];
      const idle = [...new Map([...idleAll, ...idleWs].map(t => [t.id, t])).values()];
      if (dry) return idle.map(t => sleepHost(t.url));
      for (const t of idle) chrome.tabs.discard(t.id, () => void chrome.runtime.lastError);
      return idle.length;
    }
    const sleepTick = setInterval(() => sleepSweep(false), 2 * 60000);
    window.__ocwSleep = { preview: () => sleepSweep(true), run: () => sleepSweep(false) };
    disposers.push(() => { clearInterval(sleepTick); delete window.__ocwSleep; });
  }

  // ---- Auto-archive (Figma 123:351 · 5): tabs idle past the delay close into a "Read later"
  // list (bar icon with count). Never pinned, audible, split, active or notification apps. ----
  {
    const KEY = 'ocw-archive';
    const CFG = 'ocw-archive-delay';
    const KEEP = /(^|\.)(web\.whatsapp\.com|mail\.google\.com|discord\.com|app\.slack\.com|outlook\.(live|office)\.com|teams\.microsoft\.com|calendar\.google\.com)$/;
    const DELAYS = [['Off', 0], ['1 hour', 60], ['2 hours', 120], ['4 hours', 240], ['8 hours', 480], ['1 day', 1440]];
    const MAX = 200;
    let items = [];
    let delay = 120; // minutes; 0 = off
    chrome.storage.local.get([KEY, CFG], r => {
      items = (r && r[KEY]) || [];
      if (r && typeof r[CFG] === 'number') delay = r[CFG];
      // Deferred: the button below may not exist yet if storage answers synchronously.
      queueMicrotask(() => archRender());
    });
    const store = () => chrome.storage.local.set({ [KEY]: items });
    const onStore = (ch, area) => {
      if (area !== 'local') return;
      if (ch[KEY]) { items = ch[KEY].newValue || []; archRender(); if (!panel.hidden) archDraw(); }
      if (ch[CFG]) delay = ch[CFG].newValue ?? 120;
    };
    chrome.storage.onChanged.addListener(onStore);

    const ARCH = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="3.5" rx="1"/><path d="M3.3 6.5v6.2h9.4V6.5M6.5 9.3h3"/></svg>';
    const RESTORE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.8-3.8"/><path d="M3 3v3h3"/></svg>';
    const X = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
    const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 60 ? Math.max(1, m) + ' min ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : m < 2880 ? 'yesterday' : Math.round(m / 1440) + ' days ago'; };
    const hostName = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocw-grid ocw-arch';
    btn.title = 'Read later';
    btn.hidden = true;
    window.__ocwArchBtn = btn;
    function archRender() {
      btn.hidden = !items.length;
      btn.innerHTML = ARCH + (items.length ? `<i class="ocw-arch-n">${items.length > 99 ? '99+' : items.length}</i>` : '');
      btn.setAttribute('aria-label', `Read later (${items.length})`);
    }

    const panel = h('div', 'ocw-arch-panel');
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Read later');
    document.body.appendChild(panel);
    let archHot = 0;
    let archConfirm = false;
    let archOrder = []; // items in the order shown (grouped by day), for keyboard moves
    const archDay = ts => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d = d0.getTime(); return ts >= d ? 0 : ts >= d - 864e5 ? 1 : 2; };
    function archUndo(title, undo) {
      if (window.__ocwSites && window.__ocwSites.toast) window.__ocwSites.toast({ slot: 'bottom', title, buttons: [{ label: 'Undo', primary: true, run: undo }] });
    }
    const archRefresh = () => { store(); archRender(); archDraw(); };
    function archRestore(it) { chrome.tabs.create({ windowId, url: it.url, active: true }); items.splice(items.indexOf(it), 1); archRefresh(); }
    function archRemove(it) {
      const at = items.indexOf(it);
      if (at < 0) return;
      items.splice(at, 1);
      archRefresh();
      archUndo('Removed from Read later', () => { if (!items.includes(it)) items.splice(Math.min(at, items.length), 0, it); archRefresh(); });
    }
    function archRestoreAll() { for (const it of items) chrome.tabs.create({ windowId, url: it.url, active: false }); items = []; archConfirm = false; archRefresh(); }
    function archClear() {
      const snap = items.slice();
      items = [];
      archRefresh();
      archUndo('Read later cleared', () => { items = [...snap, ...items.filter(x => !snap.includes(x))]; archRefresh(); });
    }
    function archMarkHot() { [...panel.querySelectorAll('.ocw-arch-item')].forEach((r, i) => { r.classList.toggle('ocw-arch-hot', i === archHot); if (i === archHot) r.scrollIntoView({ block: 'nearest' }); }); }
    function archDraw() {
      panel.innerHTML = `<header><b>Read later</b><i class="ocw-arch-cnt"></i><span class="ocw-arch-hbtns"></span></header><div class="ocw-arch-confirm" hidden></div><div class="ocw-arch-list" role="list"></div>
        <footer><div class="ocw-arch-row"><span>Archive idle tabs after</span></div><div class="ocw-arch-chips" role="radiogroup" aria-label="Archive idle tabs after"></div>
        <p class="ocw-arch-note">Pinned, playing, split and chat/mail tabs stay open</p></footer>`;
      const cnt = panel.querySelector('.ocw-arch-cnt');
      cnt.textContent = String(items.length);
      cnt.hidden = !items.length;
      const hb = panel.querySelector('.ocw-arch-hbtns');
      if (items.length > 1) {
        const all = Object.assign(h('button', 'ocw-arch-all'), { type: 'button', textContent: 'Restore all' });
        all.addEventListener('click', () => { if (items.length > 10) { archConfirm = true; archDraw(); } else archRestoreAll(); });
        const clear = Object.assign(h('button', 'ocw-arch-clear'), { type: 'button', textContent: 'Clear' });
        clear.addEventListener('click', archClear);
        hb.append(all, clear);
      }
      const cf = panel.querySelector('.ocw-arch-confirm');
      if (archConfirm && items.length > 10) {
        cf.hidden = false;
        cf.innerHTML = '<span></span><button type="button" class="ocw-arch-go">Restore</button><button type="button" class="ocw-arch-no">Cancel</button>';
        cf.querySelector('span').textContent = 'Restore ' + items.length + ' tabs?';
        cf.querySelector('.ocw-arch-go').addEventListener('click', archRestoreAll);
        cf.querySelector('.ocw-arch-no').addEventListener('click', () => { archConfirm = false; archDraw(); });
      } else archConfirm = false;
      const list = panel.querySelector('.ocw-arch-list');
      if (!items.length) list.appendChild(Object.assign(h('p', 'ocw-arch-empty'), { textContent: 'Nothing archived. Idle tabs will land here.' }));
      archOrder = [];
      ['TODAY', 'YESTERDAY', 'EARLIER'].forEach((cap, g) => {
        const grp = items.filter(it => archDay(it.ts) === g);
        if (!grp.length) return;
        list.appendChild(Object.assign(h('p', 'ocw-arch-cap'), { textContent: cap }));
        for (const it of grp) {
          const idx = archOrder.push(it) - 1;
          const row = h('div', 'ocw-arch-item');
          row.setAttribute('role', 'listitem');
          row.innerHTML = `<img alt=""><div><b></b><span></span></div><button type="button" class="ocw-arch-act ocw-arch-rs" data-a="open" title="Restore" aria-label="Restore">${RESTORE}</button><button type="button" class="ocw-arch-act" data-a="del" title="Remove" aria-label="Remove">${X}</button>`;
          const img = row.querySelector('img');
          if (it.fav) { img.src = it.fav; img.onerror = () => img.replaceWith(Object.assign(h('i', 'ocw-arch-ph'), {})); } else img.replaceWith(h('i', 'ocw-arch-ph'));
          row.querySelector('b').textContent = qspClean(it.title || it.url);
          row.querySelector('div span').textContent = (hostName(it.url) || it.url) + ' \u00b7 ' + ago(it.ts);
          row.querySelector('[data-a=open]').addEventListener('click', e => { e.stopPropagation(); archRestore(it); });
          row.querySelector('[data-a=del]').addEventListener('click', e => { e.stopPropagation(); archRemove(it); });
          row.addEventListener('click', () => archRestore(it));
          row.addEventListener('mousemove', () => { if (archHot !== idx) { archHot = idx; archMarkHot(); } });
          list.appendChild(row);
        }
      });
      archHot = Math.min(archHot, Math.max(0, archOrder.length - 1));
      const chips = panel.querySelector('.ocw-arch-chips');
      const SHORT = { 0: 'Off', 60: '1h', 120: '2h', 240: '4h', 480: '8h', 1440: '1 day' };
      for (const [, min] of DELAYS) {
        const c = Object.assign(h('button', 'ocw-arch-chip' + (min === delay ? ' ocw-arch-on' : '')), { type: 'button', textContent: SHORT[min] });
        c.setAttribute('role', 'radio');
        c.setAttribute('aria-checked', String(min === delay));
        c.addEventListener('click', () => {
          delay = min; chrome.storage.local.set({ [CFG]: delay });
          chips.querySelectorAll('.ocw-arch-chip').forEach(x => { const on = x === c; x.classList.toggle('ocw-arch-on', on); x.setAttribute('aria-checked', String(on)); });
        });
        chips.appendChild(c);
      }
      archMarkHot();
    }
    function archPlace() {
      const r = btn.getBoundingClientRect();
      panel.style.left = Math.max(8, Math.min(window.innerWidth - 368, r.right - 360 + 14)) + 'px';
      panel.style.top = (r.bottom + 10) + 'px';
    }
    function archOpen() { archHot = 0; archConfirm = false; archDraw(); panel.hidden = false; if (!btn.hidden && btn.isConnected) archPlace(); else { panel.style.left = (window.innerWidth - 376) + 'px'; panel.style.top = '64px'; } }
    function archClose() { panel.hidden = true; }
    window.__ocwArch = { open: archOpen, items: () => items.slice(), preview: () => archSweep(true) };
    btn.addEventListener('click', e => { e.stopPropagation(); if (panel.hidden) archOpen(); else archClose(); });
    const onDown = e => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) archClose(); };
    const onKey = e => {
      if (panel.hidden) return;
      if (e.key === 'Escape') { archClose(); return; }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && archOrder.length) { e.preventDefault(); archHot = (archHot + (e.key === 'ArrowDown' ? 1 : -1) + archOrder.length) % archOrder.length; archMarkHot(); return; }
      if (e.key === 'Enter' && archOrder[archHot] && !(document.activeElement && panel.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON')) { e.preventDefault(); archRestore(archOrder[archHot]); }
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);

    // Sweep: close idle tabs of this window into the list.
    // dry = only report which tabs would be archived (used for checks), never closes anything.
    async function archSweep(dry) {
      if (!delay) return dry ? [] : 0;
      const tabs = await new Promise(r => chrome.tabs.query({ windowId }, r));
      const limit = Date.now() - delay * 60000;
      const idle = tabs.filter(t => isPage(t) && /^https?:/.test(t.url || '') && !t.active && !t.pinned && !t.audible
        && !tilingOf(t) && t.lastAccessed && t.lastAccessed < limit && !KEEP.test(hostName(t.url)));
      if (dry) return idle.map(t => label(t));
      if (!idle.length) return 0;
      const fresh = await new Promise(r => chrome.storage.local.get(KEY, v => r((v && v[KEY]) || [])));
      const urls = new Set(idle.map(t => t.url));
      items = [...idle.map(t => ({ url: t.url, title: label(t), fav: favOf(t) || '', ts: Date.now() })), ...fresh.filter(x => !urls.has(x.url))].slice(0, MAX);
      store();
      window.__ocwUsQuietUntil = Date.now() + 3000; // archived tabs close silently (no undo toast)
      chrome.tabs.remove(idle.map(t => t.id));
      archRender();
      return idle.length;
    }
    const sweepTimer = setInterval(() => archSweep(false), 5 * 60000);
    const firstSweep = setTimeout(() => archSweep(false), 60000);
    disposers.push(() => {
      clearInterval(sweepTimer); clearTimeout(firstSweep);
      chrome.storage.onChanged.removeListener(onStore);
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      panel.remove(); btn.remove();
      delete window.__ocwArch; delete window.__ocwArchBtn;
    });
  }

  // ---- Quick notes (Figma 123:351 · 6): side panel, one note per site plus "General",
  // autosaved in chrome.storage.local. Alt+N toggles (Ctrl+Shift+N stays Vivaldi's private window). ----
  {
    const KEY = 'ocw-notes';
    const GENERAL = '';
    // The UI document has no localStorage: keep a copy in memory, persist to chrome.storage.local.
    let cache = {};
    const load = () => ({ ...cache });
    const save = all => { cache = all; try { chrome.storage.local.set({ [KEY]: all }); } catch { /* storage unavailable */ } };
    chrome.storage.local.get(KEY, r => { cache = (r && r[KEY]) || {}; });
    // Other windows edit the same notes: pick their changes up unless this panel is mid-edit.
    const onStore = (ch, area) => { if (area === 'local' && ch[KEY]) { cache = ch[KEY].newValue || {}; if (!el.hidden && !saveTimer && document.activeElement !== ta) { if (view === 'all') drawList(); else showSite(site); } } };
    chrome.storage.onChanged.addListener(onStore);
    const siteOf = t => { const u = (t && (t.pendingUrl || t.url)) || ''; if (!/^https?:/.test(u)) return GENERAL; try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return GENERAL; } };
    const NOTE_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h6l2.5 2.5v8.5h-8.5z"/><path d="M9.5 2.5v3h3M6 8.5h4.5M6 11h3"/></svg>';
    const X_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };

    const el = h('aside', 'ocw-notes');
    el.hidden = true;
    el.setAttribute('aria-label', 'Notes');
    el.innerHTML = `<header class="ocw-notes-top"><b>Notes</b>${kbd('Alt N')}<button type="button" class="ocw-notes-x" aria-label="Close notes" title="Close (Alt N)">${X_SVG}</button></header>
      <div class="ocw-notes-seg" role="tablist"><button type="button" role="tab" data-v="site">This site</button><button type="button" role="tab" data-v="all">All notes <em class="ocw-notes-n"></em></button></div>
      <div class="ocw-notes-body"><div class="ocw-notes-card"><span class="ocw-notes-fav"></span><span class="ocw-notes-ct"><b></b><span></span></span></div><textarea spellcheck="false" placeholder="Write anything…" aria-label="Note"></textarea><button type="button" class="ocw-notes-link">+ Insert link to this page</button></div>
      <div class="ocw-notes-find" hidden><span class="ocw-notes-mag">${'<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.4"/><path d="M10.4 10.4 14 14"/></svg>'}</span><input type="text" placeholder="Search notes" spellcheck="false" autocomplete="off" aria-label="Search notes"></div>
      <div class="ocw-notes-list" role="list"></div>
      <footer class="ocw-notes-foot"><span class="ocw-notes-fsite"><span class="ocw-notes-status"><i></i><b></b></span><span class="ocw-notes-chars"></span></span><span class="ocw-notes-fall" hidden><span>${kbd('\u2191\u2193')} move</span><span>${kbd('Enter')} open</span></span></footer>`;
    document.body.appendChild(el);
    const ta = el.querySelector('textarea');
    const cardFav = el.querySelector('.ocw-notes-fav');
    const cardName = el.querySelector('.ocw-notes-ct b');
    const cardSub = el.querySelector('.ocw-notes-ct span');
    const countPill = el.querySelector('.ocw-notes-n');
    const findEl = el.querySelector('.ocw-notes-find');
    const findIn = findEl.querySelector('input');
    const linkBtn = el.querySelector('.ocw-notes-link');
    const charsEl = el.querySelector('.ocw-notes-chars');
    const footSite = el.querySelector('.ocw-notes-fsite');
    const footAll = el.querySelector('.ocw-notes-fall');
    let hot = 0;
    const listEl = el.querySelector('.ocw-notes-list');
    const body = el.querySelector('.ocw-notes-body');
    const status = el.querySelector('.ocw-notes-status');
    let view = 'site';
    let site = GENERAL;
    let pinned = false; // editing a note picked from "All notes" (not following the active tab)
    let saveTimer = 0;

    const filled = () => Object.entries(load()).filter(([, n]) => n && n.text && n.text.trim());
    const nameOf = s => {
      if (!s) return 'General';
      const fav = window.__ocwSites && window.__ocwSites.list().find(x => s === x.host || s.endsWith('.' + x.host));
      return (fav && fav.name) || (window.__ocwSiteName && window.__ocwSiteName('https://' + s)) || s;
    };
    function setCount() { countPill.textContent = String(filled().length); }
    // "saving" while the debounce is pending, otherwise "saved".
    function setStatus(state) {
      const saving = state === 'saving';
      status.classList.toggle('ocw-notes-busy', saving);
      status.querySelector('b').textContent = saving ? 'Saving\u2026' : 'Saved';
      const n = ta.value.length;
      charsEl.textContent = n + (n === 1 ? ' character' : ' characters');
    }
    // Favicon for a site: the live tab's own icon when it is that site, else Vivaldi's cache (host fallback).
    let ntTab = null;
    const ntFavSrc = s => (ntTab && ntTab.favIconUrl && siteOf(ntTab) === s) ? ntTab.favIconUrl : 'chrome://favicon2/?size=32&fallback_to_host=true&pageUrl=' + encodeURIComponent('https://' + s + '/');
    const ntFavImg = s => { const im = Object.assign(document.createElement('img'), { alt: '', src: ntFavSrc(s) }); im.onerror = () => { if (!im.src.startsWith('chrome://favicon2/')) im.src = 'chrome://favicon2/?size=32&fallback_to_host=true&pageUrl=' + encodeURIComponent('https://' + s + '/'); else im.remove(); }; return im; };
    function drawCard() {
      const e = load()[site];
      const has = !!(e && e.text && e.text.trim());
      cardName.textContent = nameOf(site);
      cardSub.textContent = (site ? site + ' \u00b7 ' : '') + (has ? 'edited ' + ago(e.ts) : 'no note yet');
      cardFav.textContent = '';
      if (site) cardFav.appendChild(ntFavImg(site));
      else cardFav.innerHTML = NOTE_SVG;
      linkBtn.hidden = !site;
    }
    function showSite(s) {
      site = s;
      ta.value = (load()[s] || {}).text || '';
      drawCard();
      setCount();
      setStatus();
    }
    async function follow() {
      if (pinned || view !== 'site') return;
      const [t] = await new Promise(r => chrome.tabs.query({ windowId, active: true }, r));
      ntTab = t || null;
      if (siteOf(t) !== site || !ta.value) showSite(siteOf(t)); else drawCard();
    }
    function flush() {
      clearTimeout(saveTimer);
      saveTimer = 0;
      const all = load();
      const text = ta.value.replace(/\s+$/, '');
      if (text) all[site] = { text, ts: Date.now() }; else delete all[site];
      save(all);
      setStatus();
      drawCard();
      setCount();
    }
    ta.addEventListener('input', () => { clearTimeout(saveTimer); setStatus('saving'); saveTimer = setTimeout(flush, 350); });
    // Insert "<title> \u2014 <url>" on its own line at the caret; saves like typing.
    linkBtn.addEventListener('mousedown', e => e.preventDefault());
    linkBtn.addEventListener('click', async () => {
      const [t] = await new Promise(r => chrome.tabs.query({ windowId, active: true }, r));
      const url = (t && (t.pendingUrl || t.url)) || '';
      if (!/^https?:/.test(url)) return;
      const line = qspClean(t.title || url) + ' \u2014 ' + url;
      const p = ta.selectionStart;
      const pre = p > 0 && ta.value[p - 1] !== '\n' ? '\n' : '';
      const post = ta.value[ta.selectionEnd] === '\n' ? '' : '\n';
      ta.setRangeText(pre + line + post, p, ta.selectionEnd, 'end');
      ta.focus();
      ta.dispatchEvent(new Event('input'));
    });
    ta.addEventListener('blur', () => { if (saveTimer) flush(); });
    // "- " at the start of a line becomes a bullet.
    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); closeNotes(); return; }
      if (e.key !== ' ') return;
      const p = ta.selectionStart;
      const lineStart = ta.value.lastIndexOf('\n', p - 1) + 1;
      if (p - lineStart === 1 && ta.value[lineStart] === '-') { e.preventDefault(); ta.setRangeText('• ', lineStart, p, 'end'); ta.dispatchEvent(new Event('input')); }
    });
    ta.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      const p = ta.selectionStart;
      const lineStart = ta.value.lastIndexOf('\n', p - 1) + 1;
      const line = ta.value.slice(lineStart, p);
      if (!line.startsWith('• ')) return;
      e.preventDefault();
      if (line === '• ') ta.setRangeText('', lineStart, p, 'end'); else ta.setRangeText('\n• ', p, p, 'end');
      ta.dispatchEvent(new Event('input'));
    });

    function drawList() {
      const all = Object.fromEntries(filled());
      setCount();
      listEl.textContent = '';
      const q = findIn.value.trim().toLowerCase();
      const keys = Object.keys(all).sort((a, b) => all[b].ts - all[a].ts).filter(k => !q || k.toLowerCase().includes(q) || nameOf(k).toLowerCase().includes(q) || all[k].text.toLowerCase().includes(q));
      if (!keys.length) { listEl.appendChild(Object.assign(h('p', 'ocw-notes-empty'), { textContent: q ? 'No notes match.' : 'No notes yet. Notes you write on a site show up here.' })); return; }
      hot = Math.min(hot, keys.length - 1);
      keys.forEach((k, i) => {
        const it = h('button', 'ocw-notes-item' + (i === hot ? ' ocw-notes-hot' : ''));
        it.type = 'button';
        it.setAttribute('role', 'listitem');
        const first = all[k].text.split('\n').find(l => l.trim()) || '';
        it.innerHTML = '<span class="ocw-notes-ic"></span><span class="ocw-notes-tx"><span class="ocw-notes-l1"><b></b><em></em></span><span class="ocw-notes-l2"></span></span>';
        const ic = it.querySelector('.ocw-notes-ic');
        if (k) ic.appendChild(ntFavImg(k)); else ic.innerHTML = NOTE_SVG;
        it.querySelector('b').textContent = nameOf(k);
        it.querySelector('em').textContent = '\u00b7 ' + ago(all[k].ts);
        it.querySelector('.ocw-notes-l2').textContent = first;
        it.dataset.k = k;
        it.addEventListener('mousemove', () => { if (hot !== i) { hot = i; markHot(); } });
        it.addEventListener('click', () => { pinned = true; setView('site', true); showSite(k); ta.focus(); });
        listEl.appendChild(it);
      });
    }
    function markHot() { [...listEl.querySelectorAll('.ocw-notes-item')].forEach((x, i) => { x.classList.toggle('ocw-notes-hot', i === hot); if (i === hot) x.scrollIntoView({ block: 'nearest' }); }); }
    findIn.addEventListener('input', () => { hot = 0; drawList(); });
    // In "All notes": arrows move, Enter opens, plain typing goes to the search box.
    el.addEventListener('keydown', e => {
      if (view !== 'all') return;
      const items = [...listEl.querySelectorAll('.ocw-notes-item')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { hot = (hot + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; markHot(); } return; }
      if (e.key === 'Enter') { const it = items[hot]; if (it) { e.preventDefault(); it.click(); } return; }
      if (e.key === 'Escape') { e.preventDefault(); if (findIn.value) { findIn.value = ''; hot = 0; drawList(); } else closeNotes(); return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== findIn) findIn.focus();
    });
    function setView(v, keepSite) {
      view = v;
      el.querySelectorAll('.ocw-notes-seg button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.v === v)));
      body.hidden = v !== 'site';
      listEl.hidden = v !== 'all';
      findEl.hidden = v !== 'all';
      footSite.hidden = v !== 'site';
      footAll.hidden = v !== 'all';
      if (v === 'all') { if (saveTimer) flush(); findIn.value = ''; hot = 0; drawList(); findIn.focus({ preventScroll: true }); }
      else if (!keepSite) { pinned = false; follow(); }
    }
    el.querySelectorAll('.ocw-notes-seg button').forEach(b => b.addEventListener('click', () => setView(b.dataset.v)));
    el.querySelector('.ocw-notes-x').addEventListener('click', () => closeNotes());

    function openNotes(focus = true) {
      el.hidden = false;
      pinned = false;
      setView('site');
      follow().then(() => { if (focus) { window.focus(); ta.focus({ preventScroll: true }); } });
    }
    function closeNotes() { if (saveTimer) flush(); el.hidden = true; ta.blur(); }
    const toggleNotes = () => (el.hidden ? openNotes() : closeNotes());
    window.__ocwNotes = { open: openNotes, close: closeNotes, toggle: toggleNotes, all: load, openSite: s => { openNotes(false); pinned = true; showSite(s); ta.focus(); } };

    const onTabAct = () => { if (!el.hidden) { if (saveTimer) flush(); follow(); } };
    chrome.tabs.onActivated.addListener(onTabAct);
    const onTabUpd = (id, ch, t) => { if (ch.url && t.active && t.windowId === windowId) onTabAct(); };
    chrome.tabs.onUpdated.addListener(onTabUpd);
    const isAltN = e => e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && (e.key === 'n' || e.key === 'N' || e.code === 'KeyN');
    const onNotesKey = e => { if (isAltN(e)) { e.preventDefault(); e.stopPropagation(); toggleNotes(); } };
    document.addEventListener('keydown', onNotesKey, true);
    let lastViv = 0;
    const onNotesViv = (win, combo) => { if (win === windowId && combo === 'Alt+N' && Date.now() - lastViv > 150) { lastViv = Date.now(); toggleNotes(); } };
    try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onNotesViv); } catch { /* no forwarded shortcuts */ }
    disposers.push(() => {
      if (saveTimer) flush();
      chrome.tabs.onActivated.removeListener(onTabAct);
      chrome.tabs.onUpdated.removeListener(onTabUpd);
      chrome.storage.onChanged.removeListener(onStore);
      document.removeEventListener('keydown', onNotesKey, true);
      try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onNotesViv); } catch { /* ignore */ }
      el.remove();
      delete window.__ocwNotes;
    });
  }

  // ---- Sound mixer (Figma 122:351): speaker in the bar while something plays, per-site
  // volume 0-300%, mute per tab, auto-mute toggle; toast with Undo from the extension. ----
  {
    let sndExt = null;
    const findExt = () => new Promise(res => {
      if (sndExt) return res(sndExt);
      try { chrome.management.getAll(l => { const e = (l || []).find(x => x.enabled && (x.name === 'Frost Helper' || x.name === 'YouTube Clean')); sndExt = e ? e.id : null; res(sndExt); }); } catch { res(null); }
    });
    const ask = async msg => { const id = await findExt(); if (!id) return null; try { return await chrome.runtime.sendMessage(id, msg); } catch { return null; } };
    const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
    // Known sites keep their brand capitalisation; anything else is capitalised from the host.
    const SND_NAMES = { youtube: 'YouTube', whatsapp: 'WhatsApp', x: 'X', twitter: 'X', github: 'GitHub', linkedin: 'LinkedIn', soundcloud: 'SoundCloud', tiktok: 'TikTok', netflix: 'Netflix', spotify: 'Spotify', twitch: 'Twitch', vimeo: 'Vimeo', reddit: 'Reddit', discord: 'Discord', claude: 'Claude', gmail: 'Gmail', instagram: 'Instagram', facebook: 'Facebook', bandcamp: 'Bandcamp', deezer: 'Deezer' };
    const siteName = u => {
      const base = hostOf(u).replace(/^www\./, '').replace(/\.(com|org|net|io|tv|gg|app)$/, '');
      const last = base.split('.').pop();
      return SND_NAMES[last] || (base ? base.charAt(0).toUpperCase() + base.slice(1) : '');
    };
    // Known brand names only (no capitalised-host fallback); used by the notes panel.
    window.__ocwSiteName = u => SND_NAMES[hostOf(u).replace(/^www\./, '').replace(/\.(com|org|net|io|tv|gg|app)$/, '').split('.').pop()] || '';
    const SPK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z"/><path d="M11 6a2.8 2.8 0 0 1 0 4"/><path d="M12.8 4.2a5.4 5.4 0 0 1 0 7.6"/></svg>';
    const SPK_MUTE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z"/><path d="m11 6 3.5 4M14.5 6 11 10"/></svg>';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ocw-grid ocw-snd';
    btn.title = 'Sound';
    btn.setAttribute('aria-label', 'Sound mixer');
    btn.hidden = true;
    btn.innerHTML = SPK + '<i class="ocw-snd-dot"></i>';
    window.__ocwSndBtn = btn;

    const panel = h('div', 'ocw-snd-panel');
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Sound mixer');
    document.body.appendChild(panel);
    let levels = {};
    let auto = false;

    window.__ocwSndSync = pages => {
      const live = pages.some(t => t.audible || t.mutedInfo?.muted);
      btn.hidden = !live;
      const boosted = pages.some(t => t.audible && (levels[hostOf(t.url)] ?? 1) > 1);
      const allMuted = live && !pages.some(t => t.audible && !t.mutedInfo?.muted);
      btn.dataset.state = allMuted ? 'muted' : boosted ? 'boost' : 'play';
      btn.innerHTML = (allMuted ? SPK_MUTE : SPK) + '<i class="ocw-snd-dot"></i>';
      if (!live && !panel.hidden) closePanel();
    };

    const pct = v => Math.round(v * 100) + '%';
    let sndOn = true, sndBoost = true; // from the Frost Helper options (snd-get reply)
    const sndCfg = s => { if (s) { sndOn = s.soundEnabled !== false; sndBoost = s.soundBoost !== false; } };
    let sndHeld = []; // tab ids that "Mute all" muted, so "Unmute all" restores only those
    function row(t) {
      const host = hostOf(t.url);
      const muted = !!t.mutedInfo?.muted;
      const el = h('div', 'ocw-snd-row' + (muted ? ' ocw-snd-off' : ''));
      const maxv = sndBoost ? 3 : 1;
      const v = Math.min(maxv, levels[host] ?? 1);
      el.innerHTML = `<div class="ocw-snd-head"><img alt=""><div class="ocw-snd-names"><b></b><span></span></div>${t.audible && !muted ? '<span class="ocw-snd-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}<em class="ocw-snd-pct"></em></div>
        <div class="ocw-snd-line"><button type="button" class="ocw-snd-mute"></button><div class="ocw-snd-track"><input type="range" min="0" max="${maxv * 100}" step="5"><i class="ocw-snd-tick"></i></div></div>`;
      const img = el.querySelector('img');
      if (favOf(t)) img.src = favOf(t); else img.hidden = true;
      el.querySelector('b').textContent = siteName(t.url) || qspClean(label(t));
      el.querySelector('.ocw-snd-names span').textContent = qspClean(label(t));
      const input = el.querySelector('input');
      const pctEl = el.querySelector('.ocw-snd-pct');
      const mute = el.querySelector('.ocw-snd-mute');
      input.setAttribute('aria-label', 'Volume for ' + (siteName(t.url) || label(t)));
      const paint = val => {
        input.value = String(Math.round(val * 100));
        el.style.setProperty('--ocw-snd-fill', `calc(6px + (100% - 12px) * ${val / maxv})`);
        el.classList.toggle('ocw-snd-boost', val > 1 && !muted);
        pctEl.textContent = muted ? 'Muted' : pct(val);
      };
      paint(v);
      if (!sndOn) el.querySelector('.ocw-snd-track').hidden = true; // volume is off in Frost Helper: mute only
      mute.innerHTML = muted ? SPK_MUTE : SPK;
      mute.title = muted ? 'Unmute tab' : 'Mute tab';
      mute.setAttribute('aria-label', mute.title);
      mute.addEventListener('click', () => chrome.tabs.update(t.id, { muted: !muted }, () => setTimeout(drawPanel, 60)));
      // Clicking the row itself (not the slider or mute button) jumps to that tab.
      el.addEventListener('click', e => {
        if (e.target.closest('.ocw-snd-line')) return;
        closePanel();
        chrome.tabs.update(t.id, { active: true });
        if (t.windowId !== windowId) chrome.windows.update(t.windowId, { focused: true });
      });
      let sendTimer = 0;
      input.addEventListener('input', () => {
        let val = Number(input.value) / 100;
        if (Math.abs(val - 1) < 0.04) val = 1; // gentle snap at 100%
        paint(val);
        levels[host] = val;
        clearTimeout(sendTimer);
        sendTimer = setTimeout(() => { ask({ type: 'snd-set', host, level: val }); render(); }, 40);
      });
      return el;
    }

    async function drawPanel() {
      const s = await ask({ type: 'snd-get' });
      if (s) { levels = s.sndLevels || {}; auto = !!s.sndAuto; sndCfg(s); }
      const tabs = await new Promise(r => chrome.tabs.query({}, r));
      const live = tabs.filter(t => t.audible || t.mutedInfo?.muted);
      const playing = live.filter(t => t.audible && !t.mutedInfo?.muted);
      sndHeld = sndHeld.filter(id => live.some(t => t.id === id && t.mutedInfo?.muted)); // forget tabs the user already unmuted
      panel.textContent = '';
      const top = h('div', 'ocw-snd-top');
      top.innerHTML = '<b>Sound</b><span class="ocw-snd-tag"></span><button type="button" class="ocw-snd-all"></button>';
      const tag = top.querySelector('.ocw-snd-tag');
      tag.textContent = playing.length + ' playing';
      tag.hidden = !playing.length;
      const all = top.querySelector('.ocw-snd-all');
      if (playing.length) {
        all.innerHTML = SPK_MUTE + '<span>Mute all</span>';
        all.addEventListener('click', () => {
          for (const t of playing) { if (!sndHeld.includes(t.id)) sndHeld.push(t.id); chrome.tabs.update(t.id, { muted: true }); }
          setTimeout(drawPanel, 60);
        });
      } else if (sndHeld.length) {
        all.innerHTML = SPK + '<span>Unmute all</span>';
        all.addEventListener('click', () => {
          for (const id of sndHeld) chrome.tabs.update(id, { muted: false });
          sndHeld = [];
          setTimeout(drawPanel, 60);
        });
      } else all.hidden = true;
      panel.appendChild(top);
      if (!s) panel.appendChild(Object.assign(document.createElement('p'), { className: 'ocw-snd-note', textContent: 'Volume needs the Frost Helper extension.' }));
      live.forEach(t => panel.appendChild(row(t)));
      const foot = h('div', 'ocw-snd-foot');
      foot.innerHTML = '<div><b>Auto-mute background tabs</b><span>When a tab starts playing, others pause</span></div><button type="button" class="ocw-snd-switch" role="switch"><i></i></button>';
      const sw = foot.querySelector('.ocw-snd-switch');
      sw.setAttribute('aria-checked', String(auto));
      sw.setAttribute('aria-label', 'Auto-mute background tabs');
      sw.addEventListener('click', () => { auto = !auto; sw.setAttribute('aria-checked', String(auto)); ask({ type: 'snd-auto', on: auto }); });
      panel.appendChild(foot);
      if (sndOn && sndBoost) panel.appendChild(h('p', 'ocw-snd-note ocw-snd-boostnote', '<i class="ocw-snd-swatch"></i>Boost zone 100\u2013300% \u00b7 remembered per site'));
    }
    function place() {
      const r = btn.getBoundingClientRect();
      const w = 380;
      panel.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w + 14)) + 'px';
      panel.style.top = (r.bottom + 10) + 'px';
    }
    function openPanel() { panel.hidden = false; place(); drawPanel(); btn.setAttribute('aria-expanded', 'true'); }
    function closePanel() { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', e => { e.stopPropagation(); if (panel.hidden) openPanel(); else closePanel(); });
    const onDocDown = e => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) closePanel(); };
    const onKey = e => { if (e.key === 'Escape' && !panel.hidden) closePanel(); };
    document.addEventListener('mousedown', onDocDown, true);
    document.addEventListener('keydown', onKey, true);
    const onSndTab = (id, change) => { if (!('audible' in change || 'mutedInfo' in change)) return; render(); if (!panel.hidden) drawPanel(); };
    chrome.tabs.onUpdated.addListener(onSndTab);

    // Toast from the extension when auto-mute held other tabs.
    let toast = null, toastTimer = 0;
    const onSndExternal = (msg, sender) => {
      if (!msg || msg.type !== 'snd-toast' || !Array.isArray(msg.held) || msg.windowId !== windowId) return;
      sndExt = sender.id;
      toast?.remove();
      clearTimeout(toastTimer);
      toast = h('div', 'ocw-snd-toast');
      toast.setAttribute('role', 'status');
      const first = msg.held[0];
      const names = msg.held.map(x => siteName(x.url) || x.title).join(', ');
      toast.innerHTML = `<span class="ocw-snd-toast-ic">${SPK_MUTE}</span><div><b></b><span></span></div><button type="button">Undo</button>`;
      if (first && first.favIconUrl) toast.querySelector('.ocw-snd-toast-ic').style.backgroundImage = `url("${first.favIconUrl.replace(/"/g, '')}")`;
      toast.querySelector('b').textContent = names + ' paused';
      toast.querySelector('div span').textContent = (siteName(msg.by && msg.by.url) || 'Another tab') + ' started playing';
      toast.querySelector('button').addEventListener('click', () => { ask({ type: 'snd-undo' }); toast.remove(); });
      const sndBar = h('i', 'ocw-us-bar');
      sndBar.style.animationDuration = '6000ms';
      toast.appendChild(sndBar);
      toast.addEventListener('mouseenter', () => { clearTimeout(toastTimer); sndBar.style.animationPlayState = 'paused'; });
      toast.addEventListener('mouseleave', () => { sndBar.style.animationPlayState = ''; toastTimer = setTimeout(() => toast?.remove(), 2500); });
      dsStack().appendChild(toast);
      toastTimer = setTimeout(() => toast?.remove(), 6000);
    };
    chrome.runtime.onMessageExternal.addListener(onSndExternal);
    ask({ type: 'snd-get' }).then(s => { if (s) { levels = s.sndLevels || {}; auto = !!s.sndAuto; sndCfg(s); render(); } });

    disposers.push(() => {
      chrome.runtime.onMessageExternal.removeListener(onSndExternal);
      chrome.tabs.onUpdated.removeListener(onSndTab);
      document.removeEventListener('mousedown', onDocDown, true);
      document.removeEventListener('keydown', onKey, true);
      panel.remove(); btn.remove(); toast?.remove(); clearTimeout(toastTimer);
      delete window.__ocwSndBtn; delete window.__ocwSndSync;
    });
  }

  // ---- Welcome card (Figma 125:351 · M2): every feature on one cheat-sheet, shown once on the
  // first launch; reopen from Ctrl+K → "Welcome tour". ----
  {
    const K = s => s.split(' ').map(k => kbd(k)).join('');
    const G = s => `<span class="ocw-wc-g">${s}</span>`;
    const WCI = {
      palette: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5c3.3 0 5.5 2.2 5.5 4.8 0 1.6-1.2 2.4-2.6 2.4H9.6c-.8 0-1.2.7-.8 1.3.4.7.1 1.5-.8 1.5C4.9 12.5 2.5 10.3 2.5 7.7 2.5 4.8 5 2.5 8 2.5z"/><path d="M5.6 7h.01M8 5h.01M10.4 6.6h.01"/></svg>',
      chat: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.2A1.7 1.7 0 0 1 4.7 2.5h6.6A1.7 1.7 0 0 1 13 4.2v4.6a1.7 1.7 0 0 1-1.7 1.7H7.2L4.5 13v-2.5H4.7A1.7 1.7 0 0 1 3 8.8z"/></svg>',
      spark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 2.5l1.3 3.2 3.2 1.3-3.2 1.3L7 11.5 5.7 8.3 2.5 7l3.2-1.3z"/><path d="M12.5 10.5V14M10.75 12.25h3.5"/></svg>',
      main: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
    };
    const sec = (title, rows) => `<section><h3>${title}</h3>${rows.map(([keys, text]) => `<div class="ocw-wc-row"><span class="ocw-wc-k">${keys}</span><span>${text}</span></div>`).join('')}</section>`;
    const el = h('div', 'ocw-wc');
    el.hidden = true;
    el.innerHTML = `<div class="ocw-wc-card" role="dialog" aria-modal="true" aria-labelledby="ocw-wc-t">
      <header><h2 id="ocw-wc-t">All shortcuts</h2><p>Every shortcut, gesture and feature on one page.</p></header>
      <div class="ocw-wc-cols">
        <div>
          ${sec('Keyboard', [
            [K('Ctrl K'), 'Search tabs, history and actions'],
            [K('Ctrl Tab'), 'Quick switch with previews · <b>T</b> new tab · <b>W</b> close'],
            [K('Ctrl 1–9'), 'Jump to tab by position'],
            [K('Ctrl Alt S'), 'Split with recent tab'],
            [K('Ctrl Alt ← →'), 'Move between split sides'],
            [K('Ctrl Shift X'), 'Close the split'],
            [K('Alt N'), 'Notes for this site'],
            [K('Alt Y'), 'Jump to a favorite site (also <b>X W G D C</b>) · <b>hold Alt</b> to see them all'],
            [K('Alt `'), 'Workspaces · <b>Alt 1–9</b> to jump'],
          ])}
          ${sec('Mouse gestures <em>hold right button and drag</em>', [
            [G('← →'), 'Previous / next tab'],
            [G('↑'), 'New tab'],
            [G('↓'), 'Close tab'],
            [G('↑ ↓'), 'Reopen closed tab'],
            [G('← ↓ → ↑ ←'), 'Reload page'],
          ])}
        </div>
        <div>
          ${sec('In the bar', [
            [G('● ● ●'), 'Your tabs: click to switch, middle-click to close, + for new'],
            [G(AI.grid), 'All tabs, with search and new window'],
            [G(AI.spk), 'Sound mixer: volume per site up to 300%, auto-mute (shows while playing)'],
            [G(AI.archive), 'Read later: idle tabs archive themselves after 2h'],
            [G(WCI.main + ' Main'), 'Workspaces: separate groups of tabs (once you create one)'],
          ])}
          ${sec('Extras', [
            [G(WCI.palette), 'The frame takes the color of the page you are on'],
            [G(WCI.chat), 'WhatsApp messages pop up as a bubble with a timer; click to reply'],
            [G(HOME_SVG), 'Start page with clock, weather and your own wallpaper'],
            [G(WCI.spark), 'Cleaner YouTube, WhatsApp and X'],
          ])}
        </div>
      </div>
      <footer><span>Open any time: ${K('Ctrl K')} → All shortcuts</span><button type="button" class="ocw-wc-go">Done</button></footer>
    </div>`;
    document.body.appendChild(el);
    const go = el.querySelector('.ocw-wc-go');
    el.addEventListener('keydown', e => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) el.classList.add('ocw-ds-kb'); }, true);
    el.addEventListener('mousedown', () => el.classList.remove('ocw-ds-kb'), true);
    function openWelcome() { el.classList.remove('ocw-ds-kb'); el.hidden = false; window.focus(); go.focus({ preventScroll: true }); }
    function closeWelcome() { el.hidden = true; }
    go.addEventListener('click', closeWelcome);
    el.addEventListener('mousedown', e => { if (e.target === el) closeWelcome(); });
    const onKey = e => { if (!el.hidden && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); closeWelcome(); } };
    document.addEventListener('keydown', onKey, true);
    window.__ocwWelcome = { open: openWelcome, close: closeWelcome };
    disposers.push(() => { document.removeEventListener('keydown', onKey, true); el.remove(); delete window.__ocwWelcome; });
  }

  // ---- All shortcuts sheet (Figma keys-mock): grouped, filterable, opened from the menu, Ctrl+K or "?" ----
  {
    const KY_GROUPS = [
      ['Find & go', 0, [['Search everything', ['Ctrl', 'K']], ['Edit address', ['Ctrl', 'L']], ['Your sites', 'sites'], ['History', ['Ctrl', 'H']], ['Downloads', ['Ctrl', 'J']]]],
      ['Tabs', 0, [['New tab', ['Ctrl', 'T']], ['Close tab', ['Ctrl', 'W']], ['Reopen closed tab', ['Ctrl', 'Shift', 'T']], ['Recent tabs', ['Ctrl', 'Tab']], ['Jump to tab', ['Ctrl', '1\u20139']]]],
      ['Split view', 1, [['Split with recent tab', ['Ctrl', 'Alt', 'S']], ['Move between sides', ['Ctrl', 'Alt', '\u2190', '\u2192']], ['Close the split', ['Ctrl', 'Shift', 'X']]]],
      ['Workspaces', 1, [['Open workspaces', ['Alt', '`']], ['Jump to workspace', ['Alt', '1\u20139']], ['Rename (in picker)', ['F2']]]],
      ['Page & tools', 1, [['Notes for this page', ['Alt', 'N']], ['Find in page', ['Ctrl', 'F']], ['Print', ['Ctrl', 'P']], ['Settings', ['Ctrl', 'F12']]]],
    ];
    const kyEl = h('div', 'ocw-keys');
    kyEl.hidden = true;
    kyEl.innerHTML = `<div class="ocw-keys-panel" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
      <header><h2>Keyboard shortcuts</h2>
        <label class="ocw-keys-find"><svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="6.2" cy="6.2" r="3.7"/><path d="M9 9l2.5 2.5"/></svg><input type="text" placeholder="Filter shortcuts" aria-label="Filter shortcuts" spellcheck="false" autocomplete="off"></label>
        <span class="ocw-tk">Esc</span></header>
      <div class="ocw-keys-cols"><div></div><div></div></div>
      <p class="ocw-keys-none" hidden>No shortcuts match.</p>
      <footer>Tip: hold <span class="ocw-tk">Alt</span> to see the letters on your site icons</footer>
    </div>`;
    document.body.appendChild(kyEl);
    const kyIn = kyEl.querySelector('input');
    const kyCols = [...kyEl.querySelectorAll('.ocw-keys-cols > div')];
    const kyKeys = ks => ks.map(k => `<span class="ocw-tk">${k}</span>`).join('');
    function kyBuild() {
      const sites = ((window.__ocwSites && window.__ocwSites.list && window.__ocwSites.list()) || []).slice(0, 5).map(s => String(s.key || '').toUpperCase()).filter(Boolean);
      kyCols.forEach(c => { c.textContent = ''; });
      for (const [name, col, rows] of KY_GROUPS) {
        const g = h('section', 'ocw-keys-g');
        g.appendChild(Object.assign(h('h3'), { textContent: name }));
        for (const [label, keys] of rows) {
          const ks = keys === 'sites' ? ['Alt', ...(sites.length ? sites : ['letter'])] : keys;
          const r = h('div', 'ocw-keys-row', `<span>${label}</span><span class="ocw-keys-k">${kyKeys(ks)}</span>`);
          r.dataset.s = (label + ' ' + ks.join(' ')).toLowerCase();
          g.appendChild(r);
        }
        kyCols[col].appendChild(g);
      }
    }
    function kyFilter() {
      const q = kyIn.value.trim().toLowerCase();
      let any = false;
      kyEl.querySelectorAll('.ocw-keys-g').forEach(g => {
        let n = 0;
        g.querySelectorAll('.ocw-keys-row').forEach(r => { const on = !q || q.split(/\s+/).every(w => r.dataset.s.includes(w)); r.hidden = !on; if (on) n++; });
        g.hidden = !n;
        if (n) any = true;
      });
      kyEl.querySelector('.ocw-keys-none').hidden = any;
    }
    function kyOpen() {
      kyBuild();
      kyIn.value = '';
      kyFilter();
      kyEl.hidden = false;
      window.focus();
      kyIn.focus({ preventScroll: true });
    }
    function kyClose() { kyEl.hidden = true; kyIn.blur(); }
    kyIn.addEventListener('input', kyFilter);
    kyEl.addEventListener('mousedown', e => { if (e.target === kyEl) kyClose(); });
    const kyEditable = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    const kyKey = e => {
      if (!kyEl.hidden) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kyClose(); }
        return;
      }
      // "?" opens the sheet, only from the UI document and never while typing in a field.
      if (e.key === '?' && !e.ctrlKey && !e.altKey && !e.metaKey && !kyEditable(e.target) && !kyEditable(document.activeElement)) { e.preventDefault(); kyOpen(); }
    };
    document.addEventListener('keydown', kyKey, true);
    window.__ocwKeys = { open: kyOpen, close: kyClose };
    disposers.push(() => { document.removeEventListener('keydown', kyKey, true); kyEl.remove(); delete window.__ocwKeys; });
  }

  // ---- B3 Extensions panel: a Frost list built on chrome.management (vivaldi://extensions stays reachable) ----
  {
    const XP_LOGO = '<svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true"><defs><linearGradient id="ocw-xp-lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a3166"/><stop offset="1" stop-color="#0e1124"/></linearGradient></defs><rect width="28" height="28" rx="8" fill="url(#ocw-xp-lg)"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" transform="translate(14 14)"><path d="M0-7.5v15M-6.5-3.75l13 7.5M-6.5 3.75l13-7.5"/></g></svg>';
    const XP_SEARCH = '<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="6.2" cy="6.2" r="3.7"/><path d="M9 9l2.5 2.5"/></svg>';
    const XP_DOTS = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.2" fill="currentColor"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="12.5" cy="8" r="1.2" fill="currentColor"/></svg>';
    const xpEl = h('div', 'ocw-xp');
    xpEl.hidden = true;
    xpEl.innerHTML = '<div class="ocw-xp-panel" role="dialog" aria-modal="true" aria-label="Extensions"><header><span class="ocw-xp-logo">' + XP_LOGO + '</span><h2>Extensions</h2>' +
      '<label class="ocw-xp-find">' + XP_SEARCH + '<input type="text" placeholder="Search extensions" aria-label="Search extensions"></label>' +
      '<button type="button" class="ocw-xp-more">Get more</button></header>' +
      '<div class="ocw-xp-list" role="list"></div><p class="ocw-xp-none" hidden>No extensions match.</p>' +
      '<footer><button type="button" class="ocw-xp-dev">Developer mode</button><span>Opens the original extensions page with IDs, inspect views and Load unpacked</span></footer></div>';
    document.body.appendChild(xpEl);
    const xpIn = xpEl.querySelector('.ocw-xp-find input');
    const xpListEl = xpEl.querySelector('.ocw-xp-list');
    let xpData = [], xpMenu = null;
    const xpTab = url => { try { chrome.tabs.create({ windowId, url, active: true }); } catch { /* ignore */ } xpClose(); };
    const xpIcon = e => {
      const ic = (e.icons || []).slice().sort((p, q) => q.size - p.size);
      const best = ic.find(i => i.size >= 32) || ic[0];
      return best ? best.url : '';
    };
    const xpHue = s => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 360; return n; };
    const xpCloseMenu = () => { xpMenu?.remove(); xpMenu = null; };
    const xpOpenMenu = (e, btn) => {
      xpCloseMenu();
      const m = h('div', 'ocw-xp-menu');
      m.setAttribute('role', 'menu');
      const item = (label, fn, off) => {
        const b = h('button', 'ocw-xp-mi');
        b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = label; b.disabled = !!off;
        b.addEventListener('click', () => { xpCloseMenu(); fn(); });
        m.appendChild(b);
      };
      item('Details', () => xpTab('vivaldi://extensions/?id=' + e.id));
      if (e.optionsUrl) item('Options', () => xpTab(e.optionsUrl));
      item('Site access', () => xpTab('vivaldi://extensions/?id=' + e.id));
      item('Keyboard shortcuts', () => xpTab('vivaldi://extensions/shortcuts'));
      m.appendChild(h('div', 'ocw-xp-sep'));
      item('Remove', () => { try { chrome.management.uninstall(e.id, { showConfirmDialog: true }, () => { void chrome.runtime.lastError; xpLoad(); }); } catch { /* ignore */ } }, e.mayDisable === false || xpIsFrost(e));
      xpEl.appendChild(m);
      const r = btn.getBoundingClientRect();
      m.style.top = Math.min(r.bottom + 6, window.innerHeight - m.offsetHeight - 8) + 'px';
      m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
      xpMenu = m;
    };
    const xpIsFrost = e => e.name === 'Frost Helper';
    const xpRow = e => {
      const frost = xpIsFrost(e);
      const row = h('div', 'ocw-xp-row' + (frost ? ' ocw-xp-frost' : '') + (e.enabled ? '' : ' ocw-xp-off'));
      row.setAttribute('role', 'listitem');
      row.dataset.s = (e.name + ' ' + (e.description || '')).toLowerCase();
      const ic = h('span', 'ocw-xp-ic');
      const letter = () => { ic.textContent = ''; ic.style.background = 'hsl(' + xpHue(e.name) + ' 38% 32%)'; ic.appendChild(document.createTextNode((e.name || '?').trim().charAt(0).toUpperCase())); };
      const url = xpIcon(e);
      if (url) { const im = document.createElement('img'); im.alt = ''; im.src = url; im.addEventListener('error', letter); ic.appendChild(im); } else letter();
      const txt = h('div', 'ocw-xp-txt');
      const nm = h('b'); nm.textContent = e.name;
      if (frost) nm.appendChild(Object.assign(h('i', 'ocw-xp-tag'), { textContent: 'Part of Frost' }));
      const ds = h('span'); ds.textContent = (e.description || '').trim();
      txt.append(nm, ds);
      const act = h('div', 'ocw-xp-act');
      if (frost && e.optionsUrl) { const ob = h('button', 'ocw-xp-opt'); ob.type = 'button'; ob.textContent = 'Options'; ob.addEventListener('click', () => xpTab(e.optionsUrl)); act.appendChild(ob); }
      const more = h('button', 'ocw-xp-dots', XP_DOTS);
      more.type = 'button'; more.setAttribute('aria-label', 'More for ' + e.name); more.setAttribute('aria-haspopup', 'menu');
      more.addEventListener('click', ev => { ev.stopPropagation(); if (xpMenu) xpCloseMenu(); else xpOpenMenu(e, more); });
      const sw = h('label', 'ocw-xp-sw');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !!e.enabled; cb.disabled = e.mayDisable === false;
      cb.setAttribute('aria-label', (e.enabled ? 'Turn off ' : 'Turn on ') + e.name);
      cb.addEventListener('change', () => { try { chrome.management.setEnabled(e.id, cb.checked, () => { void chrome.runtime.lastError; xpLoad(); }); } catch { /* ignore */ } });
      sw.append(cb, document.createElement('span'));
      act.append(more, sw);
      row.append(ic, txt, act);
      return row;
    };
    const xpDraw = () => {
      xpListEl.textContent = '';
      const sorted = xpData.slice().sort((p, q) => (xpIsFrost(q) - xpIsFrost(p)) || p.name.localeCompare(q.name));
      for (const e of sorted) xpListEl.appendChild(xpRow(e));
      xpFilter();
    };
    function xpFilter() {
      const q = xpIn.value.trim().toLowerCase();
      let any = false;
      xpListEl.querySelectorAll('.ocw-xp-row').forEach(r => { const on = !q || q.split(/\s+/).every(w => r.dataset.s.includes(w)); r.hidden = !on; if (on) any = true; });
      xpEl.querySelector('.ocw-xp-none').hidden = any;
    }
    function xpLoad() {
      try {
        chrome.management.getAll(l => {
          if (chrome.runtime.lastError) return;
          xpData = (l || []).filter(e => e.type === 'extension' && e.id !== chrome.runtime.id);
          if (!xpEl.hidden) xpDraw();
        });
      } catch { /* ignore */ }
    }
    function xpOpen() {
      xpIn.value = '';
      xpEl.hidden = false;
      window.focus();
      xpLoad();
      xpIn.focus({ preventScroll: true });
    }
    function xpClose() { xpCloseMenu(); xpEl.hidden = true; xpIn.blur(); }
    xpIn.addEventListener('input', xpFilter);
    xpEl.addEventListener('mousedown', e => { if (xpMenu && !e.target.closest('.ocw-xp-menu, .ocw-xp-dots')) xpCloseMenu(); if (e.target === xpEl) xpClose(); });
    xpEl.querySelector('.ocw-xp-more').addEventListener('click', () => xpTab('https://chromewebstore.google.com/category/extensions'));
    xpEl.querySelector('.ocw-xp-dev').addEventListener('click', () => xpTab('vivaldi://extensions'));
    const xpKey = e => {
      if (xpEl.hidden || e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      if (xpMenu) xpCloseMenu(); else xpClose();
    };
    document.addEventListener('keydown', xpKey, true);
    const xpEvents = ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled'].map(n => chrome.management && chrome.management[n]).filter(Boolean);
    const xpOnChange = () => { if (!xpEl.hidden) xpLoad(); };
    xpEvents.forEach(ev => ev.addListener(xpOnChange));
    window.__ocwExt = { open: xpOpen, close: xpClose, load: xpLoad };
    disposers.push(() => { document.removeEventListener('keydown', xpKey, true); xpEvents.forEach(ev => ev.removeListener(xpOnChange)); xpEl.remove(); delete window.__ocwExt; });
  }

  // ---- Welcome tour (Figma 128:351): 12 short pages, one topic each, shown once on the first
  // launch; replay from Ctrl+K → "Welcome tour". Arrows / Enter move, Esc skips. ----
  {
    const SEEN = 'ocw-tour-seen';
    // Keycap markup for bullets (accent variant for Alt + letter site shortcuts).
    const trKey = (t, acc) => '<span class="ocw-tk' + (acc ? ' ocw-tk-a' : '') + '">' + t + '</span>';
    const trTile = (l, c, cls) => '<i class="ocw-tp-t' + (cls ? ' ' + cls : '') + '" style="--c:' + c + '">' + l + '</i>';
    const TR_BRAND = { Y: '#ff4e45', X: '#2b2d36', G: '#f08a3c', W: '#2fbf71', D: '#5865f2', C: '#7cc8ff', N: '#e04b4b', R: '#ff6a2b', S: '#1db954', T: '#9146ff', M: '#4285f4' };
    const TR_FALL = ['#a9b8ff', '#7ee2b0', '#f5c46b', '#ff8fa3', '#7cc8ff', '#c9a2ff'];
    const trSites = () => { try { return (window.__ocwSites && window.__ocwSites.list && window.__ocwSites.list()) || []; } catch { return []; } };
    const trSiteTile = (s, i) => trTile(String(s.key || s.name || '?').charAt(0).toUpperCase(), TR_BRAND[String(s.key || '').toUpperCase()] || TR_FALL[i % TR_FALL.length]);
    const trArrow = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const PAGES = [
      ['Welcome to Frost', 'A calm, keyboard-first browser. One minute and you know it all.',
        ['The page floats as one card; the window takes its color', 'The bar stays out of the way: site icons are your tabs, the title opens the address bar, a few actions', 'Drag the bar to move the window; window controls show top-right on hover', 'Press ' + trKey('Ctrl K') + ' anytime to find anything'],
        '<div class="ocw-tp-win"><div class="ocw-tp-barB">' + trTile('X', TR_BRAND.X) + trTile('Y', TR_BRAND.Y) + trTile('G', TR_BRAND.G) + '<span class="ocw-tp-pill">Explore</span><span class="ocw-tp-sp"></span><span class="ocw-tp-ic">+ ···</span></div><div class="ocw-tp-pg"></div></div>'],
      ['Find anything', 'One box for tabs, sites, actions, history and the web.',
        [trKey('Ctrl K') + ' opens it; type a few letters to fuzzy-match your open tabs', 'Actions: split, mute, duplicate, pin, copy link, detach…', 'Your notes show up in results too', 'Text that is not a tab searches the web or opens the URL'],
        '<div class="ocw-tp-pal"><div class="ocw-tp-in"><span>spl</span><span class="ocw-tp-caret"></span></div><p class="ocw-tp-lb">Open tabs</p><p class="ocw-tp-row">' + trTile('S', '#5865f2', 'ocw-tp-sm') + '<span><u>Spl</u>ine · Design tool</span></p><p class="ocw-tp-lb">Actions</p><p class="ocw-tp-row on"><span><u>Spl</u>it with recent tab</span><em>Open ↵</em></p><p class="ocw-tp-row"><span>Change other side</span></p></div>'],
      ['Switch tabs fast', 'Never hunt through a tab strip again.',
        [trKey('Ctrl Tab') + ' previews recent tabs · ' + trKey('T') + ' new tab · ' + trKey('W') + ' close', trKey('Ctrl 1–9') + ' shows a numbered list; jump straight to a tab', 'Grid button: all tabs with search and New window', 'Hover a tab icon to peek at the page'],
        '<div class="ocw-tp-qw"><p class="ocw-tp-qh"><b>Switch tab</b><span>2 of 6</span></p><div class="ocw-tp-qc"><span><i></i><b>Inbox</b></span><span class="on"><i></i><b>Docs</b></span><span><i></i><b>Maps</b></span><span class="new"><i>+</i></span></div></div>'],
      ['Your sites, one key away', 'Alt + a letter jumps to the site, or opens it if it is closed.',
        () => {
          const L = trSites().slice(0, 3);
          const first = L.length ? L.map(s => trKey('Alt ' + String(s.key || '?').toUpperCase(), true) + ' ' + (s.name || s.host || '')).join(' · ') : 'Pick a few favorite sites to get started';
          const out = [first];
          if (L.length) out.push('Hold ' + trKey('Alt') + ' to see all your letters');
          out.push('Change them in ' + trKey('Ctrl K') + ' → Site shortcuts');
          return out;
        },
        () => {
          const L = trSites().slice(0, 5);
          const src = L.length ? L : [{ key: 'Y', name: 'YouTube' }, { key: 'X', name: 'X' }, { key: 'G', name: 'Gmail' }];
          return '<div class="ocw-tp-hold">' + src.map((s, i) => '<span' + (i === 0 ? ' class="on"' : '') + '>' + trSiteTile(s, i) + '<u>' + String(s.key || '?').toUpperCase() + '</u><b>' + (s.name || s.host || '') + '</b></span>').join('') + '</div>';
        }],
      ['Mouse gestures', 'Hold the right button and draw.',
        [trKey('← →') + ' previous / next tab', trKey('↑') + ' new tab · ' + trKey('↓') + ' close tab', trKey('↑ ↓') + ' reopen the last closed tab', trKey('← ↓ → ↑ ←') + ' reload the page'],
        '<div class="ocw-tp-gest"><span>←</span><span class="on">→</span><span>↑</span><span>↓</span></div>'],
      ['Split view', 'Two pages side by side in one window.',
        [trKey('Ctrl Alt S') + ' splits with your most recent tab', 'Click a side’s title to swap in another tab', trKey('Ctrl Alt ← →') + ' moves focus between sides', trKey('Ctrl Shift X') + ' goes back to a single page'],
        '<div class="ocw-tp-split"><div class="on"><b>Docs</b><i></i></div><div><b>Mail</b><i></i></div></div>'],
      ['Workspaces', 'Keep projects apart without extra windows.',
        [trKey('Alt `') + ' opens the switcher with tab counts; create, rename, delete', trKey('Alt 1–9') + ' jumps to a workspace', 'New tabs join the workspace you are in', 'Other workspaces sleep after 10 minutes to save memory'],
        '<div class="ocw-tp-ws"><p class="on" style="--c:#a9b8ff"><i></i><b>Main</b><u>Current</u><em>5</em></p><p style="--c:#7ee2b0"><i></i><b>Work</b><em>3</em></p><p style="--c:#f5c46b"><i></i><b>Study</b><em>2</em></p></div>'],
      ['Sound', 'Control audio per site, not per tab.',
        ['A speaker appears in the bar while something plays', 'Volume per site from 0 to 300% (boost)', 'Auto-mute: a new sound pauses the others, with Undo', 'Mute one site or everything in one click'],
        '<div class="ocw-tp-snd"><p>' + trTile('Y', TR_BRAND.Y, 'ocw-tp-sm') + '<span>YouTube</span><b>100%</b></p><i style="--w:33%"></i><p>' + trTile('S', TR_BRAND.S, 'ocw-tp-sm') + '<span>Spotify</span><b class="hot">180%</b></p><i class="hot" style="--w:60%"></i></div>'],
      ['Notes & Read later', 'Small tools that keep you focused.',
        [trKey('Alt N') + ' opens a note per site, saved as you type; “- ” starts a bullet', 'All notes, plus a General note for everything else', 'Idle tabs close into Read later (2 hours by default); chats and mail stay open', 'Restore in one click · pick the delay or turn it off'],
        '<div class="ocw-tp-duo"><div class="ocw-tp-note"><p class="h"><b>Notes</b><span>Alt N</span></p><p>• Compare plans</p><p>• Ask about pricing</p><p class="dim">Saved</p></div><div class="ocw-tp-note"><p class="h"><b>Read later</b><span>3</span></p><p class="g">Today</p><p class="r">' + trTile('N', '#e04b4b', 'ocw-tp-sm') + 'Notion · Roadmap</p><p class="r">' + trTile('G', '#2b2d36', 'ocw-tp-sm') + 'GitHub · Issues</p></div></div>'],
      ['Start page', 'A quiet place to begin.',
        ['Big clock, date and weather', 'Continue where you left off with recent tabs', 'Your own wallpaper: change or remove it from the page', 'Permission prompts appear as a clean card'],
        '<div class="ocw-tp-clock"><b>9:41</b><span>Tuesday · 22°</span><div>' + trTile('N', '#e04b4b', 'ocw-tp-sm') + trTile('D', TR_BRAND.D, 'ocw-tp-sm') + trTile('G', '#2b2d36', 'ocw-tp-sm') + '</div></div>'],
      ['Sites, polished', 'Your daily sites, cleaned up.',
        ['YouTube: cleaner layout, shuffle, playlist reload, watched line', 'WhatsApp: glass look, custom background, faster', 'WhatsApp messages pop up as a bubble with a timer', 'X: quiet dock layout, background follows the frame'],
        '<div class="ocw-tp-sites"><span>' + trTile('Y', TR_BRAND.Y, 'ocw-tp-sm') + 'YouTube</span><span>' + trTile('W', TR_BRAND.W, 'ocw-tp-sm') + 'WhatsApp</span><span>' + trTile('X', TR_BRAND.X, 'ocw-tp-sm') + 'X</span></div>'],
      ['You’re set', 'Everything stays one shortcut away.',
        [trKey('Ctrl K') + ' → “Welcome tour” replays this', trKey('Ctrl K') + ' → “All shortcuts” opens the cheat-sheet', 'Each feature keeps its settings in its own panel', trKey('Esc') + ' closes any panel'],
        '<div class="ocw-tp-done">✓</div>'],
    ];
    const el = h('div', 'ocw-tour');
    el.hidden = true;
    el.innerHTML = `<div class="ocw-tour-card" role="dialog" aria-modal="true" aria-labelledby="ocw-tour-t">
      <div class="ocw-tour-pre" aria-hidden="true"></div>
      <p class="ocw-tour-n"></p><h2 id="ocw-tour-t"></h2><p class="ocw-tour-sub"></p><ul></ul>
      <footer><div class="ocw-tour-dots" role="tablist"></div><button type="button" class="ocw-tour-back"></button><button type="button" class="ocw-tour-next"></button></footer>
    </div>`;
    document.body.appendChild(el);
    const $ = s => el.querySelector(s);
    const dotsEl = $('.ocw-tour-dots');
    PAGES.forEach((p, i) => {
      const d = h('button', 'ocw-tour-dot');
      d.type = 'button';
      d.setAttribute('aria-label', `Page ${i + 1}: ${p[0]}`);
      d.addEventListener('click', () => show(i));
      dotsEl.appendChild(d);
    });
    let at = 0;
    function show(i) {
      at = Math.max(0, Math.min(PAGES.length - 1, i));
      const [title, sub, items, pre] = PAGES[at];
      $('.ocw-tour-pre').innerHTML = typeof pre === 'function' ? pre() : pre;
      $('.ocw-tour-n').textContent = `${at + 1} of ${PAGES.length}`;
      $('h2').textContent = title;
      $('.ocw-tour-sub').textContent = sub;
      $('ul').innerHTML = (typeof items === 'function' ? items() : items).map(t => `<li>${t}</li>`).join('');
      $('.ocw-tour-back').textContent = at ? 'Back' : 'Skip';
      $('.ocw-tour-next').innerHTML = at === PAGES.length - 1 ? 'Get started' : 'Next ' + trArrow;
      dotsEl.querySelectorAll('button').forEach((d, k) => {
        d.setAttribute('aria-current', String(k === at));
        d.classList.toggle('ocw-tour-done', k < at);
      });
      const card = $('.ocw-tour-card');
      card.classList.remove('ocw-tour-anim'); void card.offsetWidth; card.classList.add('ocw-tour-anim');
    }
    el.addEventListener('keydown', e => { if (e.key === 'Tab') el.classList.add('ocw-ds-kb'); }, true);
    el.addEventListener('mousedown', () => el.classList.remove('ocw-ds-kb'), true);
    function openTour(i = 0) { el.classList.remove('ocw-ds-kb'); el.hidden = false; show(i); window.focus(); $('.ocw-tour-next').focus({ preventScroll: true }); }
    function closeTour() { el.hidden = true; chrome.storage.local.set({ [SEEN]: Date.now() }); }
    $('.ocw-tour-next').addEventListener('click', () => (at === PAGES.length - 1 ? closeTour() : show(at + 1)));
    $('.ocw-tour-back').addEventListener('click', () => (at ? show(at - 1) : closeTour()));
    el.addEventListener('mousedown', e => { if (e.target === el) closeTour(); });
    const onTourKey = e => {
      if (el.hidden) return;
      const k = e.key;
      if (k === 'Escape') closeTour();
      else if (k === 'ArrowRight' || (k === 'Enter' && !e.target.closest?.('.ocw-tour-dot, .ocw-tour-back'))) (at === PAGES.length - 1 ? closeTour() : show(at + 1));
      else if (k === 'ArrowLeft') show(at - 1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    document.addEventListener('keydown', onTourKey, true);
    let tourTimer = 0;
    chrome.storage.local.get(SEEN, r => { if (!(r && r[SEEN])) tourTimer = setTimeout(() => { if (window.__ocwWelcome) window.__ocwWelcome.close(true); openTour(); }, 1500); });
    window.__ocwTour = { open: openTour, close: closeTour };
    disposers.push(() => { clearTimeout(tourTimer); document.removeEventListener('keydown', onTourKey, true); el.remove(); delete window.__ocwTour; });
  }

  // ---- Usability helpers (Figma 140:351): favorite sites on Alt + letter (jump, open, cycle), a
  // hold-Alt hint strip, sites and recently closed tabs on the new tab page, a shortcut editor in
  // Ctrl+K, undo after closing tabs, a duplicate-tab prompt, richer tab hover cards (status), and
  // one-time tips. Sites live in chrome.storage.local under "ocw-sites". ----
  {
    const US_SITES = 'ocw-sites';
    const US_ALWAYS = 'ocw-dup-always';
    const US_SEEN = 'ocw-tips-seen';
    const US_OFF = 'ocw-tips-off';
    const US_DEFAULTS = [
      { key: 'Y', name: 'YouTube', url: 'https://www.youtube.com/', host: 'youtube.com' },
      { key: 'X', name: 'X', url: 'https://x.com/', host: 'x.com' },
      { key: 'W', name: 'WhatsApp', url: 'https://web.whatsapp.com/', host: 'web.whatsapp.com' },
      { key: 'G', name: 'Gmail', url: 'https://mail.google.com/', host: 'mail.google.com' },
      { key: 'D', name: 'Discord', url: 'https://discord.com/app', host: 'discord.com' },
      { key: 'C', name: 'Claude', url: 'https://claude.ai/', host: 'claude.ai' },
    ];
    const US_HOLD_MS = 500;

    // ---- state (mirrored from chrome.storage.local) ----
    let usSites = US_DEFAULTS.map(s => ({ ...s }));
    let usAlways = [];
    let usSeen = [];
    let usOff = false;
    const usApply = r => {
      if (Array.isArray(r[US_SITES])) usSites = r[US_SITES].filter(s => s && /^[A-Z]$/.test(s.key) && typeof s.name === 'string' && /^https?:/.test(s.url || '') && typeof s.host === 'string').map(s => ({ key: s.key, name: s.name, url: s.url, host: s.host }));
      if (Array.isArray(r[US_ALWAYS])) usAlways = r[US_ALWAYS].filter(x => typeof x === 'string');
      if (Array.isArray(r[US_SEEN])) usSeen = r[US_SEEN].filter(x => typeof x === 'string');
      if (typeof r[US_OFF] === 'boolean') usOff = r[US_OFF];
    };
    chrome.storage.local.get([US_SITES, US_ALWAYS, US_SEEN, US_OFF], r => { usApply(r || {}); });
    const usSave = () => { try { chrome.storage.local.set({ [US_SITES]: usSites }); } catch { /* storage unavailable */ } };
    const onUsStore = (ch, area) => {
      if (area !== 'local' || !(ch[US_SITES] || ch[US_ALWAYS] || ch[US_SEEN] || ch[US_OFF])) return;
      const r = {};
      for (const k of [US_SITES, US_ALWAYS, US_SEEN, US_OFF]) if (ch[k]) r[k] = ch[k].newValue;
      usApply(r);
      if (US_SITES in r && r[US_SITES] == null) usSites = US_DEFAULTS.map(s => ({ ...s }));
      if (ch[US_SITES] && !usEd.hidden) usEdDraw();
    };
    chrome.storage.onChanged.addListener(onUsStore);

    // ---- small helpers ----
    const usEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const usHost = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
    const usHostMatch = (s, hn) => !!hn && (hn === s.host || hn.endsWith('.' + s.host));
    const usIsWeb = u => /^https?:/i.test(u || '');
    const usUrlOf = t => (t && (t.pendingUrl || t.url)) || '';
    const usIsStart = u => /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(u || '');
    const usSiteFor = url => { const hn = usHost(url); return usSites.find(s => usHostMatch(s, hn)) || null; };
    const usNameFor = url => { const s = usSiteFor(url); return s ? s.name : (usHost(url) || 'This site'); };
    // Real favicons, from the same cache the rest of the UI uses; the globe is the shared fallback.
    const usTile = (s, big) => {
      const e = usEl('span', 'ocw-us-tile' + (big ? ' ocw-us-big' : ''));
      const url = s.url || ('https://' + (s.host || '') + '/');
      const im = Object.assign(document.createElement('img'), { alt: '', src: favOf({ url }) });
      im.onerror = favRetry(im, { url }, () => { im.remove(); e.innerHTML = QI.globe; });
      e.appendChild(im);
      return e;
    };
    const usTileFor = url => usTile(usSiteFor(url) || { host: usHost(url), url });
    const usKeys = (list, accent = list.length > 1) => {
      const w = usEl('span', 'ocw-us-keys');
      list.forEach((k, i) => w.appendChild(usEl('kbd', accent && i === list.length - 1 ? 'ocw-us-acc' : '', k)));
      return w;
    };
    const usQuiet = ms => { window.__ocwUsQuietUntil = Date.now() + ms; };
    const usTrunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

    // ---- toasts: one in the top slot, one in the bottom slot ----
    const usSlots = { top: null, bottom: null };
    const usTimers = { top: 0, bottom: 0 };
    function usToastHide(slot) {
      clearTimeout(usTimers[slot]);
      const el = usSlots[slot];
      usSlots[slot] = null;
      if (!el) return;
      el.classList.add('ocw-us-out');
      setTimeout(() => el.remove(), 200);
    }
    function usToast(o) {
      const slot = o.slot || 'top';
      clearTimeout(usTimers[slot]);
      if (usSlots[slot]) usSlots[slot].remove();
      const el = usEl('div', 'ocw-us-toast ocw-us-' + slot);
      el.setAttribute('role', 'status');
      if (o.lead) el.appendChild(o.lead);
      const tx = usEl('div', 'ocw-us-tx');
      tx.appendChild(usEl('b', '', o.title));
      if (o.sub) tx.appendChild(usEl('span', '', o.sub));
      el.appendChild(tx);
      if (o.keys) el.appendChild(usKeys(o.keys));
      for (const b of o.buttons || []) {
        const bt = usEl('button', 'ocw-us-btn' + (b.primary ? ' ocw-us-pri' : ''), b.label);
        bt.type = 'button';
        bt.addEventListener('click', () => { usToastHide(slot); if (b.run) b.run(); });
        el.appendChild(bt);
      }
      // Design system: info 3s; toasts with an action 6s and a progress line.
      const acts = !!(o.buttons && o.buttons.length);
      const ttl = acts ? 6000 : 3000;
      let bar = null;
      if (acts) { bar = usEl('i', 'ocw-us-bar'); bar.style.animationDuration = ttl + 'ms'; el.appendChild(bar); }
      const arm = () => {
        clearTimeout(usTimers[slot]);
        usTimers[slot] = setTimeout(() => { usToastHide(slot); if (o.onExpire) o.onExpire(); }, ttl);
        if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; bar.style.animationDuration = ttl + 'ms'; }
      };
      if (o.buttons && o.buttons.length) {
        el.addEventListener('mouseenter', () => { clearTimeout(usTimers[slot]); if (bar) bar.style.animationPlayState = 'paused'; });
        el.addEventListener('mouseleave', arm);
      }
      dsStack().appendChild(el);
      usSlots[slot] = el;
      arm();
      return el;
    }

    // ---- T1: Alt + letter ----
    let usLastJump = { k: '', at: 0 };
    async function usJump(letter) {
      const s = usSites.find(x => x.key === letter);
      if (!s) return false;
      const tabs = (await queryTabs()).filter(isPage);
      const act = tabs.find(t => t.active);
      const hits = tabs.filter(t => usHostMatch(s, usHost(usUrlOf(t))));
      usHintHide();
      if (hits.length) {
        const i = hits.findIndex(t => t.active);
        const target = i >= 0 && hits.length > 1 ? hits[(i + 1) % hits.length] : hits[i >= 0 ? i : 0];
        if (!target.active) chrome.tabs.update(target.id, { active: true });
        usToast({ lead: usTile(s), title: 'Switched to ' + s.name, sub: target.active && hits.length === 1 ? 'Already here' : 'Already open in tab ' + (tabs.indexOf(target) + 1), keys: ['Alt', s.key], ttl: 2800 });
        return true;
      }
      // On a blank start page the site takes over that tab instead of leaving it behind.
      if (act && usIsStart(usUrlOf(act))) chrome.tabs.update(act.id, { url: s.url });
      else chrome.tabs.create({ windowId, url: s.url, active: true });
      usToast({ lead: usTile(s), title: 'Opened ' + s.name, sub: 'New tab · ' + s.host, keys: ['Alt', s.key], ttl: 2800 });
      return true;
    }
    const usLetterOf = e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return '';
      if (/^Key[A-Z]$/.test(e.code || '')) return e.code.slice(3);
      return e.key && e.key.length === 1 && /[a-z]/i.test(e.key) ? e.key.toUpperCase() : '';
    };
    // Both the DOM keydown and the forwarded shortcut report one press: the first one wins.
    function usTrigger(L) {
      if (L === 'N' || !usSites.some(s => s.key === L)) return false;
      const now = Date.now();
      if (usLastJump.k === L && now - usLastJump.at < 250) return true;
      usLastJump = { k: L, at: now };
      usJump(L);
      return true;
    }

    // ---- T2: hold Alt to see every site ----
    let usHintEl = null;
    let usDimEl = null;
    let usHoldTimer = 0;
    function usHintShow() {
      if (usHintEl || !usSites.length || !usEd.hidden) return;
      usDimEl = usEl('div', 'ocw-us-dim');
      usHintEl = usEl('div', 'ocw-us-strip');
      usHintEl.setAttribute('role', 'status');
      for (const s of usSites) {
        const c = usEl('div', 'ocw-us-chip');
        c.append(usTile(s, true), usEl('b', '', s.name), usKeys([s.key], true));
        usHintEl.appendChild(c);
      }
      document.body.append(usDimEl, usHintEl);
    }
    function usHintHide() {
      clearTimeout(usHoldTimer);
      usHoldTimer = 0;
      for (const e of [usHintEl, usDimEl]) if (e) { e.classList.add('ocw-us-out'); setTimeout(() => e.remove(), 160); }
      usHintEl = usDimEl = null;
    }

    // ---- T4: editor ----
    const usEd = usEl('div', 'ocw-us-edwrap');
    usEd.hidden = true;
    usEd.innerHTML = `<div class="ocw-us-ed" role="dialog" aria-modal="true" aria-label="Site shortcuts">
      <header><b>Site shortcuts</b><span>Press Alt and a letter to jump to a site, or open it.</span></header>
      <div class="ocw-us-rows"></div>
      <footer><button type="button" class="ocw-us-btn ocw-us-pri" data-a="add">Add current tab</button><span class="ocw-us-note" aria-live="polite"></span><button type="button" class="ocw-us-btn" data-a="done">Done</button></footer>
    </div>`;
    document.body.appendChild(usEd);
    const usEdNote = usEd.querySelector('.ocw-us-note');
    let usCap = null; // key of the row that is waiting for a new letter
    const usNote = t => { usEdNote.textContent = t || ''; };
    function usEdDraw() {
      const rows = usEd.querySelector('.ocw-us-rows');
      rows.textContent = '';
      if (!usSites.length) rows.appendChild(usEl('p', 'ocw-us-empty', 'No shortcuts yet. Add the current tab below.'));
      for (const s of usSites) {
        const r = usEl('div', 'ocw-us-row');
        const nm = usEl('div', 'ocw-us-nm');
        nm.append(usEl('b', '', s.name), usEl('span', '', s.host));
        const kb = usEl('button', 'ocw-us-keybtn');
        kb.type = 'button';
        kb.title = 'Change letter';
        kb.setAttribute('aria-label', 'Change the letter for ' + s.name);
        if (usCap === s.key) { kb.classList.add('ocw-us-cap'); kb.appendChild(usEl('kbd', 'ocw-us-acc', 'Press a letter')); }
        else kb.append(usEl('kbd', '', 'Alt'), usEl('kbd', 'ocw-us-acc', s.key));
        kb.addEventListener('click', () => { usCap = usCap === s.key ? null : s.key; usNote(usCap ? 'Press A–Z (N is reserved for Notes)' : ''); usEdDraw(); });
        const x = usEl('button', 'ocw-us-x');
        x.type = 'button';
        x.title = 'Remove';
        x.setAttribute('aria-label', 'Remove ' + s.name);
        x.innerHTML = AI.x;
        x.addEventListener('click', () => { usSites = usSites.filter(z => z !== s); usCap = null; usSave(); usEdDraw(); });
        r.append(usTile(s), nm, kb, x);
        rows.appendChild(r);
      }
    }
    function usAssign(s, L) {
      const other = usSites.find(z => z !== s && z.key === L);
      if (other) other.key = s.key;
      s.key = L;
      usCap = null;
      usNote(other ? 'Swapped with ' + other.name : '');
      usSave();
      usEdDraw();
    }
    const usNameOf = hn => { const p = hn.split('.'); const b = p.length > 1 ? p[p.length - 2] : p[0]; return b.charAt(0).toUpperCase() + b.slice(1); };
    function usFreeKey(name) {
      const used = new Set(usSites.map(s => s.key));
      const pool = (name.toUpperCase().replace(/[^A-Z]/g, '') + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ').split('');
      return pool.find(k => k !== 'N' && !used.has(k)) || '';
    }
    async function usAddCurrent() {
      const t = (await queryTabs()).find(x => x.active);
      const u = usUrlOf(t);
      if (!t || !usIsWeb(u)) { usNote('Open a web page first'); return; }
      const hn = usHost(u);
      const dup = usSites.find(s => usHostMatch(s, hn));
      if (dup) { usNote(dup.name + ' already has Alt ' + dup.key); return; }
      const name = usNameOf(hn);
      const key = usFreeKey(name);
      if (!key) { usNote('Every letter is taken'); return; }
      usSites.push({ key, name, url: new URL(u).origin + '/', host: hn });
      usNote('Added ' + name + ' on Alt ' + key);
      usSave();
      usEdDraw();
    }
    function usEdOpen() { usHintHide(); usCap = null; usNote(''); usEdDraw(); usEd.hidden = false; window.focus(); }
    function usEdClose() { usEd.hidden = true; usCap = null; }
    usEd.addEventListener('mousedown', e => { if (e.target === usEd) usEdClose(); });
    usEd.querySelector('[data-a=add]').addEventListener('click', usAddCurrent);
    usEd.querySelector('[data-a=done]').addEventListener('click', usEdClose);

    // ---- keyboard: DOM (UI has focus) and forwarded shortcuts (page has focus) ----
    const usComboLog = [];
    const onUsKey = e => {
      if (!usEd.hidden) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (usCap) { usCap = null; usNote(''); usEdDraw(); } else usEdClose(); return; }
        if (usCap && !e.ctrlKey && !e.metaKey && e.key !== 'Alt' && e.key !== 'Shift') {
          const L = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3) : (e.key && e.key.length === 1 && /[a-z]/i.test(e.key) ? e.key.toUpperCase() : '');
          e.preventDefault(); e.stopPropagation();
          if (!L) return;
          if (L === 'N') { usNote('N is reserved for Notes'); return; }
          const s = usSites.find(z => z.key === usCap);
          if (s) usAssign(s, L);
          return;
        }
      }
      if (e.key === 'Alt') {
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && !usHoldTimer && !usHintEl) usHoldTimer = setTimeout(() => { usHoldTimer = 0; usHintShow(); }, US_HOLD_MS);
        return;
      }
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Meta') return;
      const L = usLetterOf(e);
      if (L && usEd.hidden && usTrigger(L)) { e.preventDefault(); e.stopPropagation(); return; }
      usHintHide();
    };
    const onUsKeyUp = e => { if (e.key === 'Alt') usHintHide(); };
    document.addEventListener('keydown', onUsKey, true);
    document.addEventListener('keyup', onUsKeyUp, true);
    window.addEventListener('blur', usHintHide);
    const onUsViv = (win, combo) => {
      usComboLog.push(String(combo)); if (usComboLog.length > 30) usComboLog.shift();
      if (win !== windowId) return;
      const m = /^Alt\+([A-Z])$/.exec(combo);
      if (m && usEd.hidden) usTrigger(m[1]);
    };
    try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onUsViv); } catch { /* no forwarded shortcuts */ }

    // ---- T5/T6/T7/T8: tab events ----
    const usInfo = new Map();   // tabId -> last known { title, url, pinned, windowId }
    const usNew = new Map();    // tabId -> created at (tabs that may still become duplicates)
    const usDupSeen = new Set();
    const usDupSkip = new Set();
    let usClosedList = [];
    let usTyped = 0;
    const usInfoPut = t => { if (t && t.id != null) usInfo.set(t.id, { title: t.title || '', url: usUrlOf(t), pinned: !!t.pinned, windowId: t.windowId }); };
    chrome.tabs.query({}, ts => (ts || []).forEach(usInfoPut));

    // T8 tips: each id shows once; "Don't show tips" switches them all off.
    function usTip(id, o) {
      if (usOff || usSeen.includes(id)) return false;
      usSeen.push(id);
      try { chrome.storage.local.set({ [US_SEEN]: usSeen }); } catch { /* storage unavailable */ }
      const lead = o.lead || Object.assign(usEl('span', 'ocw-us-tile'), { innerHTML: AI.undo });
      usToast({
        lead, title: o.title, sub: o.sub, keys: o.keys, ttl: 9000, bar: true,
        buttons: [{ label: 'Got it', primary: true }, { label: "Don't show tips", run: () => { usOff = true; try { chrome.storage.local.set({ [US_OFF]: true }); } catch { /* storage unavailable */ } } }],
      });
      return true;
    }
    function usTipTyped(url) {
      const s = usSiteFor(url);
      if (!s) return;
      usTyped = 0;
      usTip('typed:' + s.key, { title: 'Next time, press Alt ' + s.key + ' to open ' + s.name, sub: 'You typed ' + usHost(url) + ' in the address bar', keys: ['Alt', s.key], lead: usTile(s) });
    }
    const onUsAddr = e => { if (e.key === 'Enter' && !e.isComposing && e.target && e.target.closest && e.target.closest('.UrlBar-AddressField')) usTyped = Date.now(); };
    document.addEventListener('keydown', onUsAddr, true);
    const onUsNavTyped = d => { if (d && d.frameId === 0 && d.transitionType === 'typed' && d.tabId != null) { const t = usInfo.get(d.tabId); if (t && t.windowId === windowId) usTipTyped(d.url); } };
    let usNavHooked = false;
    try { if (chrome.webNavigation && chrome.webNavigation.onCommitted) { chrome.webNavigation.onCommitted.addListener(onUsNavTyped); usNavHooked = true; } } catch { /* not available in the UI */ }

    // T7: keep the last picture of each tab as it becomes active (in memory, 40 at most).
    function usThumbGrab(id) {
      chrome.tabs.get(id, t => {
        if (chrome.runtime.lastError || !t || !t.active || t.discarded || !usIsWeb(t.url)) return;
        try {
          vivaldi.thumbnails.captureTab(id, { width: 360, height: 208, encodeFormat: 'jpg', encodeQuality: 72 }, src => {
            if (chrome.runtime.lastError || typeof src !== 'string' || !src) return;
            thumbs.delete(id);
            thumbs.set(id, { url: t.url, src });
            while (thumbs.size > 40) thumbs.delete(thumbs.keys().next().value);
          });
        } catch { /* no picture: the card stays text only */ }
      });
    }
    let usGrabTimer = 0;
    const onUsActivated = ai => { clearTimeout(usGrabTimer); usGrabTimer = setTimeout(() => usThumbGrab(ai.tabId), 700); };

    const onUsCreated = t => { usInfoPut(t); if (t.windowId === windowId) usNew.set(t.id, Date.now()); };
    const onUsUpdated = async (id, ch, t) => {
      usInfoPut(t);
      if (ch.status === 'complete' && t.active) { clearTimeout(usGrabTimer); usGrabTimer = setTimeout(() => usThumbGrab(id), 500); }
      if (!ch.url || t.windowId !== windowId) return;
      if (t.active && Date.now() - usTyped < 8000) usTipTyped(ch.url);
      const born = usNew.get(id);
      if (!born || Date.now() - born > 12000 || usDupSeen.has(id) || usDupSkip.has(id) || t.pinned || !usIsWeb(ch.url)) return;
      const n = usNorm(ch.url);
      const pages = (await queryTabs()).filter(isPage);
      const other = pages.find(x => x.id !== id && usIsWeb(usUrlOf(x)) && usNorm(usUrlOf(x)) === n);
      if (!other || t.openerTabId === other.id) return; // a tab duplicated from its opener is on purpose
      usDupSeen.add(id);
      usDupPrompt(t, other, pages.indexOf(other) + 1);
    };
    // Same page, ignoring the hash, a trailing slash, www and tracking parameters.
    function usNorm(u) {
      try {
        const x = new URL(u);
        for (const k of [...x.searchParams.keys()]) if (/^utm_/i.test(k) || /^(si|fbclid|gclid|feature)$/i.test(k)) x.searchParams.delete(k);
        x.searchParams.sort();
        const q = x.searchParams.toString();
        return x.protocol + '//' + x.hostname.replace(/^www\./, '').toLowerCase() + (x.port ? ':' + x.port : '') + x.pathname.replace(/\/+$/, '') + (q ? '?' + q : '');
      } catch { return ''; }
    }
    function usDupPrompt(t, other, num) {
      const url = usUrlOf(t);
      const hn = usHost(url);
      const nm = usNameFor(url);
      const swap = () => { usQuiet(2000); chrome.tabs.update(other.id, { active: true }); chrome.tabs.remove(t.id); };
      if (usAlways.includes(hn)) {
        swap();
        usToast({ lead: usTileFor(url), title: 'Switched to your open ' + nm + ' tab', sub: 'Always switch · tab ' + num, ttl: 2600 });
        return;
      }
      usToast({
        lead: usTileFor(url), title: nm + ' is already open', sub: usTrunc(other.title || usHost(usUrlOf(other)), 48) + ' · tab ' + num, ttl: 10000, bar: true,
        buttons: [
          { label: 'Switch to it', primary: true, run: swap },
          { label: 'Keep both' },
          { label: 'Always switch', run: () => { if (!usAlways.includes(hn)) usAlways.push(hn); try { chrome.storage.local.set({ [US_ALWAYS]: usAlways }); } catch { /* storage unavailable */ } swap(); } },
        ],
      });
    }
    // T5: undo toast. Window closing, auto-archive and our own duplicate switch stay silent.
    function usUndoShow() {
      const n = usClosedList.length;
      const last = usClosedList[n - 1];
      usToast({
        slot: 'bottom', lead: usTileFor(last.url), title: n > 1 ? n + ' tabs closed' : 'Tab closed',
        sub: n > 1 ? usTrunc(usClosedList.slice(-3).map(x => x.title).join(' · '), 64) : usTrunc(last.title, 56),
        keys: ['Ctrl', 'Shift', 'T'], ttl: 5000, bar: true,
        buttons: [{ label: 'Undo', primary: true, run: usUndo }],
        onExpire: () => { usClosedList = []; },
      });
    }
    function usUndo() {
      const left = usClosedList.map(x => x.url);
      usClosedList = [];
      chrome.sessions.getRecentlyClosed({ maxResults: 25 }, items => {
        let done = 0;
        for (const it of items || []) {
          if (!left.length) break;
          const tb = it.tab;
          const i = tb ? left.indexOf(tb.url) : -1;
          if (i < 0) continue;
          left.splice(i, 1);
          chrome.sessions.restore(tb.sessionId);
          done++;
        }
        if (!done) chrome.sessions.restore();
      });
    }
    const onUsRemoved = (id, info) => {
      const t = usInfo.get(id);
      usInfo.delete(id);
      usNew.delete(id);
      usDupSeen.delete(id);
      usDupSkip.delete(id);
      if (!t || !info || info.isWindowClosing || info.windowId !== windowId || !usIsWeb(t.url)) return;
      if (Date.now() < (window.__ocwUsQuietUntil || 0)) return;
      usClosedList.push({ title: t.title || usHost(t.url), url: t.url });
      if (usClosedList.length > 10) usClosedList.shift();
      usUndoShow();
    };
    chrome.tabs.onCreated.addListener(onUsCreated);
    chrome.tabs.onUpdated.addListener(onUsUpdated);
    chrome.tabs.onRemoved.addListener(onUsRemoved);
    chrome.tabs.onActivated.addListener(onUsActivated);

    window.__ocwSites = {
      list: () => usSites.map(s => ({ ...s })),
      jump: usJump,
      trigger: usTrigger,
      combo: c => onUsViv(windowId, c),
      openEditor: usEdOpen,
      closeEditor: usEdClose,
      hint: { show: usHintShow, hide: usHintHide },
      tip: id => (id === 'reopen' ? usTip('reopen', { title: 'Next time, press Ctrl Shift T to reopen a closed tab', sub: 'You reopened a tab from the palette', keys: ['Ctrl', 'Shift', 'T'] }) : false),
      skipDup: id => { usDupSkip.add(id); },
      toast: usToast,
      norm: usNorm,
      state: () => ({ always: usAlways.slice(), seen: usSeen.slice(), off: usOff, closed: usClosedList.length, navHooked: usNavHooked, thumbs: thumbs.size, combos: usComboLog.slice() }),
    };
    disposers.push(() => {
      clearTimeout(usHoldTimer); clearTimeout(usGrabTimer);
      usHintHide(); usToastHide('top'); usToastHide('bottom');
      document.querySelector('.ocw-us-stack')?.remove();
      document.removeEventListener('keydown', onUsKey, true);
      document.removeEventListener('keyup', onUsKeyUp, true);
      document.removeEventListener('keydown', onUsAddr, true);
      window.removeEventListener('blur', usHintHide);
      try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onUsViv); } catch { /* ignore */ }
      try { if (usNavHooked) chrome.webNavigation.onCommitted.removeListener(onUsNavTyped); } catch { /* ignore */ }
      chrome.storage.onChanged.removeListener(onUsStore);
      chrome.tabs.onCreated.removeListener(onUsCreated);
      chrome.tabs.onUpdated.removeListener(onUsUpdated);
      chrome.tabs.onRemoved.removeListener(onUsRemoved);
      chrome.tabs.onActivated.removeListener(onUsActivated);
      usEd.remove();
      delete window.__ocwSites;
    });
  }

  disposers.push(() => { dots.remove(); title.remove(); controls.remove(); });
  render();
  return 'ocw ready';
})(); } catch (e) { window.__ocwDiag(e, 'startup'); document.documentElement.classList.add('ocw-failed'); return 'ocw failed: ' + e.message; } })();

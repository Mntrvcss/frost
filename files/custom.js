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
  document.querySelectorAll('.ocw-dots, .ocw-sep, .ocw-winctl, .ocw-hot-zone, .ocw-switcher, .ocw-start, .ocw-title, .ocw-load, .ocw-dl, .ocw-dl-bubble, .ocw-more, .ocw-shield, .ocw-pop, .ocw-split-head, .ocw-split-edge, .ocw-split-handle, .ocw-split-handoff, .ocw-tile-cards, .ocw-split-chips, .ocw-split-dim, .ocw-split-rot, .ocw-sp-pick, .ocw-qs, .ocw-qw, .ocw-qw-catch, .ocw-ed-dd, .ocw-ed-ic, .ocw-ed-right, .ocw-num, .ocw-us-toast, .ocw-us-strip, .ocw-us-dim, .ocw-us-edwrap').forEach(e => e.remove());
  const disposers = [];
  // Vivaldi's own internal views (its UI document, panels) stay out of tab lists; real extension
  // pages such as Frost Helper's options are ordinary tabs and need a name and a close button.
  const VIV_ORIGIN = location.origin;
  const isInternalView = t => {
    const urls = [t && t.url, t && t.pendingUrl].filter(Boolean);
    if (urls.some(isBridgeUrl)) return true; // The short-lived branding bridge is never a user tab.
    if (!urls.some(x => x.startsWith('chrome-extension://'))) return false;
    return urls.some(x => x.startsWith(VIV_ORIGIN + '/')) || /"panelId"/.test((t && t.vivExtData) || '');
  };
  const extNames = new Map();
  try { chrome.management.getAll(l => { for (const e of l || []) extNames.set(e.id, e.name); }); } catch { /* no management API */ }
  const extPageName = url => { const m = /^chrome-extension:\/\/([a-p]{32})\//.exec(url || ''); return m ? (extNames.get(m[1]) || '') : ''; };
  // Frost Helper's bridge page is active for ~160 ms at startup so branding gets a native parent window.
  const isBridgeUrl = url => extPageName(url) === 'Frost Helper' && /\/bridge\.html(?:[?#]|$)/.test(url || '');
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
  // A minimized or hidden window is a conservative proxy for being away, not a game detector.
  let saving = !!document.hidden, minimized = false;
  let gaming = false; // This window only; never change profile or site settings.
  const powerListeners = [];
  function syncSaving() {
    const next = minimized || !!document.hidden;
    if (saving === next) return;
    saving = next;
    for (const fn of powerListeners) fn(saving);
  }
  function onBounds(w) {
    if (!w || w.id !== windowId || !w.state) return;
    minimized = w.state === 'minimized';
    syncSaving();
  }
  function onVisibility() {
    if (!document.hidden) minimized = false;
    syncSaving();
  }
  // Debug flags. The UI document has no localStorage (it is null), so read, in order:
  // window.__ocwDebug = { perf: true, suggest: true } (set from the console), a localStorage key
  // where one exists, then chrome.storage.local keys 'ocw-debug-perf' / 'ocw-debug-suggest' ('1' or true).
  // Never throws. The storage copy arrives asynchronously, see dbgReady.
  const DBG_KEYS = { perf: 'ocw-debug-perf', suggest: 'ocw-debug-suggest' };
  const dbgStored = {};
  const dbgFlag = name => {
    try { if (window.__ocwDebug && window.__ocwDebug[name]) return true; } catch { /* ignore */ }
    try { if (dbgStored[name]) return true; } catch { /* ignore */ }
    try { return localStorage.getItem(DBG_KEYS[name]) === '1'; } catch { return false; }
  };
  const dbgReady = new Promise(res => {
    try {
      chrome.storage.local.get(Object.values(DBG_KEYS), r => {
        try { for (const [n, k] of Object.entries(DBG_KEYS)) { const v = r && r[k]; dbgStored[n] = v === '1' || v === 1 || v === true; } } catch { /* ignore */ }
        res();
      });
    } catch { res(); }
  });
  // Startup timing marks are cheap, so they are always recorded; the report is gated by the flag.
  const pm = name => { try { performance.mark('ocw:' + name); } catch { /* ignore */ } };
  pm('start');
  let firstRenderMarked = false;
  let windowId = null, libraryAllowed = false;
  let tabsById = new Map();
  chrome.windows.getCurrent(w => {
    windowId = w && w.id;
    libraryAllowed = w?.incognito === false && !chrome.extension?.inIncognitoContext;
    // Private windows get a root class (CSS and the Start Page mark read it).
    if (w?.incognito || chrome.extension?.inIncognitoContext) { document.documentElement.classList.add('ocw-private'); window.__ocwSyncHomeMark?.(); }
    onBounds(w); restoreRailGroups(w); render();
    if (libraryAllowed && w.type === 'normal') { initAltMenu().catch(() => {}); initSaveFolder().catch(() => {}); initSearchDefault().catch(() => {}); initPreload().catch(() => {}); initTips().catch(() => {}); initBlocker().catch(() => {}); initTrackerList().catch(() => {}); initWebRtc().catch(() => {}); }
  });

  // Vivaldi's built-in blocker: global level "ad_blocking_2" = Block Trackers and Ads (ad_blocking_1 = trackers only).
  // Applied once, and only while the blocker is Off; any level the user chose is kept, per-site exceptions and
  // the filter lists are never touched.
  async function initBlocker() {
    const marker = 'ocw-blocker-v1';
    const cb = window.vivaldi?.contentBlocking;
    if (!navigator.locks || !cb?.getGlobalBlockingCategories || !cb.setGlobalBlockingCategory) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', marker);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const groups = await cb.getGlobalBlockingCategories();
      if (appearanceDisposed || !Array.isArray(groups)) return;
      await nativeCall(chrome.storage.local, 'set', { [marker]: true });
      const level = groups.find(g => g.group === 'ad_blocking')?.selected_category?.blocking_category ?? 'off';
      if (level === 'off') cb.setGlobalBlockingCategory('ad_blocking', { blocking_category: 'ad_blocking_2' });
    });
  }

  // One extra tracker list: AdGuard Tracking Protection (uBlock-flavoured ABP network rules; covers analytics,
  // trackers and known fingerprinting scripts). Added once through Vivaldi's own rule-source API, enabled for the
  // two tracker levels, skipped if a source with the same address already exists. Nothing else is changed.
  async function initTrackerList() {
    const marker = 'ocw-trackerlist-v1';
    const url = 'https://filters.adtidy.org/extension/ublock/filters/3.txt';
    const cb = window.vivaldi?.contentBlocking;
    if (!navigator.locks || !cb?.getRuleSources || !cb.addRuleSource || !cb.enableRuleSource) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', marker);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const sources = await cb.getRuleSources();
      if (appearanceDisposed || !Array.isArray(sources)) return;
      await nativeCall(chrome.storage.local, 'set', { [marker]: true });
      if (sources.some(s => JSON.stringify(s).includes('adtidy.org/extension/ublock/filters/3.txt'))) return;
      const id = await new Promise(res => cb.addRuleSource(url, false, 'ad_blocking_1',
        { allow_abp_snippets: false, naked_hostname_is_pure_host: true, pure_host_is_document_block: true, use_whole_document_allow: true },
        'privacy', made => res(chrome.runtime.lastError ? null : made)));
      if (id == null) return;
      for (const level of ['ad_blocking_1', 'ad_blocking_2']) { try { cb.enableRuleSource(id, level); } catch { /* level missing */ } }
    });
  }

  // WebRTC: hide local/private addresses but keep calls working (not the strict "disable non-proxied UDP").
  async function initWebRtc() {
    const marker = 'ocw-webrtc-v1';
    const path = 'webrtc.ip_handling_policy';
    const prefs = window.vivaldi?.prefs;
    if (!navigator.locks || !prefs?.get || !prefs.set) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', marker);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const cur = await prefs.get(path);
      if (appearanceDisposed || typeof cur?.value !== 'string' || !cur.store) return;
      await nativeCall(chrome.storage.local, 'set', { [marker]: true });
      if (cur.value === 'default' || cur.value === '') await prefs.set({ path, value: 'default_public_interface_only' });
    });
  }

  // Vivaldi's start page "tips" (Set up Sync, mail, calendar). They are read once at startup, so marking
  // them seen here keeps them from ever showing (the sync one only fires from the second active day).
  async function initTips() {
    const path = 'vivaldi.context_dialogs.seen';
    const ids = ['EnableSyncContextDialog', 'EnableMailContextDialog', 'EnableCalendarContextDialog'];
    const prefs = window.vivaldi?.prefs;
    if (!prefs?.get || !prefs.set) return;
    const cur = await prefs.get(path);
    const seen = cur?.value && typeof cur.value === 'object' ? cur.value : {};
    if (appearanceDisposed || ids.every(id => seen[id] === true)) return;
    await prefs.set({ path, value: { ...seen, ...Object.fromEntries(ids.map(id => [id, true])) } });
  }

  // Chromium "Preload pages": 0 = Extended, 1 = Standard, 2 = Disabled (Vivaldi's own toggle writes 0 / 2).
  // Moves Standard to Extended once; an explicit Disabled, or a later change back, is never overridden.
  async function initPreload() {
    const marker = 'ocw-preload-v1';
    const path = 'net.network_prediction_options';
    const prefs = window.vivaldi?.prefs;
    if (!navigator.locks || !prefs?.get || !prefs.set) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', marker);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const cur = await prefs.get(path);
      if (appearanceDisposed || typeof cur?.value !== 'number' || !cur.store) return;
      await nativeCall(chrome.storage.local, 'set', { [marker]: true });
      if (cur.value === 1) await prefs.set({ path, value: 0 });
    });
  }

  // Vivaldi's Memory Saver (browser-wide Local State prefs). state: 0 = off, 2 = on (1 is deprecated and never
  // written). aggressiveness: 0 = Minimum, 1 = Balanced, 2 = Maximum. Read-only until the user flips the switch.
  // prefs.set returns nothing and reports no failure, so every write is confirmed by reading the prefs back.
  const MEMORY_STATE_PATH = 'performance_tuning.high_efficiency_mode.state';
  const MEMORY_LEVEL_PATH = 'performance_tuning.high_efficiency_mode.aggressiveness';
  async function readMemorySaver() {
    const prefs = window.vivaldi?.prefs;
    if (!prefs?.get) return null;
    try {
      const [state, level] = await Promise.all([prefs.get(MEMORY_STATE_PATH), prefs.get(MEMORY_LEVEL_PATH)]);
      if (typeof state?.value !== 'number' || typeof level?.value !== 'number') return null;
      return { on: state.value !== 0, level: level.value };
    } catch { return null; }
  }
  async function writeMemorySaver(on) {
    const prefs = window.vivaldi?.prefs;
    if (!prefs?.set) throw new Error('Vivaldi prefs are not available');
    if (on) {
      await prefs.set({ path: MEMORY_LEVEL_PATH, value: 1 });
      await prefs.set({ path: MEMORY_STATE_PATH, value: 2 });
    } else {
      await prefs.set({ path: MEMORY_STATE_PATH, value: 0 });
    }
  }

  // One-time move to the new defaults (Google engine + suggestions on) for profiles that saved the old
  // defaults. The marker keeps a later "off" choice off. Unset profiles simply use the defaults.
  async function initSearchDefault() {
    const marker = 'ocw-search-default-v2';
    if (!navigator.locks) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', [marker, 'ocw-search']);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const saved = state['ocw-search'];
      await nativeCall(chrome.storage.local, 'set', saved && !(saved.engine === 'google' && saved.suggest === true)
        ? { [marker]: true, 'ocw-search': { engine: 'google', suggest: true } } : { [marker]: true });
    });
  }

  // New bookmarks from the star land in the Bookmarks bar (so the shelf shows them), but only once and
  // only while the user never chose another folder (pref still at its default).
  async function initSaveFolder() {
    // v2: v1 could pick the root folder (id '1', folderType 'bookmarks-bar') instead of
    // Vivaldi's real bar folder (bookmarkbar: true), so the shelf never showed saved items.
    const marker = 'ocw-bm-folder-v2';
    const path = 'vivaldi.bookmarks.save_folder';
    const prefs = window.vivaldi?.prefs;
    if (!navigator.locks || !prefs?.get || !prefs.set || !chrome.bookmarks?.getTree) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', marker);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const cur = await prefs.get(path);
      if (appearanceDisposed || typeof cur?.value !== 'string' || !cur.store) return;
      await nativeCall(chrome.storage.local, 'set', { [marker]: true });
      // Still default, or the root folder that v1 set by mistake.
      if (cur.store !== 'default' && cur.value !== '1') return;
      if (cur.store === 'default' && cur.value) return;
      const tree = await nativeCall(chrome.bookmarks, 'getTree');
      const find = nodes => {
        for (const n of nodes) {
          if (!n.children || n.trash || n.id === '4') continue;
          if (n.bookmarkbar === true) return n;
          const f = find(n.children); if (f) return f;
        }
      };
      const bar = find(tree?.[0]?.children || []);
      if (bar && !appearanceDisposed) await prefs.set({ path, value: bar.id });
    });
  }

  // Vivaldi's Alt menu mnemonics race Frost's site keys (e.g. Alt+W).
  // Default once per normal profile; Settings > Keyboard remains authoritative.
  async function initAltMenu() {
    const marker = 'ocw-alt-menu-v1';
    const path = 'vivaldi.keyboard.shortcuts.alt_opens_menu';
    const prefs = window.vivaldi?.prefs;
    if (!navigator.locks || !prefs?.get || !prefs.set) return;
    await navigator.locks.request(marker, async () => {
      const state = await nativeCall(chrome.storage.local, 'get', marker);
      if (appearanceDisposed || !state || Object.hasOwn(state, marker)) return;
      const initial = await prefs.get(path);
      if (appearanceDisposed || typeof initial?.value !== 'boolean' || !initial.store) return;
      // Never change a preference if its one-time marker could not be saved.
      await nativeCall(chrome.storage.local, 'set', { [marker]: true });
      if (initial.store !== 'default' || !initial.value) return;
      const current = await prefs.get(path);
      if (!appearanceDisposed && current?.store === 'default' && current.value === true)
        await prefs.set({ path, value: false });
    });
  }

  const dots = document.createElement('div');
  dots.className = 'ocw-dots';
  dots.setAttribute('role', 'group');
  dots.setAttribute('aria-label', 'Tabs and tools');

  // Layout V3: the field shows the page title; the real URL appears on focus.
  const title = document.createElement('div');
  title.className = 'ocw-title';
  title.setAttribute('role', 'group');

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
    // Tail of the bar, in order: new tab, downloads ring (only while active, so it sits right before the AI/tools cluster), tabs and tools, menu.
    if (!rail.isConnected) bar.closest('#browser').append(rail, railEdge);
    if (!topLayout() && bar.firstElementChild !== railToggle) bar.prepend(railToggle);
    const tail = [topLayout() ? plusTab : closeTabBtn, ...(dlShown ? [dlBtn] : []), dots, library, sep, ...(shieldShown ? [shieldBtn] : []), moreBtn];
    if (!topLayout() && plusTab.isConnected) plusTab.remove();
    if (!dlShown && dlBtn.parentElement) dlBtn.remove();
    if (!shieldShown && shieldBtn.parentElement) shieldBtn.remove();
    const last = [...bar.children].slice(-tail.length);
    if (tail.some((el, i) => last[i] !== el)) for (const el of tail) bar.appendChild(el);
    const mainbar = bar.closest('.mainbar');
    if (mainbar && loadIn.parentElement !== mainbar) mainbar.appendChild(loadIn);
    // Revealed native extension buttons share the bar with the tabs.
    const ext = bar.querySelectorAll('.toolbar-extensions button').length;
    if (ext !== lastExt) { lastExt = ext; render(); }
    const field = bar.querySelector('.UrlBar-AddressField');
    if (field && title.parentElement !== field) field.appendChild(title);
    if (field && bookmarks.parentElement !== field) field.append(bookmarks);
    if (field && copyAddress.nextSibling !== bookmarks) {
      if (!copyAddress.firstChild) copyAddress.innerHTML = AI.copy;
      bookmarks.before(copyAddress);
      bookmarks.after(copyStatus);
    }
    if (field && topLayout() && closeTabBtn.parentElement !== field) field.append(closeTabBtn);
    if (field && window.__ocwWsEl && window.__ocwWsEl.nextSibling !== title) field.insertBefore(window.__ocwWsEl, title);
    // A stale copy from an earlier, crashed run can keep re-inserting its own
    // elements; hide anything that is not ours (style only, so it cannot loop).
    for (const el of document.querySelectorAll('.ocw-dots, .ocw-title')) {
      if (el !== dots && el !== title && el.style.display !== 'none') el.style.display = 'none';
    }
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

  // A embeds the current tab in the address; D keeps its existing title.
  let railTitle = null;
  function renderTitle(tab) {
    if (tab) {
      const { id, url, pendingUrl } = tab;
      const caption = /^https?:/.test(pendingUrl || url) ? '' : tab.title;
      if (railTitle && railTitle.id === id && railTitle.url === url && railTitle.pendingUrl === pendingUrl &&
          railTitle.top === topLayout() && railTitle.caption === caption && title.querySelector('.ocw-title-text')) return;
      railTitle = { id, url, pendingUrl, caption, top: topLayout() };
    } else railTitle = null;
    title.textContent = '';
    if (!tab) return;
    const url = tab.pendingUrl || tab.url || '';
    // The branding bridge reads as Home: Home is what stays on screen while it is active.
    const isStart = /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(url) || isBridgeUrl(url);
    if (topLayout()) {
      title.append(activeSlot);
    } else if (isStart) {
      const g = document.createElement('span');
      g.className = 'ocw-title-home';
      g.innerHTML = HOME_SVG;
      title.appendChild(g);
    }
    const text = document.createElement('span');
    text.className = 'ocw-title-text';
    // Internal pages have no useful title; name them instead of showing the raw URL.
    const t = tab.title && tab.title !== url ? tab.title : '';
    text.textContent = (isStart ? 'Start Page' : '') || (t && qspClean(t)) || extPageName(url) || url;
    if (/^https?:/.test(url)) {
      try {
        // Truncate on the left, but preserve host/port order even for IPv6.
        const host = new URL(url).host;
        text.dir = 'rtl';
        text.replaceChildren(Object.assign(h('bdi'), { dir: 'ltr', textContent: host }));
      } catch { /* keep the title */ }
    }
    title.appendChild(text);
    const sec = secureState(url);
    if (!sec && popAnchor?.classList.contains('ocw-site')) closePop();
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
      if (usesRail()) {
        b.title = topLayout() && sec === 'insecure' ? 'Site information: connection is not secure' : 'Site information';
        b.setAttribute('aria-label', b.title);
        b.setAttribute('aria-haspopup', 'dialog');
        b.dataset.page = String(tab.id);
        if (popOwner === 'site' || popAnchor?.classList.contains('ocw-site')) {
          if (popAnchor.dataset.page !== b.dataset.page || (popOwner === 'site' && pop.querySelector('.ocw-site-url')?.value !== tab.url)) closePop();
          else { popAnchor = b; b.setAttribute('aria-expanded', 'true'); }
        }
      }
      b.addEventListener('click', e => {
        e.stopPropagation();
        if (usesRail()) openSiteDetails(b, tab);
        else clickNative('.UrlBar-AddressField .SiteInfoButton > button');
      });
      title.appendChild(b);
    }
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
    if (saving || renderRaf) return;
    renderRaf = requestAnimationFrame(() => { renderRaf = 0; renderNow(); });
  }
  disposers.push(() => cancelAnimationFrame(renderRaf));
  // Native Settings is a real tab hosted by this UI extension. Match the
  // document exactly, regardless of the category query or deep link.
  const SETTINGS_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.3"/><path d="M6.7 1.5h2.6l.5 1.7 1 .6 1.8-.4 1.4 2.3-1.3 1.4v1.8l1.3 1.4-1.4 2.3-1.8-.4-1 .6-.5 1.7H6.7l-.5-1.7-1-.6-1.8.4L2 10.3l1.3-1.4V7.1L2 5.7l1.4-2.3 1.8.4 1-.6z"/></svg>';
  const settingsDocument = location.origin + '/components/settings/settings.html';
  function isNativeSettings(url) {
    return !!url && (url === settingsDocument || url.startsWith(settingsDocument + '?') ||
      url.startsWith(settingsDocument + '#') || /^vivaldi:\/\/settings(?:[/?#]|$)/.test(url));
  }
  let shownIds = new Set();
  function renderNow() {
    if (saving || windowId == null) return;
    ++pendingRenders;
    const revision = loadRevision;
    chrome.tabs.query({ windowId }, tabs => {
      if (appearanceDisposed) return;
      --pendingRenders;
      if (!firstRenderMarked) { firstRenderMarked = true; pm('first-render'); }
      if (saving) return; // Restore requests one fresh snapshot.
      const activeTab = tabs.find(t => t.active);
      if (revision === loadRevision && !renderRaf && !pendingRenders && !isBridgeUrl(activeTab?.pendingUrl || activeTab?.url))
        syncLoad(activeTab?.status);
      // Vivaldi keeps panels and other internal views as tabs too.
      const pagesRaw = [];
      for (const tab of tabs) {
        const url = tab.pendingUrl || tab.url;
        const settings = isNativeSettings(url);
        if (!settings && isInternalView(tab)) continue;
        if (window.__ocwWsShow && !window.__ocwWsShow(tab)) continue;
        // Override only the presentation copy, not the native tab or workspace map.
        pagesRaw.push(settings ? { ...tab, url, title: 'Settings', favIconUrl: '' } : tab);
      }
      // Carry only a boolean across snapshots of the same live, unchanged tab.
      tabsById = new Map(tabs.map(t => {
        const old = tabsById.get(t.id);
        if (old && starState.has(old) && old.url === t.url && !t.pendingUrl && t.incognito === false)
          starState.set(t, starState.get(old));
        return [t.id, t];
      }));
      // Tiled tabs sit together (left tile first), so a split pair reads as one group.
      const pages = [];
      const placed = new Set();
      for (const t of pagesRaw) {
        if (placed.has(t.id)) continue;
        const tg = tilingOf(t);
        const members = tg ? pagesRaw.filter(p => { const x = tilingOf(p); return x && x.id === tg.id; }).sort((a, b) => tilingOf(a).index - tilingOf(b).index) : [t];
        for (const m of members) { placed.add(m.id); pages.push(m); }
      }
      shownIds = new Set(pages.map(t => t.id));
      healSplitOrphans(tabs);
      if (!topLayout() || peeking()) renderRail(pages);
      mountStart();
      const active = pages.find(t => t.active);
      const disabled = !active || !!active.pinned;
      const hint = active?.pinned ? 'Unpin to close' : 'Close tab';
      if (closeTabBtn.disabled !== disabled) closeTabBtn.disabled = disabled;
      if (closeTabBtn.title !== hint) closeTabBtn.title = hint;
      syncStar(active?.url || '', false, active);
      if (active) renderTitle(active);
      window.__ocwSndSync?.(tabs);
      const actions = (topLayout()
        ? [window.__ocwAiBtn, topTabs, window.__ocwExtPinsEl, window.__ocwArchBtn, window.__ocwExtEl, window.__ocwSndBtn]
        : [window.__ocwArchBtn, window.__ocwSndBtn, window.__ocwAiBtn, window.__ocwExtPinsEl, window.__ocwExtEl]).filter(Boolean);
      if (topLayout()) syncTopTabs(pages);
      else topTabs.replaceChildren();
      if (dots.childElementCount !== actions.length || actions.some((el, i) => dots.children[i] !== el))
        dots.replaceChildren(...actions);
      mount();
      syncSplitExit(active);
    });
  }

  // A discarded tab comes back under a new id (onReplaced), so the bar re-reads its tabs then too.
  const events = ['onCreated', 'onRemoved', 'onActivated', 'onMoved', 'onAttached', 'onDetached', 'onReplaced'];
  const onTabs = (first, info) => {
    // Events are profile-wide. A move between windows has a detach AND an
    // attach event, each naming the affected window. Keep unknown shapes.
    const id = first?.windowId ?? info?.windowId ?? info?.oldWindowId ?? info?.newWindowId;
    if (id == null || id === windowId) render();
  };
  // Instant feedback on a tab switch: flip the rail's current marker now; the full render reconciles.
  let lastAct = { id: 0, at: 0 };
  const onActiveFast = info => {
    lastAct = { id: info.tabId, at: Date.now() };
    if (info.windowId !== windowId) return;
    for (const row of railRows.children) {
      const show = row.firstElementChild;
      if (!row.dataset?.id || !show?.getAttribute) continue;
      const v = row.dataset.id === String(info.tabId) ? 'page' : 'false';
      if (show.getAttribute('aria-current') !== v) show.setAttribute('aria-current', v);
    }
    // Layout A: point the current chip (favicon and title) at the new tab now; the full render reconciles the strip.
    try {
      if (topLayout() && tabsById.has(info.tabId) && activeChip.dataset.id !== String(info.tabId)) {
        activeSlot.dataset.id = activeChip.dataset.id = info.tabId;
        syncTopTab(activeChip);
        // Moving focus inside the split only reorders its stack, so nothing seems to jump to the other side.
        if (activeSplitIds.includes(info.tabId)) syncActiveSplit(info.tabId);
      }
    } catch { /* top bar not built yet */ }
  };
  chrome.tabs.onActivated.addListener(onActiveFast);
  disposers.push(() => chrome.tabs.onActivated.removeListener(onActiveFast));
  for (const e of events) chrome.tabs[e].addListener(onTabs);
  disposers.push(() => { for (const e of events) chrome.tabs[e].removeListener(onTabs); });
  // onUpdated fires for every title/favicon/status tick: only rebuild for fields the bar draws,
  // and for background tabs only when they are on screen or their tiling changed.
  const RENDER_KEYS = ['title', 'url', 'pendingUrl', 'favIconUrl', 'audible', 'mutedInfo', 'vivExtData', 'discarded', 'pinned'];
  // onUpdated includes the complete tab. For cosmetic changes, update only the
  // affected rows once per frame; never infer order, membership or navigation.
  let pendingRenders = 0, detailFrame = 0, soundDirty = false;
  const dirtyRows = new Set();
  const detailFields = new Set(['title', 'favIconUrl', 'audible', 'mutedInfo']);
  const structure = ['windowId', 'index', 'active', 'url', 'pendingUrl', 'pinned', 'hidden', 'discarded'];
  // Vivaldi settles thumbnails tab by tab after startup. No Frost control
  // depends on these two fields. Unknown metadata changes take the full path.
  function thumbnailOnly(before, after) {
    try {
      const a = JSON.parse(before), b = JSON.parse(after);
      if (!a?.ext_id || a.ext_id !== b?.ext_id) return false;
      for (const meta of [a, b]) { delete meta.thumbnail; delete meta.urlForThumbnail; }
      return JSON.stringify(a) === JSON.stringify(b);
    } catch { return false; }
  }
  function queueDetails(id, change, tab) {
    if (renderRaf || pendingRenders || saving || !tab || !shownIds.has(id)) return false;
    const old = tabsById.get(id);
    if (!old || tab.id !== id || tab.windowId !== windowId || structure.some(k => old[k] !== tab[k])) return false;
    if ('vivExtData' in change && Object.keys(change).length === 1 &&
        old.title === tab.title && old.favIconUrl === tab.favIconUrl && old.audible === tab.audible &&
        old.mutedInfo?.muted === tab.mutedInfo?.muted && thumbnailOnly(old.vivExtData, tab.vivExtData)) {
      tabsById.set(id, tab);
      return true;
    }
    if (isNativeSettings(tab.url) || old.vivExtData !== tab.vivExtData ||
        Object.keys(change).some(k => !detailFields.has(k))) return false;
    tabsById.set(id, tab);
    if (tab.audible !== old.audible || tab.mutedInfo?.muted !== old.mutedInfo?.muted ||
        'audible' in change || 'mutedInfo' in change) soundDirty = true;
    dirtyRows.add(id);
    if (!detailFrame) detailFrame = requestAnimationFrame(refreshDetails);
    return true;
  }
  function refreshDetails() {
    detailFrame = 0;
    const ids = [...dirtyRows], updateSound = soundDirty;
    soundDirty = false;
    dirtyRows.clear();
    if (appearanceDisposed || saving || renderRaf || pendingRenders) return;
    for (const id of ids) {
      const tab = tabsById.get(id);
      if (!tab || !shownIds.has(id)) continue;
      const row = (!topLayout() || peeking()) && railRows.querySelector('.ocw-rail-row[data-id="' + id + '"]');
      if (row) syncRailRow(row, tab);
      if (tab.active) {
        renderTitle(tab);
        if (topLayout()) { syncTopTab(activeChip); if (activeSplitIds.length) syncActiveSplit(); }
      }
      if (topLayout() && activeSplitIds.includes(id)) syncActiveSplit();
    }
    const soundPages = updateSound && [...shownIds].map(id => tabsById.get(id)).filter(Boolean);
    if (topLayout()) {
      if (updateSound && !splitDrag)
        syncTopTabs(soundPages);
      else for (const b of topTabs.children) {
        if (b.splitIds) { if (b.splitIds.some(id => ids.includes(id))) syncSplitSlot(b); }
        else if (b.members && b.members.some(id => ids.includes(id))) syncHostStack(b);
        else if (ids.includes(Number(b.dataset.id))) syncTopTab(b.firstChild);
      }
    }
    if (popOwner === 'open-tabs' && (!updateSound || splitDrag)) syncOpenTabs();
    if (updateSound) window.__ocwSndSync?.([...tabsById.values()]);
  }
  disposers.push(() => { cancelAnimationFrame(detailFrame); dirtyRows.clear(); });
  const onTabUpdated = (id, change, t) => {
    if (saving) return;
    if (!RENDER_KEYS.some(k => k in change)) return;
    if (t?.windowId != null && t.windowId !== windowId) return;
    if (t && !t.active && !shownIds.has(id) && !('vivExtData' in change)) {
      if ('audible' in change || 'mutedInfo' in change) {
        tabsById.set(id,t);
        window.__ocwSndSync?.([...tabsById.values()]);
      }
      return;
    }
    if (queueDetails(id, change, t)) return;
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
  const uiMo = new MutationObserver(records => {
    if (uiRaf) return;
    // Frost's own labels and icons do not replace the native bar or internal pages.
    if (records.every(r =>
      rail.contains(r.target) || dots.contains(r.target) || title.contains(r.target) ||
      (r.target.nodeType === 1 && r.target.closest('.ocw-qs, .ocw-ed-dd, .ocw-switcher, .ocw-qw, .ocw-pop, .ocw-dl-bubble, .ocw-manager, .ocw-us-stack, .ocw-snd-panel, .ocw-arch-panel, .ocw-notes, .ocw-start, .ocw-ds-ghost')))) return;
    uiRaf = requestAnimationFrame(uiFlush);
  });
  uiMo.observe(document.body, { childList: true, subtree: true });
  disposers.push(() => { uiMo.disconnect(); cancelAnimationFrame(uiRaf); uiRaf = 0; uiWatchers.length = 0; });
  // Vivaldi re-renders its toolbar; keep the dots attached.
  uiWatch(mount);

  // Mirror #browser's fullscreen / maximized classes onto <html> as ocw-fs / ocw-max. CSS keys off these
  // instead of root-anchored :has(#browser.fullscreen), which made every style recalc re-check the whole tree.
  {
    const root = document.documentElement;
    let watched = null;
    const syncWinState = () => {
      root.classList.toggle('ocw-fs', !!watched && watched.classList.contains('fullscreen'));
      root.classList.toggle('ocw-max', !!watched && watched.classList.contains('maximized'));
    };
    const winMo = new MutationObserver(syncWinState);
    const attachWinState = () => {
      const b = document.getElementById('browser');
      if (b === watched) return;
      winMo.disconnect();
      watched = b;
      if (b) winMo.observe(b, { attributes: true, attributeFilter: ['class'] });
      syncWinState();
    };
    attachWinState();
    uiWatch(attachWinState);
    disposers.push(() => { winMo.disconnect(); watched = null; root.classList.remove('ocw-fs', 'ocw-max'); });
  }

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

  const isPage = t => !isInternalView(t);
  const label = t => {
    const url = t.pendingUrl || t.url || '';
    if (/^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(url)) return 'Start Page';
    return t.title && t.title !== url ? t.title : extPageName(url) || url;
  };
  const host = t => { if (/^(chrome|vivaldi|chrome-extension):/.test(t.url || '')) return ''; try { return new URL(t.url).hostname.replace(/^www\./, ''); } catch { return ''; } };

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
    // Most icons succeed. Only construct the encoded cache URL on an actual retry.
    return () => {
      if (/^https?:/.test(u) && !img.src.startsWith('chrome://favicon2/')) img.src = favOf({ url: u });
      else giveUp();
    };

  }
  const SHOT_KEY = 'ocw-shots';
  // Count encoded image bytes plus URL bytes, not decoded page imagery or process RSS.
  const SHOT_MAX = 40, SHOT_BUDGET = 2 * 1024 * 1024;
  const shotEncoder = new TextEncoder();
  const shotBytes = item => item.src.length + shotEncoder.encode(item.url).byteLength;
  const totalBytes = store => { let n = 0; for (const item of store.values()) n += item.bytes; return n; };
  function trimCache(store, compact = false) {
    let bytes = totalBytes(store);
    const limit = compact ? 256 * 1024 : SHOT_BUDGET;
    for (const [key, item] of store) {
      if (store.size <= (compact ? 6 : SHOT_MAX) && bytes <= limit) break;
      store.delete(key);
      bytes -= item.bytes;
    }
  }
  function shotEntry(url, src) {
    if (typeof url !== 'string' || url.length > 8192 || !/^https?:/.test(url) ||
        typeof src !== 'string' || src.length > SHOT_BUDGET ||
        !/^data:image\/(?:jpe?g|png|webp);base64,[a-z0-9+/]+=*$/i.test(src)) return null;
    const item = { url, src };
    item.bytes = shotBytes(item);
    return item.bytes <= SHOT_BUDGET ? item : null;
  }
  const shotStore = new Map();
  let shotTimer = null, shotsDisposed = false, shotsReady = null, shotEpoch = 0;
  function flushShots() {
    if (shotTimer === null) return;
    clearTimeout(shotTimer);
    shotTimer = null;
    const entries = Object.create(null);
    for (const [url, { src, ts }] of shotStore) entries[url] = { src, ts };
    try { chrome.storage.local.set({ [SHOT_KEY]: entries }); } catch { /* best-effort cache */ }
  }
  const queueShots = () => { if (shotTimer === null) shotTimer = setTimeout(flushShots, 120); };
  // Only read saved previews on demand. A hidden window drops its copy, not the disk cache.
  function loadShots() {
    if (!shotsReady) {
      const epoch = shotEpoch;
      shotsReady = new Promise(resolve => {
        try {
          chrome.storage.local.get(SHOT_KEY, data => {
            if (chrome.runtime.lastError || shotsDisposed || epoch !== shotEpoch) return resolve(false);
            const old = Object.entries(data?.[SHOT_KEY] || {}).sort((a, b) => (a[1]?.ts || 0) - (b[1]?.ts || 0));
            for (const [url, info] of old) {
              const item = shotEntry(url, info?.src);
              if (item && Number.isFinite(info.ts)) shotStore.set(url, { ...item, ts: info.ts });
            }
            trimCache(shotStore);
            if (old.length !== shotStore.size) queueShots();
            resolve(true);
          });
        } catch { resolve(false); }
      });
    }
    return shotsReady;
  }
  function cacheThumb(tab, src, persist) {
    if (saving || shotsDisposed) return;
    const item = shotEntry(tab.url, src);
    if (!item) return;
    thumbs.delete(tab.id);
    thumbs.set(tab.id, item);
    trimCache(thumbs);
    if (!persist || tab.incognito !== false) return;
    const epoch = shotEpoch;
    loadShots().then(ok => {
      if (!ok || epoch !== shotEpoch || shotsDisposed || thumbs.get(tab.id) !== item || shotStore.get(item.url)?.src === src) return;
      shotStore.delete(item.url);
      shotStore.set(item.url, { ...item, ts: Date.now() });
      trimCache(shotStore);
      queueShots();
    });
  }
  window.addEventListener('pagehide', flushShots);
  disposers.push(() => {
    shotsDisposed = true;
    window.removeEventListener('pagehide', flushShots);
    flushShots();
    thumbs.clear(); shotStore.clear();
  });

  function capture(t, img, cacheOnly = false) {
    // Internal pages capture as a blank white frame; keep the placeholder instead.
    if (/^(chrome|vivaldi):/.test(t.pendingUrl || t.url || '')) return;
    if (saving || shotsDisposed) return;
    const epoch = shotEpoch;
    const hit = thumbs.get(t.id);
    if (hit && hit.url === t.url) { img.src = hit.src; img.hidden = false; return; }
    const fromStore = () => {
      if (t.incognito !== false || epoch !== shotEpoch || shotsDisposed) return;
      loadShots().then(ok => {
        const st = ok && epoch === shotEpoch && shotStore.get(t.url);
        if (st && img.isConnected && img.hidden) { img.src = st.src; img.hidden = false; }
      });
    };
    if (gaming || cacheOnly || t.discarded || t.status === 'unloaded') { fromStore(); return; }
    try {
      vivaldi.thumbnails.captureTab(t.id, { width: 360, height: 208, encodeFormat: 'jpg', encodeQuality: 72 }, src => {
        if (chrome.runtime.lastError || typeof src !== 'string' || !src) { fromStore(); return; }
        if (gaming || epoch !== shotEpoch || shotsDisposed || !img.isConnected) return;
        cacheThumb(t, src, true);
        img.src = src;
        img.hidden = false;
      });
    } catch { /* no preview: the card keeps its favicon placeholder */ }
  }

  // Observe the card, not its initially hidden image. Request one thumbnail
  // when the card enters the scrollport; don't wake offscreen guests.
  function previewQueue(root) {
    const jobs = new WeakMap();
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !root.contains(target) || saving) continue;
        const job = jobs.get(target);
        if (!job) continue;
        observer.unobserve(target);
        jobs.delete(target);
        capture(job.tab, job.img, job.cacheOnly);
      }
    }, { root });
    const reset = () => observer.disconnect();
    disposers.push(reset);
    return {
      reset,
      add(card, tab, img, cacheOnly = false) {
        jobs.set(card, { tab, img, cacheOnly });
        observer.observe(card);
      },
    };
  }
  const gridPreviews = previewQueue(grid);
  function draw() {
    gridPreviews.reset();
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
          if (usesRail()) {
            closeSwitcher();
            return requestPair(splitActive(), t, 'right');
          }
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
      } else if (internalGlyph(t.url)) meta.appendChild(h('span','ocw-sw-fav ocw-internal-icon',internalGlyph(t.url)));
      else if (favOf(t)) meta.appendChild(Object.assign(document.createElement('img'), { src: favOf(t), alt: '' }));
      else meta.appendChild(Object.assign(document.createElement('span'), { className: 'ocw-sw-fav' }));
      const swMt = document.createElement('div');
      swMt.className = 'ocw-sw-mt';
      swMt.append(Object.assign(document.createElement('span'), { className: 'ocw-sw-title', textContent: qspClean(label(t)) }), Object.assign(document.createElement('span'), { className: 'ocw-sw-num', textContent: host(t) }));
      meta.appendChild(swMt);
      if (t.discarded) pv.classList.add('ocw-sw-asleep');
      if (t.mutedInfo?.muted || t.audible || t.discarded) pv.append(previewState(t));
      card.append(pv, meta);
      card.addEventListener('click', () => activate(t.id));
      card.addEventListener('auxclick', e => { if (e.button === 1) closeTab(t.id); });
      card.addEventListener('mousemove', () => { if (sel !== i) { sel = i; mark(); } });
      grid.appendChild(card);
      gridPreviews.add(card, t, img);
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
      if (sw.hidden) return;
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
  function closeSwitcher() { document.documentElement.classList.remove('ocw-sw-open'); hideSoon(); sw.hidden = true; byHover = false; input.blur(); gridPreviews.reset(); grid.replaceChildren(); visible = list = []; }
  function activate(id) { chrome.tabs.update(id, { active: true }); closeSwitcher(); }
  function closeTab(id) {
    thumbs.delete(id);
    chrome.tabs.remove(id, () => { if (sw.hidden) return; list = list.filter(t => t.id !== id); visible = draw(); if (!list.length) closeSwitcher(); });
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
  let openingSettings = false;
  async function openSettings(url) {
    if (openingSettings) return;
    openingSettings = true;
    try {
      const ws = window.__ocwWs, workspace = ws?.active();
      const tabs = await chrome.tabs.query({ windowId });
      if (appearanceDisposed || !usesRail() || ws !== window.__ocwWs || workspace !== ws?.active()) return;
      const local = tabs.filter(t => t.windowId === windowId && !t.hidden && !ws?.other(t) &&
        isNativeSettings(t.pendingUrl || t.url));
      const target = local.find(t => t.active) || local[0];
      if (!target && ws && workspace !== 'main') {
        // Assign before activation: the workspace's delayed onCreated mapping
        // otherwise lets onActivated mistake a new Settings tab for a Main tab.
        const created = await chrome.tabs.create({ windowId, url, active: false });
        if (appearanceDisposed || ws !== window.__ocwWs || ws.active() !== workspace) return;
        await ws.moveTab(created, workspace);
        if (!appearanceDisposed && ws.active() === workspace && !ws.other(created))
          await chrome.tabs.update(created.id, { active: true });
      } else if (!target) await chrome.tabs.create({ windowId, url });
      else {
        const route = url === 'vivaldi://settings' ? {} : { url };
        await chrome.tabs.update(target.id, { active: true, ...route });
      }
    } catch { /* A closed window or tab must not trigger a second creation. */ }
    finally { openingSettings = false; }
  }
  const openUrl = url => usesRail() && isNativeSettings(url)
    ? openSettings(url) : chrome.tabs.create({ windowId, url });

  // Design system: one bottom-centre stack for every toast, prompt and tip (CSS .ocw-us-stack).
  // A modal dialog makes the rest of the page inert, so while one is open the stack is mounted
  // inside it (Undo stays clickable over the Library); dsRehome moves it back before the dialog goes.
  const openModal = () => [...document.querySelectorAll('dialog[open]')].reverse().find(d => d.matches(':modal'));
  function dsStack() {
    let s = document.querySelector('.ocw-us-stack');
    if (!s) s = h('div', 'ocw-us-stack');
    const host = openModal() || document.body;
    if (s.parentElement !== host) host.appendChild(s);
    return s;
  }
  function dsRehome() {
    const s = document.querySelector('.ocw-us-stack');
    if (s && s.parentElement !== document.body && !s.parentElement?.matches?.(':modal')) document.body.appendChild(s);
  }
  // Design system: overlays that close with the hidden attribute disappear instantly; leave a
  // fading copy behind for 120ms so exits match the 160ms entrances. Skipped for reduced motion.
  function dsExitInit() {
    const SEL = '.ocw-keys, .ocw-xp, .ocw-qs, .ocw-qw, .ocw-switcher, .ocw-ws-picker, .ocw-snd-panel, .ocw-arch-panel, .ocw-notes, .ocw-us-edwrap, .ocw-num, .ocw-ed-dd, .ocw-pop';
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mo = new MutationObserver(list => {
      if (reduce.matches || gaming) return;
      for (const m of list) {
        const el = m.target;
        if (m.oldValue !== null || !el.hidden || !el.isConnected || el.classList.contains('ocw-ds-ghost') || !el.matches(SEL)) continue;
        if (performance.now() - (window.__ocwPickedAt || 0) < 300) continue; // closed because a result was chosen: no fade copy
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
    if (hot >= 0 && (popOwner === 'split-choice' || popOwner === 'group' || popOwner === 'menu')) {
      rows[hot].id ||= 'ocw-rail-option-' + hot;
      pop.setAttribute('aria-activedescendant', rows[hot].id);
    }
    if (hot >= 0) rows[hot].scrollIntoView({ block: 'nearest' });
  }
  function placePop() {
    if (!popAnchor) return;
    const top = ['open-tabs','host-tabs','menu','ext'].includes(popOwner) ? 40 : popOwner === 'shelf' || popOwner === 'bookmark' ? 72 : 46;
    const w = pop.offsetWidth;
    const r = popAnchor.getBoundingClientRect();
    if (usesRail() && popAnchor.classList.contains('ocw-site')) {
      pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px';
      pop.style.top = '40px';
      return;
    }
    if (usesRail() && (rail.contains(popAnchor) || popAnchor === moreBtn)) {
      const up = railFoot.contains(popAnchor);
      const x = popAnchor === createBtn ? r.right - w : r.left;
      const y = up ? r.top - pop.offsetHeight - 4 : r.bottom + 4;
      pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + 'px';
      pop.style.top = Math.max(6, Math.min(innerHeight - pop.offsetHeight - 6, y)) + 'px';
      return;
    }
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  }
  function openPop(owner, anchor, width, fill, passive = false) {
    if (!sw.hidden) closeSwitcher();
    if (popOwner) closePop();
    popOwner = owner;
    popAnchor = anchor;
    pop.style.width = width + 'px';
    pop.textContent = '';
    pop.hidden = false;
    anchor.classList.add('ocw-on');
    if (usesRail() && anchor.hasAttribute('aria-haspopup')) anchor.setAttribute('aria-expanded', 'true');
    // Like the switcher, an open popover keeps the bar on screen.
    rootCls.add('ocw-pop-open');
    rootCls.remove('ocw-bar-hidden');
    fill();
    hot = -1;
    placePop();
    if (!passive) pop.focus({ preventScroll: true });
  }
  function closePop() {
    if (!popOwner) return;
    const was = popOwner;
    pop.removeAttribute('aria-activedescendant');
    if (was === 'split-choice' || was === 'menu') pop.removeAttribute('aria-label');
    if (was === 'open-tabs' || was === 'host-tabs') {
      clearTimeout(dropTimer);
      dropPassive = false;
      if (was === 'open-tabs') railToggle.setAttribute('aria-expanded','false');
    }
    if (was === 'site' || was === 'host-tabs' || was === 'open-tabs') { pop.setAttribute('role', 'menu'); pop.removeAttribute('aria-label'); }
    if (was === 'library') {
      stopLibraryPlacement();
      clearTimeout(libraryTimer);
      library.setAttribute('aria-expanded', 'false');
      pop.setAttribute('role', 'menu');
      pop.removeAttribute('aria-label');
    }
    if (usesRail()) {
      if (popAnchor?.hasAttribute('aria-haspopup')) popAnchor.setAttribute('aria-expanded', 'false');
      scheduleRailDismiss();
    }
    popAnchor && popAnchor.classList.remove('ocw-on');
    popOwner = null;
    popAnchor = null;
    pop.hidden = true;
    pop.textContent = '';
    rootCls.remove('ocw-pop-open');
    hideSoon();
    if (was === 'dl') syncDl();
  }
  const onPopDown = e => { if (!editDialog && popOwner && !pop.contains(e.target) && !popAnchor.contains(e.target) && !e.target.closest?.('.ocw-us-stack')) closePop(); };
  const onPopKey = e => {
    if (editDialog || !popOwner || e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    if (popOwner === 'library') return restoreLibrary();
    const owner = popAnchor;
    closePop();
    if (usesRail()) owner?.focus({ preventScroll: true });
  };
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
    if (popOwner === 'library' || popOwner === 'site' || popOwner === 'host-tabs' || popOwner === 'open-tabs') return;
    if (popOwner === 'shelf' && e.target === pop && hot >= 0 && (e.key === 'ContextMenu' || e.shiftKey && e.key === 'F10'))
      return popRows()[hot]?.oncontextmenu?.(e);
    const rows = popRows();
    if (!rows.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHot(hot < 0 ? 0 : (hot + 1) % rows.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHot(hot < 0 ? rows.length - 1 : (hot - 1 + rows.length) % rows.length); }
    else if (e.key === 'Enter' || e.key === ' ') {
      if (e.target.closest('button')) return;
      if (hot >= 0) {
        e.preventDefault();
        if (rows[hot].classList.contains('ocw-zoom')) rows[hot].querySelector('.ocw-zreset')?.click();
        else rows[hot].click();
      }
    }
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

  // Appearance: one persistent choice per profile, reflected in every open window.
  const appearanceKey = 'ocw-appearance';

  // Both layouts share the same tab tree, features and efficient update path.
  // Only D can dock it; A exposes it as a temporary, non-reserving overlay.
  const usesRail = () => appearance.layout === 'd' || appearance.layout === 'a';
  const topLayout = () => appearance.layout === 'a';
  let appearance = { layout: 'a', scheme: 'dark' };
  let appearanceChanged = false, appearanceDisposed = false;
  const layoutRoot = document.documentElement;
  const rail = h('aside', 'ocw-rail');
  rail.setAttribute('aria-label', 'Sidebar');
  const railAction = (cls, label, run) => {
    const b = h('button', cls);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', run);
    return b;
  };
  const LOGO = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><defs><linearGradient id="ocw-set-lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a3166"/><stop offset="1" stop-color="#0e1124"/></linearGradient></defs><rect width="28" height="28" rx="8" fill="url(#ocw-set-lg)"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" transform="translate(14 14)"><path d="M0-7.5v15M-6.5-3.75l13 7.5M-6.5 3.75l13-7.5"/></g></svg>';
  const railHead = h('div', 'ocw-rail-head');
  const railFoot = h('div', 'ocw-rail-foot');
  const railEdge = h('div', 'ocw-rail-edge');
  const railMenu = railAction('ocw-rail-menu', 'Frost menu', () => showRailMenu(railMenu));
  const apps = h('div', 'ocw-rail-apps');
  const addTab = railAction('ocw-rail-new', 'New tab', () => newTab());
  addTab.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>New tab';
  railMenu.innerHTML = LOGO.replaceAll('ocw-set-lg', 'ocw-rail-lg').replace('width="28" height="28"', 'width="24" height="24"');
  const railRows = h('div', 'ocw-rail-rows');
  const railLibrary = railAction('ocw-rail-library', 'Library', () => railPopup(railLibrary, 'rail-library', libraryMenu));
  const createBtn = railAction('ocw-rail-create', 'Create new', () => railPopup(createBtn, 'rail-create', createMenu));
  createBtn.append(addTab.firstElementChild.cloneNode(true));
  for (const b of [railMenu, railLibrary, createBtn]) {
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); b.click(); } };
  }
  const tabsTitle = h('span', 'ocw-tabs-title');
  tabsTitle.textContent = 'Tabs';
  const hideTabs = railAction('ocw-hide-tabs', 'Close tabs panel', () => {
    closePop();
    dismissRail();
    railToggle.focus({ preventScroll: true });
  });
  hideTabs.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M4 12l8-8"/></svg>';
  function panelEntry() { return topLayout() ? hideTabs : railMenu; }
  railFoot.append(railLibrary, createBtn);
  rail.append(railHead, apps, addTab, railRows, railFoot);
  // D owns only the URL summary. Trust, certificate and permission decisions
  // remain in Vivaldi's native site information sheet.
  const copyAddress = barButton('ocw-address-copy', 'Copy link', '');
  copyAddress.removeAttribute('aria-haspopup');
  const copyStatus = h('span', 'ocw-address-status');
  copyStatus.setAttribute('role', 'status');
  copyStatus.setAttribute('aria-live', 'polite');
  let copyTimer;
  async function copyPageAddress(button, url) {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      if (!button.isConnected || appearanceDisposed) return;
      if (button === copyAddress) {
        button.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg>';
        copyStatus.textContent = 'Address copied';
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { button.innerHTML = AI.copy; copyStatus.textContent = ''; }, 1500);
      } else button.textContent = 'Copied';
    } catch { window.__ocwSites?.toast({title: 'Could not copy address', ttl: 2400}); }
  }
  disposers.push(() => clearTimeout(copyTimer));
  copyAddress.onclick = async () => {
    const tab = await activeTab();
    if (!appearanceDisposed && copyAddress.isConnected) copyPageAddress(copyAddress, tab?.url);
  };
  function openSiteDetails(anchor, tab) {
    if (popOwner === 'site') return closePop();
    const url = tab.url;
    if (!/^https?:/.test(url) || tab.pendingUrl) return clickNative('.UrlBar-AddressField .SiteInfoButton > button');
    openPop('site', anchor, Math.min(innerWidth - 16, 352), () => {
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Site information');
      const sheet = h('section', 'ocw-site-sheet');
      const close = railAction('', 'Close site information', () => { closePop(); anchor.focus(); });
      close.innerHTML = AI.x;
      const header = h('header');
      header.append(Object.assign(h('strong'), { textContent: new URL(url).host }), close);
      const link = h('div', 'ocw-site-link');
      const field = Object.assign(h('input', 'ocw-site-url'), { value: url, readOnly: true });
      field.setAttribute('aria-label', 'Full address');
      field.onfocus = () => field.select();
      const copy = railAction('', 'Copy link', () => copyPageAddress(copy, url));
      copy.textContent = 'Copy link';
      copy.setAttribute('aria-live', 'polite');
      link.append(field, copy);
      const native = railAction('', 'Site information and permissions', () => {
        closePop();
        clickNative('.UrlBar-AddressField .SiteInfoButton > button', () => openUrl('vivaldi://settings/privacy'));
      });
      native.textContent = 'Site information and permissions';
      const blocker = railAction('', 'Ads and trackers', () => {
        if (sh.tabId !== tab.id || sh.url !== url) { closePop(); openUrl('vivaldi://settings/privacy'); return; }
        openPop('shield', anchor, 290, () => {}); drawShield();
      });
      blocker.textContent = 'Ads and trackers' + (sh.tabId === tab.id && sh.url === url ? ' · ' + sh.total + ' blocked' : '');
      sheet.append(header, link, blocker, native);
      pop.append(sheet);
    });
  }
  const railToggle = barButton('ocw-rail-toggle', 'Toggle sidebar', '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2"/><path d="M6 3v10"/></svg>');
  const bookmarks = barButton('ocw-bookmarks', 'Bookmarks', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m8 1.5 2 4.2 4.5.6-3.3 3.2.8 4.5-4-2.1L4 14l.8-4.5-3.3-3.2 4.5-.6z"/></svg>');
  // Reuse the rail's sanitized labels and locally resolved site icons. Keep
  // buttons keyed by tab so metadata updates don't interrupt focus or drags.
  const topTabs = h('div', 'ocw-a-tabs');
  topTabs.setAttribute('role', 'group');
  topTabs.setAttribute('aria-label', 'Open tabs');
  const tabCount = h('span', 'ocw-a-count');
  let tabOverflow = 0; // tabs not shown as favicons in the top bar
  tabCount.setAttribute('aria-hidden', 'true');
  const chevron = h('span', 'ocw-a-chevron', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>');
  // Hidden tabs' own favicons, overlapped (up to 3), keyed by tab id.
  const tabStack = h('span', 'ocw-a-stack');
  tabStack.setAttribute('aria-hidden', 'true');
  railToggle.append(tabStack, tabCount, chevron);
  const plusTab = barButton('ocw-a-plus', 'New tab', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>');
  plusTab.removeAttribute('aria-haspopup');
  plusTab.onclick = () => newTab();
  const activeSlot = h('div', 'ocw-a-slot ocw-a-current');
  const activeChip = h('button', 'ocw-a-tab');
  activeChip.type = 'button';
  activeChip.setAttribute('aria-current', 'page');
  activeChip.append(h('span', 'ocw-rail-icon'));
  // Split active: the split's tabs as one overlapped stack here, the focused tile in front (CSS hides the single icon).
  const activeSplit = h('span', 'ocw-a-split');
  activeSplit.setAttribute('role', 'img');
  activeChip.append(activeSplit);
  let activeSplitIds = []; // members of the active tab's split, in tile order; empty when it is not in a split
  activeChip.onclick = () => edInput()?.focus();
  activeSlot.append(activeChip);
  topTabs.addEventListener('pointerdown', startTabDrag);
  // The current tab sits beside the address, outside topTabs. It can be dragged too.
  activeSlot.addEventListener('pointerdown', startTabDrag);
  function middleClose(e) {
    if (e.button !== 1) return;
    const target = e.target.closest('.ocw-a-tab,.ocw-rail-tab');
    if (!target) return;
    e.preventDefault(); // Prevent autoscroll on press. Close only on release.
    e.stopPropagation();
    if (e.type !== 'auxclick') return;
    const tab = tabsById.get(Number(target.parentElement.dataset.id));
    if (tab && !tab.pinned) chrome.tabs.remove(tab.id);
  }
  for (const container of [topTabs, activeSlot, railRows]) {
    container.addEventListener('mousedown', middleClose);
    container.addEventListener('auxclick', middleClose);
  }
  function previewText(tab, url) {
    const domain = /^https?:/i.test(url) ? host({ url }) : '';
    const raw = (tab.title || '').trim();
    const fullName = !raw || raw === url || /(?:[a-z][\w+.-]*:\/\/|^(?:data|blob|file|javascript):|[^\s:]+:[^\s@]+@)/i.test(raw)
      ? domain || (START_RE.test(url) ? 'Start Page' : '') || extPageName(tab.pendingUrl || tab.url) || 'Browser tab' : raw;
    return { fullName, domain };
  }
  function internalGlyph(url) {
    const page = /^(?:chrome|vivaldi):\/\/(?:vivaldi-webui\/)?(history|downloads)(?:[/?#]|$)/i.exec(url)?.[1];
    return page === 'history' ? QI.clock : page === 'downloads' ? AI.down : '';
  }
  function previewState(tab) {
    const state = tab.discarded ? 'asleep' : tab.mutedInfo?.muted ? 'muted' : 'playing';
    const badge = h('span', 'ocw-preview-state', state === 'asleep'
      ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.8 9.3A6 6 0 0 1 6.7 2.2a6 6 0 1 0 7.1 7.1Z"/></svg>'
      : state === 'muted' ? AI.mute : AI.spk);
    badge.dataset.state = state;
    badge.title = state === 'asleep' ? 'Asleep' : state === 'muted' ? 'Muted' : 'Playing audio';
    badge.setAttribute('role','img');
    badge.setAttribute('aria-label', badge.title);
    return badge;
  }
  function syncTabIcon(icon, tab, url, label) {
    const glyph = internalGlyph(url) || (isNativeSettings(url) ? 'settings' : START_RE.test(url) ? 'home' : '');
    const src = glyph || favOf(tab) || '';
    if (icon.dataset.src !== src) {
      icon.dataset.src = src;
      icon.classList.toggle('ocw-internal-icon', glyph.startsWith('<'));
      if (glyph) icon.innerHTML = glyph === 'home' ? HOME_SVG : glyph === 'settings' ? SETTINGS_SVG : glyph;
      else icon.textContent = label.slice(0, 1).toUpperCase();
      if (!glyph && src) {
        const img = h('img');
        img.alt = '';
        if (topLayout()) img.loading = 'lazy';
        img.onerror = favRetry(img, tab, () => img.replaceWith(label.slice(0, 1)));
        img.src = src;
        icon.replaceChildren(img);
      }
    }
  }
  function topTabVisible(t) {
    if (!shownIds.has(t.id)) return false;
    const groups = groupsHere();
    if (!groups.length || window.__ocwWs?.other(t)) return true;
    const key = memberKey(t);
    return !groups.some(g => g.closed && (g.ids.has(key) || g.ids.has(t.id)));
  }
  function syncTopTab(b) {
    const tab = tabsById.get(Number(b.dataset.id));
    if (!tab) return;
    const url = tab.pendingUrl || tab.url || '';
    const name = isNativeSettings(url) ? 'Settings' : START_RE.test(url) ? 'Start Page' :
      (tab.discarded ? 'Asleep · ' : '') + previewText(tab, url).fullName;
    if (b.title !== name) {
      b.title = name;
      b.setAttribute('aria-label', b === activeChip ? 'Edit address: ' + name : name);
    }
    syncTabIcon(b.firstChild, tab, url, name);
    syncRailAudio(b.parentElement, tab, name, true);
  }
  // Presentation only. Never write Vivaldi group metadata or combine workspaces.
  const sounding = t => t.audible || t.mutedInfo?.muted;
  // How many favicon slots fit beside the count pill. The bar geometry mirrors the layout A CSS
  // (--right / --step per width) so a narrower window still shows favicons when the right wing has room.
  // Never fewer than the old width thresholds; at most 2 slots.
  const tabCapacity = () => {
    const w = innerWidth, legacy = w >= 1072 ? 2 : w >= 1016 ? 1 : 0;
    if (!topLayout()) return legacy;
    const step = w <= 720 ? 24 : 28;
    const right = w <= 490 ? 174 : w <= 579 ? 226 : w <= 720 ? 280 : Math.max(300, w / 2 - 153);
    const shown = el => !!el && !el.hidden;
    const buttons = (w > 579 ? Number(shown(window.__ocwAiBtn)) + Number(shown(window.__ocwArchBtn)) : 0) + (w > 490 ? Number(shown(window.__ocwSndBtn)) : 0);
    const free = right - step - 2 - 130 - buttons * (step + 2) - 8 - 36;
    return Math.max(legacy, Math.min(2, Math.floor(free / 27)));
  };
  function hostKey(t) {
    if (t.hidden || t.windowId !== windowId || window.__ocwWs?.other(t)) return '';
    const host = webUrl(t.pendingUrl || t.url)?.hostname;
    return host ? JSON.stringify([t.incognito, window.__ocwWs?.wsOf(t), host]) : '';
  }
  function syncHostRows(stack, tabs) {
    const list = pop.querySelector('.ocw-host-list');
    if (!list) return;
    const old = new Map([...list.children].map(row => [Number(row.dataset.id), row]));
    for (const [i, t] of tabs.entries()) {
      let row = old.get(t.id);
      const url = t.pendingUrl || t.url;
      const name = previewText(t, url).fullName;
      if (!row) {
        row = h('div', 'ocw-host-row');
        row.dataset.id = t.id;
        const activate = railAction('ocw-host-activate', name, () => {
          if (stack ? !stack.members.includes(t.id) : !shownIds.has(t.id)) return;
          closePop();
          chrome.tabs.update(t.id, { active: true });
        });
        if (!stack) {
          activate.classList.add('ocw-rail-tab');
          activate.dataset.id = t.id;
        }
        activate.append(h('span', 'ocw-rail-icon'), h('span'));
        bindTabSleep(activate, t.id);
        // Close from the list: the X, or a middle click anywhere on the row (like on a tab).
        const closeRow = () => {
          row.remove();
          chrome.tabs.remove(t.id, () => void chrome.runtime.lastError);
          if (list.children.length < 2) closePop();
        };
        const close = railAction('ocw-host-close', 'Close tab', e => { e.stopPropagation(); closeRow(); });
        close.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
        row.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
        row.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); closeRow(); } });
        row.append(activate, railAction('ocw-host-mute', 'Mute tab', toggleRailAudio), close);
      }
      old.delete(t.id);
      const [show, mute, close] = row.children;
      close.setAttribute('aria-label', 'Close tab: ' + name);
      show.querySelector('small')?.remove();
      show.title = show.lastChild.textContent = name;
      show.setAttribute('aria-label', t.discarded ? 'Asleep: ' + name : name);
      show.setAttribute('aria-current', t.active ? 'page' : 'false');
      // Asleep: dimmed favicon with a moon badge (CSS). Current: highlighted row via aria-current.
      show.toggleAttribute('data-asleep', !t.active && !!t.discarded);
      syncTabIcon(show.firstChild, t, url, name);
      const muted = !!t.mutedInfo?.muted;
      mute.hidden = !(t.audible || muted); // the sound control only exists for tabs that make sound
      mute.dataset.muted = String(muted);
      mute.title = muted ? 'Unmute tab' : 'Mute tab';
      mute.setAttribute('aria-label', mute.title + ': ' + name);
      mute.innerHTML = muted ? AI.mute : AI.spk;
      if (row !== list.children[i]) list.insertBefore(row, list.children[i] || null);
    }
    for (const row of old.values()) row.remove();
    if (stack && !dropPassive && !pop.contains(document.activeElement)) list.querySelector('button')?.focus();
  }
  function syncHostStack(stack) {
    const tabs = stack.members.map(id => tabsById.get(id)).filter(Boolean);
    if (tabs.length < 2) return;
    const state = tabs.some(t => t.audible && !t.mutedInfo?.muted) ? 'play' : tabs.some(sounding) ? 'muted' : 'idle';
    if (stack.dataset.state !== state) stack.dataset.state = state;
    const hostname = webUrl(tabs[0].pendingUrl || tabs[0].url)?.hostname;
    const label = hostname + ' · ' + tabs.length + ' tabs' + (state === 'idle' ? '' : state === 'play' ? ' · Playing' : ' · Muted');
    if (stack.hasAttribute('title')) stack.removeAttribute('title');
    if (stack.getAttribute('aria-label') !== label) stack.setAttribute('aria-label', label);
    for (const i of [0, 1]) syncTabIcon(stack.children[i], tabs[i], tabs[i].pendingUrl || tabs[i].url, hostname || 'Tab');
    const count = '×' + Math.min(99, tabs.length) + (tabs.length > 99 ? '+' : '');
    if (stack.lastChild.textContent !== count) stack.lastChild.textContent = count;
    if (popOwner === 'host-tabs' && popAnchor === stack) {
      pop.setAttribute('aria-label', label);
      syncHostRows(stack, tabs);
    }
  }
  function makeHostStack() {
    const stack = railAction('ocw-host-stack', 'Show tabs', () => show(false));
    function show(passive) {
      clearTimeout(dropTimer);
      if (!stack.isConnected || splitDrag || editDialog || appearanceDisposed || document.querySelector('dialog[open]')) return;
      if (passive && (popOwner || rootCls.contains('ocw-editing') || !stack.matches(':hover'))) return;
      if (popAnchor === stack) {
        if (!dropPassive) return closePop();
      } else {
        if (peeking()) dismissRail();
        dropPassive = passive;
        openPop('host-tabs', stack, Math.min(320, innerWidth - 16), () => {
          pop.setAttribute('role', 'dialog');
          pop.append(h('div', 'ocw-host-list'));
          syncHostStack(stack);
        }, passive);
      }
      dropPassive = passive;
      if (!passive) pop.querySelector('button')?.focus({ preventScroll: true });
    }
    stack.onmouseenter = e => {
      clearTimeout(dropTimer);
      if (!e.buttons && !splitDrag) dropTimer = setTimeout(() => show(true), 250);
    };
    stack.onmouseleave = leaveTabs;
    stack.setAttribute('aria-haspopup', 'dialog');
    stack.append(h('span', 'ocw-rail-icon'), h('span', 'ocw-rail-icon'), h('span', 'ocw-host-state', AI.mute), h('span'));
    return stack;
  }
  let capacity = 0;
  const resizeTabs = () => { if (topLayout() && capacity !== tabCapacity()) render(); };
  window.addEventListener('resize', resizeTabs);
  disposers.push(() => { window.removeEventListener('resize', resizeTabs); plusTab.remove(); });
  function tabName(tab) {
    const url = tab.pendingUrl || tab.url || '';
    return isNativeSettings(url) ? 'Settings' : START_RE.test(url) ? 'Start Page' : previewText(tab, url).fullName;
  }
  // Short names (the site, not the page title) keep the label readable.
  const splitLabel = tabs => 'Split view: ' + tabs.map(t => previewText(t, t.pendingUrl || t.url || '').domain.replace(/^www\./, '') || tabName(t)).join(', ');
  // One J2 disc per tab, keyed by tab id. focusId set: that tab goes last (in front), the others are dimmed.
  function syncSplitDiscs(box, tabs, focusId = null) {
    const old = new Map([...box.children].map(w => [w.dataset.id, w]));
    tabs.forEach((t, i) => {
      let w = old.get(String(t.id));
      if (!w) {
        w = h('span', 'ocw-a-ic');
        w.dataset.id = t.id;
        w.append(h('span', 'ocw-rail-icon'));
      }
      old.delete(String(t.id));
      syncTabIcon(w.firstChild, t, t.pendingUrl || t.url || '', tabName(t));
      const dim = String(focusId != null && t.id !== focusId);
      if (w.dataset.dim !== dim) w.dataset.dim = dim;
      if (w !== box.children[i]) box.insertBefore(w, box.children[i] || null);
    });
    for (const w of old.values()) w.remove();
  }
  function syncActiveSplit(focusId = Number(activeChip.dataset.id)) {
    const tabs = activeSplitIds.map(id => tabsById.get(id)).filter(Boolean);
    if (tabs.length < 2 || !tabs.some(t => t.id === focusId)) {
      delete activeChip.dataset.split;
      activeSplit.replaceChildren();
      activeSplit.removeAttribute('aria-label');
      return;
    }
    const label = splitLabel(tabs);
    syncSplitDiscs(activeSplit, [...tabs.filter(t => t.id !== focusId), tabs.find(t => t.id === focusId)], focusId);
    activeChip.dataset.split = '';
    activeChip.title = label;
    activeChip.setAttribute('aria-label', 'Edit address: ' + tabName(tabsById.get(focusId)) + '. ' + label);
    activeSplit.setAttribute('aria-label', label);
  }
  const SPLIT_LINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><path d="M8 12h8"/></svg>';
  // A split that is not the active tab: one pill item, the members' discs plus a chain badge.
  function makeSplitSlot() {
    const slot = h('div', 'ocw-a-slot');
    const b = h('button', 'ocw-a-tab ocw-a-splitbtn');
    b.type = 'button';
    b.append(h('span', 'ocw-a-split'), h('span', 'ocw-a-link', SPLIT_LINK));
    b.firstChild.setAttribute('aria-hidden', 'true');
    b.lastChild.setAttribute('aria-hidden', 'true');
    // Open the most recently focused member, else the first.
    b.onclick = () => {
      const tabs = (slot.splitIds || []).map(id => tabsById.get(id)).filter(Boolean);
      if (!tabs.length) return;
      const best = tabs.reduce((a, t) => (t.lastAccessed || 0) > (a.lastAccessed || 0) ? t : a, tabs[0]);
      chrome.tabs.update(best.id, { active: true });
    };
    slot.append(b);
    return slot;
  }
  function syncSplitSlot(slot) {
    const tabs = slot.splitIds.map(id => tabsById.get(id)).filter(Boolean);
    if (tabs.length < 2) return;
    const b = slot.firstElementChild, label = splitLabel(tabs);
    if (b.title !== label) { b.title = label; b.setAttribute('aria-label', label); }
    syncSplitDiscs(b.firstChild, tabs);
  }
  function syncTopTabs(pages) {
    const current = pages.find(t => t.active);
    // Live splits: a split whose tabs are all still here and in one workspace (same rule as the exit pill).
    const allTabs = [...tabsById.values()], liveSplit = new Map();
    const splitOf = t => {
      const g = tilingOf(t);
      if (!g) return '';
      if (!liveSplit.has(g.id)) liveSplit.set(g.id, !broken(groupOf(allTabs, g)));
      return liveSplit.get(g.id) ? g.id : '';
    };
    const currentSplit = current && splitOf(current);
    activeSplitIds = currentSplit ? groupOf(pages, tilingOf(current)).map(t => t.id) : [];
    if (activeSplitIds.length < 2) activeSplitIds = [];
    if (current) {
      if (activeSlot.dataset.id !== String(current.id)) activeSlot.dataset.id = activeChip.dataset.id = current.id;
      syncTopTab(activeChip);
      syncActiveSplit(current.id);
    } else {
      activeSlot.remove();
      railTitle = null;
    }
    capacity = tabCapacity();
    // The active split's tabs live in the stack beside the address; they are never repeated in the pill.
    const inActive = new Set(activeSplitIds);
    const visible = pages.filter(t => !t.active && !inActive.has(t.id) && topTabVisible(t));
    // Other splits become one item each, placed where their first visible member sits.
    const splitsById = new Map();
    for (const t of visible) {
      const id = splitOf(t);
      if (id) splitsById.set(id, [...(splitsById.get(id) || []), t]);
    }
    const order = new Map(visible.map((t, i) => [t.id, i]));
    const splitItems = [];
    const inSplit = new Set();
    for (const [id, tabs] of splitsById) {
      if (tabs.length < 2) continue;
      tabs.sort((a, b) => tilingOf(a).index - tilingOf(b).index);
      for (const t of tabs) inSplit.add(t.id);
      splitItems.push({ split: true, key: 'split:' + id, tabs, at: Math.min(...tabs.map(t => order.get(t.id))) });
    }
    const groups = new Map();
    const singles = [];
    for (const t of visible) {
      if (inSplit.has(t.id)) continue;
      const key = hostKey(t);
      if (!key) { singles.push(t); continue; }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    const live = new Set();
    const old = new Map([...topTabs.children].map(slot => [slot.dataset.id, slot]));
    // The current tab is shown on its own, so a stack groups and counts only the other tabs of that site.
    for (const [key, members] of groups) {
      if (members.length === 1) { singles.push(members[0]); continue; }
      if (!capacity || live.size) continue;
      const stack = old.get(key) || makeHostStack();
      if (stack.dataset.id !== key) stack.dataset.id = key;
      stack.members = members.map(t => t.id);
      syncHostStack(stack);
      if (topTabs.firstChild !== stack) topTabs.prepend(stack);
      live.add(stack);
    }
    // Preserve keyboard focus and promote a sounding singleton into the free slot.
    const focus = document.activeElement?.closest('.ocw-a-slot')?.dataset.id;
    // A split item takes the place of its first member among the singles.
    for (const item of splitItems) {
      const at = singles.findIndex(t => order.get(t.id) > item.at);
      singles.splice(at < 0 ? singles.length : at, 0, item);
    }
    const priority = t => (t.split ? t.key === focus : String(t.id) === focus) ? 2 : (t.split ? t.tabs.some(sounding) : sounding(t)) ? 1 : 0;
    const strip = singles.sort((a,b) => priority(b) - priority(a)).slice(0, capacity - live.size);
    for (const t of strip) {
      if (t.split) {
        const slot = old.get(t.key) || makeSplitSlot();
        if (slot.dataset.id !== t.key) slot.dataset.id = t.key;
        slot.splitIds = t.tabs.map(x => x.id);
        syncSplitSlot(slot);
        if (slot !== topTabs.children[live.size]) topTabs.insertBefore(slot, topTabs.children[live.size] || null);
        live.add(slot);
        continue;
      }
      let slot = old.get(String(t.id));
      let b = slot?.firstElementChild;
      if (!slot) {
        slot = h('div', 'ocw-a-slot');
        slot.dataset.id = t.id;
        b = h('button', 'ocw-a-tab');
        b.append(h('span', 'ocw-rail-icon'));
        b.type = 'button';
        b.dataset.id = t.id;
        b.onclick = () => chrome.tabs.update(Number(b.dataset.id), { active: true });
        bindTabSleep(b, t.id);
        slot.append(b);
      }
      syncTopTab(b);
      if (slot !== topTabs.children[live.size]) topTabs.insertBefore(slot, topTabs.children[live.size] || null);
      live.add(slot);
    }
    live.add(railToggle);
    if (popOwner === 'host-tabs' && !live.has(popAnchor)) closePop();
    for (const b of [...topTabs.children]) if (!live.has(b)) b.remove();
    if (topTabs.lastChild !== railToggle) topTabs.append(railToggle);
    topTabs.classList.toggle('ocw-only-tab', pages.length < 2);
    // The pill counts only tabs that have no favicon slot of their own ("×N" stacks count as shown).
    const shownHere = new Set(current ? [current.id, ...activeSplitIds] : []);
    for (const t of strip) for (const x of t.split ? t.tabs : [t]) shownHere.add(x.id);
    for (const s of live) for (const id of s.members || []) shownHere.add(id);
    // Hidden tabs, most recently used first; the first three lend their favicons to the pill.
    const hidden = pages.filter(t => !shownHere.has(t.id)).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    tabOverflow = hidden.length;
    const oldIcons = new Map([...tabStack.children].map(w => [w.dataset.id, w]));
    hidden.slice(0, 3).forEach((t, i) => {
      const url = t.pendingUrl || t.url || '';
      let w = oldIcons.get(String(t.id));
      if (!w) {
        w = h('span', 'ocw-a-ic');
        w.dataset.id = t.id;
        w.append(h('span', 'ocw-rail-icon'));
      }
      oldIcons.delete(String(t.id));
      syncTabIcon(w.firstChild, t, url, previewText(t, url).fullName || 'Tab');
      if (w !== tabStack.children[i]) tabStack.insertBefore(w, tabStack.children[i] || null);
    });
    for (const w of oldIcons.values()) w.remove();
    railToggle.classList.toggle('ocw-has-more', tabOverflow > 0);
    const extra = tabOverflow - 3;
    const count = extra > 0 ? '+' + (extra > 99 ? '99+' : extra) : '';
    if (tabCount.textContent !== count) tabCount.textContent = count;
    syncRailToggle();
    if (popOwner === 'open-tabs') syncOpenTabs();
  }
  const closeTabBtn = barButton('ocw-close-tab', 'Close tab', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5 5 6 6m0-6-6 6"/></svg>');
  for (const b of [railToggle, bookmarks, closeTabBtn]) b.removeAttribute('aria-haspopup');
  // The native editor owns bookmark changes and its folder picker.
  let bookmarkUrl = '', bookmarkEpoch = 0;
  // Weak keys never extend a tab's lifetime. No secondary URL list or private results.
  let starState = new WeakMap();
  const canTrackStars = ['onCreated', 'onRemoved', 'onChanged'].every(k => chrome.bookmarks?.[k]?.addListener);
  function syncStar(url, force = false, tab) {
    if (!force && url === bookmarkUrl) return;
    const epoch = ++bookmarkEpoch;
    bookmarkUrl = url;
    const mark = saved => {
      if (appearanceDisposed || epoch !== bookmarkEpoch || bookmarks.dataset.saved === String(saved)) return;
      const label = saved ? 'Edit bookmark' : 'Bookmark this page';
      bookmarks.title = label + ' (Ctrl+D)';
      bookmarks.setAttribute('aria-label', label);
      bookmarks.dataset.saved = String(saved);
    };
    if (tab && starState.has(tab)) return mark(starState.get(tab));
    mark(false);
    if (/^https?:/.test(url)) chrome.bookmarks?.search?.({ url }, list => {
      if (chrome.runtime.lastError || !list || appearanceDisposed || epoch !== bookmarkEpoch) return;
      const saved = list.some(node => node.url === url);
      if (canTrackStars && tab?.incognito === false && !tab.pendingUrl && tab.url === url && !saving)
        starState.set(tab, saved);
      mark(saved);
    });
  }
  // D edits only the exact record selected by the user. Never accept an empty
  // download query, use removeTree, or interpolate library data into HTML.
  const nativeCall = (api, method, ...args) => new Promise((resolve, reject) => {
    api[method](...args, result => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(result);
    });
  });
  let editDialog;
  const cancelEdit = () => { editDialog?.close(); dsRehome(); editDialog?.remove(); editDialog = null; };
  disposers.push(cancelEdit);
  function editSheet(title, message, action, save, field = null, anchor = null) {
    if (appearanceDisposed || !usesRail() || editDialog) return;
    const dialog = editDialog = h('dialog', 'ocw-edit-dialog',
      '<form><h2 id="ocw-edit-title"></h2><p id="ocw-edit-info"></p><div role="alert"></div>' +
      '<footer><button type="button">Cancel</button><button type="submit"></button></footer></form>');
    dialog.setAttribute('aria-labelledby', 'ocw-edit-title');
    dialog.setAttribute('aria-describedby', 'ocw-edit-info');
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('p').textContent = message;
    const cancel = dialog.querySelector('button'), submit = cancel.nextElementSibling;
    const error = dialog.querySelector('[role=alert]');
    if (field) { field.setAttribute('aria-label', title); error.before(field); }
    submit.textContent = action;
    const valid = () => editDialog === dialog && dialog.open && usesRail();
    dialog.onclose = () => {
      if (editDialog === dialog) cancelEdit();
      if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    };
    cancel.onclick = () => dialog.close();
    dialog.oncancel = e => { if (submit.disabled) e.preventDefault(); };
    dialog.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      if (!valid() || submit.disabled) return;
      submit.disabled = cancel.disabled = true;
      try {
        await save(field?.value.trim(), valid);
        if (valid()) dialog.close();
      } catch (err) {
        if (!valid()) return;
        error.textContent = err instanceof RangeError ? err.message : 'Could not save this change. Check the full manager.';
        submit.disabled = cancel.disabled = false;
        (field || cancel).focus();
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    (field || cancel).focus();
    field?.select?.();
  }
  function editBookmark(item, anchor, action) {
    const api = chrome.bookmarks, deleting = action === 'Delete', moving = action === 'Move to folder';
    const address = action === 'Edit address', name = bookmarkName(item);
    const field = deleting ? null : h(moving ? 'select' : 'input');
    if (moving) {
      field.append(new Option('Choose a folder', ''));
      nativeCall(api, 'getTree').then(tree => {
        if (!field.isConnected) return;
        const add = (nodes, prefix) => {
          for (const folder of nodes) {
            if (!folder.children || folder.id === item.id || folder.id === '4' || folder.trash || folder.unmodifiable) continue;
            const path = prefix + (folder.title || 'Folder');
            field.append(new Option(path, folder.id));
            add(folder.children, path + ' / ');
          }
        };
        add(tree[0].children, '');
      }).catch(() => { field.options[0].text = 'Folders unavailable'; });
    } else if (field) {
      field.autocomplete = 'off'; field.spellcheck = false;
      field.value = address ? item.url : item.title || '';
    }
    editSheet(deleting ? 'Delete bookmark?' : action, name, deleting ? 'Delete' : 'Save', async (value, valid) => {
      if (field && !value) throw new RangeError('Enter a value or select a folder.');
      if (address && !webUrl(value)) throw new RangeError('Enter an HTTP or HTTPS address without credentials.');
      const [current] = await nativeCall(api, 'get', item.id);
      if (!valid()) return;
      if (!current || current.id !== item.id || current.title !== item.title || current.url !== item.url ||
          current.parentId !== item.parentId || current.trash || current.unmodifiable)
        throw new RangeError('Bookmark changed. Reopen it to try again.');
      if (deleting && current.url) await nativeCall(api, 'remove', item.id);
      else if (moving) await nativeCall(api, 'move', item.id, { parentId: value });
      else if (!deleting) await nativeCall(api, 'update', item.id, address ? { url: webUrl(value).href } : { title: value });
      if (valid()) refreshShelf();
    }, field, anchor);
  }
  // URL bookmarks only: never Vivaldi's special folders, trash or unmodifiable roots.
  const removableBookmark = item => !!item && !!webUrl(item.url) && !!item.parentId && item.parentId !== '0' && !item.folderType && !item.unmodifiable && !item.trash;
  async function removeBookmark(item, after) {
    if (!removableBookmark(item) || !chrome.bookmarks?.remove) return;
    const api = chrome.bookmarks;
    try {
      const [cur] = await nativeCall(api, 'get', item.id);
      if (!cur || cur.id !== item.id || cur.url !== item.url || !removableBookmark(cur)) return;
      const keep = { parentId: cur.parentId, index: cur.index, title: cur.title, url: cur.url };
      await nativeCall(api, 'remove', cur.id);
      refreshShelf(); after?.();
      const sites = window.__ocwSites;
      if (sites?.toast) sites.toast({
        slot: 'bottom', title: 'Bookmark removed', sub: bookmarkName(cur), ttl: 5000, bar: true,
        buttons: [{ label: 'Undo', primary: true, run: async () => {
          // Vivaldi's remove() moves the bookmark to Trash: bring that same node back (no duplicate).
          // Only when it is gone for good, create it again.
          try { await nativeCall(api, 'move', cur.id, { parentId: keep.parentId, index: keep.index }); }
          catch { try { await nativeCall(api, 'create', keep); } catch { /* parent folder gone */ } }
          refreshShelf(); after?.();
        } }],
      });
    } catch { /* bookmark changed or API refused: leave the list as is */ }
  }
  // Folders the user may remove: decided from node data, never from names.
  const removableFolder = item => !!item && !item.url && !!item.parentId && item.parentId !== '0' && item.id !== '4' &&
    !item.folderType && !item.speeddial && !item.bookmarkbar && !item.unmodifiable && !item.trash &&
    !item.partner; // partner/preset folders (Vivaldi, Home, Shopping...) carry a non-empty partner GUID
  const countUrls = node => (node.url ? 1 : 0) + (node.children || []).reduce((a, c) => a + countUrls(c), 0);
  async function removeFolder(item, after, anchor) {
    const api = chrome.bookmarks;
    if (!removableFolder(item) || !api?.move) return;
    const name = bookmarkName(item);
    let tree;
    try { tree = (await nativeCall(api, 'getSubTree', item.id))?.[0]; } catch { return; }
    if (!tree || tree.id !== item.id || !removableFolder(tree)) return;
    const total = countUrls(tree);
    const run = async () => {
      const keep = { parentId: tree.parentId, index: tree.index };
      let trashId = '';
      try { trashId = (await nativeCall(api, 'getTree'))?.[0]?.children?.find(n => n.trash === true || n.id === '4')?.id || ''; } catch { /* no trash */ }
      let moved = false;
      if (trashId) { try { await nativeCall(api, 'move', tree.id, { parentId: trashId }); moved = true; } catch { /* fall back */ } }
      if (!moved) await nativeCall(api, 'removeTree', tree.id);
      refreshShelf(); after?.();
      const restoreTree = async (node, parentId, index) => {
        const made = await nativeCall(api, 'create', { parentId, index, title: node.title, ...(node.url ? { url: node.url } : {}) });
        for (const [i, c] of (node.children || []).entries()) await restoreTree(c, made.id, i);
      };
      window.__ocwSites?.toast?.({
        slot: 'bottom', title: 'Folder removed', sub: name, ttl: 5000, bar: true,
        buttons: [{ label: 'Undo', primary: true, run: async () => {
          try {
            if (moved) await nativeCall(api, 'move', tree.id, keep);
            else await restoreTree(tree, keep.parentId, keep.index);
          } catch { /* original parent gone */ }
          refreshShelf(); after?.();
        } }],
      });
    };
    if (!total && !(tree.children || []).length) { try { await run(); } catch { /* refused */ } return; }
    editSheet('Remove folder?', "Remove '" + name + "' and its " + total + ' bookmark' + (total === 1 ? '' : 's') + '?', 'Remove', async (_, valid) => {
      if (!valid()) return;
      await run();
    }, null, anchor);
  }
  function bookmarkMenu(button, item, anchor, after) {
    const open = e => {
      e.preventDefault(); e.stopPropagation();
      if (!anchor.isConnected || !usesRail()) return;
      openPop('bookmark', anchor, 236, () => {
        if (item.url) railItem('Open in new tab', '', () => openUrl(item.url), AI.plus);
        if (item.url) railItem('Copy link', '', () => { navigator.clipboard.writeText(item.url).catch(() => {}); }, AI.copy);
        const ops = item.url ? ['Rename', 'Edit address', 'Move to folder', 'Remove'] : ['Rename', 'Move to folder', ...(removableFolder(item) ? ['Remove folder'] : [])];
        for (const op of ops)
          railItem(op, '', () => (op === 'Remove' ? removeBookmark(item, after) : op === 'Remove folder' ? removeFolder(item, after, anchor) : editBookmark(item, anchor, op)));
        railItem('Manage bookmarks', '', () => openUrl('vivaldi://bookmarks'), QI.star);
      });
    };
    button.oncontextmenu = open;
    button.onkeydown = e => { if (e.key === 'ContextMenu' || e.shiftKey && e.key === 'F10') open(e); };
    button.setAttribute('aria-keyshortcuts', 'Shift+F10');
  }
  const shelf = h('nav', 'ocw-shelf');
  shelf.setAttribute('aria-label', 'Bookmarks bar');
  const presetKey = 'ocw-d-show-presets';
  let showPresets = false, presetsChanged = false;
  const shelfHiddenKey = 'ocw-hide-shelf';
  let shelfHidden = false, shelfChanged = false;
  const syncShelfChoice = () => document.querySelectorAll('.ocw-layout-page .ocw-setting-shelf').forEach(box => {
    box.checked = !shelfHidden;
  });
  chrome.storage.local.get(shelfHiddenKey, prefs => {
    if (shelfChanged || appearanceDisposed) return;
    shelfHidden = prefs?.[shelfHiddenKey] === true;
    syncShelfChoice();
    if (shelfHidden) refreshShelf();
  });
  const presetIds = new Set();
  chrome.storage.local.get(presetKey, data => {
    if (presetsChanged || appearanceDisposed) return;
    showPresets = data?.[presetKey] === true;
    if (showPresets) refreshShelf();
  });
  // Partner bookmarks have a native UUID marker. A personal descendant
  // keeps its whole folder path visible. Never infer ownership from a name.
  function indexPresets(node) {
    const children = (node.children || []).map(indexPresets);
    if (!stableUuid(node.partner) || node.partner !== node.uuid || !children.every(Boolean)) return false;
    presetIds.add(node.id);
    return true;
  }
  let shelfItems = [], shelfEpoch = 0, shelfTimer, shelfLimit = -1, shelfKey = '', shelfBtns = [], shelfFolderId = '';
  const cleanBookmark = i => !i.trash && !i.separator && (i.url ? !!webUrl(i.url) : !!i.id);
  const bookmarkName = i => i.title && !/https?:\/\//i.test(i.title) ? i.title : host(i) || 'Folder';
  // <shelf-pure> No closure state in this block; verify/shelf-folders.mjs evaluates it on fake trees.
  const SHELF_GAP = 4, SHELF_MORE_W = 40, SHELF_SEP_EXTRA = 5;
  // Bookmarks under a node that pass `keep`; folders without any count as empty.
  const countMarks = (n, keep) => n.url ? 1 : (n.children || []).reduce((sum, c) => sum + (keep(c) ? countMarks(c, keep) : 0), 0);
  // One level of the tree: clean nodes only, empty folders and preset-only folders dropped.
  const visibleItems = (nodes, keep) => nodes.filter(keep).map(n => ({
    id: n.id, title: n.title, url: n.url, parentId: n.parentId,
    ...(n.url ? {} : { count: n.count ?? countMarks(n, keep) }),
  })).filter(i => i.url || i.count > 0);
  // Folders first, loose bookmarks after, each keeping Vivaldi's own order.
  const shelfOrder = (nodes, keep) => {
    const all = visibleItems(nodes, keep);
    return [...all.filter(i => !i.url), ...all.filter(i => i.url)];
  };
  // widths: chip widths in shelf order. Returns how many chips fit before the "+N" chip.
  // Folders are a prefix, so they only overflow once even they do not fit.
  const layoutShelf = (widths, folderCount, avail) => {
    let used = 0, count = 0;
    for (let i = 0; i < widths.length; i++) {
      const need = used + widths[i] + (i ? SHELF_GAP : 0) + (folderCount && i === folderCount ? SHELF_SEP_EXTRA : 0);
      const rest = widths.length - (i + 1);
      if (need + (rest > 0 ? SHELF_GAP + SHELF_MORE_W : 0) > avail) break;
      used = need; count = i + 1;
    }
    count = Math.max(count, Math.min(1, widths.length));
    return { count, sep: folderCount > 0 && count > folderCount };
  };
  // </shelf-pure>
  let shelfRequest = 0, shelfNewTab = false;
  const FOLDER_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 4a1 1 0 0 1 1-1H6l1.6 1.7h5.9a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1Z" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  const shelfKeep = i => cleanBookmark(i) && (showPresets || !presetIds.has(i.id));
  // Plain click replaces the current tab; Ctrl/middle click opens a new one.
  const openShelfUrl = (url, newTab) => newTab || isNativeSettings(url) ? openUrl(url)
    : activeTab().then(t => t ? chrome.tabs.update(t.id, { url }) : openUrl(url));
  const shelfFavicon = (item, name) => {
    const img = h('img');
    img.alt = '';
    img.onerror = () => img.replaceWith(Object.assign(h('i'), { textContent: name.slice(0, 1).toUpperCase() }));
    img.src = favicon(item.url);
    return img;
  };
  function shelfMenu(anchor, source, parents = []) {
    if (!anchor.isConnected || !usesRail()) return;
    const request = ++shelfRequest;
    const fill = (nodes, meta) => {
      if (request !== shelfRequest || popOwner !== 'shelf' || anchor !== popAnchor) return;
      pop.replaceChildren();
      if (meta) {
        const head = h('div', 'ocw-pop-head');
        head.textContent = bookmarkName(meta) + ' \u00b7 ' + countMarks(meta, shelfKeep);
        pop.append(head);
      }
      if (parents.length) railItem('Back', '', () => shelfMenu(anchor, parents.at(-1), parents.slice(0, -1)), AI.undo);
      const items = visibleItems(nodes, shelfKeep);
      for (const item of items) {
        const name = bookmarkName(item);
        railItem(name, item.url ? '' : '\u203a', () => {
          const newTab = shelfNewTab; shelfNewTab = false;
          if (item.url) openShelfUrl(item.url, newTab);
          else shelfMenu(anchor, item.id, [...parents, source]);
        }, item.url ? '' : FOLDER_SVG);
        const row = pop.lastElementChild;
        if (item.url) row.prepend(shelfFavicon(item, name));
        else row.setAttribute('aria-haspopup', 'menu');
        row.addEventListener('click', e => { shelfNewTab = !!item.url && (e.ctrlKey || e.metaKey); }, true);
        row.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
        row.addEventListener('auxclick', e => {
          if (e.button !== 1 || !item.url) return;
          e.preventDefault(); closePop(); openUrl(item.url);
        });
        bookmarkMenu(row, item, anchor);
      }
      if (!items.length) railItem('Manage bookmarks', '', () => openUrl('vivaldi://bookmarks'), QI.star);
      pop.scrollTop = 0;
    };
    openPop('shelf', anchor, Math.min(310, innerWidth - 12), () => {
      if (Array.isArray(source)) fill(source);
      else chrome.bookmarks.getSubTree(source, r => fill(chrome.runtime.lastError ? [] : r?.[0]?.children || [], chrome.runtime.lastError ? null : r?.[0]));
    });
  }
  function shelfButton(item) {
    const name = bookmarkName(item);
    const b = railAction(item.url ? 'ocw-shelf-item' : 'ocw-shelf-item ocw-shelf-folder', name, e => {
      if (!item.url) { shelfMenu(b, item.id); return; }
      openShelfUrl(item.url, e.ctrlKey || e.metaKey);
    });
    if (item.url) {
      b.append(shelfFavicon(item, name));
      b.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
      b.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); openUrl(item.url); } });
    } else {
      b.innerHTML = FOLDER_SVG;
      b.setAttribute('aria-haspopup', 'menu');
    }
    b.append(Object.assign(h('span'), { textContent: name }));
    if (!item.url) b.insertAdjacentHTML('beforeend', '<svg class="ocw-shelf-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 3.75 5 6.25l2.5-2.5" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    bookmarkMenu(b, item, b);
    return b;
  }
  // Items are laid out by their real widths; whatever does not fit moves into the "»" dropdown.
  function drawShelf() {
    if (!shelf.isConnected || !shelfItems.length) return;
    const avail = shelf.clientWidth;
    if (avail <= 0) return;
    const key = shelfItems.map(i => i.id + '|' + i.title + '|' + i.url + '|' + i.count).join('\n');
    if (shelfKey !== key) { shelfKey = key; shelfBtns = shelfItems.slice(0, 40).map(shelfButton); shelfLimit = -1; }
    shelf.replaceChildren(...shelfBtns);
    const widths = shelfBtns.map(b => b.offsetWidth);
    const folderCount = shelfItems.filter(i => !i.url).length;
    const { count, sep } = layoutShelf(widths, folderCount, avail);
    if (count !== shelfLimit) {
      shelfLimit = count;
      if (popOwner === 'shelf' || popOwner === 'bookmark') closePop();
    }
    const shown = shelfBtns.slice(0, count);
    if (sep) {
      const bar = h('div', 'ocw-shelf-sep');
      bar.setAttribute('role', 'separator');
      bar.setAttribute('aria-orientation', 'vertical');
      shown.splice(folderCount, 0, bar);
    }
    shelf.replaceChildren(...shown);
    if (shelfItems.length > count) {
      const more = railAction('ocw-shelf-more', 'More bookmarks', () => shelfMenu(more, shelfItems.slice(count)));
      more.textContent = '+' + (shelfItems.length - count);
      more.setAttribute('aria-haspopup', 'menu');
      shelf.append(more);
    }
  }
  const shelfObserver = new ResizeObserver(drawShelf);
  function refreshShelf() {
    clearTimeout(shelfTimer);
    const epoch = ++shelfEpoch;
    if (shelfHidden || !usesRail() || !chrome.bookmarks?.getTree) {
      shelfObserver.disconnect(); shelf.remove(); shelf.replaceChildren(); shelfItems = []; rootCls.remove('ocw-has-shelf');
      return;
    }
    shelfTimer = setTimeout(() => {
      const apply = folder => {
      presetIds.clear();
      for (const node of folder?.children || []) indexPresets(node);
      shelfItems = shelfOrder(folder?.children || [], shelfKeep);
      rootCls.toggle('ocw-has-shelf', !!shelfItems.length);
      shelfObserver.disconnect();
      if (!shelfItems.length) {
        shelf.replaceChildren();
        shelf.remove();
        if (popOwner === 'shelf') closePop();
        return;
      }
      if (!shelf.isConnected) document.body.append(shelf);
      shelfObserver.observe(shelf, { box: 'border-box' });
      const field = document.querySelector('#browser .mainbar .UrlBar-AddressField');
      if (field) shelfObserver.observe(field);
      shelfLimit = -1; shelfKey = '';
      drawShelf();
      };
      // Full tree only to find the bar folder; afterwards read just that subtree.
      const full = () => chrome.bookmarks.getTree(tree => {
        if (chrome.runtime.lastError || epoch !== shelfEpoch || appearanceDisposed || !tree?.[0]) return;
        const roots = tree[0].children || [];
        const selected = nodes => {
          for (const item of nodes) {
            if (!item.children || item.trash || item.id === '4') continue;
            const found = item.bookmarkbar === true ? item : selected(item.children);
            if (found) return found;
          }
        };
        const folder = selected(roots) || roots.find(i => i.folderType === 'bookmarks-bar' || i.id === '1');
        shelfFolderId = folder?.id || '';
        apply(folder);
      });
      if (shelfFolderId) chrome.bookmarks.getSubTree(shelfFolderId, r => {
        if (epoch !== shelfEpoch || appearanceDisposed) return;
        const f = r?.[0];
        if (chrome.runtime.lastError || !f || f.trash || !(f.bookmarkbar === true || f.folderType === 'bookmarks-bar' || f.id === '1')) { shelfFolderId = ''; full(); }
        else apply(f);
      });
      else full();
    }, 100);
  }
  disposers.push(() => {
    clearTimeout(shelfTimer); shelfObserver.disconnect(); shelf.remove(); rootCls.remove('ocw-has-shelf');
  });
  const invalidateStars = () => { starState = new WeakMap(); };
  powerListeners.push(hidden => { if (hidden) invalidateStars(); });
  const bookmarkChanged = () => { invalidateStars(); syncStar(bookmarkUrl, true); refreshShelf(); };
  for (const event of [chrome.bookmarks?.onCreated, chrome.bookmarks?.onRemoved, chrome.bookmarks?.onChanged, chrome.bookmarks?.onMoved, chrome.bookmarks?.onChildrenReordered, chrome.bookmarks?.onImportEnded]) {
    if (!event) continue;
    event.addListener(bookmarkChanged);
    disposers.push(() => event.removeListener(bookmarkChanged));
  }
  bookmarks.setAttribute('aria-haspopup', 'dialog');
  // The native star is hidden (0x0), so Vivaldi anchors its bookmark editor to the top-left corner.
  // Watch for that popup after the click and pin it under the Frost star, inside the viewport.
  let bookmarkPopupStop = null;
  function anchorBookmarkPopup() {
    bookmarkPopupStop?.();
    const root = document.getElementById('browser');
    if (!root) return;
    let node = null, styleWatch = null, timer = 0;
    const place = () => {
      if (!node?.isConnected || !bookmarks.isConnected) return;
      const a = bookmarks.getBoundingClientRect(), w = node.offsetWidth, hgt = node.offsetHeight;
      if (!a.width || !w) return;
      const left = Math.round(Math.max(3, Math.min(a.right - w, innerWidth - w - 3)));
      const top = Math.round(Math.max(3, Math.min(a.bottom + 6, innerHeight - hgt - 3)));
      const want = { left: left + 'px', top: top + 'px', right: 'unset', bottom: 'unset' };
      for (const [k, v] of Object.entries(want)) {
        if (node.style.getPropertyValue(k) !== v || node.style.getPropertyPriority(k) !== 'important') node.style.setProperty(k, v, 'important');
      }
    };
    const find = () => {
      const popup = root.querySelector(':scope > .button-popup:has(.BookmarkPopup)');
      if (!popup || popup === node) return;
      node = popup;
      styleWatch?.disconnect();
      styleWatch = new MutationObserver(place);
      styleWatch.observe(node, { attributes: true, attributeFilter: ['style'] });
      place();
    };
    const watch = new MutationObserver(() => { find(); if (node && !node.isConnected) stop(); });
    function stop() {
      watch.disconnect(); styleWatch?.disconnect(); clearTimeout(timer);
      if (bookmarkPopupStop === stop) bookmarkPopupStop = null;
    }
    bookmarkPopupStop = stop;
    watch.observe(root, { childList: true });
    find();
    timer = setTimeout(() => { if (!node) stop(); }, 4000);
  }
  disposers.push(() => bookmarkPopupStop?.());
  // The native star only opens its editor when the page is already bookmarked (it carries
  // .button-on); on an unsaved page the click just creates the bookmark, so ask once more after
  // the native button reports it saved.
  const NATIVE_STAR = '.UrlBar-AddressField :is(button.BookmarkButton, .BookmarkButton button)';
  let starReopen = 0;
  bookmarks.addEventListener('click', () => {
    closePop();
    anchorBookmarkPopup();
    const token = ++starReopen;
    const wasSaved = !!document.querySelector(NATIVE_STAR)?.classList.contains('button-on');
    clickNative(NATIVE_STAR, () => {
      window.__ocwSites?.toast({ title: 'Press Ctrl+D to add or edit this bookmark', ttl: 4000 });
    });
    if (wasSaved || !document.querySelector(NATIVE_STAR)) return;
    const until = performance.now() + 2500;
    const wait = () => {
      if (token !== starReopen || appearanceDisposed) return;
      const native = document.querySelector(NATIVE_STAR);
      if (native?.classList.contains('button-on')) {
        // The button flips before its React state settles; a click in that gap is dropped.
        setTimeout(() => {
          if (token !== starReopen || appearanceDisposed || document.querySelector('.BookmarkPopup')) return;
          anchorBookmarkPopup();
          clickNative(NATIVE_STAR);
        }, 200);
        return;
      }
      if (performance.now() < until) setTimeout(wait, 40);
    };
    setTimeout(wait, 40);
  });
  disposers.push(() => { starReopen++; });

  const library = barButton('ocw-library', 'Library', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3v10M5 3v10M8 3v10M11 3l3 10"/></svg>');
  railLibrary.innerHTML = library.innerHTML;
  library.setAttribute('aria-haspopup', 'dialog');
  library.setAttribute('aria-expanded', 'false');
  let libraryTimer = null, libraryObserver = null, syncLibraryDownloads = null;
  function stopLibraryPlacement() {
    syncLibraryDownloads = null;
    if (manager.open) {
      manager.close();
      dsRehome();
      document.body.append(pop);
      manager.remove();
    }
    libraryObserver?.disconnect();
    libraryObserver = null;
    window.removeEventListener('resize', placePop);
  }
  disposers.push(stopLibraryPlacement);
  const restoreLibrary = () => { const owner = popAnchor || library; closePop(); owner.focus({ preventScroll: true }); };
  library.addEventListener('click', () => {
    if (popOwner === 'library') return restoreLibrary();
    openPop('library', library, Math.min(360, innerWidth - 16), drawLibrary);
    pop.querySelector('input').focus();
  });
  disposers.push(() => {
    clearTimeout(libraryTimer);
    library.remove();
  });
  // A browser-owned modal, never injected into, or navigated by, a web guest.
  const manager = h('dialog','ocw-manager');
  manager.oncancel = e => { e.preventDefault(); restoreLibrary(); };
  function showManager(section, anchor = menuAnchor()) {
    if (appearanceDisposed || editDialog) return;
    if (!libraryAllowed && section) return openUrl(section === 1 ? 'vivaldi://history' : 'vivaldi://downloads');
    openPop('library', anchor, 320, () => {
      manager.setAttribute('aria-label','Frost library');
      document.body.append(manager);
      manager.append(pop);
      manager.showModal();
      drawLibrary(section, true);
    });
    pop.querySelector('input')?.focus();
  }
  function drawLibrary(initial = 0, fullView = false) {
    library.setAttribute('aria-expanded', 'true');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Library');
    const body = h('div', 'ocw-library-body',
      '<header>Library<button type="button" aria-label="Close library">×</button></header>' +
      '<div class="ocw-lib-tabs" role="tablist" aria-label="Library"></div>' +
      '<div role="tabpanel" id="ocw-lib-panel"><input type="search" autocomplete="off" spellcheck="false">' +
      '<div class="ocw-lib-list"></div><footer></footer></div>');
    pop.append(body);
    body.querySelector('header button').onclick = restoreLibrary;
    const tabs = body.querySelector('.ocw-lib-tabs'), panel = body.querySelector('[role="tabpanel"]');
    const input = body.querySelector('input'), list = body.querySelector('.ocw-lib-list'), foot = body.querySelector('footer');
    // Footer popovers grow upward. Async results, folder changes and searches
    // change the height after openPop's initial measurement.
    if (!fullView && usesRail() && popAnchor === railLibrary) {
      list.style.maxHeight = 'max(32px, calc(100vh - 260px))';
      libraryObserver = new ResizeObserver(placePop);
      libraryObserver.observe(pop, { box: 'border-box' });
      window.addEventListener('resize', placePop);
    }
    const sections = ['Bookmarks', 'History', 'Downloads'];
    const dLibrary = usesRail();
    const filters = h('div','ocw-lib-filters');
    const criterion = h('select'), site = h('select');
    const tools = h('div','ocw-lib-tools');
    if (fullView) {
      body.classList.add('ocw-full');
      const brand = h('div','ocw-lib-brand', frostMark() + '<b>Frost</b>');
      const heading = body.querySelector('header');
      heading.firstChild.replaceWith(h('h1'));
      panel.before(brand);
      heading.querySelector('button').title = 'Close library';
      heading.querySelector('button').before(tools);
      filters.append(input, site, criterion);
      panel.prepend(filters);
      site.setAttribute('aria-label','Filter by site');
      criterion.onchange = site.onchange = () => refresh();
    }
    const warning = item => !!item.danger && !['safe','accepted','allowlistedByPolicy','deepScannedSafe'].includes(item.danger)
      || /BLOCKED|VIRUS|SECURITY_CHECK|FORBIDDEN/.test(item.error || '');
    const foldedDays = new Set();
    let recordTarget = list;
    function dayGroup(value) {
      const key = section + ':' + new Date(value).toDateString();
      const heading = h('h3', 'ocw-lib-day');
      const toggle = h('button', '', '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5"/></svg>');
      const rows = h('div', 'ocw-lib-day-rows'), total = h('span');
      rows.id = 'ocw-day-' + section + '-' + list.childElementCount;
      toggle.type = 'button';
      toggle.dataset.day = key;
      toggle.setAttribute('aria-controls', rows.id);
      toggle.append(dayLabel(value), total);
      const sync = () => {
        rows.hidden = foldedDays.has(key);
        toggle.setAttribute('aria-expanded', String(!rows.hidden));
      };
      toggle.onclick = () => {
        if (rows.hidden) foldedDays.delete(key); else foldedDays.add(key);
        sync();
      };
      sync();
      heading.append(toggle);
      list.append(heading, rows);
      recordTarget = rows;
      return total;
    }
    const dayLabel = value => {
      const date = new Date(value);
      if (isNaN(date)) return 'Earlier';
      const today = new Date(), yesterday = new Date();
      yesterday.setDate(today.getDate() - 1);
      if (date.toDateString() === today.toDateString()) return 'Today';
      if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
      return date.toLocaleDateString(undefined, { dateStyle: 'medium' });
    };
    function details(button, text) {
      if (!text) return;
      button.classList.add('ocw-lib-detail');
      button.setAttribute('aria-label', button.title + ', ' + text);
      button.querySelector('.ocw-pop-l').append(Object.assign(h('small'), { textContent: text }));
    }
    let iconQueue = [], iconBusy = 0, finished = [];
    function loadIcons() {
      while (iconBusy < 3 && iconQueue.length && body.isConnected) {
        const { id, glyph } = iconQueue.shift();
        ++iconBusy;
        nativeCall(chrome.downloads, 'getFileIcon', id, { size: 32 }).then(src => {
          if (!glyph.isConnected || !/^data:image\/png;base64,/i.test(src)) return;
          const img = new Image();
          img.alt = '';
          img.onload = () => { if (glyph.isConnected) glyph.replaceChildren(img); };
          img.src = src;
        }).catch(() => {}).finally(() => { --iconBusy; loadIcons(); });
      }
    }
    function removable(item) {
      return !warning(item) && Number.isSafeInteger(item.id) && item.id > 0 &&
        (item.state === 'complete' || item.state === 'interrupted');
    }
    function removeDownloads(records, bulk) {
      if (!records.length || !records.every(removable)) return;
      const targets = records.map(({ id, state }) => ({ id, state }));
      const message = bulk ? 'Remove ' + records.length + ' finished entries from this list? Files stay on disk.'
        : 'Only the list entry will be removed. Your file stays on disk.\n' + basename(records[0]);
      editSheet(bulk ? 'Clear listed downloads?' : 'Remove from downloads?', message, 'Remove', async (_, valid) => {
        let failed = 0;
        for (const { id, state } of targets) {
          if (!valid() || !body.isConnected) return;
          try {
            const erased = await nativeCall(chrome.downloads, 'erase', { id, state });
            if (!erased?.includes(id)) ++failed;
          } catch { ++failed; }
        }
        if (body.isConnected) refresh(0, true);
        if (failed) throw new RangeError('Some entries could not be removed. Check Downloads.');
      }, null, input);
    }
    function appendRecord(button, item, history) {
      if (!history && !removable(item)) return recordTarget.append(button);
      const line = h('div', 'ocw-lib-record');
      const action = history ? 'Remove from history' : 'Remove from downloads';
      const remove = railAction('ocw-lib-remove', action, () => {
        if (!history) return removeDownloads([item], false);
        const url = webUrl(item.url) && item.url;
        if (!url) return;
        const time = item.lastVisitTime;
        const when = Number.isFinite(time) ? new Date(time).toLocaleString() : 'Unknown visit time';
        editSheet('Remove visit?', 'Only this visit will be removed. Other visits stay in your history.\n' + when + '\n' + url,
          'Remove visit', async (_, valid) => {
            // Vivaldi's own History manager uses the URL and exact visit time.
            // Never fall back to deleteUrl (all visits) or a global time range.
            const api = window.vivaldi?.historyPrivate;
            if (!libraryAllowed || !Number.isFinite(time) || time <= 0 || !api?.deleteVisits || !chrome.history?.getVisits)
              throw new RangeError('Use native History to manage this visit.');
            const visits = await nativeCall(chrome.history, 'getVisits', { url });
            if (!valid() || !body.isConnected || visits?.filter(v => v.visitTime === time).length !== 1)
              throw new RangeError('Visit changed. Refresh History and try again.');
            await nativeCall(api, 'deleteVisits', { url, time });
            if (body.isConnected) refresh(0, true);
          }, null, input);
      });
      remove.innerHTML = AI.x;
      remove.setAttribute('aria-label', action + ': ' + (history ? bookmarkName(item) : basename(item)));
      line.append(button, remove);
      recordTarget.append(line);
    }
    const fileMarks = {
      executable: 'M10 11l-2 3 2 3m4-6 2 3-2 3',
      image: 'M8 17l3-4 2 2 2-2 1 4z M15 10h.1',
      pdf: 'M9 18v-7h3a2 2 0 010 4H9',
      archive: 'M11 9h2v2h-2v2h2v2h-2v2h2',
      audio: 'M13 16v-6l3 1M13 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0', video: 'M10 10l6 4-6 4z',
      document: 'M9 11h6m-6 3h6m-6 3h4', file: 'M9 14h6',
    };
    const liveFiles = new Map();
    const bytes = n => n < 1000 ? n + ' B' : fmtBytes(n, n).join(' ');
    function downloadEntry(item, reveal) {
      const name = (item.filename || '').split(/[\\/]/).pop() || 'Download';
      const type = name.match(/\.([a-z0-9]{1,8})$/i)?.[1].toUpperCase() || 'File';
      const kind = /^(EXE|MSI|BAT|CMD|COM|SCR|APP|APK|DMG)$/.test(type) ? 'executable' :
        type === 'PDF' || item.mime === 'application/pdf' ? 'pdf' :
        /^(PNG|JPE?G|GIF|WEBP|SVG|AVIF|BMP|HEIC)$/.test(type) || item.mime?.startsWith('image/') ? 'image' :
        /^(ZIP|RAR|7Z|TAR|GZ|BZ2|XZ)$/.test(type) ? 'archive' :
        /^(MP3|WAV|M4A|OGG|FLAC|AAC)$/.test(type) || item.mime?.startsWith('audio/') ? 'audio' :
        /^(MP4|MOV|MKV|WEBM|AVI)$/.test(type) || item.mime?.startsWith('video/') ? 'video' :
        /^(TXT|MD|DOCX?|ODT|XLSX?|CSV|PPTX?|RTF)$/.test(type) ? 'document' : 'file';
      const blocked = warning(item);
      const action = blocked ? 'Review in Downloads' : reveal ? 'Show in folder' : 'Downloads';
      const button = row(name, '', () => {
        closePop();
        if (reveal) chrome.downloads.show(item.id);
        else openUrl('vivaldi://downloads');
      });
      button.dataset.download = item.id;
      if (blocked) button.classList.add('ocw-lib-warning');
      button.classList.add('ocw-lib-detail');
      const glyph = h('span', 'ocw-lib-file', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2h9l5 5v15H5z M14 2v5h5 ' + fileMarks[kind] + '"/></svg>');
      glyph.dataset.kind = kind;
      button.prepend(glyph);
      const end = button.lastElementChild;
      end.title = action;
      end.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' +
        (reveal ? 'M1.5 4V3h5l1.5 2h6.5v8h-13z' : 'M4 12l8-8m-7 0h7v7') + '"/></svg>';
      const label = button.querySelector('.ocw-pop-l'), meta = h('small');
      const domain = webUrl(item.finalUrl || item.url)?.hostname;
      const origin = Object.assign(h('span'), { textContent: domain || '' });
      const info = h('span');
      if (domain) meta.append(origin);
      meta.append(info);
      label.append(meta);
      const update = text => {
        info.textContent = text;
        button.title = [name, domain, item.state === 'in_progress' ? type : '', text, action].filter(Boolean).join(' \u00b7 ');
        button.setAttribute('aria-label', button.title);
      };
      if (blocked) {
        update('Safety warning · Review in Downloads');
        end.textContent = 'Details';
      } else if (item.state === 'in_progress') {
        const bar = h('progress');
        bar.setAttribute('aria-label', name);
        label.append(bar);
        const paint = current => {
          const got = Math.max(0, current.bytesReceived || 0), total = current.totalBytes;
          const known = total > 0;
          if (known) { bar.max = total; bar.value = Math.min(total, got); }
          else bar.removeAttribute('value');
          const amount = bytes(got) + (known ? ' / ' + bytes(total) : ' downloaded');
          update(amount + (current.paused ? ' \u00b7 Paused' : known ? ' \u00b7 ' + Math.floor(bar.position * 100) + '%' : ''));
        };
        liveFiles.set(item.id, paint);
        paint(item);
      } else {
        const size = Math.max(item.fileSize || 0, item.bytesReceived || 0, item.state === 'complete' ? item.totalBytes || 0 : 0, 0);
        const state = item.state !== 'complete' ? 'Interrupted' : item.exists === false ? 'Removed' : 'Complete';
        update([type, size ? bytes(size) : '', state].filter(Boolean).join(' \u00b7 '));
      }
      if (!blocked && item.exists !== false && Number.isSafeInteger(item.id) && item.id > 0 && chrome.downloads?.getFileIcon)
        iconQueue.push({ id: item.id, glyph });
      if (removable(item)) finished.push(item);
      if (fullView && !blocked && item.state === 'in_progress' && (!item.paused || item.canResume)) {
        const line = h('div', 'ocw-lib-record');
        const action = item.paused ? 'Resume' : 'Pause';
        const toggle = railAction('ocw-lib-pause', action + ': ' + name, async () => {
          toggle.disabled = true;
          try {
            const [fresh] = await nativeCall(chrome.downloads,'search',{ id:item.id });
            if (body.isConnected && fresh?.id === item.id && fresh.state === 'in_progress' && fresh.paused === item.paused &&
                !warning(fresh) && (!fresh.paused || fresh.canResume)) {
              await nativeCall(chrome.downloads, fresh.paused ? 'resume' : 'pause', item.id);
            }
          } catch { if (body.isConnected) return status('Use native Downloads to manage this file.'); }
          finally { toggle.disabled = false; }
          if (body.isConnected) refresh(0,true);
        });
        toggle.textContent = action;
        line.append(button, toggle);
        recordTarget.append(line);
      } else appendRecord(button, item, false);
    }
    let section = 0, request = 0;
    const path = [];
    function bookmarkGroups(q) {
      const crumbs = h('nav', 'ocw-lib-crumbs');
      crumbs.setAttribute('aria-label','Bookmark location');
      if (!q) {
        ['Bookmarks', ...path.map(p => p.title || 'Folder')].forEach((name, index) => {
          if (index) crumbs.append('›');
          const b = h(index === path.length ? 'span' : 'button');
          b.textContent = b.title = name;
          if (index === path.length) b.setAttribute('aria-current','page');
          else {
            b.type = 'button';
            b.onclick = () => { path.length = index; refresh(); input.focus(); };
          }
          crumbs.append(b);
        });
        list.append(crumbs);
      }
      const group = (cls, title) => {
        const rows = h('div', cls);
        const heading = h('h3','ocw-lib-group');
        list.append(heading, rows);
        return button => {
          rows.append(button);
          heading.textContent = title + ' · ' + rows.childElementCount;
        };
      };
      return { folder: group('ocw-lib-folders', 'Folders'), link: group('ocw-lib-links', 'Bookmarks') };
    }
    const row = (label, hint, run) => {
      const b = railAction('ocw-pop-row', label, run);
      b.append(Object.assign(h('span', 'ocw-pop-l'), { textContent: label }),
        Object.assign(h('span', 'ocw-pop-k'), { textContent: hint }));
      return b;
    };
    const status = text => list.append(Object.assign(h('div', 'ocw-lib-status'), { role: 'status', textContent: text }));
    let limit = 200;
    const refresh = (delay = 0, preserve = false) => {
      clearTimeout(libraryTimer);
      const epoch = ++request, q = input.value.trim();
      iconQueue = [];
      if (!preserve) limit = 200;
      if (section && !libraryAllowed) {
        list.replaceChildren();
        return status('Use the native manager in a private window.');
      }
      finished = [];
      if (foot.lastElementChild?.matches('.ocw-lib-clear')) foot.lastElementChild.disabled = true;
      if (!preserve) list.replaceChildren();
      const receive = items => {
        const failed = chrome.runtime.lastError || !Array.isArray(items);
        if (epoch !== request || !body.isConnected) return;
        const scroll = preserve ? list.scrollTop : 0;
        const focused = preserve && list.contains(document.activeElement) && document.activeElement.dataset.download;
        const focusedDay = preserve && list.contains(document.activeElement) && document.activeElement.dataset.day;
        liveFiles.clear();
        if (preserve) list.replaceChildren();
        if (failed) return status('Unavailable. Open the full manager below.');
        recordTarget = list;
        const bookmarks = fullView && !section ? bookmarkGroups(q) : null;
        if (!bookmarks && !section && path.length && !q) list.append(row('‹  ' + path.at(-1).title, 'Back', () => {
          path.pop(); refresh(); input.focus();
        }));
        let count = 0, lastDay = '', dayCount;
        const timestamp = i => section === 1 ? i.lastVisitTime : Date.parse(i.startTime);
        const data = dLibrary && section ? [...items].sort((a, b) => (timestamp(b) || 0) - (timestamp(a) || 0)) : items;
        if (fullView && section === 1) {
          const prior = site.value;
          const hosts = [...new Set(data.map(item => webUrl(item.url)?.hostname).filter(Boolean))].sort();
          site.replaceChildren(new Option('All sites',''), ...hosts.map(name => new Option(name,name)));
          if (hosts.includes(prior)) site.value = prior;
        }
        for (const item of data) {
          if (section === 2 && item.incognito) continue;
          if (fullView && section === 1 && site.value && webUrl(item.url)?.hostname !== site.value) continue;
          if (fullView && section === 2 && criterion.value && criterion.value !== (warning(item) ? 'warning' :
              item.paused ? 'paused' : item.state)) continue;
          if (dLibrary && section !== 2 && (item.trash || item.separator || item.url && !webUrl(item.url))) continue;
          if (dLibrary && section) {
            const value = section === 1 ? item.lastVisitTime : item.startTime;
            const day = new Date(value).toDateString();
            if (day !== lastDay) dayCount = dayGroup(value);
            lastDay = day;
          }
          if (section === 2) {
            const reveal = !warning(item) && item.state === 'complete' && item.exists !== false && !!chrome.downloads?.show;
            if (dLibrary) downloadEntry(item, reveal);
            else list.append(row(basename(item), reveal ? 'Show in folder' : 'Downloads', () => {
              closePop();
              if (reveal) chrome.downloads.show(item.id);
              else openUrl('vivaldi://downloads');
            }));
          } else if (!section && !item.url) {
            const size = item.children?.length ?? item.childCount;
            const folder = row(item.title || 'Folder', bookmarks ? (Number.isInteger(size) ? String(size) : '›') : 'Folder  ›', () => {
              if (q) path.length = 0;
              path.push(item); input.value = ''; refresh(); input.focus();
            });
            if (bookmarks) {
              folder.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M2 5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z"/><path d="M2 8h16"/></svg>');
              const after = () => { if (body.isConnected) refresh(0, true); };
              if (item.parentId && item.parentId !== '0' && !item.folderType) bookmarkMenu(folder, item, popAnchor, after);
              if (removableFolder(item)) {
                const menuKeys = folder.onkeydown;
                folder.onkeydown = e => {
                  if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); removeFolder(item, after, folder); }
                  else menuKeys?.call(folder, e);
                };
                const card = h('div', 'ocw-lib-bm ocw-lib-fold');
                const del = railAction('ocw-lib-remove', 'Remove folder ' + bookmarkName(item), () => removeFolder(item, after, del));
                del.innerHTML = AI.x;
                del.setAttribute('aria-label', 'Remove folder ' + bookmarkName(item));
                card.append(folder, del);
                bookmarks.folder(card);
              } else bookmarks.folder(folder);
            } else list.append(folder);
          } else if (/^https?:\/\//i.test(item.url)) {
            const when = dLibrary && section && item.lastVisitTime ?
              new Date(item.lastVisitTime).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
            const btn = row(dLibrary ? bookmarkName(item) : item.title || item.url, when, () => { closePop(); openUrl(item.url); });
            if (dLibrary) details(btn, host(item));
            else btn.title = item.url;
            btn.prepend(Object.assign(h('img'), { alt: '', src: dLibrary ? favicon(webUrl(item.url).origin) : favOf(item) }));
            if (bookmarks) {
              const after = () => { if (body.isConnected) refresh(0, true); };
              bookmarkMenu(btn, item, popAnchor, after);
              if (removableBookmark(item)) {
                const menuKeys = btn.onkeydown;
                btn.onkeydown = e => {
                  if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); removeBookmark(item, after); input.focus({ preventScroll: true }); }
                  else menuKeys?.call(btn, e);
                };
                const line = h('div', 'ocw-lib-record ocw-lib-bm');
                const del = railAction('ocw-lib-remove', 'Remove bookmark ' + bookmarkName(item), () => removeBookmark(item, after));
                del.innerHTML = AI.x;
                del.setAttribute('aria-label', 'Remove bookmark ' + bookmarkName(item));
                line.append(btn, del);
                bookmarks.link(line);
              } else bookmarks.link(btn);
            } else if (dLibrary && section === 1) appendRecord(btn, item, true); else list.append(btn);
          } else continue;
          if (dayCount) dayCount.textContent = String(recordTarget.childElementCount);
          if (++count >= (fullView ? limit : 50)) break;
        }
        if (!count) status(q ? 'No matches' : 'No items here');
        if (fullView && data.length > limit) {
          const more = row('Load more', '', () => { limit += 200; refresh(0,true); });
          list.append(more);
        }
        if (dLibrary && section === 2) {
          foot.lastElementChild.disabled = !finished.length;
          loadIcons();
        }
        list.scrollTop = scroll;
        if (focusedDay) ([...list.querySelectorAll('[data-day]')].find(b => b.dataset.day === focusedDay) || input).focus({ preventScroll: true });
        if (focused) (list.querySelector('[data-download="' + focused + '"]') || tabs.children[2]).focus({ preventScroll: true });
      };
      libraryTimer = setTimeout(() => {
        if (epoch !== request || !body.isConnected) return;
        try {
          const today = new Date();
          today.setHours(0,0,0,0);
          if (fullView && section === 1 && criterion.value) today.setDate(today.getDate() - Number(criterion.value) + 1);
          if (section === 2) chrome.downloads.search({ orderBy: ['-startTime'], limit: fullView ? limit + 1 : 20,
            ...(dLibrary && q ? { query: [q] } : {}) }, receive);
          else if (section === 1) chrome.history.search({ text: q, startTime: fullView && criterion.value ? today.getTime() : 0, maxResults: fullView ? limit + 1 : 50 }, receive);
          else if (q) chrome.bookmarks.search(q, receive);
          else if (dLibrary && !path.length && chrome.bookmarks?.getChildren) {
            chrome.bookmarks.getChildren('0', roots => {
              if (chrome.runtime.lastError || !roots || epoch !== request || !body.isConnected) return receive(null);
              const main = roots.find(item => item.folderType === 'bookmarks-bar' || item.id === '1');
              if (!main) return receive(roots);
              chrome.bookmarks.getChildren(main.id, children => {
                if (chrome.runtime.lastError || !children) return receive(null);
                receive([...roots.filter(item => item !== main && item.id !== '4' && !item.trash), ...children]);
              });
            });
          }
          else if (chrome.bookmarks?.getChildren) chrome.bookmarks.getChildren(path.at(-1)?.id || '0', receive);
          else receive(null);
        } catch { receive(null); }
      }, delay);
    };
    const choose = i => {
      section = i;
      liveFiles.clear();
      // Reuse the browser bar's running-download poll, never add a second timer.
      syncLibraryDownloads = dLibrary && i === 2 ? items => {
        if (!items) refresh(80, true);
        else for (const item of items) liveFiles.get(item.id)?.(item);
      } : null;
      path.length = 0;
      [...tabs.children].forEach((b, k) => {
        b.setAttribute('aria-selected', String(i === k));
        b.tabIndex = i === k ? 0 : -1;
      });
      panel.setAttribute('aria-labelledby', tabs.children[i].id);
      if (fullView) {
        body.dataset.section = sections[i].toLowerCase();
        body.querySelector('h1').textContent = sections[i];
        pop.setAttribute('aria-label', 'Frost · ' + sections[i]);
        site.hidden = i !== 1;
        site.replaceChildren(new Option('All sites',''));
        criterion.hidden = !i;
        criterion.setAttribute('aria-label', i === 1 ? 'Filter by date' : 'Filter by status');
        criterion.replaceChildren(...(i === 1
          ? [['All dates',''],['Today','1'],['Last 7 days','7'],['Last 30 days','30']]
          : [['All statuses',''],['In progress','in_progress'],['Paused','paused'],['Complete','complete'],['Interrupted','interrupted'],['Warnings','warning']]
        ).map(([label, value]) => new Option(label,value)));
        tools.replaceChildren();
        if (libraryAllowed && i) {
          const label = i === 1 ? 'Clear history…' : 'Open folder';
          const action = railAction('ocw-lib-tool', label, () => {
            if (i === 2 && chrome.downloads?.showDefaultFolder) return chrome.downloads.showDefaultFolder();
            closePop(); openUrl(i === 1 ? 'vivaldi://settings/privacy' : 'vivaldi://downloads');
          });
          action.textContent = label;
          tools.append(action);
        }
      }
      input.hidden = !dLibrary && i === 2;
      input.value = '';
      input.placeholder = 'Search ' + sections[i].toLowerCase();
      input.setAttribute('aria-label', input.placeholder);
      const full = fullView || !libraryAllowed ? 'Native ' + sections[i] :
        ['Manage bookmarks', 'Show all history', 'Show all downloads'][i];
      const manage = railAction('ocw-lib-manage', full, () => {
        if (!fullView && libraryAllowed && i) return showManager(i,popAnchor);
        closePop(); openUrl('vivaldi://' + sections[i].toLowerCase());
      });
      manage.textContent = full;
      foot.replaceChildren(manage);
      if (dLibrary && i === 2) {
        const clear = railAction('ocw-lib-clear', 'Clear listed downloads', () => removeDownloads(finished.slice(), true));
        clear.textContent = 'Clear listed';
        foot.append(clear);
      }
      refresh();
    };
    sections.forEach((name, i) => {
      const b = railAction('', name, () => choose(i));
      b.id = 'ocw-lib-tab-' + i;
      b.textContent = name;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', panel.id);
      tabs.append(b);
    });
    if (fullView) {
      const icons = [QI.star,QI.clock,AI.down];
      [...tabs.children].forEach((tab,i) => tab.insertAdjacentHTML('afterbegin',icons[i]));
      const later = railAction('ocw-lib-later','Read later', () => { closePop(); window.__ocwArch?.open(); });
      later.innerHTML = AI.archive + 'Read later';
      tabs.after(later);
    }
    tabs.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      choose(e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (section + (e.key === 'ArrowRight' ? 1 : 2)) % 3);
      tabs.children[section].focus();
    };
    input.oninput = () => refresh(140);
    body.onkeydown = e => {
      if (e.target === input && e.key === 'Enter' && !e.isComposing) [...list.querySelectorAll('.ocw-pop-row')].find(b => !b.closest('[hidden]'))?.click();
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      const buttons = [...list.querySelectorAll('button')].filter(b => !b.disabled && !b.closest('[hidden]'));
      const index = buttons.indexOf(e.target);
      if (index < 0 && e.target !== input) return;
      e.preventDefault();
      if (e.key === 'ArrowUp' && index <= 0 && !input.hidden) input.focus();
      else buttons[index + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    };
    choose(initial);
  }
  closeTabBtn.addEventListener('click', async () => {
    const tab = await activeTab();
    if (tab && !tab.pinned) chrome.tabs.remove(tab.id);
  });
  // D reuses the main menu, palette icons, Library panels and single popover host.
  function railItem(label, keys, action, icon) {
    const row = menuRow(label, keys, action);
    if (icon) row.insertAdjacentHTML('afterbegin', icon);
    pop.append(row);
  }
  function railPopup(anchor, owner, fill) {
    if (popOwner === owner && popAnchor === anchor) { closePop(); anchor.focus(); return; }
    openPop(owner, anchor, owner === 'menu' ? 276 : 238, fill);
  }
  const menuAnchor = () => topLayout() ? moreBtn : railMenu.getClientRects().length ? railMenu : railToggle;
  function showRailMenu(anchor) {
    if (popOwner === 'menu' && popAnchor === anchor) { closePop(); anchor.focus(); return; }
    openPop('menu', anchor, Math.min(304, innerWidth - 16), () => drawMenu('Frost', anchor));
  }
  function libraryMenu() {
    ['Bookmarks', 'History', 'Downloads'].forEach((label, i) => {
      railItem(label, ['Ctrl B', 'Ctrl H', 'Ctrl J'][i], () => {
        openPop('library', railLibrary, Math.min(360, innerWidth - 16), () => drawLibrary(i));
        pop.querySelector('input')?.focus();
      }, [QI.star, QI.clock, AI.down][i]);
    });
    if (!topLayout()) railItem('Read later', String(window.__ocwArch?.items().length || 0), () => window.__ocwArch?.open(), AI.archive);
    railItem(showPresets ? 'Hide preset bookmarks' : 'Show preset bookmarks', '', () =>
      chrome.storage.local.set({ [presetKey]: !showPresets }), QI.star);
  }
  // D split requests carry tab snapshots, never a relative position or an MRU guess.
  let railSplitPending = false;
  const splitActive = () => [...tabsById.values()].find(t => t.active);
  const splitNotice = title => window.__ocwSites?.toast({ title, ttl: 3400 });
  // A split holds 2 to 4 tabs: web pages and Settings. The Start Page is left out on purpose: Frost's Start Page is
  // one stateful element, so a split could only show it in one tile and Vivaldi's native page in the others.
  const MAX_TILES = 4;
  const splitPage = t => !!webUrl(t.url) || isNativeSettings(t.url);
  function splitEligible(t, tiled = false) {
    const ws = window.__ocwWs;
    if (!ws || !t || t.windowId !== windowId || t.hidden || t.pendingUrl || !splitPage(t) ||
        ws.other(t) || ws.wsOf(t) !== ws.active() || !window.__ocwWsShow?.(t)) return false;
    try {
      const meta = JSON.parse(t.vivExtData);
      return stableUuid(meta.ext_id) && (tiled ? !!liveTile(t) : !liveTile(t));
    } catch { return false; }
  }
  function splitCandidate(t) {
    if (!t || t.active || !splitEligible(t)) return false;
    if (topLayout()) return topTabVisible(t);
    return !!railRows.querySelector('.ocw-rail-row[data-id="' + t.id + '"]');
  }
  // 'column' stacks the pair (index 0 on top); any other layout is side by side (index 0 on the left).
  const isStacked = tg => tg?.layout === 'column';
  const flipLayout = tg => isStacked(tg) ? 'row' : 'column';
  const tileKey = value => JSON.stringify(value, Object.keys(value || {}).sort());
  function sameSplitTab(t, old) {
    return t && old && t.id === old.id && t.active === old.active && t.url === old.url &&
      memberKey(t) === memberKey(old) && tileKey(liveTile(t)) === tileKey(liveTile(old)) && splitEligible(t, !!liveTile(old));
  }
  // A tab can keep its split mark after its partner is gone (closed, or moved to another window or
  // workspace). Such a tab
  // offers "Exit split view" that cannot work and cannot start a new split. Clear the mark once it has
  // stayed alone for a while, so a split still being written (by us or by Vivaldi) is left alone.
  let orphanTimer = 0;
  // The split mark only counts while its pair is intact; a broken mark is treated as no split at all.
  function liveTile(t) {
    const g = tilingOf(t);
    return g && !broken(groupOf([...tabsById.values()], g)) ? g : null;
  }
  // Broken: fewer than two tabs left, or tabs from different workspaces. Groups over MAX_TILES are not ours: left alone.
  const broken = members => {
    if (members.length < 2) return true;
    const ws = window.__ocwWs;
    return members.length <= MAX_TILES && !!ws && members.some(m => ws.wsOf(m) !== ws.wsOf(members[0]));
  };
  function healSplitOrphans(tabs) {
    const count = new Map();
    for (const t of tabs) { const g = tilingOf(t); if (g) count.set(g.id, [...(count.get(g.id) || []), t]); }
    if (![...count.values()].some(broken) || orphanTimer) return;
    orphanTimer = setTimeout(async () => {
      orphanTimer = 0;
      if (railSplitPending || appearanceDisposed || windowId == null) return;
      try {
        const now = await queryTabs();
        const seen = new Map();
        for (const t of now) { const g = tilingOf(t); if (g) seen.set(g.id, [...(seen.get(g.id) || []), t]); }
        for (const [, members] of seen) {
          if (!broken(members) || railSplitPending) continue;
          for (const t of members) {
            let meta = {};
            try { meta = JSON.parse(t.vivExtData || '{}') || {}; } catch { /* keep empty */ }
            await nativeCall(chrome.tabs, 'update', t.id, { vivExtData: JSON.stringify({ ...meta, tiling: null }) });
          }
        }
      } catch { /* the next render tries again */ }
    }, 2500);
  }
  disposers.push(() => clearTimeout(orphanTimer));
  // Every change of membership or layout rewrites the whole group at once under a fresh id: Vivaldi caches the
  // mosaic per tiling id and rebuilds it only on a size change, so member-by-member writes tile wrongly.
  // Indexes follow display order (0 = left/top).
  const regroup = (list, layout) => {
    const id = crypto.randomUUID();
    return list.map((t, index) => [t, { layout, type: 'selection', id, index }]);
  };
  // 2 tiles take the layout the caller chose; 3 keep their orientation; 4 are a 2x2 grid.
  const groupLayout = (n, tg) => n >= MAX_TILES ? 'grid' : isStacked(tg) ? 'column' : 'row';
  // Rotating flips side by side and stacked; four tiles toggle between the grid and a row.
  const rotatedLayout = (tg, n) => n >= MAX_TILES ? (tg?.layout === 'grid' ? 'row' : 'grid') : flipLayout(tg);

  // Adaptive layouts. A layout is an n-ary tree: a leaf is a tab id (or a stand-in id for the tile being added) and a
  // node is { dir: 'row' | 'column', kids }; 'row' puts its kids side by side, 'column' stacks them, and kids share
  // the space equally. Vivaldi stores a binary tree per tiling id and the mosaic component applies it live.
  const flatTree = node => {
    if (typeof node !== 'object') return node;
    const kids = [];
    for (const k of node.kids.map(flatTree)) {
      if (typeof k === 'object' && k.dir === node.dir) kids.push(...k.kids); else kids.push(k);
    }
    return kids.length === 1 ? kids[0] : { dir: node.dir, kids };
  };
  const treeLeaves = node => typeof node === 'object' ? node.kids.flatMap(treeLeaves) : [node];
  // Shape signature: R(...) is a row, C(...) a column, L a tile. Example: R(L,C(L,L)) = one tile left, two stacked right.
  const treeSig = node => typeof node === 'object' ? (node.dir === 'row' ? 'R(' : 'C(') + node.kids.map(treeSig).join(',') + ')' : 'L';
  const GRID_SIGS = ['C(R(L,L),R(L,L))', 'R(C(L,L),C(L,L))'];
  // The only shapes a split may take, by tile count: no L-shapes, no brick, no four rows.
  const SPLIT_SHAPES = {
    2: ['R(L,L)', 'C(L,L)'],
    3: ['R(L,L,L)', 'C(L,L,L)', 'R(L,C(L,L))', 'R(C(L,L),L)', 'C(L,R(L,L))', 'C(R(L,L),L)'],
    4: [...GRID_SIGS, 'R(L,L,L,L)', 'R(L,C(L,L,L))', 'C(L,R(L,L,L))', 'R(C(L,L,L),L)'],
  };
  // Without the mosaic component only the layouts Vivaldi draws by itself are possible.
  const PLAIN_SHAPES = ['R(L,L)', 'C(L,L)', 'R(L,L,L)', 'C(L,L,L)', ...GRID_SIGS, 'R(L,L,L,L)'];
  const shapeAllowed = (tree, plainOnly = false) => {
    const sig = treeSig(tree), n = treeLeaves(tree).length;
    return !!SPLIT_SHAPES[n]?.includes(sig) && (!plainOnly || PLAIN_SHAPES.includes(sig));
  };
  const SIDE_DIR = { left: 'row', right: 'row', top: 'column', bottom: 'column' };
  const SIDE_FIRST = { left: true, top: true };
  const mapLeaf = (node, id, fn) => typeof node === 'object'
    ? { dir: node.dir, kids: node.kids.map(k => mapLeaf(k, id, fn)) } : node === id ? fn(node) : node;
  const dropLeaf = (node, id) => {
    if (typeof node !== 'object') return node === id ? null : node;
    const kids = node.kids.map(k => dropLeaf(k, id)).filter(k => k != null);
    return kids.length ? { dir: node.dir, kids } : null;
  };
  // op: { kind: 'split', tile, side, add } splits one tile; { kind: 'edge', side, add } adds a full-height or
  // full-width tile; { kind: 'remove', tile } drops a tile and collapses its parent.
  function editTree(tree, op) {
    let next = null;
    if (op.kind === 'split') {
      next = mapLeaf(tree, op.tile, leaf => ({ dir: SIDE_DIR[op.side], kids: SIDE_FIRST[op.side] ? [op.add, leaf] : [leaf, op.add] }));
    } else if (op.kind === 'edge') next = { dir: SIDE_DIR[op.side], kids: SIDE_FIRST[op.side] ? [op.add, tree] : [tree, op.add] };
    else if (op.kind === 'remove') next = dropLeaf(tree, op.tile);
    return next == null ? null : flatTree(next);
  }
  const uniformTree = (ids, layout) => layout === 'grid' && ids.length >= 4
    ? { dir: 'column', kids: [{ dir: 'row', kids: ids.slice(0, 2) }, { dir: 'row', kids: ids.slice(2) }] }
    : { dir: layout === 'column' ? 'column' : 'row', kids: ids };
  function fromBinary(node, byIndex) {
    if (typeof node === 'number') return byIndex.has(node) ? byIndex.get(node) : null;
    if (!node || (node.direction !== 'row' && node.direction !== 'column')) return null;
    const a = fromBinary(node.first, byIndex), b = fromBinary(node.second, byIndex);
    return a == null || b == null ? null : flatTree({ dir: node.direction, kids: [a, b] });
  }
  // The mosaic component of Vivaldi's tiled view. It is found by its onMosaicLayoutChange method: the code is minified,
  // so neither its name nor its depth in the React tree can be relied on.
  function findMosaic() {
    try {
      const el = document.querySelector('#webpage-stack > .tiled.visible');
      const key = el && Object.keys(el).find(k => k.startsWith('__reactFiber'));
      let fiber = key && el[key];
      for (let i = 0; fiber && i < 80; i++, fiber = fiber.return) {
        if (typeof fiber.stateNode?.onMosaicLayoutChange === 'function') return fiber.stateNode;
      }
    } catch { /* no mosaic: layouts stay uniform */ }
    return null;
  }
  // The layout of a live group: Vivaldi's stored tree when it matches the tiles, else the uniform one for its layout.
  function currentTree(members, tg) {
    try {
      const byIndex = new Map(members.map(t => [tilingOf(t).index, t.id]));
      const raw = findMosaic()?.state?.tiles?.[tg.id];
      const tree = raw && fromBinary(raw, byIndex);
      const leaves = tree == null ? [] : treeLeaves(tree);
      if (leaves.length === members.length && new Set(leaves).size === members.length) return tree;
    } catch { /* uniform below */ }
    return uniformTree(members.map(t => t.id), tg.layout);
  }
  // Leaves are numbered in order (left to right, top to bottom): Vivaldi only uses a stored tree when its rightmost
  // leaf + 1 equals the tile count. `splitPercentage` shares the space equally among the kids of a node.
  function toBinary(node, indexOf) {
    if (typeof node !== 'object') return indexOf.get(node);
    const kids = node.kids.map(k => toBinary(k, indexOf));
    const chain = i => i === kids.length - 1 ? kids[i]
      : { direction: node.dir, first: kids[i], second: chain(i + 1), splitPercentage: Math.round(10000 / (kids.length - i)) / 100 };
    return chain(0);
  }
  function treeRects(node, box, out = []) {
    if (typeof node !== 'object') { out.push({ id: node, ...box }); return out; }
    const m = node.kids.length, row = node.dir === 'row';
    node.kids.forEach((k, i) => treeRects(k, row
      ? { left: box.left + box.width * i / m, top: box.top, width: box.width / m, height: box.height }
      : { left: box.left, top: box.top + box.height * i / m, width: box.width, height: box.height / m }, out));
    return out;
  }
  // The tabs in leaf order, the layout name to write and the binary tree to apply (null when Vivaldi's own uniform
  // row or column is already right). A removal that leaves a shape outside the allowed set falls back to the uniform layout.
  function planTiles(members, tg, op, extra) {
    const plainOnly = !findMosaic();
    const next = editTree(currentTree(members, tg), op);
    const ok = next && shapeAllowed(next, plainOnly);
    if (!ok && op.kind === 'remove') {
      const rest = members.filter(t => t.id !== op.tile);
      return { list: rest, layout: groupLayout(rest.length, tg), tree: null };
    }
    if (!ok) return null;
    return planOf(next, new Map([...members, ...(extra ? [extra] : [])].map(t => [t.id, t])));
  }
  function planOf(next, byId) {
    const list = treeLeaves(next).map(id => byId.get(id));
    if (list.some(t => !t)) return null;
    const sig = treeSig(next);
    return {
      next, list, layout: GRID_SIGS.includes(sig) ? 'grid' : next.dir,
      tree: /^[RC]\((L,)+L\)$/.test(sig) ? null : toBinary(next, new Map(list.map((t, i) => [t.id, i]))),
    };
  }
  // Moves one tile of a live group: kind 'replace' swaps it with `targetId`; 'split' puts it beside `targetId` on `side`;
  // 'edge' makes it a full-height or full-width tile at that side of the group. The source leaf is removed first, then
  // inserted. Returns { noop: true } when the result equals the current layout, null when the shape is not allowed.
  function planMove(members, tg, srcId, kind, targetId, side) {
    if (!members.some(t => t.id === srcId) || (kind !== 'edge' && !members.some(t => t.id === targetId))) return null;
    if (kind !== 'edge' && targetId === srcId) return { noop: true };
    const cur = currentTree(members, tg);
    let next;
    if (kind === 'replace') {
      const swap = n => typeof n === 'object' ? { dir: n.dir, kids: n.kids.map(swap) } : n === srcId ? targetId : n === targetId ? srcId : n;
      next = swap(cur);
    } else {
      const rest = flatTree(dropLeaf(cur, srcId));
      next = rest && editTree(rest, kind === 'edge' ? { kind: 'edge', side, add: srcId } : { kind: 'split', tile: targetId, side, add: srcId });
    }
    if (!next || !shapeAllowed(next, !findMosaic())) return null;
    if (JSON.stringify(next) === JSON.stringify(cur)) return { noop: true };
    return planOf(next, new Map(members.map(t => [t.id, t])));
  }
  // ---- Split motion ---------------------------------------------------------
  // Vivaldi's mosaic lays the tiles out itself, so a layout change cannot be animated in place. Frost remembers where
  // every page view was (FLIP) and, as soon as the new layout shows up (checked every frame, before it is painted),
  // plays each view from its old rect to the new one with a transform; transform, clip-path and opacity move the
  // guest page too. Views are keyed by tab id: the mosaic may remount them. Nothing here waits for or changes the
  // tiling write, animations leave no fill or inline style behind (except while a tile is carried), and a new change
  // cancels the running ones first. Reduced motion turns every move into a short fade.
  const TILE_EASE = 'cubic-bezier(.2,.8,.2,1)';
  const tileAnims = new Map();   // page view -> its running transform animation (rect math undoes it)
  const looseAnims = new Set();  // other tile animations: wipes, fades
  let flip = null, flipRaf = 0, carrying = false;  // carrying: a tile is lifted, its rect is not the layout's
  const motionOff = () => gaming || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionBusy = () => tileAnims.size > 0 || looseAnims.size > 0;
  const boxOf = (l, t, w, ht) => ({ left: l, top: t, width: w, height: ht, right: l + w, bottom: t + ht });
  const moved = (a, b) => ['left', 'top', 'width', 'height'].some(k => Math.abs(a[k] - b[k]) > 0.5);
  // `vis` is where the view is drawn now; `nat` is where the layout puts it (our own transform undone; its origin is top left).
  function viewBox(v) {
    const r = v.getBoundingClientRect(), vis = boxOf(r.left, r.top, r.width, r.height);
    if (!tileAnims.has(v)) return { nat: vis, vis, m: null };
    const m = new DOMMatrix(getComputedStyle(v).transform);
    m.a ||= 1; m.d ||= 1;
    return { vis, m, nat: boxOf(r.left - m.e, r.top - m.f, r.width / m.a, r.height / m.d) };
  }
  // The visible page views by tab id: the tiles of a split, or the lone page.
  function motionViews() {
    const out = new Map();
    for (const v of document.querySelectorAll(SPLIT_VIEW + ', #webpage-stack .webpageview.active.visible:not(.internal,.tiled)[data-id]')) out.set(v.dataset.id, v);
    return out;
  }
  function snapViews() {
    const vis = new Map(), nat = new Map();
    for (const [id, v] of motionViews()) {
      const b = viewBox(v);
      if (b.nat.width < 2 || b.nat.height < 2) continue;
      vis.set(id, b.vis); nat.set(id, b.nat);
    }
    return { vis, nat };
  }
  function trackAnim(a, hold) {
    const end = () => {
      looseAnims.delete(a);
      if (!hold) for (const [v, x] of tileAnims) if (x === a) tileAnims.delete(v);
      if (!motionBusy()) schedulePosition(true);
    };
    a.finished.then(end, end);
  }
  function cancelTileAnims() {
    for (const a of [...tileAnims.values(), ...looseAnims]) a.cancel();
    tileAnims.clear(); looseAnims.clear();
  }
  // Tile changes are played by cards, not by the pages: Vivaldi remounts the views on every tiling change and draws
  // them black until each guest repaints, so moving the live views plays inside that freeze. Before the write a card
  // in the page colour (the split loading mask's look) covers each visible tile; once the new layout shows up the cards
  // glide from the old rects to the new ones (a new tile's card wipes in, a removed tile's card fades and shrinks)
  // while the live views stay still underneath. The cards go away once the motion has ended, the compositor paints
  // normally again (two frames under 30 ms) and the guests have had ~120 ms to repaint, with a 1.5 s cap. The snowflake
  // mark only appears when the cards are still up after 150 ms. Reduced motion and gaming mode: cover and fade, no motion.
  // kind: 'create' (the lone page makes room for the new tab on side `o.enter`), 'add' (a tile joins on `o.enter`),
  // 'remove' or 'move' (a carried tile lands). `o.ghost`: a hand-off ghost already covers the new tile. `o.nat` replaces
  // the remembered layout rects; `o.settle` runs once the cards cover the tiles (it drops the lift and the live reflow).
  // CARD_MIN: Vivaldi keeps a remounted webview black for up to ~350 ms after the layout lands, and the UI frames stay
  // smooth meanwhile, so a calm frame rate alone releases too early.
  const CARD_HOLD = 120, CARD_MIN = 450, CARD_CAP = 1500, MARK_MS = 150, CALM_MS = 30;
  let cardLayer = null, ghostUp = false;  // ghostUp: a hand-off ghost already covers the new tile
  const px4 = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  const rectOf = el => { const cs = getComputedStyle(el); return boxOf(parseFloat(cs.left), parseFloat(cs.top), parseFloat(cs.width), parseFloat(cs.height)); };
  function cardEl(f, r, cls = '') {
    const el = h('div', 'ocw-split-mask ocw-tile-card' + cls);
    Object.assign(el.style, px4(r));
    if (f.mark) el.setAttribute('data-mark', '');
    // A layer that is no longer in the document (removed by something else) is never reused.
    if (!cardLayer?.isConnected) cardLayer = document.body.appendChild(h('div', 'ocw-tile-cards'));
    cardLayer.append(el);
    return el;
  }
  // Debug marker for probes: data-ocw-motion="kind:cards" on the stack while cards are up. Errors land on the root.
  const motionMark = f => {
    const st = document.getElementById('webpage-stack');
    if (!st) return;
    if (f) st.setAttribute('data-ocw-motion', f.kind + ':' + f.cards.size); else st.removeAttribute('data-ocw-motion');
  };
  const motionFail = e => {
    try { document.documentElement.dataset.ocwMotionErr = String(e?.stack || e).slice(0, 400); } catch { /* diagnostics only */ }
    motionKill();
  };
  function cardsOut() {
    const layer = cardLayer;
    cardLayer = null;
    motionMark(null);
    if (!layer) return;
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => layer.remove());
  }
  // An animation error never stops the tiling write: the cards are dropped and the error is left on the root.
  function motionArm(kind, o = {}) {
    try { armCards(kind, o); } catch (e) { motionFail(e); }
  }
  function armCards(kind, o) {
    const prev = flip, s = snapViews(), t = performance.now();
    flip = null;
    cancelAnimationFrame(flipRaf); flipRaf = 0;
    const f = {
      kind, ...o, cards: new Map(), had: new Set(s.vis.keys()), last: o.nat || s.nat, mark: prev?.mark ?? false,
      t0: prev?.t0 ?? t, seen: false, dirty: false, seenAt: 0, calm: 0, calmAt: 0, prev: t, pending: 0, played: false,
      abort: false, end: t + 3500, hard: (prev?.hard ?? t + 6000),
    };
    // A change that arrives while the cards are still up reuses them where they are now.
    if (prev) for (const [id, c] of prev.cards) {
      const r = rectOf(c.el);
      c.el.getAnimations().forEach(a => a.cancel());
      if (c.gone) c.el.remove(); else { Object.assign(c.el.style, px4(r)); f.cards.set(id, { el: c.el }); f.had.add(id); }
    }
    // One page-colour backdrop under the cards over the whole stack: a slot nothing covers yet is never black.
    const st = document.getElementById('webpage-stack')?.getBoundingClientRect() || boxOf(0, 0, innerWidth, innerHeight);
    if (!cardLayer?.isConnected || !cardLayer.querySelector('.ocw-tile-back')) {
      const all = [st, ...s.vis.values()], pad = 2;
      const l = Math.min(...all.map(r => r.left)) - pad, tp = Math.min(...all.map(r => r.top)) - pad;
      const back = cardEl(f, boxOf(l, tp, Math.max(...all.map(r => r.right)) + pad - l, Math.max(...all.map(r => r.bottom)) + pad - tp), ' ocw-tile-back');
      back.parentNode.prepend(back);
    }
    for (const [id, r] of s.vis) if (!f.cards.has(id)) f.cards.set(id, { el: cardEl(f, r) });
    // The cards cover the tiles now; the live views can go back to their layout rects behind them.
    o.settle?.();
    cancelTileAnims();
    flip = f;
    motionMark(f);
    flipTick();
  }
  // Hard stop: no cards left behind.
  function motionKill() {
    flip = null;
    cancelAnimationFrame(flipRaf); flipRaf = 0;
    cardLayer?.remove(); cardLayer = null;
    motionMark(null);
  }
  // The write finished (ok) or failed; the layout may still arrive a little later.
  function motionDone(ok) {
    if (!flip) return;
    if (!ok && !flip.seen) flip.abort = true;
    else flip.end = Math.min(flip.end, performance.now() + (flip.played ? 350 : 800));
  }
  function flipTick() {
    if (!flip || flipRaf) return;
    flipRaf = requestAnimationFrame(() => { flipRaf = 0; if (flip) { try { flipRun(); } catch (e) { return motionFail(e); } flipTick(); } });
  }
  const sameRects = (a, b) => a.size === b.size && [...a].every(([id, r]) => b.has(id) && !moved(r, b.get(id)));
  function track(f, a) {
    f.pending++;
    a.finished.then(() => f.pending--, () => f.pending--);
  }
  // Glide a card to its tile's new rect. The final geometry is set at once and animated from the old one, so
  // nothing is left to undo.
  function glide(f, c, to, dur, delay) {
    const from = rectOf(c.el);
    c.a?.cancel();
    Object.assign(c.el.style, px4(to));
    c.a = c.el.animate([px4(from), px4(to)], { duration: dur, delay, easing: TILE_EASE, fill: 'backwards' });
    track(f, c.a);
  }
  function motionPlay(f, now) {
    const off = motionOff(), dur = f.kind === 'remove' ? 240 : f.kind === 'move' ? 220 : 260;
    for (const [id, c] of f.cards) {
      if (c.back) continue;
      const to = now.get(id);
      if (!to) {
        if (c.gone) continue;
        c.gone = true;
        c.a?.cancel();
        if (off) { c.el.style.opacity = '0'; continue; }
        c.a = c.el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 160, easing: TILE_EASE, fill: 'forwards' });
        track(f, c.a);
      } else if (!c.gone && moved(rectOf(c.el), to)) {
        if (off) Object.assign(c.el.style, px4(to)); else glide(f, c, to, dur, f.kind === 'remove' ? 60 : 0);
      }
    }
    // A tile that was not on screen before: its card wipes in from the side it came from (a ghost covers it instead).
    for (const [id, to] of now) {
      if (f.cards.has(id) || f.had.has(id)) continue;
      f.had.add(id);
      if (f.ghost || (f.kind !== 'create' && f.kind !== 'add')) continue;
      const c = { el: cardEl(f, to) };
      f.cards.set(id, c);
      if (off) continue;
      const inset = { right: '0 0 0 100%', left: '0 100% 0 0', top: '0 0 100% 0', bottom: '100% 0 0 0' }[f.enter] || '100% 0 0 0';
      c.a = c.el.animate([{ clipPath: 'inset(' + inset + ')' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 260, easing: TILE_EASE, fill: 'backwards' });
      track(f, c.a);
    }
    f.played = true; f.dirty = false;
    motionMark(f);
  }
  function flipRun() {
    const f = flip, t = performance.now(), dt = t - f.prev;
    f.prev = t;
    if (t > f.hard) return motionKill();
    if (!f.mark && !motionOff() && t - f.t0 >= MARK_MS) {
      f.mark = true;
      for (const c of f.cards.values()) c.el.setAttribute('data-mark', '');
    }
    if (f.played && !f.pending && !f.dirty && t - f.seenAt >= CARD_MIN && ((f.calmAt && t - f.calmAt >= CARD_HOLD) || t - f.seenAt > CARD_CAP)) { flip = null; return cardsOut(); }
    if (t > f.end && !f.seen) f.abort = true;
    if (f.abort && !f.played) { f.seen = f.dirty = true; f.seenAt = f.calmAt = t; }
    const now = snapViews().nat;
    if (!sameRects(now, f.last)) {
      // The layout arrived (or moved on): play right away, the cards are not part of the remount freeze.
      if (!f.seen) f.seenAt = t;
      f.seen = f.dirty = true; f.calm = 0; f.calmAt = 0;
      f.last = now;
    } else if (f.seen && !f.abort) {
      f.calm = dt < CALM_MS ? f.calm + 1 : 0;
      f.calmAt = f.calm >= 2 ? f.calmAt || t : 0;
    }
    if (f.dirty) motionPlay(f, now);
  }
  // A carried tile (dot handle drag): lifts (scale .96, soft shadow), follows the pointer, and the other tiles slide
  // toward the layout the preview shows. The lift is on the tile container so nothing clips it.
  function tileLift(view) {
    if (motionOff()) return null;
    const el = view.closest('.tile') || view;
    const keys = ['translate', 'scale', 'opacity', 'boxShadow', 'zIndex', 'transition', 'transformOrigin', 'willChange'];
    const drop = () => {
      for (const k of keys) el.style[k] = '';
      if (carrying) { carrying = false; schedulePosition(true); }
    };
    carrying = true;
    Object.assign(el.style, {
      zIndex: '30', willChange: 'translate, scale', transformOrigin: '50% 50%',
      transition: `scale 120ms ${TILE_EASE}, opacity 120ms ${TILE_EASE}, box-shadow 120ms ${TILE_EASE}`,
      scale: '.96', opacity: '.92', boxShadow: '0 28px 70px rgb(0 0 0 / .65), 0 0 0 1px rgb(143 180 255 / .35)',
    });
    let timer = 0;
    return {
      move(dx, dy) { el.style.translate = dx + 'px ' + dy + 'px'; },
      drop,
      // Back to its slot when the move did not happen.
      release() {
        el.style.transition = `translate 220ms ${TILE_EASE}, scale 220ms ${TILE_EASE}, opacity 220ms ${TILE_EASE}, box-shadow 220ms ${TILE_EASE}`;
        Object.assign(el.style, { translate: '', scale: '', opacity: '', boxShadow: '' });
        clearTimeout(timer); timer = setTimeout(drop, 260);
      },
    };
  }
  // Live reflow: the other tiles glide to their rect in the previewed layout (`rects`, relative to `origin`), or back
  // home when `rects` is null. They hold the preview pose until the real layout arrives or the move is cancelled.
  function reflowTiles(skipId, rects, origin) {
    if (motionOff()) return;
    for (const [id, v] of motionViews()) {
      if (id === skipId) continue;
      const { nat } = viewBox(v), rc = rects?.find(r => String(r.id) === id);
      if (!rc && !tileAnims.has(v)) continue;
      const inset = 4;
      const to = rc ? boxOf(origin.left + rc.left + inset, origin.top + rc.top + inset, Math.max(2, rc.width - 2 * inset), Math.max(2, rc.height - 2 * inset)) : nat;
      const target = rc ? `translate(${to.left - nat.left}px, ${to.top - nat.top}px) scale(${to.width / nat.width}, ${to.height / nat.height})` : 'none';
      const now = getComputedStyle(v).transform;
      tileAnims.get(v)?.cancel();
      const a = v.animate([{ transformOrigin: '0 0', transform: now }, { transformOrigin: '0 0', transform: target }],
        { duration: 180, easing: TILE_EASE, fill: rc ? 'forwards' : 'backwards' });
      tileAnims.set(v, a);
      trackAnim(a, !!rc);
    }
  }
  disposers.push(() => { motionKill(); cancelTileAnims(); });
  // A new tiling id first renders Vivaldi's uniform tree. Wait for the component to know the id, then hand it ours.
  async function applyMosaicTree(id, tree, count) {
    try {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const start = performance.now();
      let mosaic = null;
      while (performance.now() - start < 2000) {
        mosaic = findMosaic();
        if (mosaic?.state?.tiles?.[id] ||
            (mosaic && performance.now() - start > 600 && document.querySelectorAll(SPLIT_VIEW).length === count)) break;
        await sleep(50);
      }
      if (!mosaic) return false;
      const want = JSON.stringify(tree);
      for (let i = 0; i < 3; i++) {
        mosaic = findMosaic() || mosaic;
        mosaic.onMosaicLayoutChange(tree, id);
        await sleep(120);
        if (JSON.stringify(findMosaic()?.state?.tiles?.[id]) === want) return true;
      }
      return true;
    } catch { return false; }
  }
  // Group writes are not atomic. Restore only our own unchanged values after partial failure.
  // `side` is a new-split side (left/right/top/bottom) or an operation on a live group: 'add' (source at index
  // `at`, default the end), 'replace' (source takes `half`'s slot), 'remove' (`half` leaves), 'exit', 'swap'
  // (two tiles only) and 'rotate'. `half` is always a current member and doubles as a staleness check.
  async function changeTiles(active, source, side, half, at) {
    if (railSplitPending || !active?.active || !usesRail() || appearanceDisposed) return false;
    const ws = window.__ocwWs, workspace = ws?.active();
    const current = () => !appearanceDisposed && usesRail() && ws &&
      ws === window.__ocwWs && ws.active() === workspace;
    const previous = liveTile(active);
    const group = previous ? groupOf([...tabsById.values()], previous) : [];
    if (previous && (!half || group.length > MAX_TILES || !sameSplitTab(group.find(t => t.id === half.id), half))) return false;
    railSplitPending = true;
    let armed = false, done = false;
    try {
      const tabs = await queryTabs();
      const fresh = old => tabs.find(t => t.id === old?.id);
      if (!current() || !sameSplitTab(fresh(active), active) ||
          (source && (!sameSplitTab(fresh(source), source) || (side !== 'move' && !splitCandidate(fresh(source)))))) return false;
      let changes, stay = null, plan = null;
      if (!previous) {
        if (!source || !['left', 'right', 'top', 'bottom'].includes(side)) return false;
        // Index 0 is the left (row) or top (column) tile.
        const layout = side === 'top' || side === 'bottom' ? 'column' : 'row';
        changes = regroup(side === 'left' || side === 'top' ? [source, active] : [active, source], layout);
      } else {
        const members = groupOf(tabs, previous);
        if (members.length !== group.length || !members.every((t, i) => sameSplitTab(t, group[i]))) return false;
        const n = members.length;
        if (side === 'exit') changes = members.map(t => [t, null]);
        else if (side === 'rotate') changes = regroup(members, rotatedLayout(previous, n));
        else if (side === 'swap') {
          if (n !== 2) return false;
          changes = members.map((t, i) => [t, { ...tilingOf(t), index: tilingOf(members[1-i]).index }]);
        }
        else if (source && side === 'replace') changes = [[source, tilingOf(half)], [half, null]];
        else if (source && (side === 'split' || side === 'edge')) {
          // `at` carries the side: split `half` toward it, or add a full-height / full-width tile at that edge.
          if (n >= MAX_TILES || !SIDE_DIR[at]) return false;
          plan = planTiles(members, previous, { kind: side, tile: half.id, side: at, add: source.id }, source);
          if (!plan) return false;
          changes = regroup(plan.list, plan.layout);
        }
        else if (source && side === 'move') {
          // `source` is a tile of this group; `half` is the target tile (or the source for an edge); `at` = { kind, side }.
          plan = at && planMove(members, previous, source.id, at.kind, half.id, at.side);
          if (!plan || plan.noop) return false;
          changes = regroup(plan.list, plan.layout);
        }
        else if (source && side === 'add') {
          const index = at ?? n;
          if (n >= MAX_TILES || !Number.isInteger(index) || index < 0 || index > n) return false;
          const list = [...members];
          list.splice(index, 0, source);
          changes = regroup(list, groupLayout(list.length, previous));
        }
        else if (side === 'remove') {
          const list = members.filter(t => t.id !== half.id);
          // A lone tab cannot stay tiled: removing from a pair is the same as leaving the split.
          if (list.length < 2) changes = members.map(t => [t, null]);
          else {
            plan = planTiles(members, previous, { kind: 'remove', tile: half.id });
            changes = [...regroup(plan.list, plan.layout), [half, null]];
          }
          // Removing the tile in view would leave it alone on screen; the split it left stays in view instead.
          // Read the fresh tab: the cached one can still say inactive right after the user clicked into that tile.
          if (fresh(half)?.active) stay = list[0];
        }
        else return false;
      }
      const write = (t, tiling) => nativeCall(chrome.tabs, 'update', t.id, { vivExtData: JSON.stringify({ tiling }) });
      // Tile motion (M2a, M3a): remember where the tiles are now; the animation plays when the layout arrives.
      if (previous && (side === 'split' || side === 'edge' || side === 'add')) {
        armed = true;
        motionArm('add', { enter: side === 'add' ? (isStacked(previous) ? 'bottom' : 'right') : at });
      } else if (previous && side === 'remove' && plan) {
        armed = true;
        motionArm('remove');
      } else if (!previous) {
        // A new split: the lone page's card glides into its half, the new tab's tile is the ghost or a card.
        armed = true;
        motionArm('create', { enter: side, ghost: ghostUp });
      }
      ghostUp = false;
      if (side === 'exit') await maskSplitExit(active.id);
      const results = await Promise.allSettled(changes.map(([t, value]) => write(t, value)));
      const after = await queryTabs();
      const ours = ([old, value]) => {
        const t = after.find(x => x.id === old.id);
        return t && t.windowId === windowId && memberKey(t) === memberKey(old) &&
          tileKey(tilingOf(t)) === tileKey(value);
      };
      if (results.some(r => r.status === 'rejected') || !changes.every(ours)) {
        stopSplitMask(true);
        await Promise.allSettled(changes.filter(ours).map(([t]) => write(t, tilingOf(t))));
        return false;
      }
      if (side === 'replace' && half.active && current() && after.some(t => t.id === active.id && t.active)) {
        const replacement = after.find(t => t.id === source.id);
        if (!splitEligible(replacement, true) || replacement.url !== source.url) return false;
        await nativeCall(chrome.tabs, 'update', source.id, { active: true });
      }
      if (stay && current()) await nativeCall(chrome.tabs, 'update', stay.id, { active: true });
      // Non-uniform shapes: hand the tree to the mosaic once Vivaldi has drawn the new group. Best effort; the
      // uniform layout of the written `layout` stays when the component is not found.
      const newId = plan?.tree && changes.find(([, v]) => v)?.[1]?.id;
      if (newId && current()) await applyMosaicTree(newId, plan.tree, plan.list.length);
      done = true;
      return true;
    } catch { stopSplitMask(true); return false; }
    finally { railSplitPending = false; if (armed) motionDone(done); render(); }
  }
  async function requestPair(active, source, side, half, at) {
    const ok = await changeTiles(active, source, side, half, at);
    if (!ok && !appearanceDisposed) splitNotice('Check the tabs and workspace before trying again');
    return ok;
  }
  // `side` 'add' appends a tab to the live group of the active tab; `half` replaces one of its tiles.
  function splitChoice(half = null, anchor = railToggle, side = 'right') {
    const active = splitActive();
    const adding = side === 'add' && !half;
    if (!splitEligible(active, !!half || adding) || half && tilingOf(half)?.id !== tilingOf(active)?.id ||
        adding && groupOf([...tabsById.values()], tilingOf(active)).length >= MAX_TILES)
      return splitNotice('Start from an open web page');
    const choices = [...tabsById.values()].filter(splitCandidate);
    if (!choices.length) return splitNotice('Show another unsplit web tab in this workspace');
    openPop('split-choice', anchor, Math.min(innerWidth - 16, 316), () => {
      const prompt = half ? 'Choose a replacement tab' : adding ? 'Choose a tab to add' : 'Choose a tab for the ' + side + ' side';
      pop.setAttribute('aria-label', prompt);
      pop.append(h('div', 'ocw-split-prompt', prompt));
      for (const tab of choices) railItem(label(tab), host(tab), () =>
        adding ? requestPair(active, tab, 'add', active) : requestPair(active, tab, half ? 'replace' : side, half), AI.split);
    });
    setHot(0);
  }
  function splitMenu() {
    const t = splitActive();
    if (t && liveTile(t)) {
      const tg = tilingOf(t), sides = groupOf([...tabsById.values()], tg), n = sides.length;
      if (n > MAX_TILES) return;
      if (n === 2) {
        const names = isStacked(tg) ? ['top', 'bottom'] : ['left', 'right'];
        railItem('Replace ' + names[0] + ' tab', '', () => splitChoice(sides[0]), AI.split);
        railItem('Replace ' + names[1] + ' tab', '', () => splitChoice(sides[1]), AI.split);
        railItem('Swap sides', '', () => requestPair(t, null, 'swap', t), AI.split);
      }
      if (n < MAX_TILES) railItem('Add a tab to split', '', () => splitChoice(null, railToggle, 'add'), AI.split);
      const rotateLabel = n === MAX_TILES ? (tg.layout === 'grid' ? 'Show side by side' : 'Show as grid') : isStacked(tg) ? 'Show side by side' : 'Stack top and bottom';
      railItem(rotateLabel, '', () => requestPair(t, null, 'rotate', t), AI.split);
      railItem('Exit split view', 'Ctrl Shift X', () => requestPair(t, null, 'exit', t), AI.split);
    }
    else railItem('New split view', 'Ctrl Alt S', () => splitChoice(), AI.split);
  }
  // Pointer capture keeps all drag state in this window. Never export tab IDs or URLs.
  let splitDrag = null;
  const shield = h('div', 'ocw-split-shield');
  // Every drop zone is visible from the start of the drag; the one under the cursor is "hot".
  // A new split offers four edge zones. A live group offers a Replace zone per tile, plus (under 4 tiles)
  // slim Add strips on every boundary along its axis; those are built per drag as data-dyn elements.
  const halves = ['left', 'right', 'top', 'bottom'].map(side => {
    const el = h('div', 'ocw-split-half');
    el.dataset.side = side;
    return el;
  });
  shield.append(...halves);
  const ghost = h('div', 'ocw-split-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  // Live preview of the layout a drop would make: one outlined tile per resulting tile, the new one filled.
  // It is the only visual feedback; the zones themselves are invisible hit areas.
  const preview = h('div', 'ocw-split-preview');
  preview.setAttribute('aria-hidden', 'true');
  const PREVIEW_INSET = 4;
  // Preview tiles are keyed by tab id (rc.id), so a tile that stays in the next layout glides there (CSS transition on
  // its rect, M6a), a tile that joins fades in and one that leaves fades out. `soft` fades the whole preview away
  // (the pointer left every zone) instead of removing it on the spot.
  const previewEls = new Map();
  const previewLeave = el => {
    if (motionOff()) return el.remove();
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove());
  };
  function showPreview(rects, soft = false) {
    if (!rects) {
      const gone = [...previewEls.values()];
      previewEls.clear();
      if (soft) gone.forEach(previewLeave);
      else { preview.replaceChildren(); preview.remove(); shield.removeAttribute('data-preview'); }
      return;
    }
    if (preview.parentNode !== shield) shield.prepend(preview);
    const seen = new Set();
    rects.forEach((rc, i) => {
      const key = String(rc.id ?? 'p' + i);
      seen.add(key);
      let el = previewEls.get(key);
      const fresh = !el;
      if (fresh) { el = h('div', 'ocw-split-preview-tile'); previewEls.set(key, el); preview.append(el); }
      el.toggleAttribute('data-new', !!rc.isNew);
      Object.assign(el.style, {
        left: rc.left + PREVIEW_INSET + 'px', top: rc.top + PREVIEW_INSET + 'px',
        width: Math.max(0, rc.width - 2 * PREVIEW_INSET) + 'px', height: Math.max(0, rc.height - 2 * PREVIEW_INSET) + 'px',
      });
      if (fresh && !motionOff()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
    });
    for (const [key, el] of previewEls) if (!seen.has(key)) { previewEls.delete(key); previewLeave(el); }
    shield.setAttribute('data-preview', '');
  }
  // Glass ghost hand-off (M1b). The new tile of the preview is already a glass ghost; on a drop that makes a new
  // split a copy of it stays on screen over the re-layout (the shield and its preview go away on the drop) and
  // fades out once the tiles are drawn. It never waits for the write: it only outlives it.
  const handoffs = new Set();
  function handoffStart() {
    const r = preview.querySelector('[data-new]')?.getBoundingClientRect();
    if (!r || !r.width || motionOff()) return null;
    const el = h('div', 'ocw-split-handoff');
    Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.append(el);
    handoffs.add(el);
    return el;
  }
  function handoffEnd(el, pending) {
    if (!el) return pending;
    const fade = () => {
      handoffs.delete(el);
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove());
    };
    Promise.resolve(pending).then(async ok => {
      if (ok) {
        const t0 = performance.now(), sleep = ms => new Promise(r => setTimeout(r, ms));
        const drawn = () => [...document.querySelectorAll(SPLIT_VIEW)].filter(v => v.getBoundingClientRect().width > 2).length >= 2;
        while (!drawn() && performance.now() - t0 < 1500) await sleep(40);
        await sleep(120);
        // The ghost also covers the new tile until the cards are gone.
        while (flip && performance.now() - t0 < 2500) await sleep(40);
      }
      fade();
    }, fade);
    return pending;
  }
  disposers.push(() => { for (const el of handoffs) el.remove(); handoffs.clear(); });
  function endTabDrag() {
    if (!splitDrag) return;
    const { target, pointer, abort, group } = splitDrag;
    splitDrag = null;
    draggedId = null;
    abort.abort();
    group?.classList.remove('ocw-drop');
    target.classList.remove('ocw-dragging');
    rootCls.remove('ocw-tab-capture');
    shield.remove();
    ghost.remove();
    ghost.replaceChildren();
    shield.removeAttribute('data-tiled');
    showPreview(null);
    for (const el of halves) { delete el.dataset.hot; el.hidden = false; el.removeAttribute('style'); el.replaceChildren(); }
    for (const el of [...shield.querySelectorAll('[data-dyn]')]) el.remove();
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
    scheduleRailDismiss();
  }
  disposers.push(endTabDrag);
  function startTabDrag(e) {
    const target = e.target.closest('.ocw-rail-tab,.ocw-a-tab');
    if (!target || splitDrag || e.button !== 0 || e.pointerType === 'touch' || !e.isPrimary ||
        e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || !usesRail()) return;
    const source = tabsById.get(Number(target.dataset.id || target.parentNode.dataset.id));
    if (!source) return;
    const active = splitActive(), pointer = e.pointerId;
    const workspace = window.__ocwWs?.active();
    const tile = active && liveTile(active);
    const pair = tile && groupOf([...tabsById.values()], tile);
    // A narrow top bar may show only the current tab. Dragging it still offers the drop zones,
    // and the dropped side then asks which tab goes there.
    const pickLater = !tile && source.id === active?.id && [...tabsById.values()].some(splitCandidate);
    const canSplit = splitEligible(active, !!tile) && (pickLater || splitCandidate(source));
    const abort = new AbortController();
    const state = { target, pointer, abort };
    target.setPointerCapture(pointer);
    splitDrag = state;
    rootCls.add('ocw-tab-capture');
    // Suppress the single pointer click generated after releasing a captured drag.
    function swallowClick(ev) {
      if (ev.detail && ev.pointerId === pointer) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }
    function stop() {
      if (draggedId) {
        target.addEventListener('click', swallowClick, true);
        setTimeout(() => target.removeEventListener('click', swallowClick, true), 0);
      }
      endTabDrag();
    }
    state.cancel = stop;
    function move(ev) {
      if (pointer !== ev.pointerId) return;
      if ((!ev.buttons && ev.type === 'pointermove') || workspace !== window.__ocwWs?.active() ||
          !target.isConnected || !usesRail()) return stop();
      const x = ev.clientX, y = ev.clientY;
      if (!draggedId) {
        if (Math.hypot(x - e.clientX, y - e.clientY) < 7) return;
        draggedId = source.id;
        window.focus();
        target.focus({ preventScroll: true });
        hideRailPreview();
        target.classList.add('ocw-dragging');
        ghost.append(target.firstElementChild.cloneNode(true),
          Object.assign(h('span'), { textContent: target.getAttribute('aria-label') || 'Tab' }));
        document.body.append(ghost);
        if (canSplit) {
          // Native tiles are wrapped individually. Their union covers both drop targets.
          const views = tile ? [...document.querySelectorAll(SPLIT_VIEW)] : [];
          const page = document.querySelector('#webpage-stack .webpageview.active.visible:not(.internal,.tiled)');
          const targets = views.map(v => ({ tab: pair.find(t => t.id === Number(v.dataset.id)), rect: viewBox(v).nat }))
            .filter(v => v.tab).sort((a, b) => pair.indexOf(a.tab) - pair.indexOf(b.tab));
          if (tile ? pair.length <= MAX_TILES && targets.length === pair.length && new Set(targets.map(v => v.tab)).size === pair.length
              : page && Number(page.dataset.id) === active.id) {
            const r = tile ? {
              left: Math.min(...targets.map(v => v.rect.left)), right: Math.max(...targets.map(v => v.rect.right)),
              top: Math.min(...targets.map(v => v.rect.top)),
              bottom: Math.max(...targets.map(v => v.rect.bottom)),
            } : page.getBoundingClientRect();
            const left = Math.max(r.left, rail.getBoundingClientRect().right);
            const height = r.bottom - r.top;
            if (r.right - left >= 240 && height >= 100) {
              Object.assign(shield.style, { left: left + 'px', top: r.top + 'px', width: (r.right - left) + 'px', height: height + 'px' });
              // A live group: Replace zones follow the tiles and Add strips sit on the boundaries.
              // A new split: four edge zones laid out by CSS.
              const names = isStacked(tile) ? ['top', 'bottom'] : ['left', 'right'];
              if (tile) shield.setAttribute('data-tiled', '');
              // Zones are invisible hit areas (no labels); the layout preview is the only feedback.
              halves.forEach(el => {
                el.hidden = !!tile;
                if (el.hidden) return;
                el.setAttribute('aria-label', 'Split ' + el.dataset.side);
              });
              state.area = { left: 0, top: 0, width: r.right - left, height };
              if (tile) {
                const zones = [], tileHits = [], edges = [];
                const curTree = currentTree(pair, tile), plainOnly = !findMosaic();
                const outcome = op => {
                  const t = pair.length < MAX_TILES ? editTree(curTree, op) : null;
                  return t && shapeAllowed(t, plainOnly) ? t : null;
                };
                const zone = (kind, side, text, box, extra) => {
                  const el = h('div', 'ocw-split-half');
                  Object.assign(el.dataset, { kind, side, dyn: '' });
                  if (extra.tab) el.dataset.tile = String(extra.tab.id);
                  el.setAttribute('aria-label', text);
                  Object.assign(el.style, {
                    left: box.left - left + 'px', top: box.top - r.top + 'px', bottom: 'auto',
                    width: Math.max(0, box.width) + 'px', height: Math.max(0, box.height) + 'px',
                  });
                  shield.append(el);
                  const z = { el, kind, side, ...extra };
                  zones.push(z);
                  return z;
                };
                const SIDES = ['left', 'right', 'top', 'bottom'];
                // Outer bands first: they win over the tile zones beneath them.
                for (const side of SIDES) {
                  const t = outcome({ kind: 'edge', side, add: source.id });
                  if (!t) continue;
                  const W = 24, a = state.area;
                  const box = side === 'left' ? { left, top: r.top, width: W, height }
                    : side === 'right' ? { left: r.right - W, top: r.top, width: W, height }
                    : side === 'top' ? { left, top: r.top, width: a.width, height: W }
                    : { left, top: r.bottom - W, width: a.width, height: W };
                  const z = zone('edge', side, 'Add ' + side, box, {});
                  z.preview = treeRects(t, a).map(rc => ({ ...rc, isNew: rc.id === source.id }));
                  edges.push(z);
                }
                targets.forEach(({ tab, rect }, i) => {
                  const l = Math.max(rect.left, left);
                  const box = { left: l + 8, top: rect.top + 8, width: rect.right - l - 16, height: rect.height - 16 };
                  const hit = { left: l, right: rect.right, top: rect.top, bottom: rect.bottom, splits: {} };
                  hit.replace = zone('replace', pair.length === 2 ? names[i] : String(i), 'Replace', box, { tab });
                  hit.replace.preview = targets.map(o => {
                    const ol = Math.max(o.rect.left, left);
                    return { id: o.tab.id, left: ol - left, top: o.rect.top - r.top, width: o.rect.right - ol, height: o.rect.height, isNew: o.tab === tab };
                  });
                  for (const side of SIDES) {
                    const t = outcome({ kind: 'split', tile: tab.id, side, add: source.id });
                    if (!t) continue;
                    const z = zone('split', side, 'Split ' + side, box, { tab });
                    z.preview = treeRects(t, state.area).map(rc => ({ ...rc, isNew: rc.id === source.id }));
                    hit.splits[side] = z;
                  }
                  tileHits.push(hit);
                });
                // Pointer to zone, no dead area: outer bands (24px) first, then the nearest tile; its outer 30% per
                // side is that side's split zone (when that result is allowed) and the rest is Replace.
                state.pick = (x, y) => {
                  const d = { left: x - left, right: r.right - x, top: y - r.top, bottom: r.bottom - y };
                  const edge = edges.filter(z => d[z.side] < 24).sort((p, q) => d[p.side] - d[q.side])[0];
                  if (edge) return edge;
                  let best = null, bestD = Infinity;
                  for (const t of tileHits) {
                    const dx = Math.max(t.left - x, 0, x - t.right), dy = Math.max(t.top - y, 0, y - t.bottom);
                    if (dx * dx + dy * dy < bestD) { best = t; bestD = dx * dx + dy * dy; }
                  }
                  if (!best) return null;
                  const w = best.right - best.left, ht = best.bottom - best.top;
                  const rd = { left: (x - best.left) / w, right: (best.right - x) / w, top: (y - best.top) / ht, bottom: (best.bottom - y) / ht };
                  const side = SIDES.reduce((a, k) => rd[k] < rd[a] ? k : a, 'left');
                  return rd[side] < 0.3 && best.splits[side] || best.replace;
                };
                state.zones = zones;
              }
              document.body.append(shield);
              state.bounds = { left, right: r.right, top: r.top, bottom: r.bottom };
            }
          }
        }
      }
      ghost.style.transform = 'translate(' + Math.min(x + 14, innerWidth - 214) + 'px,' + Math.min(y + 14, innerHeight - 44) + 'px)';
      const hit = document.elementFromPoint(x, y);
      const group = hit?.closest('.ocw-rail-group');
      if (state.group !== group) {
        state.group?.classList.remove('ocw-drop');
        state.group = group;
        group?.classList.add('ocw-drop');
      }
      let side, zone, hotEl = null;
      if (hit === shield && state.pick) {
        zone = state.pick(x, y);
        hotEl = zone?.el;
      } else if (hit === shield && state.bounds && !tile) {
        // No dead zone: the nearest edge wins. Distances are relative to the area's size, so the
        // four zones are the triangles cut by its diagonals and a wide page does not favor top/bottom.
        const b = state.bounds, w = b.right - b.left, ht = b.bottom - b.top;
        const d = { left: (x - b.left) / w, right: (b.right - x) / w, top: (y - b.top) / ht, bottom: (b.bottom - y) / ht };
        side = Object.keys(d).reduce((a, k) => d[k] < d[a] ? k : a, 'left');
        hotEl = halves.find(el => el.dataset.side === side);
      }
      for (const el of [...halves, ...(state.zones || []).map(z => z.el)]) {
        if (el === hotEl) el.dataset.hot = ''; else delete el.dataset.hot;
      }
      // Live preview of the result; it follows every zone change and goes away on drop or cancel.
      if (state.previewZone !== (zone || side || null)) {
        state.previewZone = zone || side || null;
        if (zone?.preview) showPreview(zone.preview);
        else if (side && state.area && !tile) {
          const tree = { dir: SIDE_DIR[side], kids: SIDE_FIRST[side] ? ['new', active.id] : [active.id, 'new'] };
          showPreview(treeRects(tree, state.area).map(rc => ({ ...rc, isNew: rc.id === 'new' })));
        } else showPreview(null, true);
      }
      if (ev.type !== 'pointerup') return;
      // A drop that makes a new split keeps the ghost of the new tile on screen (M1b); stop() removes the preview.
      const hand = side && !tile ? handoffStart() : null;
      ghostUp = !!hand;
      stop();
      if (zone?.kind === 'edge') requestPair(active, source, 'edge', active, zone.side);
      else if (zone?.kind === 'split') requestPair(active, source, 'split', zone.tab, zone.side);
      else if (zone) requestPair(active, source, 'replace', zone.tab);
      else if (side && pickLater) {
        // Dropping the current tab splits it with the most recently used tab: the current tab takes the dropped
        // side and the recent one the other, with no picker in between.
        const recent = mru.map(id => tabsById.get(id)).find(t => t && t.id !== active.id && splitCandidate(t)) ||
          [...tabsById.values()].find(t => t.id !== active.id && splitCandidate(t));
        const across = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[side];
        handoffEnd(hand, recent && across ? requestPair(active, recent, across) : false);
      }
      else if (side) handoffEnd(hand, requestPair(active, source, side));
      else if (group) {
        const match = groupsHere().find(g => g.header === group);
        if (match && tabsById.has(source.id)) assignGroup(source.id, match);
      }
    }
    const opts = { signal: abort.signal, capture: true };
    window.addEventListener('pointermove', move, opts);
    // The Start Page stays out of splits (see splitPage); a drop on the page area says so instead of doing nothing.
    const startBlocked = !canSplit && [source, active].some(t => t && START_RE.test(t.pendingUrl || t.url || ''));
    window.addEventListener('pointerup', ev => {
      if (ev.pointerId !== pointer) return;
      if (draggedId && !ev.button && startBlocked) {
        const r = document.getElementById('webpage-stack')?.getBoundingClientRect();
        if (r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) splitNotice("The Start Page can't be split");
      }
      if (draggedId && !ev.button) move(ev); else stop();
    }, opts);
    window.addEventListener('pointercancel', stop, opts);
    target.addEventListener('lostpointercapture', stop, opts);
    window.addEventListener('blur', stop, { signal: abort.signal });
    window.addEventListener('resize', stop, opts);
    window.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault(); ev.stopImmediatePropagation(); stop();
    }, opts);
  }
  railRows.addEventListener('pointerdown', startTabDrag);
  railRows.ondragstart = e => e.preventDefault();
  function createMenu() {
    railItem('New tab', 'Ctrl T', () => newTab(), AI.plus);
    railItem('New group', '', () => editGroup(), AI.grid);
    pinAction([...tabsById.values()].find(t => t.active));
    railItem('Switch workspace', 'Alt + Backquote', () => window.__ocwWs?.openPicker(), AI.grid);
    railItem('New workspace', '', () => {
      window.__ocwWs?.openPicker(true);
    }, AI.win);
    splitMenu();
  }

  // Persist only deliberate width changes. Folded and compact overlays reserve no page space.
  const widthKey = 'ocw-rail-width';
  const railGrip = h('div', 'ocw-rail-grip');
  railGrip.tabIndex = 0;
  for (const [k, v] of Object.entries({ role: 'separator', 'aria-orientation': 'vertical',
    'aria-label': 'Resize sidebar', 'aria-valuemin': 185, 'aria-valuemax': 320, 'aria-valuenow': 185 })) railGrip.setAttribute(k, v);
  railGrip.title = 'Resize sidebar (double-click to reset)';
  rail.append(railGrip);
  let railWidth = 185, widthChanged = false, resizeFrame = 0, dragWidth = null;
  function resizeRail(width) {
    const value = Number.isFinite(width) ? Math.max(185, Math.min(320, Math.round(width))) : 185;
    if (value === railWidth) return;
    railWidth = value;
    railGrip.setAttribute('aria-valuenow', value);
    layoutRoot.style.setProperty('--ocw-rail-size', value + 'px');
    if (!usesRail()) return;
    window.__ocwAi?.syncLayout();
  }
  function saveRailWidth() {
    widthChanged = true;
    chrome.storage.local.set({ [widthKey]: railWidth });
  }
  chrome.storage.local.get(widthKey, data => {
    if (!appearanceDisposed && !widthChanged && !dragWidth) resizeRail(data?.[widthKey]);
  });
  const onWidth = (changes, area) => {
    if (area !== 'local' || !changes[widthKey] || dragWidth) return;
    widthChanged = true;
    resizeRail(changes[widthKey].newValue);
  };
  chrome.storage.onChanged.addListener(onWidth);
  railGrip.onkeydown = e => {
    if (dragWidth || !['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    resizeRail(e.key === 'Home' ? 185 : e.key === 'End' ? 320 : railWidth + (e.key === 'ArrowRight' ? 10 : -10));
    saveRailWidth();
  };
  railGrip.ondblclick = () => { resizeRail(185); saveRailWidth(); };
  railGrip.onpointerdown = e => {
    if (e.button || dragWidth) return;
    railGrip.setPointerCapture(e.pointerId);
    dragWidth = { id: e.pointerId, start: e.clientX, width: railWidth };
    rootCls.add('ocw-rail-sizing');
  };
  railGrip.onpointermove = e => {
    if (dragWidth?.id !== e.pointerId) return;
    if (!e.buttons) { endRailDrag(); return; }
    dragWidth.x = e.clientX;
    if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      resizeRail(dragWidth.width + dragWidth.x - dragWidth.start);
    });
  };
  function endRailDrag(e) {
    if (!dragWidth || (e && e.pointerId !== dragWidth.id)) return;
    cancelAnimationFrame(resizeFrame); resizeFrame = 0;
    const { width, start } = dragWidth;
    const pointer = dragWidth.id;
    dragWidth = null;
    if (railGrip.hasPointerCapture(pointer)) railGrip.releasePointerCapture(pointer);
    rootCls.remove('ocw-rail-sizing');
    if (e?.type === 'pointerup') { resizeRail(width + e.clientX - start); saveRailWidth(); }
    else resizeRail(width);
  }
  railGrip.onpointerup = railGrip.onlostpointercapture = railGrip.onpointercancel = endRailDrag;
  const cancelRailDrag = () => endRailDrag();
  window.addEventListener('blur', cancelRailDrag);
  disposers.push(() => {
    window.removeEventListener('blur', cancelRailDrag);
    endRailDrag();
    chrome.storage.onChanged.removeListener(onWidth);
    layoutRoot.style.removeProperty('--ocw-rail-size');
  });

  // Peek never changes --ocw-rail-w. The edge is inert unless folded.
  const compactRail = matchMedia('(max-width: 680px)');
  let railTimer, preferFolded = false;
  // A · Push: the Tabs panel slides in while the page slides right by the panel
  // width. data-ocw-push on <html> walks from(panel off-screen) > in(both
  // transform-animate) > on(page margin committed, transform dropped) and back
  // via hold(margin turned into the same transform) > out. The webview is only
  // resized at the "on"/"hold" swaps, never per frame.
  const PUSH_MS = 220;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let pushCancel = null;
  let pushByHover = false; // opened from the left edge: closes again when the pointer leaves
  // Pages (webviews) swallow pointer events, so the host never learns the pointer left the panel. While a
  // hover-opened panel is up, a transparent shield covers the page: entering it closes the panel, a press
  // on it closes at once.
  const pushShield = h('div', 'ocw-push-shield');
  pushShield.setAttribute('aria-hidden', 'true');
  let shieldTimer = 0;
  // Tabs panel mode (Settings > Layout & appearance): 'push' moves the page aside, 'over' slides the panel
  // on top of the page and never moves or resizes it. Over keeps data-ocw-push at "in" (translate-only) and
  // CSS drops the page transform for it; a button/F6-opened panel stays up until clicked away, Esc, the
  // button or F6. The shield then only reacts to a press (no hover-leave dismissal).
  const PANEL_MODE_KEY = 'ocw-panel-mode', PANEL_SEEN_KEY = 'ocw-panel-mode-seen';
  let panelOver = false;
  function attachShield() {
    const wc = document.getElementById('webview-container');
    const browser = document.getElementById('browser');
    if (!wc || !browser) return;
    const r = wc.getBoundingClientRect();
    pushShield.style.top = r.top + 'px';
    browser.append(pushShield);
  }
  function setHoverPush(on) {
    pushByHover = on;
    clearTimeout(shieldTimer);
    if (!on) { if (!(panelOver && pushOpen())) pushShield.remove(); return; }
    attachShield();
  }
  pushShield.onmouseenter = () => { clearTimeout(shieldTimer); shieldTimer = setTimeout(() => { if (pushByHover) dismissRail(); }, 250); };
  pushShield.onmouseleave = () => clearTimeout(shieldTimer);
  pushShield.onpointerdown = e => { e.preventDefault(); if (pushByHover || panelOver) dismissRail(); };
  disposers.push(() => { clearTimeout(shieldTimer); pushShield.remove(); });
  function pushState() { return layoutRoot.dataset.ocwPush || ''; }
  function pushOpen() { const s = pushState(); return !!s && s !== 'out'; }
  const pushInert = () => rootCls.contains('ocw-wfs') || rootCls.contains('ocw-fs') || !!document.querySelector('#browser.fullscreen');
  function pushSet(value) {
    if (value) layoutRoot.dataset.ocwPush = value; else delete layoutRoot.dataset.ocwPush;
    syncRailToggle();
  }
  // Runs fn once the page transform finishes (timer is the fallback).
  function pushAfter(fn) {
    pushCancel?.();
    const el = document.getElementById('webview-container');
    let t = 0;
    const off = () => { clearTimeout(t); el?.removeEventListener('transitionend', onEnd); pushCancel = null; };
    const done = () => { off(); fn(); };
    const onEnd = e => { if (e.target === el && e.propertyName === 'transform') done(); };
    el?.addEventListener('transitionend', onEnd);
    // Gaming mode removes the transition, so there is no transitionend to wait for.
    t = setTimeout(done, gaming ? 0 : PUSH_MS + 80);
    pushCancel = off;
  }
  // Top bar (always folded) and a folded sidebar both push; an open sidebar already sits beside the page.
  const pushLayout = () => usesRail() && rootCls.contains('ocw-rail-folded');
  function openPush() {
    if (!pushLayout() || pushInert()) return;
    const was = pushState();
    if (was && was !== 'out') return;
    const hovering = peeking() && !was; // the panel is already on screen; only the page moves
    peekRail();
    if (reducedMotion.matches || gaming || pushInert()) { pushCancel?.(); pushSet(panelOver ? 'in' : 'on'); if (panelOver && !pushByHover) attachShield(); return; }
    if (!was && !hovering) { pushSet('from'); void rail.offsetWidth; }
    pushSet('in');
    if (panelOver && !pushByHover) attachShield();
    // A hover-opened panel keeps the page translated (no resize, so the page never reflows); only a pinned one narrows it.
    // Over mode never narrows it: the panel stays translate-only on top of the page.
    pushAfter(() => { if (pushState() === 'in' && !pushByHover && !panelOver) pushSet('on'); });
  }
  // The button or F6 on a hover-opened panel keeps it open: push commits the page margin, over keeps it floating.
  function pinPush() {
    setHoverPush(false);
    if (pushState() === 'in' && !panelOver) { pushCancel?.(); pushSet('on'); }
    else if (panelOver) attachShield();
  }
  function setPanelMode(over) {
    if (panelOver === over) return;
    panelOver = over;
    syncPanelModeRow();
    if (over) layoutRoot.dataset.ocwPmode = 'over'; else delete layoutRoot.dataset.ocwPmode;
    // A panel that is already open follows the new mode in place.
    if (pushState() === 'on' && over) { pushSet('in'); attachShield(); }
    else if (pushState() === 'in' && !over && !pushByHover) { pushCancel?.(); pushSet('on'); pushShield.remove(); }
    else if (over && pushOpen() && !pushByHover) attachShield();
  }
  const syncPanelModeRow = () => document.querySelectorAll('[data-pmode]').forEach(b => {
    const on = b.dataset.pmode === (panelOver ? 'over' : 'push');
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  const onPanelMode = (changes, area) => {
    if (area === 'local' && changes[PANEL_MODE_KEY]) setPanelMode(changes[PANEL_MODE_KEY].newValue === 'over');
  };
  chrome.storage.local.get(PANEL_MODE_KEY, d => { if (!chrome.runtime.lastError && !appearanceDisposed) setPanelMode(d?.[PANEL_MODE_KEY] === 'over'); });
  chrome.storage.onChanged.addListener(onPanelMode);
  disposers.push(() => { chrome.storage.onChanged.removeListener(onPanelMode); delete layoutRoot.dataset.ocwPmode; });
  // Returns true when an animated close is running (or already was).
  function closePush() {
    const s = pushState();
    if (!s) return false;
    if (s === 'out') return true;
    if (reducedMotion.matches || gaming || s === 'from' || pushInert()) return false;
    if (s === 'on') { pushSet('hold'); void rail.offsetWidth; }
    pushSet('out');
    pushAfter(hideRailNow);
    return true;
  }
  function toggleTabsPanel() {
    if (!topLayout() || splitDrag || appearanceDisposed || editDialog || document.querySelector('dialog[open]')) return;
    closePop();
    if (pushOpen()) {
      if (pushByHover) { pinPush(); return; } // the button pins a hover-opened panel
      dismissRail(); railToggle.focus({ preventScroll: true }); return;
    }
    setHoverPush(false);
    openPush();
    panelEntry().focus({ preventScroll: true });
  }
  function syncRailToggle() {
    const open = topLayout() ? pushOpen() || popOwner === 'open-tabs' : peeking() || !rootCls.contains('ocw-rail-folded');
    railToggle.setAttribute('aria-expanded', String(open));
    railToggle.title = topLayout() ? (open ? 'Hide tabs' : 'Show tabs') : peeking() && !compactRail.matches ? 'Pin sidebar' : open ? 'Hide sidebar' : 'Show sidebar';
    railToggle.setAttribute('aria-label', topLayout()
      ? (open ? 'Hide tabs' : tabOverflow ? tabOverflow + ' more tab' + (tabOverflow > 1 ? 's' : '') + ', show all tabs' : 'Show all tabs')
      : railToggle.title);
  }
  function syncRailMode() {
    if (!usesRail()) return;
    endRailDrag();
    // Temporary overlays never overwrite the user's wide-window preference.
    rootCls.toggle('ocw-rail-folded', topLayout() || compactRail.matches || preferFolded);
    if (rail.contains(popAnchor) || rail.contains(document.activeElement)) peekRail();
    if (!rootCls.contains('ocw-rail-folded')) dismissRail();
    syncRailToggle();
    window.__ocwAi?.syncLayout();
  }
  compactRail.addEventListener('change', syncRailMode);
  disposers.push(() => compactRail.removeEventListener('change', syncRailMode));
  const peeking = () => rootCls.contains('ocw-rail-peeking');
  function dismissRail() {
    if (closePush()) return;
    hideRailNow();
  }
  function hideRailNow() {
    clearTimeout(railTimer);
    pushCancel?.();
    if (pushState()) pushSet(null);
    setHoverPush(false);
    rootCls.remove('ocw-rail-slide');
    rootCls.remove('ocw-rail-peeking');
    if (topLayout() && !splitDrag && !railRows.querySelector('input')) {
      railRows.replaceChildren();
      apps.replaceChildren();
      railSitesKey = '';
    }
    hideRailPreview();
    syncRailToggle();
  }
  function scheduleRailDismiss() {
    clearTimeout(railTimer);
    const held = () => pushState() && !pushByHover;
    if (!peeking() || held()) return;
    railTimer = setTimeout(() => {
      if (splitDrag || held() || rail.matches(':hover,:focus-within') || railEdge.matches(':hover') || rail.contains(popAnchor) ||
          document.querySelector('.ocw-ws-picker:not([hidden]),.ocw-arch-panel:not([hidden])')) return;
      dismissRail();
    }, 400);
  }
  function peekRail() {
    if (!usesRail() || !rootCls.contains('ocw-rail-folded')) return;
    clearTimeout(railTimer);
    const opening = topLayout() && !peeking();
    rootCls.add('ocw-rail-peeking');
    if (opening) {
      // Rebuild from the current keyed model, not the last painted panel.
      const pages = [];
      for (const id of shownIds) {
        const tab = tabsById.get(id);
        if (!tab) continue;
        const url = tab.pendingUrl || tab.url;
        pages.push(isNativeSettings(url) ? { ...tab, url, title: 'Settings', favIconUrl: '' } : tab);
      }
      renderRail(pages);
    }
    syncRailToggle();
  }
  railEdge.onmouseenter = () => {
    if (pushLayout() && !pushState() && !peeking()) { setHoverPush(true); openPush(); } else peekRail();
  };
  railEdge.onmouseleave = rail.onmouseleave = rail.onfocusout = scheduleRailDismiss;
  rail.onmouseenter = () => clearTimeout(railTimer);
  railToggle.setAttribute('aria-expanded', 'true');
  let dropTimer, dropPassive = false;
  const openTabsAnchor = () => topTabs.classList.contains('ocw-only-tab') ? plusTab : railToggle;
  function syncOpenTabs() {
    const pages = [...shownIds].map(id => tabsById.get(id)).filter(Boolean);
    const anchor = openTabsAnchor();
    if (anchor !== popAnchor) {
      popAnchor.classList.remove('ocw-on');
      popAnchor = anchor;
      anchor.classList.add('ocw-on');
      placePop();
    }
    const hadFocus = pop.contains(document.activeElement);
    pop.querySelector('.ocw-open-tabs b').textContent = 'Open tabs  ' + pages.length;
    syncHostRows(null, pages);
    if (hadFocus && !pop.contains(document.activeElement)) pop.querySelector('.ocw-host-activate')?.focus({ preventScroll: true });
  }
  function openTabs() {
    clearTimeout(dropTimer);
    if (!topLayout() || splitDrag || appearanceDisposed || editDialog || document.querySelector('dialog[open]')) return;
    if (popOwner === 'open-tabs') {
      const owner = popAnchor;
      closePop(); owner.focus(); return;
    } else {
      if (peeking()) dismissRail();
      openPop('open-tabs', openTabsAnchor(), Math.min(324, innerWidth - 16), () => {
        pop.setAttribute('role','dialog');
        pop.setAttribute('aria-label','Open tabs');
        const list = h('div','ocw-host-list');
        list.addEventListener('pointerdown', startTabDrag);
        list.addEventListener('mousedown', middleClose);
        list.addEventListener('auxclick', middleClose);
        pop.append(h('header','ocw-open-tabs','<b></b>'), list);
        syncOpenTabs();
      });
    }
    syncRailToggle();
    pop.querySelector('.ocw-host-activate')?.focus();
  }
  function leaveTabs() {
    clearTimeout(dropTimer);
    if (popOwner === 'host-tabs' && dropPassive) dropTimer = setTimeout(() => {
      if (!splitDrag && popOwner === 'host-tabs' && dropPassive && !pop.matches(':hover,:focus-within') && !popAnchor.matches(':hover')) closePop();
    }, 320);
  }
  pop.addEventListener('mouseleave', leaveTabs);
  disposers.push(() => clearTimeout(dropTimer));
  railToggle.addEventListener('click', () => {
    // Layout A: the button opens the compact Open tabs list. F6 and the left edge open the full panel.
    if (topLayout()) return openTabs();
    closePop();
    if (compactRail.matches) {
      if (peeking()) dismissRail();
      else { peekRail(); panelEntry().focus(); }
      return;
    }
    preferFolded = !rootCls.contains('ocw-rail-folded');
    if (reducedMotion.matches || pushInert()) { syncRailMode(); return; }
    // Animate with the push states: unfolding slides the panel in and the page aside, then commits the open
    // sidebar; folding starts from the open look and slides both back.
    if (!preferFolded) {
      // ocw-rail-slide: full-height panel and a sliding top bar, so the end state matches the open sidebar.
      const commit = () => { pushCancel?.(); setHoverPush(false); pushSet(null); syncRailMode(); rootCls.remove('ocw-rail-slide'); };
      const s = pushState();
      if (s === 'in' || s === 'on') return commit();
      setHoverPush(false);
      peekRail();
      rootCls.add('ocw-rail-slide');
      if (!s) { pushSet('from'); void rail.offsetWidth; }
      pushSet('in');
      pushAfter(commit);
      return;
    }
    rootCls.add('ocw-rail-slide');
    syncRailMode();
    peekRail();
    pushSet('hold');
    void rail.offsetWidth;
    pushSet('out');
    pushAfter(hideRailNow);
  });
  function railKeys(e) {
    if (!['F6', 'F10', 'Escape'].includes(e.key) || e.defaultPrevented || e.isComposing || e.repeat) return;
    if (!usesRail() || rootCls.contains('ocw-wfs') ||
        document.querySelector('#browser.fullscreen,.ocw-ws-picker:not([hidden]),.ocw-arch-panel:not([hidden])')) return;
    if (e.key === 'Escape' && previewCard && !popOwner) {
      hideRailPreview(); e.preventDefault(); e.stopPropagation(); return;
    }
    if (e.key === 'Escape' && peeking() && !popOwner && !e.target.closest?.('.ocw-rail-edit')) {
      dismissRail();
      railToggle.focus();
    } else if (e.key === 'F6' && topLayout() && (!popOwner || popOwner === 'open-tabs' || popOwner === 'host-tabs')) toggleTabsPanel();
    else if (e.key === 'F6' && !popOwner && pushLayout() && !compactRail.matches) {
      // Folded sidebar: F6 pushes the page like the top bar layout; F6 again closes and returns to the page.
      if (pushByHover) pinPush();
      else if (pushOpen()) { dismissRail(); document.querySelector('#webview-container .active webview')?.focus(); }
      else { setHoverPush(false); openPush(); panelEntry().focus(); }
    }
    else if (e.key === 'F6' && !popOwner) {
      if (rail.contains(document.activeElement)) {
        document.querySelector('#webview-container .active webview')?.focus();
        scheduleRailDismiss();
      } else { peekRail(); panelEntry().focus(); }
    } else if (e.key === 'F10' && !e.shiftKey && !e.ctrlKey && !e.altKey) { if (!topLayout()) peekRail(); showRailMenu(menuAnchor()); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  document.addEventListener('keydown', railKeys, true);
  disposers.push(() => {
    document.removeEventListener('keydown', railKeys, true);
    clearTimeout(railTimer);
    clearTimeout(undoTimer);
    pushCancel?.();
    delete layoutRoot.dataset.ocwPush;
    rootCls.remove('ocw-rail-peeking');
  });

  // D groups are local to one restored window. Vivaldi keeps ext_id across
  // restarts; numeric tab IDs are used only as a temporary in-memory fallback.
  const railGroups = new Map();
  const stableUuid = value => typeof value === 'string' &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
  function nativeGroupId(item) {
    if (item?.incognito !== false) return null;
    try {
      const id = JSON.parse(item.vivExtData || '{}').ext_id;
      return stableUuid(id) ? id : null;
    } catch { return null; }
  }
  const memberKey = t => nativeGroupId(t) || t?.id;
  const groupNotice = title => window.__ocwSites?.toast({ title, ttl: 4000 });
  let groupStorage = null, groupsReady = false, groupLoadTimer, groupWriteFailed = false;
  let groupSeq = 0, undoTimer, draggedId;
  disposers.push(() => clearTimeout(groupLoadTimer));
  function restoreRailGroups(w, attempt = 0) {
    if (appearanceDisposed) return;
    if (!w || w.id !== windowId || w.incognito !== false || chrome.extension?.inIncognitoContext) {
      groupsReady = true;
      return;
    }
    const id = nativeGroupId(w);
    if (!id && attempt < 5) {
      groupLoadTimer = setTimeout(() => chrome.windows.getCurrent(win => restoreRailGroups(win, attempt + 1)), 200);
      return;
    }
    if (!id) { groupWriteFailed = groupsReady = true; return; }
    const key = 'ocw-rail-groups-v1:' + id;
    chrome.storage.local.get(key, data => {
      const error = chrome.runtime.lastError;
      if (appearanceDisposed) return;
      groupsReady = true;
      const records = data?.[key] === undefined ? [] : data[key];
      // Never replace an unreadable store with an empty startup snapshot.
      if (error || !data || !Array.isArray(records) || !records.every(g =>
        g && typeof g.workspace === 'string' && /^(main|w[a-z0-9]+)$/.test(g.workspace) &&
        typeof g.name === 'string' && g.name.trim() && g.name.length <= 40 &&
        typeof g.closed === 'boolean' && Array.isArray(g.members) && g.members.every(stableUuid))) {
        groupWriteFailed = true;
        return;
      }
      groupStorage = key;
      for (const { workspace, name, closed, members } of records) {
        if (!railGroups.has(workspace)) railGroups.set(workspace, []);
        railGroups.get(workspace).push({ key: 'g' + ++groupSeq, name, closed, ids: new Set(members) });
      }
      if (records.length && usesRail()) render();
    });
  }
  function saveRailGroups() {
    if (appearanceDisposed || !groupsReady) return;
    if (!groupStorage) {
      if (groupWriteFailed) groupNotice('Groups are only available in this window for now.');
      return;
    }
    const records = [];
    for (const [workspace, groups] of railGroups) {
      for (const group of groups) {
        if (group.draft) continue;
        records.push({ workspace, name: group.name, closed: group.closed, members: [...group.ids].filter(stableUuid) });
      }
    }
    const done = () => {
      if (chrome.runtime.lastError && !appearanceDisposed) groupNotice('Could not save groups. Changes are in memory only.');
    };
    // Each window owns one key; writes are whole snapshots, only on explicit changes.
    if (records.length) chrome.storage.local.set({ [groupStorage]: records }, done);
    else chrome.storage.local.remove(groupStorage, done);
  }
  const groupsHere = () => {
    const key = window.__ocwWs?.active() || 'main';
    if (!railGroups.has(key)) railGroups.set(key, []);
    return railGroups.get(key);
  };
  function assignGroup(id, target) {
    const tab = tabsById.get(id), groups = groupsHere();
    if (!tab || (target && !groups.includes(target)) || window.__ocwWs?.other(tab)) return;
    const key = memberKey(tab);
    for (const group of groups) { group.ids.delete(id); group.ids.delete(key); }
    if (target) {
      target.ids.add(key);
      target.closed = false;
      if (groupStorage && key === id) resolveMember(id, target);
    }
    saveRailGroups();
    render();
  }
  // A newly created tab may not yet have its persistent identifier.
  function resolveMember(id, group, attempt = 0) {
    chrome.tabs.get(id, tab => {
      const error = chrome.runtime.lastError;
      if (error || appearanceDisposed || tab?.windowId !== windowId || !group.ids.has(id)) return;
      const key = nativeGroupId(tab);
      if (!key) {
        if (attempt < 4) setTimeout(() => {
          if (!appearanceDisposed && group.ids.has(id)) resolveMember(id, group, attempt + 1);
        }, 250);
        else groupNotice('This tab could not be saved in its group.');
        return;
      }
      group.ids.delete(id);
      group.ids.add(key);
      saveRailGroups();
      render();
    });
  }
  function forgetMember(id, info) {
    if (info?.isWindowClosing || (info?.windowId ?? info?.oldWindowId) !== windowId) return;
    const key = memberKey(tabsById.get(id));
    let changed = false;
    for (const groups of railGroups.values()) for (const group of groups) {
      if (group.ids.delete(id)) changed = true;
      if (key && group.ids.delete(key)) changed = true;
    }
    if (changed) saveRailGroups();
  }
  for (const event of [chrome.tabs.onRemoved, chrome.tabs.onDetached]) {
    event.addListener(forgetMember);
    disposers.push(() => event.removeListener(forgetMember));
  }
  const undoBox = h('div', 'ocw-rail-undo');
  undoBox.setAttribute('role', 'status');
  function ungroup(group) {
    const groups = groupsHere(), index = groups.indexOf(group);
    if (index < 0) return;
    groups.splice(index, 1);
    saveRailGroups();
    clearTimeout(undoTimer);
    undoBox.dataset.workspace = window.__ocwWs?.active() || 'main';
    undoBox.textContent = 'Group removed';
    const undo = railAction('', 'Undo', () => {
      clearTimeout(undoTimer); undoBox.remove();
      const live = new Set([...tabsById.values()].map(memberKey));
      for (const id of group.ids) {
        if (!live.has(id) || groups.some(g => g.ids.has(id))) group.ids.delete(id);
      }
      groups.splice(index, 0, group);
      saveRailGroups();
      render();
    });
    undo.textContent = 'Undo';
    undoBox.append(undo);
    railFoot.before(undoBox);
    undoTimer = setTimeout(() => undoBox.remove(), 5000);
    render();
  }
  function editGroup(group, id) {
    if (!groupsReady) return groupNotice('Groups are loading. Try again shortly.');
    const groups = groupsHere();
    const fresh = !group;
    if (fresh) {
      group = { key: 'g' + ++groupSeq, name: 'New group', ids: new Set(), closed: false, draft: true };
      groups.push(group);
    }
    const header = groupHeader(group);
    if (fresh) railRows.append(header);
    const input = Object.assign(h('input', 'ocw-rail-edit'), { value: group.name, maxLength: 40 });
    input.setAttribute('aria-label', 'Group name');
    header.before(input);
    header.hidden = true;
    let finished = false;
    const finish = save => {
      if (finished) return;
      finished = true;
      input.remove();
      header.hidden = false;
      if (save && input.value.trim()) {
        group.name = input.value.trim();
        group.draft = false;
        if (id && tabsById.has(id) && groupsHere() === groups) assignGroup(id, group);
        else saveRailGroups();
      } else if (fresh) {
        groups.splice(groups.indexOf(group), 1);
        header.remove();
      }
      render();
    };
    input.onblur = () => finish(true);
    input.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
      e.preventDefault(); finish(e.key === 'Enter');
      (header.isConnected ? header : addTab).focus();
    };
    input.focus(); input.select();
  }
  function groupHeader(group) {
    if (group.header) return group.header;
    const toggle = () => { group.closed = !group.closed; saveRailGroups(); render(); };
    const header = railAction('ocw-rail-group', group.name, e => { if (e.detail < 2) toggle(); });
    group.header = header;
    header.dataset.id = group.key;
    header.append(h('span', 'ocw-rail-name'), h('small'));
    header.ondblclick = () => { toggle(); editGroup(group); };
    header.onkeydown = e => {
      if (e.key === 'F2') editGroup(group);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (group.closed !== (e.key === 'ArrowLeft')) toggle();
      } else return;
      e.preventDefault();
    };
    return header;
  }
  const KEEP = /(^|\.)(web\.whatsapp\.com|mail\.google\.com|discord\.com|app\.slack\.com|outlook\.(live|office)\.com|teams\.microsoft\.com|teams\.live\.com|calendar\.google\.com)$/;
  function maySleep(t) {
    if (!libraryAllowed || !Number.isInteger(t?.id) || t.id <= 0 || !shownIds.has(t.id) ||
        typeof chrome.tabs.discard !== 'function' || t.incognito !== false || t.active !== false ||
        t.pinned !== false || t.discarded !== false || t.autoDiscardable !== true ||
        t.audible !== false || t.mutedInfo?.muted !== false || t.status !== 'complete' ||
        t.frozen || t.highlighted || t.splitViewId !== -1 || railSplitPending || !splitEligible(t)) return false;
    const url = webUrl(t.url);
    // Settings and the Start Page may be split but are never put to sleep.
    return !!url && !KEEP.test(url.hostname) && !/(^|\.)(meet\.google\.com|zoom\.us|webex\.com|meet\.jit\.si)$/.test(url.hostname) &&
      !pinnedSites().some(site => webUrl(site.url)?.origin === url.origin);
  }
  function sleepItem(tab, anchor) {
    const asleep = tab.discarded;
    const row = menuRow(asleep ? 'Asleep' : 'Sleep tab…', '', () => {
      const name = (tab.title || '').replace(/[\s\u202a-\u202e\u2066-\u2069]+/g, ' ').slice(0, 96);
      const message = 'Tab ' + (tab.index + 1) + ' · ' + webUrl(tab.url).host + '\n' + name +
        '\n\nThis frees memory but may lose unsaved changes or interrupt calls and playback. The tab will reload when you return.';
      editSheet('Sleep this tab?', message, 'Sleep tab', async (_, valid) => {
        let live;
        try { live = await chrome.tabs.get(tab.id); } catch { /* closed or moved */ }
        if (!valid()) return;
        if (!maySleep(live) || live.id !== tab.id || memberKey(live) !== memberKey(tab) ||
            live.url !== tab.url || live.index !== tab.index || live.lastAccessed !== tab.lastAccessed)
          throw new RangeError('This tab changed or is no longer available. Cancel and check the tab.');
        try {
          // Vivaldi replaces the guest with a new numeric ID. Refresh from the
          // actual window; never infer failure or retry using the old ID.
          await nativeCall(chrome.tabs, 'discard', live.id);
          if (!appearanceDisposed) render();
        } catch { throw new RangeError('Vivaldi could not put this tab to sleep.'); }
      }, null, anchor);
    });
    row.classList.add('ocw-sleep-tab');
    row.disabled = !!asleep;
    row.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.8 9.6A6 6 0 0 1 6.4 2.2a6 6 0 1 0 7.4 7.4Z"/></svg>');
    pop.append(row);
  }
  function bindTabSleep(button, id) {
    const open = event => {
      const tab = tabsById.get(id);
      if (!topLayout() || !tab || (!tab.discarded && !maySleep(tab))) return;
      event.preventDefault(); event.stopPropagation();
      const anchor = pop.contains(button) ? popAnchor : button;
      openPop('sleep', anchor, 210, () => sleepItem(tab, anchor));
    };
    button.oncontextmenu = open;
    button.onkeydown = e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) open(e); };
  }
  function groupContext(e) {
    if (e.target.closest('input')) return;
    e.preventDefault(); e.stopPropagation();
    const header = e.target.closest('.ocw-rail-group');
    const tab = e.target.closest('.ocw-rail-row')?.firstElementChild;
    const id = Number(tab?.parentNode.dataset.id);
    const groups = groupsHere();
    const group = groups.find(g => header ? g.header === header : g.ids.has(memberKey(tabsById.get(id))) || g.ids.has(id));
    const anchor = header || tab || addTab;
    openPop('group', anchor, 245, () => {
      if (header && group) {
        railItem('Rename group', 'F2', () => editGroup(group), AI.note);
        railItem('Ungroup (keep tabs open)', '', () => ungroup(group), AI.undo);
        railItem(group.closed ? 'Expand group' : 'Collapse group', '', () => header.click(), AI.grid);
      } else if (tab) {
        const live = tabsById.get(id);
        const current = splitActive();
        const currentTile = liveTile(current);
        if (splitCandidate(live) && splitEligible(current)) {
          railItem('Split left', '', () => requestPair(current, live, 'left'), AI.split);
          railItem('Split right', '', () => requestPair(current, live, 'right'), AI.split);
        } else if (splitCandidate(live) && currentTile && groupOf([...tabsById.values()], currentTile).length < MAX_TILES) {
          railItem('Add to split view', '', () => requestPair(current, live, 'add', current), AI.split);
        } else if (live && liveTile(live) && liveTile(live).id === currentTile?.id) {
          // Removing from a pair is the same as leaving the split, so only bigger groups offer both.
          if (groupOf([...tabsById.values()], currentTile).length > 2)
            railItem('Remove from split view', '', () => requestPair(current, null, 'remove', live), AI.split);
          railItem('Exit split view', 'Ctrl Shift X', () => requestPair(current, null, 'exit', live), AI.split);
        }
        pinAction(live);
        railItem('Duplicate tab', '', () => chrome.tabs.duplicate(id), AI.copy);
        if (group) railItem('Remove from group', '', () => assignGroup(id), AI.undo);
        else railItem('New group with tab', '', () => editGroup(null, id), AI.plus);
        railItem('Move to group', '>', () => openPop('move', anchor, 220, () => {
          for (const target of groups) if (target !== group) railItem(target.name, '', () => assignGroup(id, target), AI.grid);
          railItem('New group...', '', () => editGroup(null, id), AI.plus);
        }), AI.grid);
        if (live) {
          const muted = !!live.mutedInfo?.muted;
          railItem(muted ? 'Unmute tab' : 'Mute tab', '', () => chrome.tabs.update(id, { muted: !muted }), muted ? AI.spk : AI.mute);
          if (live.discarded || maySleep(live)) sleepItem(live, anchor);
          if (!live.pinned) railItem('Close tab', 'Ctrl W', () => tab.parentElement?.querySelector('.ocw-rail-close')?.click(), AI.x);
        }
      } else {
        railItem('New tab', 'Ctrl T', () => newTab(), AI.plus);
        railItem('New group', '', () => editGroup(), AI.grid);
      }
    });
    if (!header && !tab && e.clientY) pop.style.top = Math.max(6, Math.min(innerHeight - pop.offsetHeight - 6, e.clientY)) + 'px';
  }
  railRows.oncontextmenu = groupContext;
  railRows.onkeydown = e => {
    if (e.target.matches('input')) return;
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) return groupContext(e);
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'Delete'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Delete') { if (e.target.matches('.ocw-rail-tab')) e.target.parentElement.querySelector('.ocw-rail-close')?.click(); return; }
    const items = [...railRows.querySelectorAll('.ocw-rail-tab,.ocw-rail-group')];
    const i = items.indexOf(e.target.matches('.ocw-rail-audio') ? e.target.previousElementSibling : e.target);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : i + (e.key === 'ArrowUp' ? -1 : 1);
    items[next]?.focus();
  };
  railRows.onfocusin = e => {
    if (!e.target.matches('.ocw-rail-tab,.ocw-rail-group')) return;
    railRows.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    e.target.tabIndex = 0;
  };
  function orderedRail(pages) {
    const groups = groupsHere(), membership = new Map(), members = new Map(), byKey = new Map();
    for (const group of groups) {
      members.set(group, []);
      for (const key of group.ids) byKey.set(key, group);
    }
    for (const page of pages) {
      const group = byKey.get(memberKey(page)) || byKey.get(page.id);
      if (group && !window.__ocwWs?.other(page)) {
        membership.set(page.id, group);
        members.get(group).push(page);
      }
    }
    const ordered = [];
    const emit = group => {
      const tabs = members.get(group);
      if (!tabs) return;
      members.delete(group);
      const header = groupHeader(group);
      header.title = header.firstChild.textContent = group.name;
      header.lastChild.textContent = String(tabs.length);
      header.setAttribute('aria-label', group.name + ': ' + tabs.length + ' tabs');
      header.setAttribute('aria-expanded', String(!group.closed));
      ordered.push({ id: group.key, header });
      if (!group.closed) ordered.push(...tabs);
    };
    for (const page of pages) {
      const group = membership.get(page.id);
      if (group) emit(group); else ordered.push(page);
    }
    for (const group of members.keys()) emit(group);
    return { ordered, membership };
  }
  // A single ephemeral preview uses the already decoded icon, never a captured page or a URL fetch.
  let previewTimer, previewTarget, previewCard;
  function hideRailPreview() {
    clearTimeout(previewTimer);
    previewCard?.remove();
    previewCard = previewTarget = null;
  }
  function scheduleRailPreview() {
    hideRailPreview();
    previewTarget = this;
    previewTimer = setTimeout(() => {
      const tab = previewTarget;
      if (!tab?.isConnected || !tab.offsetWidth || popOwner || draggedId || dragWidth || !usesRail()) {
        hideRailPreview(); return;
      }
      // Native guests may not forward mouseleave to the host window.
      previewTimer = setTimeout(hideRailPreview, 10000);
      const card = previewCard = h('div', 'ocw-rail-preview');
      card.setAttribute('aria-hidden', 'true');
      const icon = h('canvas');
      icon.width = icon.height = 32;
      const img = tab.querySelector('img');
      if (img?.complete && img.naturalWidth) icon.getContext('2d')?.drawImage(img, 0, 0, 32, 32);
      else icon.hidden = true;
      const current = tabsById.get(Number(tab.parentElement.dataset.id));
      if (current && (current.audible || current.mutedInfo?.muted || current.discarded)) card.append(previewState(current));
      const title = h('b'), domain = h('span');
      title.textContent = tab.dataset.previewName;
      domain.textContent = tab.dataset.previewHost;
      card.append(icon, title, domain);
      document.body.append(card);
      const r = tab.getBoundingClientRect();
      card.style.left = Math.max(6, Math.min(rail.getBoundingClientRect().right + 6, innerWidth - card.offsetWidth - 6)) + 'px';
      card.style.top = Math.max(44, Math.min(r.top, innerHeight - card.offsetHeight - 8)) + 'px';
    }, 400);
  }
  railRows.onscroll = railRows.onpointerdown = hideRailPreview;
  window.addEventListener('blur', hideRailPreview);
  window.addEventListener('resize', hideRailPreview);
  disposers.push(() => {
    hideRailPreview();
    window.removeEventListener('blur', hideRailPreview);
    window.removeEventListener('resize', hideRailPreview);
  });
  // D pins are independent from native pinned tabs and Alt-letter shortcuts.
  const pinKey = 'ocw-d-pins';
  let pinOrigins = null, pinsChanged = false;
  function webUrl(value) {
    try {
      const u = new URL(value);
      if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u;
    } catch { /* unsupported destination */ }
    return null;
  }
  const readPins = list => {
    pinOrigins = Array.isArray(list) ? [...new Set(list.map(v => webUrl(v)?.origin).filter(Boolean))] : null;
    if (!appearanceDisposed && usesRail()) render();
  };
  chrome.storage.local.get(pinKey, data => { if (!pinsChanged) readPins(data?.[pinKey]); });
  const onHomePrefs = (changes, area) => {
    if (area !== 'local') return;
    if (changes[pinKey]) { pinsChanged = true; readPins(changes[pinKey].newValue); }
    if (changes[shelfHiddenKey]) {
      shelfChanged = true; shelfHidden = changes[shelfHiddenKey].newValue === true;
      syncShelfChoice();
      refreshShelf();
    }
    if (changes[presetKey]) {
      presetsChanged = true;
      showPresets = changes[presetKey].newValue === true;
      refreshShelf();
    }
  };
  chrome.storage.onChanged.addListener(onHomePrefs);
  disposers.push(() => chrome.storage.onChanged.removeListener(onHomePrefs));
  function pinnedSites() {
    const shortcuts = window.__ocwSites?.list() || [];
    const origins = pinOrigins || shortcuts.slice(0, 3).map(s => webUrl(s.url)?.origin).filter(Boolean);
    return origins.map(origin => {
      const match = shortcuts.find(s => webUrl(s.url)?.origin === origin);
      return match || { url: origin + '/', name: new URL(origin).host, host: host({ url: origin }) };
    });
  }
  function setPin(origin, add) {
    const next = new Set(pinnedSites().map(s => webUrl(s.url).origin));
    if (add) next.add(origin); else next.delete(origin);
    chrome.storage.local.set({ [pinKey]: [...next] }, () => {
      if (chrome.runtime.lastError) window.__ocwSites?.toast({ title: 'Could not save pinned sites' });
    });
  }
  function pinAction(tab) {
    if (!tab || tab.incognito !== false || tab.pendingUrl) return;
    const url = webUrl(tab.url);
    if (!url) return;
    const pinned = pinnedSites().some(s => webUrl(s.url)?.origin === url.origin);
    railItem(pinned ? 'Unpin site' : 'Pin site', '', () => setPin(url.origin, !pinned), pinned ? AI.x : AI.plus);
  }
  async function visitPin(site) {
    if (site.key) return window.__ocwSites?.jump(site.key);
    const origin = webUrl(site.url).origin;
    const match = (await queryTabs()).find(t => !window.__ocwWs?.other(t) && webUrl(t.url)?.origin === origin);
    if (match) chrome.tabs.update(match.id, { active: true });
    else openUrl(site.url);
  }
  // Independent button: never activate the tab or let a drag start from the speaker.
  async function toggleRailAudio(event) {
    event.stopPropagation();
    const button = event.currentTarget;
    const id = Number(button.parentElement.dataset.id);
    const muted = button.dataset.muted !== 'true';
    try {
      const live = await chrome.tabs.get(id);
      if (appearanceDisposed || !button.isConnected || !usesRail() || live.windowId !== windowId) return;
      if (!!live.mutedInfo?.muted !== muted) await chrome.tabs.update(id, { muted });
    } catch { /* A tab may have closed, moved or rejected the update. */ }
    if (!appearanceDisposed && button.isConnected) render();
  }
  function syncRailAudio(row, tab, name, chip = false) {
    const muted = !!tab.mutedInfo?.muted;
    let button = chip ? row.querySelector('.ocw-a-audio') : row.children.length === 3 ? row.children[1] : null;
    if (!tab.audible && !muted) {
      if (button && button === document.activeElement) row.firstElementChild.focus({ preventScroll: true });
      button?.remove();
      return;
    }
    const action = muted ? 'Unmute tab' : 'Mute tab';
    if (!button) {
      button = railAction(chip ? 'ocw-a-audio' : 'ocw-rail-audio', action, toggleRailAudio);
      button.onfocus = button.onmouseenter = hideRailPreview;
      button.onmousedown = e => { e.preventDefault(); e.stopPropagation(); };
      button.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); };
      if (chip) row.append(button);
      else row.lastElementChild.before(button);
    }
    if (button.dataset.muted !== String(muted)) {
      button.dataset.muted = String(muted);
      button.title = action;
      button.innerHTML = muted ? AI.mute : AI.spk;
    }
    const label = action + ': ' + name;
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
  }
  let railSitesKey = '';
  function syncRailRow(row, tab) {
    const url = tab.pendingUrl || tab.url || '';
    const name = qspClean(tab.title || '').trim();
    const label = /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/.test(url)
      ? 'Start Page' : ((name !== url && name) || extPageName(url) || host({ url }) || url || 'New tab');
    const show = row.firstElementChild;
    // Asleep shows as a moon on the icon (CSS), like the Open tabs list; screen readers still hear it.
    const asleep = !tab.active && !!tab.discarded;
    show.toggleAttribute('data-asleep', asleep);
    if (row.lastElementChild.disabled !== !!tab.pinned) row.lastElementChild.disabled = !!tab.pinned;
    const closeHint = tab.pinned ? 'Unpin to close' : 'Close tab';
    if (row.lastElementChild.title !== closeHint) row.lastElementChild.title = closeHint;
    const { fullName, domain } = previewText(tab, url);
    syncRailAudio(row, tab, fullName);
    if (show.dataset.previewName !== fullName || show.dataset.previewHost !== domain) {
      if (previewTarget === show) hideRailPreview();
      show.dataset.previewHost = domain;
      show.dataset.previewName = fullName;
    }
    const spoken = asleep ? 'Asleep: ' + label : label;
    if (show.lastElementChild.textContent !== label || show.getAttribute('aria-label') !== spoken) {
      show.lastElementChild.textContent = label;
      show.setAttribute('aria-label', spoken);
      row.lastElementChild.setAttribute('aria-label', 'Close tab: ' + label);
    }
    const icon = show.firstElementChild;
    syncTabIcon(icon, tab, url, label);
    if (tab.active !== (show.getAttribute('aria-current') === 'page')) {
      show.setAttribute('aria-current', tab.active ? 'page' : 'false');
      if (tab.active) row.scrollIntoView({ block: 'nearest' });
    }
  }
  function renderRail(pages) {
    if (appearanceDisposed || !usesRail()) return;
    if (undoBox.isConnected && undoBox.dataset.workspace !== (window.__ocwWs?.active() || 'main')) undoBox.remove();
    const sites = pinnedSites();
    const signature = JSON.stringify(sites);
    if (railSitesKey !== signature) {
      railSitesKey = signature;
      apps.replaceChildren(...sites.map(site => {
        const btn = railAction('ocw-rail-app', site.name, () => visitPin(site));
        const menu = e => {
          e.preventDefault(); e.stopPropagation();
          railPopup(btn, 'pin', () => railItem('Unpin site', '', () => setPin(webUrl(site.url).origin, false), AI.x));
        };
        btn.oncontextmenu = menu;
        btn.onkeydown = e => { if (e.key === 'ContextMenu' || e.shiftKey && e.key === 'F10') menu(e); };
        const icon = h('img');
        icon.alt = '';
        if (topLayout()) icon.loading = 'lazy';
        icon.onerror = () => { btn.textContent = site.key || site.name[0].toUpperCase(); };
        icon.src = 'chrome://favicon2/?size=32&pageUrl=' + encodeURIComponent(site.url);
        btn.append(icon);
        return btn;
      }));
    }
    const currentTab = pages.find(t => t.active);
    const activeHost = host({ url: currentTab?.pendingUrl || currentTab?.url || '' });
    sites.forEach((site, i) => {
      const match = activeHost && (activeHost === site.host || activeHost.endsWith('.' + site.host));
      const state = match ? 'page' : 'false';
      if (apps.children[i].getAttribute('aria-current') !== state) apps.children[i].setAttribute('aria-current', state);
    });
    // Keep live rows keyed: title updates must not rebuild the whole list or steal focus.
    const { ordered, membership } = orderedRail(pages);
    const old = new Map([...railRows.children].filter(row => row.dataset.id).map(row => [row.dataset.id, row]));
    let cursor = railRows.firstElementChild;
    for (const tab of ordered) {
      const id = String(tab.id);
      if (cursor?.matches('input')) cursor = cursor.nextElementSibling;
      let row = old.get(id);
      if (tab.header) {
        old.delete(id);
        if (tab.header !== cursor) railRows.insertBefore(tab.header, cursor);
        cursor = tab.header.nextElementSibling;
        continue;
      }
      if (!row) {
        row = h('div', 'ocw-rail-row');
        row.dataset.id = id;
        const show = railAction('ocw-rail-tab', 'Open tab', () => chrome.tabs.update(Number(id), { active: true }));
        const remove = railAction('ocw-rail-close', 'Close tab', () => chrome.tabs.remove(Number(id)));
        remove.tabIndex = -1;
        remove.innerHTML = closeTabBtn.innerHTML;
        show.onmouseenter = scheduleRailPreview;
        show.onmouseleave = show.onblur = hideRailPreview;
        show.append(h('span', 'ocw-rail-icon'), h('span', 'ocw-rail-name'));
        row.append(show, remove);
      }
      old.delete(id);
      row.classList.toggle('ocw-in-group', membership.has(tab.id));
      if (cursor !== row) railRows.insertBefore(row, cursor);
      cursor = row.nextElementSibling;
      syncRailRow(row, tab);
    }
    for (const row of old.values()) row.remove();
    if (splitDrag && !splitDrag.target.isConnected) endTabDrag();
    if (previewTarget && !previewTarget.isConnected) hideRailPreview();
    const items = railRows.querySelectorAll('.ocw-rail-tab,.ocw-rail-group');
    const current = railRows.querySelector('[tabindex="0"]') || railRows.querySelector('[aria-current="page"]') || items[0];
    for (const item of items) {
      const index = item === current ? 0 : -1;
      if (item.tabIndex !== index) item.tabIndex = index;
    }
    if (popAnchor && !popAnchor.isConnected && ['group', 'move'].includes(popOwner)) closePop();
  }
  const syncChoices = () => document.querySelectorAll('.ocw-layout-page button:is([data-layout],[data-scheme])').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.layout === appearance.layout || b.dataset.scheme === appearance.scheme));
  });
  // Web pages follow Frost's scheme, not Windows': sites such as WhatsApp pick their theme from prefers-color-scheme,
  // and left on "auto" a light Windows gave them light text under Frost's dark glass. 1 = light, 2 = dark.
  const syncPageScheme = scheme => {
    const prefs = window.vivaldi?.prefs, path = 'vivaldi.PreferredColorScheme', want = scheme === 'light' ? 1 : 2;
    if (!prefs?.get || !prefs.set) return;
    Promise.resolve(prefs.get(path)).then(cur => {
      if (!appearanceDisposed && cur?.value !== want) prefs.set({ path, value: want });
    }).catch(() => {});
  };
  // Frost shows its own "download complete" bubble, so turn off Vivaldi's native Windows toast (it cannot be styled).
  (() => {
    const prefs = window.vivaldi?.prefs, path = 'vivaldi.downloads.notify_on_complete';
    if (!prefs?.get || !prefs.set) return;
    Promise.resolve(prefs.get(path)).then(cur => {
      if (!appearanceDisposed && cur?.value !== false) prefs.set({ path, value: false });
    }).catch(() => {});
  })();
  let initializedLayout = false;
  function applyAppearance(value) {
    if (appearanceDisposed) return;
    const layout = value?.layout === 'd' ? 'd' : 'a';
    const changed = !initializedLayout || appearance.layout !== layout;
    if (initializedLayout && changed) {
      if (popOwner) closePop();
      cancelEdit();
      if (importHelp.open) importHelp.close();
      endTabDrag();
      closeSpPick();
      hideRailPreview();
      railRows.querySelector('input')?.blur();
    }
    initializedLayout = true;
    appearance = { layout, scheme: value?.scheme === 'light' ? 'light' : 'dark' };
    syncPageScheme(appearance.scheme);
    layoutRoot.dataset.ocwLayout = layout;
    layoutRoot.dataset.ocwScheme = appearance.scheme;
    if (changed) {
      // Dismiss against the incoming layout so A releases D's rows and icons.
      dismissRail();
      if (topLayout()) railHead.replaceChildren(tabsTitle, hideTabs);
      else railHead.replaceChildren(railMenu);
      syncRailMode();
      queueMicrotask(() => {
        if (appearanceDisposed) return;
        syncMenuIcon();
        // A offers the empty list too, but only after normal-profile archive initialization.
        const archive = window.__ocwArchBtn;
        if (archive?.firstChild) archive.hidden = !topLayout() && !archive.querySelector('.ocw-arch-n');
        refreshShelf();
        mountStart();
      });
    }
    syncChoices();
    render();
  }
  const onAppearance = (changes, area) => {
    if (area === 'local' && changes[appearanceKey]) {
      appearanceChanged = true;
      applyAppearance(changes[appearanceKey].newValue);
    }
  };
  applyAppearance(appearance);
  chrome.storage.onChanged.addListener(onAppearance);
  chrome.storage.local.get(appearanceKey, data => {
    if (!appearanceChanged && data?.[appearanceKey]) applyAppearance(data[appearanceKey]);
  });
  disposers.push(() => {
    appearanceDisposed = true;
    chrome.storage.onChanged.removeListener(onAppearance);
    for (const el of [rail, railEdge, railToggle, bookmarks, closeTabBtn, copyAddress, copyStatus, activeSlot]) el.remove();
    delete layoutRoot.dataset.ocwLayout;
    delete layoutRoot.dataset.ocwScheme;
    layoutRoot.classList.remove('ocw-rail-folded');
  });

  // ---- Loading line ----
  // The bar has no native progress element, so follow the active tab's status
  // and ease toward 90% until the page completes.
  const loadIn = h('span', 'ocw-load', '<i></i>');
  const loadTop = h('span', 'ocw-load ocw-load-top', '<i></i>');
  document.body.appendChild(loadTop);
  disposers.push(() => { loadIn.remove(); loadTop.remove(); });
  const loadEls = [loadIn, loadTop];
  let loadRevision = 0, loadFade = 0;
  function loadPhase(phase) {
    for (const el of loadEls) el.dataset.load = phase;
  }
  function syncLoad(status) {
    const running = loadIn.dataset.load === 'running';
    if (status === 'loading' && !running) {
      clearTimeout(loadFade);
      if (loadIn.dataset.load) {
        loadPhase('');
        void loadIn.offsetWidth; // Interrupt a previous completion transition.
      }
      loadPhase('running');
    } else if (status === 'complete' && running) {
      loadPhase('complete');
      loadFade = setTimeout(() => {
        loadPhase('fade');
        loadFade = setTimeout(() => loadPhase(''), 320);
      }, 200);
    }
  }
  // Activation already requests a full snapshot. A newer status event wins
  // over any snapshot still in flight, without an extra tabs.get per switch.
  const onLoadUpdated = (id, info, t) => {
    if (!info.status || saving || !t.active || t.windowId !== windowId || isBridgeUrl(t.pendingUrl || t.url)) return;
    ++loadRevision;
    syncLoad(info.status);
  };
  chrome.tabs.onUpdated.addListener(onLoadUpdated);
  powerListeners.push(hidden => {
    ++loadRevision;
    if (hidden && loadIn.dataset.load) {
      clearTimeout(loadFade);
      loadPhase('');
    }
  });
  disposers.push(() => {
    chrome.tabs.onUpdated.removeListener(onLoadUpdated);
    clearTimeout(loadFade);
  });

  // ---- Downloads ----
  const dlBtn = barButton('ocw-dl', 'Downloads',
    '<svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ocw-ring-t" cx="14" cy="14" r="9.1"/>' +
    '<circle class="ocw-ring-a" cx="14" cy="14" r="9.1" pathLength="100" stroke-dasharray="0 100"/>' +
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
          if (usesRail()) return chrome.downloads.show(it.id);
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
      pop.appendChild(menuRow('Show all downloads', 'Ctrl J', () => showManager(2)));
      setHot(keep);
      placePop();
    });
  }
  function syncDl() {
    if (saving) return;
    chrome.downloads.search({ state: 'in_progress' }, items => {
      items = items || [];
      dlActive = items.length;
      syncLibraryDownloads?.(items);
      const done = Date.now() < dlDone || dlBubbleOpen;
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
      if (dlBubbleOpen) placeBubble();
      if (popOwner === 'dl') drawDl();
      dlPollSync();
    });
  }
  dlBtn.addEventListener('click', () => {
    if (dlBubbleOpen) { closeBubble(); return; }
    if (popOwner === 'dl') { closePop(); return; }
    openPop('dl', dlBtn, 300, () => {});
    drawDl();
  });
  // ---- Download-complete bubble: drops from the ring, replaces the native toast ----
  // Interrupted or cancelled downloads never reach it (only state "complete" does).
  const BUBBLE_MS = 6000;
  let dlBubbleOpen = false;
  let bubbleIds = [];
  let bubbleTimer = 0;
  let bubbleGen = 0;
  let bubbleHold = false;
  const bubble = h('div', 'ocw-dl-bubble');
  bubble.hidden = true;
  bubble.setAttribute('role', 'group');
  bubble.setAttribute('aria-label', 'Download complete');
  const bubbleText = h('div', 'ocw-dlb-text');
  bubbleText.setAttribute('role', 'status');
  bubbleText.setAttribute('aria-live', 'polite');
  bubbleText.setAttribute('aria-atomic', 'true');
  const bubbleName = h('span', 'ocw-dlb-name');
  const bubbleDesc = h('span', 'ocw-dlb-desc');
  bubbleText.append(bubbleName, bubbleDesc);
  const bubbleBtn = (cls, label) => { const b = h('button', cls); b.type = 'button'; b.textContent = label; return b; };
  const bubbleOpenBtn = bubbleBtn('ocw-dlb-open', 'Open');
  const bubbleShowBtn = bubbleBtn('ocw-dlb-show', 'Show in folder');
  const bubbleMore = bubbleBtn('ocw-dlb-more', '');
  const bubbleActs = h('div', 'ocw-dlb-acts');
  bubbleActs.append(bubbleOpenBtn, bubbleShowBtn, bubbleMore);
  bubble.append(bubbleText, bubbleActs);
  document.body.appendChild(bubble);
  // Only the document's own focus is unreliable here: a click in the page (a guest view) blurs the UI
  // document while the window stays focused, so ask the window itself and use hasFocus() as a fallback.
  const winFocused = () => new Promise(res => {
    try { chrome.windows.getCurrent(w => res(chrome.runtime.lastError ? document.hasFocus() : !!w?.focused)); }
    catch { res(document.hasFocus()); }
  });
  function placeBubble() {
    if (!dlBubbleOpen) return;
    // Wait for syncDl to mount the ring; if the ring is hidden (very narrow bar), hang from the top-right corner.
    if (!dlBtn.isConnected) { bubble.style.visibility = 'hidden'; return; }
    const r = dlBtn.getBoundingClientRect(), w = bubble.offsetWidth;
    const anchored = r.width > 0;
    const x = anchored ? r.left + r.width / 2 : innerWidth - 28;
    const left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2));
    bubble.style.left = left + 'px';
    bubble.style.top = (anchored ? r.bottom + 10 : 46) + 'px';
    bubble.style.setProperty('--ocw-arrow-x', Math.round(x - left) + 'px');
    bubble.classList.toggle('ocw-dlb-noarrow', !anchored);
    bubble.style.visibility = '';
  }
  function armBubbleTimer() {
    clearTimeout(bubbleTimer);
    bubbleTimer = 0;
    const gen = ++bubbleGen;
    if (!dlBubbleOpen || bubbleHold) return;
    // Not focused: keep the bubble up; the 6 s start once the window regains focus.
    winFocused().then(ok => {
      if (!ok || gen !== bubbleGen || !dlBubbleOpen || bubbleHold) return;
      bubbleTimer = setTimeout(() => { bubbleTimer = 0; closeBubble(); }, BUBBLE_MS);
    });
  }
  function closeBubble() {
    if (!dlBubbleOpen) return;
    dlBubbleOpen = false;
    bubbleIds = [];
    bubbleHold = false;
    bubbleGen++;
    clearTimeout(bubbleTimer);
    bubbleTimer = 0;
    bubble.hidden = true;
    dlDone = 0;
    if (!popOwner) { rootCls.remove('ocw-pop-open'); hideSoon(); }
    syncDl();
  }
  function renderBubble(it, count) {
    const sz = it.fileSize > 0 ? fmtBytes(it.fileSize, it.fileSize) : null;
    bubbleName.textContent = basename(it);
    bubbleName.title = it.filename || '';
    bubbleDesc.textContent = 'Download complete' + (sz ? ' · ' + sz[0] + ' ' + sz[1] : '');
    bubbleMore.hidden = count < 2;
    bubbleMore.textContent = '+' + (count - 1) + ' more';
    bubbleOpenBtn.onclick = () => {
      const show = () => chrome.downloads.show(it.id);
      closeBubble();
      try { chrome.downloads.open(it.id, () => { if (chrome.runtime.lastError) show(); }); } catch { show(); }
    };
    bubbleShowBtn.onclick = () => { closeBubble(); chrome.downloads.show(it.id); };
  }
  function bubbleAdd(id) {
    chrome.downloads.search({ id }, items => {
      const it = items && items[0];
      if (!it || it.state !== 'complete') return;
      bubbleIds = bubbleIds.filter(x => x !== id).concat(id);
      const first = !dlBubbleOpen;
      dlBubbleOpen = true;
      if (first) {
        bubble.style.visibility = 'hidden';
        bubble.hidden = false;
        rootCls.add('ocw-pop-open');
        rootCls.remove('ocw-bar-hidden');
      }
      renderBubble(it, bubbleIds.length);
      placeBubble();
      armBubbleTimer();
      syncDl();
    });
  }
  bubbleMore.addEventListener('click', () => {
    closeBubble();
    openPop('dl', dlBtn, 300, () => {});
    drawDl();
  });
  // Hover or keyboard focus inside the bubble pauses the countdown; leaving restarts the full 6 s.
  const bubbleHoldOn = () => { bubbleHold = true; bubbleGen++; clearTimeout(bubbleTimer); bubbleTimer = 0; };
  const bubbleHoldOff = () => {
    if (bubble.matches(':hover') || bubble.contains(document.activeElement)) return;
    bubbleHold = false;
    armBubbleTimer();
  };
  bubble.addEventListener('mouseenter', bubbleHoldOn);
  bubble.addEventListener('focusin', bubbleHoldOn);
  bubble.addEventListener('mouseleave', bubbleHoldOff);
  bubble.addEventListener('focusout', () => setTimeout(bubbleHoldOff, 0));
  const onBubbleKey = e => { if (e.key === 'Escape' && dlBubbleOpen && !popOwner && !editDialog) closeBubble(); };
  const onBubbleWin = () => { if (dlBubbleOpen && !bubbleTimer && !bubbleHold) armBubbleTimer(); };
  const onBubbleResize = () => placeBubble();
  document.addEventListener('keydown', onBubbleKey, true);
  window.addEventListener('focus', onBubbleWin);
  window.addEventListener('resize', onBubbleResize);
  chrome.windows.onFocusChanged.addListener(onBubbleWin);
  disposers.push(() => {
    document.removeEventListener('keydown', onBubbleKey, true);
    window.removeEventListener('focus', onBubbleWin);
    window.removeEventListener('resize', onBubbleResize);
    chrome.windows.onFocusChanged.removeListener(onBubbleWin);
    clearTimeout(bubbleTimer);
    dlBubbleOpen = false;
    bubble.remove();
    rootCls.remove('ocw-pop-open');
  });
  const onDlCreated = () => { syncLibraryDownloads?.(); syncDl(); };
  const onDlChanged = d => {
    if (d.state || d.filename || d.exists || d.error || d.danger || d.paused) syncLibraryDownloads?.();
    if (d.state && d.state.current === 'complete') {
      dlDone = Date.now() + 4000;
      clearTimeout(dlDoneTimer);
      dlDoneTimer = setTimeout(syncDl, 4100);
      if (popOwner !== 'dl') bubbleAdd(d.id);
    }
    syncDl();
  };
  chrome.downloads.onCreated.addListener(onDlCreated);
  chrome.downloads.onChanged.addListener(onDlChanged);
  // Byte counts do not raise events, so poll, but only while something is downloading.
  let dlPoll = 0;
  function dlPollSync() {
    if (dlActive && !saving && !dlPoll) dlPoll = setInterval(syncDl, 1000);
    else if ((!dlActive || saving) && dlPoll) { clearInterval(dlPoll); dlPoll = 0; }
  }
  disposers.push(() => {
    chrome.downloads.onCreated.removeListener(onDlCreated);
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
    const hit = String(show && sh.total > 0 && !sh.off);
    const hint = show ? (sh.off ? 'Blocking is off for ' + sh.host : sh.total + ' blocked on this page') : '';
    if (shieldBtn.dataset.off !== String(sh.off)) shieldBtn.dataset.off = String(sh.off);
    if (shieldBtn.dataset.hit !== hit) shieldBtn.dataset.hit = hit;
    if (shieldBtn.title !== hint) shieldBtn.title = hint;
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
  async function refreshShield(activatedId) {
    if (saving || appearanceDisposed) return;
    // The window id arrives asynchronously at startup.
    if (windowId == null) { clearTimeout(shTimer); shTimer = setTimeout(refreshShield, 150); return; }
    const my = ++shSeq;
    // Activation also schedules a full tab snapshot. Reuse it only after it
    // settled on the expected tab; unrelated blocker events still query live.
    const current = !pendingRenders && !renderRaf && tabsById.get(activatedId);
    const t = current?.active && current.windowId === windowId && !current.pendingUrl
      ? current : await activeTab();
    if (my !== shSeq || saving || appearanceDisposed) return;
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
  const queueShield = activatedId => {
    clearTimeout(shTimer);
    if (!saving) shTimer = setTimeout(() => refreshShield(activatedId), 120);
  };
  const scheduleShield = () => queueShield();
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
      if (b === undefined || c === undefined) { if (a?.windowId === windowId) queueShield(a.tabId); return; }
      if (c.windowId === windowId && c.active && (b.status || b.url)) scheduleShield();
    };
    powerListeners.push(hidden => {
      if (hidden) { ++shSeq; clearTimeout(shTimer); }
      else refreshShield();
    });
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
  // Read the guest tab, never the settings window or the browser's interface scale.
  let zoomQueue = Promise.resolve();
  function zoomBy(dir, reset = false) {
    const row = pop.querySelector('.ocw-zoom');
    if (!row) return;
    const current = () => row.isConnected && !pop.hidden;
    zoomQueue = zoomQueue.then(async () => {
      if (!current()) return;
      const out = row.querySelector('output');
      try {
        const tab = await activeTab();
        if (!webUrl(tab?.pendingUrl || tab?.url) || !current()) throw Error();
        let z = await nativeCall(chrome.tabs, 'getZoom', tab.id);
        if (!Number.isFinite(z) || !current()) throw Error();
        if (reset || dir) {
          const next = reset ? 0 : dir > 0 ? ZOOMS.find(v => v > z + .005) : ZOOMS.findLast(v => v < z - .005);
          if (next != null && (await activeTab())?.id === tab.id && current()) {
            await nativeCall(chrome.tabs, 'setZoom', tab.id, next);
            z = await nativeCall(chrome.tabs, 'getZoom', tab.id);
          }
        }
        if (!current() || !Number.isFinite(z) || z <= 0) throw Error();
        row.dataset.tab = tab.id;
        out.textContent = zoomLabel(z);
        row.querySelector('[data-d="-1"]').disabled = z <= ZOOMS[0] + .005;
        row.querySelector('[data-d="1"]').disabled = z >= ZOOMS.at(-1) - .005;
        row.querySelector('.ocw-zreset').disabled = false;
        row.removeAttribute('title');
      } catch {
        out.textContent = '—';
        row.title = 'Page zoom is unavailable here';
        for (const b of row.querySelectorAll('button')) b.disabled = true;
      }
    });
  }
  function zoomRow() {
    const r = h('div', 'ocw-pop-row ocw-zoom',
      QI.search + '<span class="ocw-pop-l">Page zoom</span><span class="ocw-zctl">' +
      '<button disabled type="button" class="ocw-zb" data-d="-1" aria-label="Zoom out">−</button>' +
      '<output class="ocw-zv" aria-label="Page zoom level">—</output>' +
      '<button disabled type="button" class="ocw-zb" data-d="1" aria-label="Zoom in">+</button>' +
      '<button disabled type="button" class="ocw-zreset" aria-label="Reset page zoom to default">Reset</button></span>');
    r.setAttribute('role', 'group');
    r.setAttribute('aria-label', 'Page zoom');
    r.addEventListener('mouseenter', () => setHot(popRows().indexOf(r)));
    r.querySelectorAll('.ocw-zb').forEach(b => b.addEventListener('click', () => zoomBy(Number(b.dataset.d))));
    r.querySelector('.ocw-zreset').onclick = () => zoomBy(0, true);
    return r;
  }
  const syncZoom = () => { if (popOwner === 'menu') zoomBy(0); };
  for (const event of [chrome.tabs.onZoomChange, chrome.tabs.onActivated]) {
    event?.addListener(syncZoom);
    disposers.push(() => event?.removeListener(syncZoom));
  }
  // The native importer is a Quick Command, not a public extension API.
  // Never automate its dialog, request credentials or access source profiles.
  const importHelp = h('dialog', 'ocw-import-guide',
    '<h2 id="ocw-import-title">Import from another browser</h2>' +
    '<p id="ocw-import-steps">First, close the browser you are importing from. Then close this guide, press <kbd>F2</kbd> and choose <b>Import from Applications or Files</b>.</p>' +
    '<p id="ocw-import-source">Pick that browser and your profile, then select everything you want to bring over. Include <b>Passwords</b>.</p>' +
    '<p id="ocw-import-note">You will need to sign in to Gmail and other sites once. Browsers cannot share signed-in sessions, but your imported passwords fill in for you.</p>' +
    '<form method="dialog"><button type="submit">Got it</button></form>');
  importHelp.setAttribute('aria-labelledby', 'ocw-import-title');
  importHelp.setAttribute('aria-describedby', 'ocw-import-steps ocw-import-source ocw-import-note');
  importHelp.onkeydown = event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    importHelp.close();
  };
  importHelp.onclose = () => {
    dsRehome();
    importHelp.remove();
    if (!appearanceDisposed && usesRail()) menuAnchor().focus({ preventScroll: true });
  };
  disposers.push(() => { importHelp.onclose = null; importHelp.remove(); });
  // The welcome card opens it in any layout; elsewhere it belongs to the rail menu.
  function showImportHelp(anyLayout = false) {
    if ((!anyLayout && !usesRail()) || importHelp.open) return;
    document.body.append(importHelp);
    importHelp.showModal();
  }
  const frostMark = () => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v16M3 6l14 8M3 14l14-8"/></svg>';
  function drawMenu(page = 'Frost', anchor = menuAnchor()) {
    const go = name => openPop('menu', anchor, Math.min(304, innerWidth - 16), () => drawMenu(name, anchor));
    const add = (name, hint, action, icon) => railItem(name, hint, action, icon || AI.grid);
    const sep = () => pop.append(h('div','ocw-pop-sep'));
    const sub = (name, icon) => add(name, '›', () => go(name), icon);
    const keys = (name, combo, icon) => add(name, combo, () => {
      // Vivaldi handles privileged shortcuts itself; never simulate key presses on a guest.
      document.querySelector('#webview-container .active webview')?.focus();
      window.__ocwSites?.toast({ title: 'Press ' + combo + ' for ' + name, ttl: 4000 });
    },icon);
    pop.setAttribute('aria-label', page);
    const heading = h('div','ocw-menu-heading',frostMark());
    heading.append(document.createTextNode(page));
    pop.append(heading);
    if (page !== 'Frost') add('Back', '‹', () => go(page === 'More tools' ? 'Tools' : 'Frost'), AI.undo);
    if (page === 'Frost') {
      add('New tab', 'Ctrl+T', newTab, AI.plus);
      add('New window', 'Ctrl+N', () => chrome.windows.create({}), AI.win);
      add('New private window', 'Ctrl+Shift+N', () => chrome.windows.create({incognito:true}), AI.ghost);
      sep();
      sub('Library', library.innerHTML); sub('Tabs & workspaces', AI.grid); sub('Tools', AI.puzzle);
      sep();
      pop.append(zoomRow());
      syncZoom();
      const game = menuRow('Gaming mode', gaming ? 'On' : 'Off', () => {
        toggleGaming(anchor);
        if (anchor.isConnected && !gameIntro) anchor.focus({ preventScroll: true });
      });
      game.classList.add('ocw-gaming-toggle');
      game.setAttribute('role', 'menuitemcheckbox');
      game.setAttribute('aria-checked', String(gaming));
      game.title = 'This window only. No glass blur or Frost animations; pauses page tint, new previews and audio animations.';
      game.insertAdjacentHTML('afterbegin', GAME_SVG);
      pop.append(game);
      add('Settings', 'Ctrl+F12', () => openUrl('vivaldi://settings'), AI.gear);
      add('Help', 'F1', () => openUrl('https://help.vivaldi.com/'), QI.globe);
      add('Exit', '', () => clickNative('.window-buttongroup .window-close'), AI.out);
    } else if (page === 'Library') {
      add('Bookmarks', 'Ctrl+B', () => showManager(0,anchor), QI.star);
      add('History', 'Ctrl+H', () => showManager(1,anchor), QI.clock);
      add('Downloads', 'Ctrl+J', () => showManager(2,anchor), AI.down);
      add('Read later', '', () => window.__ocwArch?.open(), AI.archive);
      sep();
      add(shelfHidden ? 'Show bookmarks bar' : 'Hide bookmarks bar', '', () => chrome.storage.local.set({[shelfHiddenKey]: !shelfHidden}), QI.star);
      add(showPresets ? 'Hide preset bookmarks' : 'Show preset bookmarks', '', () => chrome.storage.local.set({[presetKey]: !showPresets}), QI.star);
    } else if (page === 'Tabs & workspaces') {
      add('Open tabs','F6', () => { if (topLayout()) toggleTabsPanel(); else { peekRail(); panelEntry().focus(); } },AI.grid);
      add('Reopen closed tab','Ctrl+Shift+T', () => chrome.sessions.restore(),AI.undo);
      add('Workspaces','›', () => window.__ocwWs?.openPicker(),AI.grid);
      add('All tabs','', openSwitcher, AI.win);
      add('Close tab','Ctrl+W', () => closeTabBtn.click(),AI.x);
      sep(); splitMenu();
    } else if (page === 'Tools') {
      keys('Find in page','Ctrl+F', QI.search);
      add('Print…','Ctrl+P',async () => {
        const t = await activeTab();
        if (t && webUrl(t.url)) chrome.scripting.executeScript({target:{tabId:t.id}, func:() => window.print()}).catch(() => {});
      }, AI.win);

      if (window.vivaldi?.utilities?.savePage && webUrl(splitActive()?.url)) {
        add('Save page as…','Ctrl+S', () => {
          const t = splitActive();
          if (t && webUrl(t.url)) vivaldi.utilities.savePage(t.id);
        }, AI.down);
      } else keys('Save page as…','Ctrl+S', AI.down);
      add('Extensions','›', () => window.__ocwExt ? window.__ocwExt.open() : openUrl('vivaldi://extensions'), AI.puzzle);
      add('Import browser data…','Guide',showImportHelp,AI.down);
      if (window.vivaldi?.devtoolsPrivate?.toggleDevtools && webUrl(splitActive()?.url))
        add('Developer tools','F12', () => vivaldi.devtoolsPrivate.toggleDevtools(windowId,'default'), AI.gear);
      else keys('Developer tools','F12',AI.gear);
      sub('More tools', AI.grid);
    } else {
      add('Command palette','Ctrl+K', openQs,QI.search);
      add('Notes','Alt+N', () => window.__ocwNotes?.open(),AI.note);
      if (window.__ocwAi?.enabled()) add('AI panel','Alt+Shift+A', () => window.__ocwAi.toggle(),AI.spark);
      add('Sound mixer','', () => window.__ocwSndBtn?.click(),AI.spk);
      add('Ads and trackers…','', () => { openPop('shield',anchor,290,()=>{}); drawShield(); },AI.gear);
      add('Change wallpaper…','', () => start.querySelector('.ocw-st-wallctl input')?.click(), QI.globe);
      add('All shortcuts','?', () => window.__ocwKeys?.open(),AI.grid);
    }
  }
  const originalMenuIcon = moreBtn.innerHTML;
  function syncMenuLabel() {
    for (const button of [moreBtn, railMenu]) {
      button.title = gaming ? 'Frost menu · Gaming mode on' : 'Frost menu';
      button.setAttribute('aria-label', button.title);
    }
  }
  // ---- Gaming mode: this window only, never persisted. The first activation explains itself in a card. ----
  // CSS (":root.ocw-gaming", last block of custom.css) removes glass blur and Frost animations; the
  // pauses (page tint, previews, audio meters) read `gaming` directly. Tabs and media are never touched.
  // The "seen" flag is profile-wide. The UI document has no localStorage, so it lives in chrome.storage.local.
  const GAME_SEEN_KEY = 'ocw-gaming-intro';
  const GAME_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 4h6q2 0 2.5 2l1 5q0 2-2 1.5L10 10H6l-2.5 2.5Q1.5 13 1.5 11l1-5Q3 4 5 4ZM4 7h3M5.5 5.5v3M10 7.5h.1M12 6h.1"/></svg>';
  let gameSeen = false, gameIntro = null;
  chrome.storage.local.get(GAME_SEEN_KEY, d => { if (!chrome.runtime.lastError) gameSeen = !!d?.[GAME_SEEN_KEY]; });
  const onGameSeen = (changes, area) => { if (area === 'local' && changes[GAME_SEEN_KEY]) gameSeen = !!changes[GAME_SEEN_KEY].newValue; };
  chrome.storage.onChanged.addListener(onGameSeen);
  // Bar indicator: next to the Frost mark (top bar: fixed beside it; sidebar: right after it in the rail head).
  const gamePill = h('button', 'ocw-game-pill', GAME_SVG + '<i aria-hidden="true"></i>');
  gamePill.type = 'button';
  gamePill.hidden = true;
  gamePill.title = 'Gaming mode on — click to turn off';
  gamePill.setAttribute('aria-label', gamePill.title);
  gamePill.addEventListener('click', () => {
    const back = menuAnchor();
    setGaming(false);
    if (back?.isConnected) back.focus({ preventScroll: true });
  });
  function syncGamePill() {
    gamePill.hidden = !gaming;
    if (!gaming) return;
    if (topLayout()) {
      const browser = document.getElementById('browser');
      if (browser && gamePill.parentElement !== browser) browser.append(gamePill);
    } else if (railMenu.parentElement === railHead && railMenu.nextElementSibling !== gamePill) railMenu.after(gamePill);
  }
  function setGaming(on) {
    if (gaming === on) return;
    gaming = on;
    rootCls.toggle('ocw-gaming', gaming);
    syncMenuLabel();
    syncGamePill();
    window.dispatchEvent(new Event('ocw-frame-change'));
  }
  function toggleGaming(anchor) {
    if (gaming) setGaming(false);
    else if (gameSeen) setGaming(true);
    else showGamingIntro(anchor);
  }
  // Centered card over a dimmed window. "Turn on" marks it seen and enables; "Not now", Esc and the
  // dim layer only close it, so it shows again next time.
  function showGamingIntro(anchor) {
    if (gameIntro || appearanceDisposed) return;
    const row = (icon, title, text) => '<li><span class="ocw-gi-ic" aria-hidden="true">' + icon + '</span><span class="ocw-gi-tx"><b>' + title + '</b><small>' + text + '</small></span></li>';
    const el = h('dialog', 'ocw-gi',
      '<span class="ocw-gi-badge" aria-hidden="true">' + GAME_SVG + '</span>' +
      '<h2 id="ocw-gi-title">Gaming mode</h2>' +
      '<p id="ocw-gi-sub">Lighter Frost while you play or stream.</p>' +
      '<ul class="ocw-gi-rows">' +
        row('<svg viewBox="0 0 16 16"><path d="M8 2.2s4.3 4.2 4.3 7.3a4.3 4.3 0 0 1-8.6 0C3.7 6.4 8 2.2 8 2.2Z"/></svg>', 'No glass blur', 'Menus and panels go solid. Frees the most GPU.') +
        row('<svg viewBox="0 0 16 16"><path d="M1.8 9.5c1.3-4.6 2.6-4.6 3.9 0s2.6 4.6 3.9 0 2.6-4.6 3.9 0"/></svg>', 'No Frost animations', 'Panels and menus open instantly.') +
        row('<svg viewBox="0 0 16 16"><path d="M5.5 3.5v9M10.5 3.5v9"/></svg>', 'Pauses background work', 'Page tint, tab previews and audio meters stop.') +
      '</ul>' +
      '<p id="ocw-gi-note">Videos and music keep playing. This window only.</p>' +
      '<div class="ocw-gi-actions"><button type="button" class="ocw-gi-no">Not now</button><button type="button" class="ocw-gi-yes" autofocus>Turn on</button></div>');
    el.setAttribute('aria-labelledby', 'ocw-gi-title');
    el.setAttribute('aria-describedby', 'ocw-gi-sub ocw-gi-note');
    const no = el.querySelector('.ocw-gi-no'), yes = el.querySelector('.ocw-gi-yes');
    let done = false;
    const close = enable => {
      if (done) return;
      done = true;
      gameIntro = null;
      removeEventListener('keydown', onKey, true);
      if (enable) { gameSeen = true; chrome.storage.local.set({ [GAME_SEEN_KEY]: true }); }
      el.close();
      el.remove();
      if (anchor?.isConnected) anchor.focus({ preventScroll: true });
      if (enable) setGaming(true);
    };
    // Keep Tab inside the card (two stops) and let Esc cancel even if another handler would swallow it.
    const onKey = e => {
      if (done || !el.isConnected) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(false); }
      if (e.key !== 'Tab') return;
      e.preventDefault(); e.stopPropagation();
      const at = [no, yes].indexOf(document.activeElement);
      (at < 0 ? (e.shiftKey ? yes : no) : at ? no : yes).focus();
    };
    el.addEventListener('cancel', e => { e.preventDefault(); close(false); });
    el.addEventListener('click', e => {
      if (e.target !== el) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(false);
    });
    no.addEventListener('click', () => close(false));
    yes.addEventListener('click', () => close(true));
    addEventListener('keydown', onKey, true);
    gameIntro = { abort: () => close(false) };
    document.body.append(el);
    el.showModal();
    yes.focus({ preventScroll: true });
  }
  disposers.push(() => {
    gameIntro?.abort();
    chrome.storage.onChanged.removeListener(onGameSeen);
    gamePill.remove();
    rootCls.remove('ocw-gaming');
  });
  // ---- One-time "How should the tabs panel open?" card. Seen flag and choice are profile-wide. ----
  let panelIntro = null, panelIntroTimer = 0;
  function showPanelModeIntro() {
    if (panelIntro || appearanceDisposed) return;
    const mini = over => '<svg class="ocw-pm-mini" viewBox="0 0 200 120" aria-hidden="true" focusable="false">' +
      '<rect width="200" height="120" rx="8" fill="#0d0e14"/><path d="M0 8a8 8 0 0 1 8-8h184a8 8 0 0 1 8 8v6H0Z" fill="#fff" fill-opacity=".05"/>' +
      '<rect x="' + (over ? 6 : 64) + '" y="20" width="' + (over ? 188 : 130) + '" height="94" rx="5" fill="#2a2c34"/>' +
      '<g fill="#fff" fill-opacity=".14"><rect x="' + (over ? 18 : 76) + '" y="32" width="' + (over ? 96 : 70) + '" height="6" rx="3"/><rect x="' + (over ? 18 : 76) + '" y="46" width="' + (over ? 140 : 100) + '" height="6" rx="3"/><rect x="' + (over ? 18 : 76) + '" y="60" width="' + (over ? 120 : 84) + '" height="6" rx="3"/></g>' +
      (over ? '<defs><filter id="ocw-pm-sh" x="-30%" y="-10%" width="170%" height="130%"><feDropShadow dx="6" dy="0" stdDeviation="6" flood-color="#000" flood-opacity=".55"/></filter></defs>' : '') +
      '<rect x="0" y="14" width="54" height="106" fill="#1f2129"' + (over ? ' filter="url(#ocw-pm-sh)"' : '') + '/>' +
      '<g fill="#fff" fill-opacity=".22"><rect x="8" y="26" width="38" height="5" rx="2.5" fill="#b1c4ff" fill-opacity=".6"/><rect x="8" y="40" width="30" height="5" rx="2.5"/><rect x="8" y="54" width="34" height="5" rx="2.5"/><rect x="8" y="68" width="26" height="5" rx="2.5"/></g>' +
      (over ? '' : '<path d="M56 98h5m-2-3 3 3-3 3" fill="none" stroke="#b1c4ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>') + '</svg>';
    const tile = (value, title, text) => '<button type="button" class="ocw-pm-tile" role="radio" data-pmode="' + value + '">' + mini(value === 'over') +
      '<b>' + title + '</b><small>' + text + '</small></button>';
    const el = h('dialog', 'ocw-pm',
      '<h2 id="ocw-pm-title">How should the tabs panel open?</h2>' +
      '<p id="ocw-pm-sub">You can change this later in Settings.</p>' +
      '<div class="ocw-pm-tiles" role="radiogroup" aria-labelledby="ocw-pm-title">' +
        tile('push', 'Push the page', 'The page moves aside') + tile('over', 'Over the page', 'The page stays put') + '</div>' +
      '<button type="button" class="ocw-pm-done">Done</button>');
    el.setAttribute('aria-labelledby', 'ocw-pm-title');
    el.setAttribute('aria-describedby', 'ocw-pm-sub');
    const tiles = [...el.querySelectorAll('.ocw-pm-tile')], done = el.querySelector('.ocw-pm-done');
    let choice = panelOver ? 'over' : 'push', closed = false;
    const paint = () => tiles.forEach(t => {
      const on = t.dataset.pmode === choice;
      t.setAttribute('aria-checked', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    const pick = (t, focus) => { choice = t.dataset.pmode; paint(); if (focus) t.focus({ preventScroll: true }); };
    const close = (save, silent) => {
      if (closed) return;
      closed = true;
      panelIntro = null;
      removeEventListener('keydown', onKey, true);
      if (!silent) chrome.storage.local.set(save ? { [PANEL_SEEN_KEY]: true, [PANEL_MODE_KEY]: choice } : { [PANEL_SEEN_KEY]: true });
      if (save) setPanelMode(choice === 'over');
      el.close();
      el.remove();
    };
    // Esc keeps the current choice (Push by default) and still counts as seen.
    const onKey = e => {
      if (closed || !el.isConnected) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(false); }
      if (e.key === 'Tab') {
        e.preventDefault(); e.stopPropagation();
        const stops = [tiles.find(t => t.tabIndex === 0), done], at = stops.indexOf(document.activeElement);
        stops[(at < 0 ? (e.shiftKey ? 1 : 0) : at ? 0 : 1)].focus();
        return;
      }
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const at = tiles.indexOf(document.activeElement);
      if (!step || at < 0) return;
      e.preventDefault(); e.stopPropagation();
      pick(tiles[(at + step + tiles.length) % tiles.length], true);
    };
    el.addEventListener('cancel', e => { e.preventDefault(); close(false); });
    tiles.forEach(t => t.addEventListener('click', () => pick(t, true)));
    done.addEventListener('click', () => close(true));
    paint();
    addEventListener('keydown', onKey, true);
    panelIntro = { abort: () => close(false, true) };
    document.body.append(el);
    el.showModal();
    tiles.find(t => t.tabIndex === 0).focus({ preventScroll: true });
  }
  // Shown once per profile, never on top of the welcome card, the intro or another dialog: retry until they are gone.
  const onPanelSeen = (changes, area) => { if (area === 'local' && changes[PANEL_SEEN_KEY]?.newValue) { clearTimeout(panelIntroTimer); panelIntro?.abort(); } };
  chrome.storage.onChanged.addListener(onPanelSeen);
  function schedulePanelIntro(delay) {
    clearTimeout(panelIntroTimer);
    panelIntroTimer = setTimeout(() => {
      if (appearanceDisposed) return;
      if (document.querySelector('dialog[open],.ocw-fr,.ocw-intro,.ocw-boot') || !document.hasFocus()) return schedulePanelIntro(2500);
      chrome.storage.local.get(PANEL_SEEN_KEY, d => {
        if (chrome.runtime.lastError || appearanceDisposed || d?.[PANEL_SEEN_KEY]) return;
        if (document.querySelector('dialog[open],.ocw-fr,.ocw-intro')) return schedulePanelIntro(2500);
        showPanelModeIntro();
      });
    }, delay);
  }
  chrome.windows.getCurrent(w => {
    if (chrome.runtime.lastError || appearanceDisposed || w?.incognito !== false || w.type !== 'normal' || chrome.extension?.inIncognitoContext) return;
    schedulePanelIntro(4000);
  });
  disposers.push(() => {
    clearTimeout(panelIntroTimer);
    panelIntro?.abort();
    chrome.storage.onChanged.removeListener(onPanelSeen);
  });
  function syncMenuIcon() {
    const d = usesRail();
    moreBtn.innerHTML = topLayout() ? LOGO.replaceAll('ocw-set-lg', 'ocw-top-lg') : d ? '' : originalMenuIcon;
    syncMenuLabel();
    syncGamePill();
    moreBtn.removeAttribute('aria-expanded');
  }
  moreBtn.addEventListener('click', () => {
    if (usesRail()) return showRailMenu(moreBtn);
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
    if (g.length > MAX_TILES) return;
    // The rest are rewritten together under a fresh id so Vivaldi rebuilds the mosaic for the new size.
    const rest = g.filter(y => y.id !== id), tid = crypto.randomUUID(), layout = groupLayout(rest.length, tg);
    await Promise.all([setExt(id, { tiling: undefined }),
      ...rest.map((x, i) => setExt(x.id, { tiling: { ...tilingOf(x), id: tid, layout, index: i } }))]);
  }
  // `stacked` puts the first tab on top of the second instead of beside it.
  async function splitTabs(leftId, rightId, stacked = false) {
    if (usesRail()) return requestPair(tabsById.get(leftId), tabsById.get(rightId), stacked ? 'bottom' : 'right');
    if (leftId == null || rightId == null || leftId === rightId) return false;
    let tabs = await queryTabs();
    await leaveTiles(tabs, leftId);
    tabs = await queryTabs();
    await leaveTiles(tabs, rightId);
    const tid = crypto.randomUUID();
    const layout = stacked ? 'column' : 'row';
    await setExt(leftId, { tiling: { layout, type: 'selection', id: tid, index: 0 } });
    await setExt(rightId, { tiling: { layout, type: 'selection', id: tid, index: 1 } });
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
    if (usesRail()) return splitOrPick();
    const tabs = await queryTabs();
    const cur = tabs.find(t => t.active);
    if (!cur) return false;
    const curTg = tilingOf(cur);
    const ok = t => t.id !== cur.id && !isInternalView(t) && !(curTg && tilingOf(t) && tilingOf(t).id === curTg.id);
    let other = mru.map(id => tabs.find(t => t.id === id)).find(t => t && ok(t));
    if (!other) other = tabs.find(t => t.index === cur.index + 1 && ok(t)) || tabs.find(t => t.index === cur.index - 1 && ok(t));
    return other ? splitTabs(cur.id, other.id) : false;
  }
  // ---- Split exit mask ------------------------------------------------------
  // Leaving split makes Vivaldi remount the active page (the guest keeps its state), and the content area
  // stays black until that guest repaints at the new width: ~0.1 s on light pages, up to ~1 s on YouTube.
  // Frost cannot avoid the remount, so it hides the gap: a loading card (page colour + Frost mark) grows from
  // the active half into the full content area, is held until the guest reports the full size, then fades away.
  const SPLIT_MASK = { grow: 300, fade: 160, capture: 150, cap: 2000, poll: 50, settle: 2, unsplit: 800 };
  let splitMask = null;
  const stopSplitMask = fast => { try { splitMask?.stop(fast); } catch { /* the mask never breaks an exit */ } };
  disposers.push(() => stopSplitMask(true));
  async function maskSplitExit(activeId) {
    try {
      stopSplitMask(true);
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const views = [...document.querySelectorAll(SPLIT_VIEW)];
      const view = views.find(v => v.dataset.id === String(activeId));
      const gate = window.__ocwCapGate;
      if (appearanceDisposed || document.hidden || views.length < 2 || !view || (gate && Date.now() < gate.tint)) return;
      const from = view.getBoundingClientRect();
      const rects = views.map(v => v.getBoundingClientRect());
      const to = {
        left: Math.min(...rects.map(r => r.left)), top: Math.min(...rects.map(r => r.top)),
        right: Math.max(...rects.map(r => r.right)), bottom: Math.max(...rects.map(r => r.bottom)),
      };
      to.width = to.right - to.left; to.height = to.bottom - to.top;
      if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return;
      // A stacked pair keeps its width and only gains height on exit, so the guest is probed on that axis.
      const tall = Math.abs(from.width - to.width) < 2 && to.height > from.height + 2;
      const dim = tall ? 'innerHeight' : 'innerWidth', fromSize = tall ? from.height : from.width, toSize = tall ? to.height : to.width;
      const probe = (el, ms) => Promise.race([
        new Promise(res => { try { el.executeScript({ code: dim }, r => res(Array.isArray(r) ? r[0] : undefined)); } catch { res(undefined); } }),
        sleep(ms).then(() => undefined),
      ]);
      const w0 = await probe(view.querySelector('webview'), SPLIT_MASK.capture);
      if (!view.isConnected) return;
      const el = h('div', 'ocw-split-mask');
      const box = r => { el.style.left = r.left + 'px'; el.style.top = r.top + 'px'; el.style.width = r.width + 'px'; el.style.height = r.height + 'px'; };
      box(from);
      document.body.append(el);
      const reduce = gaming || matchMedia('(prefers-reduced-motion: reduce)').matches;
      let grown = Promise.resolve();
      // Every leaving tile is covered by its own page-colour card from the start (under the growing one), so nothing
      // ever shows the black remount; they go away together with the card. The mark only shows after 150 ms.
      const leaving = views.filter(v => v !== view).map(v => {
        const c = h('div', 'ocw-split-mask ocw-tile-card'), r = rects[views.indexOf(v)];
        Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        el.before(c);
        return c;
      });
      const markTimer = reduce ? 0 : setTimeout(() => el.setAttribute('data-mark', ''), MARK_MS);
      if (reduce) box(to);
      else {
        // Geometry, not a scale: the Frost mark in the middle must not stretch while the card grows.
        const px = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        const grow = el.animate([px(from), px(to)], { duration: SPLIT_MASK.grow, easing: TILE_EASE, fill: 'forwards' });
        grown = grow.finished.catch(() => {});
      }
      let stopped = false, capTimer = 0;
      const ctl = {
        stop(fast) {
          if (stopped) return;
          stopped = true;
          clearTimeout(capTimer);
          clearTimeout(markTimer);
          if (splitMask === ctl) splitMask = null;
          if (fast || gaming) { leaving.forEach(c => c.remove()); return el.remove(); }
          for (const c of [el, ...leaving]) c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SPLIT_MASK.fade, fill: 'forwards' }).finished
            .catch(() => {}).then(() => c.remove());
        },
      };
      splitMask = ctl;
      capTimer = setTimeout(() => ctl.stop(false), SPLIT_MASK.cap);
      // Hold until the re-mounted guest has reported the full width a few times in a row, or the cap passes.
      (async () => {
        const t0 = performance.now();
        const want = w0 > 0 ? w0 * toSize / fromSize : toSize;
        let full = 0;
        try {
          while (!stopped && performance.now() - t0 < SPLIT_MASK.cap) {
            await sleep(SPLIT_MASK.poll);
            if (stopped) return;
            const pv = document.querySelector('.webpageview[data-id="' + activeId + '"]');
            if (pv?.classList.contains('tiled')) {
              // The write never untiled it (the exit failed or was undone): do not leave a stale card over live tiles.
              if (performance.now() - t0 > SPLIT_MASK.unsplit) return ctl.stop(true);
              continue;
            }
            const wv = pv?.querySelector('webview');
            const w = wv ? await probe(wv, 300) : undefined;
            full = typeof w === 'number' && Math.abs(w - want) <= Math.max(16, want * 0.02) ? full + 1 : 0;
            if (full > SPLIT_MASK.settle) break;
          }
          await grown;
        } catch { /* fall through: always remove */ }
        ctl.stop(false);
      })();
    } catch { stopSplitMask(true); }
  }
  async function closeSplit() {
    if (usesRail()) return requestPair(splitActive(), null, 'exit', splitActive());
    const cur = await currentTab();
    const tg = cur && tilingOf(cur);
    if (!tg) return false;
    const tabs = await queryTabs();
    await maskSplitExit(cur.id);
    await Promise.all(groupOf(tabs, tg).map(x => setExt(x.id, { tiling: undefined })));
    return true;
  }
  // x on a card: that half leaves the split and the other tab stays active.
  async function closeHalf(id) {
    if (usesRail()) {
      const t = tabsById.get(id), tg = t && liveTile(t);
      const group = tg ? groupOf([...tabsById.values()], tg) : [];
      if (group.length > 2) return requestPair(splitActive(), null, 'remove', t);
      // Removing one of two tiles leaves the other one: the same as keeping it, so the view lands on that page.
      const other = group.find(x => x.id !== id);
      return other ? keepHalf(other.id) : requestPair(splitActive(), null, 'exit', t);
    }
    const tabs = await queryTabs();
    const t = tabs.find(x => x.id === id);
    const tg = t && tilingOf(t);
    if (!tg) return;
    const other = groupOf(tabs, tg).find(x => x.id !== id);
    // Only the active tile can be captured, so the mask needs the remaining tab to be the active one.
    if (other?.active && groupOf(tabs, tg).length <= 2) await maskSplitExit(other.id);
    await leaveTiles(tabs, id);
    if (other) chrome.tabs.update(other.id, { active: true });
  }
  // Keep one half and leave the split. The mask (and the kept page) need the kept tab to be the active one.
  async function keepHalf(keepId) {
    const tg = tilingOf(tabsById.get(keepId) || {});
    if (!tg || !splitActive()) return false;
    if (splitActive().id !== keepId) {
      await nativeCall(chrome.tabs, 'update', keepId, { active: true }).catch(() => {});
      for (let i = 0; i < 20 && splitActive()?.id !== keepId; i++) await new Promise(r => setTimeout(r, 25));
      if (splitActive()?.id !== keepId) return false;
    }
    return closeSplit();
  }
  // Flip the pair between side by side and stacked. Only tiling data changes; the pages are not reloaded.
  async function rotateSplit() {
    if (usesRail()) {
      const t = splitActive();
      return t && tilingOf(t) ? requestPair(t, null, 'rotate', t) : false;
    }
    const tabs = await queryTabs();
    const cur = tabs.find(t => t.active);
    const tg = cur && tilingOf(cur);
    const g = tg ? groupOf(tabs, tg) : [];
    if (g.length < 2 || g.length > MAX_TILES) return false;
    const id = crypto.randomUUID(), layout = rotatedLayout(tg, g.length);
    await Promise.all(g.map(x => setExt(x.id, { tiling: { ...tilingOf(x), id, layout } })));
    return true;
  }
  async function swapSides(id) {
    if (usesRail()) return requestPair(splitActive(), null, 'swap', tabsById.get(id));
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
    if (usesRail()) return requestPair(splitActive(), tabsById.get(newId), 'replace', tabsById.get(oldId));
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
    if (usesRail()) return splitChoice(tabsById.get(id), anchor);
    closeSpPick();
    const tabs = await queryTabs();
    const me = tabs.find(x => x.id === id);
    const tg = me && tilingOf(me);
    if (!tg) return;
    const inSet = new Set(groupOf(tabs, tg).map(x => x.id));
    const rank = x => { const i = mru.indexOf(x.id); return i < 0 ? 999 + x.index : i; };
    const pool = tabs.filter(x => !inSet.has(x.id) && !isInternalView(x)).sort((a, b) => rank(a) - rank(b));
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
    if (usesRail()) {
      const active = splitActive(), tile = active && tilingOf(active);
      if (!tile) return splitChoice();
      const members = groupOf([...tabsById.values()], tile);
      // Three tiles have no single "other half": the shortcut adds a tab; four are full.
      if (members.length > 2) return members.length < MAX_TILES ? splitChoice(null, railToggle, 'add') : false;
      const other = members.find(t => !t.active);
      if (other) return splitChoice(other);
      return false;
    }
    return false;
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
  // Rail layouts only: add a tab at the end of the active group, or take one out of it.
  const addTile = id => usesRail() ? requestPair(splitActive(), tabsById.get(id), 'add', splitActive()) : Promise.resolve(false);
  const removeTile = id => usesRail() ? requestPair(splitActive(), null, 'remove', tabsById.get(id)) : Promise.resolve(false);
  window.__ocwSplit = { split: splitTabs, splitWithRecent, splitOrPick, replace: replaceHalf, pick: openSpPick, close: closeSplit, closeHalf, keep: keepHalf, add: addTile, remove: removeTile, rotate: rotateSplit, swap: swapSides, focus: focusSide, mru: () => mru.slice() };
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
  const onVivKey = (win, combo) => {
    if (win !== windowId) return;
    if (splitDrag && (combo === 'Esc' || combo === 'Escape')) splitDrag.cancel();
    else if (combo === 'F6' && topLayout() && !popOwner) toggleTabsPanel();
    else runCombo(combo);
  };
  try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onVivKey); } catch { /* no forwarded shortcuts */ }
  disposers.push(() => {
    document.removeEventListener('keydown', onSplitKey, true);
    try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onVivKey); } catch { /* ignore */ }
  });
  window.__ocwSplitKeys = Object.keys(SPLIT_KEYS);
  disposers.push(() => { delete window.__ocwSplitKeys; });

  const SPLIT_VIEW = '#webpage-stack > .tiled.visible .webpageview.tiled[data-id]';
  // Native Vivaldi owns the divider and its drag handle. Frost adds hover affordances over a live split of 2 to 4 tiles:
  // a chip pair on every tile (keep only this tile, or remove it), revealed from a hot strip on the top edge,
  // and a swap button on the divider of a two-tile split.
  // `target` is an element or a function returning the elements to show; `held` keeps them shown while true.
  function hoverFade(target, delay, held) {
    let timer = 0;
    const each = fn => { for (const el of [].concat(typeof target === 'function' ? target() : target)) fn(el); };
    return {
      show() { clearTimeout(timer); timer = 0; each(el => el.setAttribute('data-show', '')); },
      hide(now) {
        if (now) { clearTimeout(timer); timer = 0; each(el => el.removeAttribute('data-show')); return; }
        if (timer) return;
        const tick = () => {
          timer = 0;
          if (held?.()) timer = setTimeout(tick, delay);
          else each(el => el.removeAttribute('data-show'));
        };
        timer = setTimeout(tick, delay);
      },
    };
  }
  const CHIP_FADE_MS = 1200;
  // Divider button swaps the two halves (left/right or top/bottom); rotating lives in the split menu.
  const splitRot = railAction('ocw-split-rot', 'Swap sides', () => { const t = splitActive(); return t && swapSides(t.id); });
  splitRot.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5.5h10m0 0L10 3m2.5 2.5L10 8M13.5 10.5h-10m0 0L6 8m-2.5 2.5L6 13"/></svg>';
  // One entry per tile: { view, id, edge (hot strip on its top edge), handle (dot handle that opens the chips), group (chip pair), dim (preview overlay) },
  // in reading order. Pages swallow pointer events, so each tile's top strip is where the UI sees the pointer, and
  // only the tile under the pointer shows its chips.
  let splitTiles = [], splitViews = [], splitIds = null, splitStacked = false, splitGeo = null, hotTile = null;
  const tileEls = () => splitTiles.flatMap(t => [t.edge, t.handle, t.group, t.dim]);
  const chipFade = hoverFade(() => hotTile ? [hotTile.group] : [], CHIP_FADE_MS, () => splitTiles.some(t => t.group.matches(':focus-within')));
  const rotFade = hoverFade(splitRot, 300);
  // Moving straight from a chip onto a page may not send pointerleave here, so hover is also re-checked while shown.
  // Hover can also stay stuck on a chip after the pointer left for a page, so a long pause in UI pointer moves
  // counts as leaving (keyboard focus still holds the chips).
  let chipWatch = 0, uiMoveAt = 0, chipOpenAt = 0;
  const CHIP_IDLE_MS = 4000;
  // The chips open on a click of the pill, so only the chip group itself (or keyboard focus) holds them open.
  const chipHovered = () => splitTiles.some(t => t.group.matches(':focus-within')) ||
    performance.now() - chipOpenAt < 1500 ||
    performance.now() - uiMoveAt < CHIP_IDLE_MS && splitTiles.some(t => t.group.matches(':hover'));
  const showChips = chipFade.show;
  // A tile's handle gives way to its chips (same spot) and comes back when they fade.
  const handleSync = new MutationObserver(recs => {
    for (const r of recs) {
      const t = splitTiles.find(x => x.group === r.target);
      if (!t) continue;
      t.handle.toggleAttribute('data-hide', t.group.hasAttribute('data-show'));
      if (r.oldValue === null && t.group.hasAttribute('data-show')) growChips(t.group);
    }
  });
  // M7a: the pill grows into the chip bar: the bar opens from the pill's size while the pill fades, then the chips
  // fade in. Only the bar's width and height animate; its own state stays the CSS fade.
  function growChips(group) {
    if (motionOff()) return;
    const w = group.offsetWidth, ht = group.offsetHeight;
    if (!w || !ht) return;
    const box = { boxSizing: 'border-box', overflow: 'hidden' };
    group.animate([{ ...box, width: '36px', height: '14px' }, { ...box, width: w + 'px', height: ht + 'px' }], { duration: 160, easing: TILE_EASE });
    for (const k of group.children) k.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 160, easing: 'ease-out', fill: 'backwards' });
  }
  // Shows the chips of one tile; moving to another tile hands them over at once.
  // Tiles can move without resizing (a pushed panel, a layout change), so the chips are placed again as they appear.
  const showTileChips = tile => {
    if (hotTile !== tile) {
      hotTile?.group.removeAttribute('data-show');
      undim();
      hotTile = tile;
      positionSplitUi();
    } else if (!tile.group.hasAttribute('data-show')) positionSplitUi();
    chipFade.show();
  };
  // The pill shows (data-near on the handle) only while the pointer is in that tile's zone: its top strip or its
  // handle box. A pointer that jumps onto a page sends no leave, so the same idle fallback as the chips applies.
  let nearTile = null, nearTimer = 0, nearWatch = 0;
  const nearHovered = () => !!nearTile && performance.now() - uiMoveAt < CHIP_IDLE_MS &&
    (nearTile.edge.matches(':hover') || nearTile.handle.matches(':hover') || nearTile.group.matches(':hover'));
  const clearNear = () => {
    clearTimeout(nearTimer); nearTimer = 0; clearInterval(nearWatch); nearWatch = 0;
    nearTile?.handle.removeAttribute('data-near'); nearTile = null;
  };
  const showNear = tile => {
    clearTimeout(nearTimer); nearTimer = 0;
    uiMoveAt = performance.now();
    if (nearTile !== tile) { nearTile?.handle.removeAttribute('data-near'); nearTile = tile; }
    tile.handle.setAttribute('data-near', '');
    clearInterval(nearWatch);
    nearWatch = setInterval(() => { if (!nearHovered()) clearNear(); }, 400);
  };
  const hideNear = () => {
    if (nearTimer) return;
    nearTimer = setTimeout(() => { nearTimer = 0; if (!nearHovered()) clearNear(); }, 250);
  };
  const closeChips = () => {
    if (!hotTile?.group.hasAttribute('data-show')) return;
    undim(); chipFade.hide(true); clearInterval(chipWatch); chipWatch = 0;
  };
  // A click outside the chips, or Escape, closes them (clicks over pages never reach this document: idle fade covers those).
  const onChipOutside = e => { if (hotTile && !hotTile.group.contains(e.target) && !hotTile.handle.contains(e.target)) closeChips(); };
  const onChipKey = e => { if (e.key === 'Escape' && hotTile?.group.hasAttribute('data-show')) closeChips(); };
  document.addEventListener('pointerdown', onChipOutside, true);
  document.addEventListener('keydown', onChipKey, true);
  chipFade.show = () => {
    uiMoveAt = performance.now();
    showChips();
    clearInterval(chipWatch);
    chipWatch = setInterval(() => {
      if (chipHovered()) return;
      clearInterval(chipWatch); chipWatch = 0;
      undim(); chipFade.hide();
    }, 400);
  };
  // Preview what an action leaves behind: the listed tiles dim.
  const dimTiles = ids => { for (const t of splitTiles) t.dim.toggleAttribute('data-show', ids.includes(t.id)); };
  const undim = () => { for (const t of splitTiles) t.dim.removeAttribute('data-show'); };
  const KEEP_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect class="ocw-split-g-frame" x="1.75" y="2.75" width="12.5" height="10.5" rx="2.5"/><rect class="ocw-split-g-fill" x="4.2" y="5.2" width="7.6" height="5.6" rx="1"/></svg>';
  const REMOVE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path class="ocw-split-g-x" d="M4.5 4.5l7 7m0-7l-7 7"/></svg>';
  const tabOfView = id => [...tabsById.values()].find(t => String(t.id) === id);
  function buildSplitTiles(views) {
    handleSync.disconnect();
    for (const el of tileEls()) el.remove();
    hotTile = null; clearNear(); endTileMove();
    const sorted = views.map(view => ({ view, r: viewBox(view).nat }))
      .sort((a, b) => Math.abs(a.r.top - b.r.top) > 4 ? a.r.top - b.r.top : a.r.left - b.r.left);
    splitTiles = sorted.map(({ view }, i) => {
      const id = view.dataset.id, where = 'tile ' + (i + 1) + ' of ' + sorted.length;
      const group = h('div', 'ocw-split-chips');
      group.dataset.id = id;
      group.setAttribute('role', 'toolbar');
      group.setAttribute('aria-label', 'Tile ' + (i + 1) + ' of ' + sorted.length);
      const dim = h('div', 'ocw-split-dim');
      dim.dataset.id = id;
      const edge = h('div', 'ocw-split-edge');
      edge.dataset.id = id;
      // Decorative dot handle (the chips are the real buttons); its element is a small transparent hit box.
      const handle = h('div', 'ocw-split-handle');
      handle.dataset.id = id;
      handle.setAttribute('aria-hidden', 'true');
      const pill = h('span', 'ocw-split-pill');
      handle.append(pill);
      const chip = (act, text, icon, preview, run) => {
        const b = h('button', 'ocw-split-chip');
        b.type = 'button';
        b.dataset.act = act;
        b.innerHTML = icon + '<span>' + text + '</span>';
        b.title = text;
        b.setAttribute('aria-label', text + ', ' + where);
        b.addEventListener('pointerenter', preview);
        b.addEventListener('focus', preview);
        for (const ev of ['pointerleave', 'blur']) b.addEventListener(ev, undim);
        b.addEventListener('click', () => {
          undim(); chipFade.hide(true);
          const tab = tabOfView(id);
          if (tab) run(tab.id);
        });
        return b;
      };
      group.append(
        chip('keep', 'Keep only this', KEEP_ICON, () => dimTiles(sorted.map(s => s.view.dataset.id).filter(x => x !== id)), keepHalf),
        chip('remove', 'Remove', REMOVE_ICON, () => dimTiles([id]), closeHalf));
      const tile = { view, id, edge, handle, pill, group, dim };
      handleSync.observe(group, { attributes: true, attributeFilter: ['data-show'], attributeOldValue: true });
      // Hovering the strip or the handle box only reveals the pill; a click on the pill opens the chips and a drag moves the tile.
      for (const el of [edge, handle]) {
        el.addEventListener('pointerenter', () => showNear(tile));
        el.addEventListener('pointerleave', hideNear);
      }
      pill.addEventListener('pointerdown', e => beginPillPress(tile, e));
      group.addEventListener('pointerenter', () => { showTileChips(tile); showNear(tile); });
      group.addEventListener('pointerleave', () => { chipFade.hide(); hideNear(); });
      group.addEventListener('focusin', () => showTileChips(tile));
      group.addEventListener('focusout', () => chipFade.hide());
      return tile;
    });
  }
  // Pressing a tile's pill: a click opens that tile's chips, a drag of more than 4px moves the tile. The move reuses the
  // drop shield, the adaptive zones and the live layout preview of dragging a tab onto a split; the source leaf is
  // removed from the current tree and inserted at the zone (planMove), and the result goes through changeTiles.
  let tileMove = null;
  function endTileMove() {
    if (!tileMove) return;
    const { abort, pill, pointer, lift, dropped } = tileMove;
    tileMove = null;
    abort.abort();
    // Cancelled: the carried tile settles back and the others return home. A drop keeps the pose until the layout arrives.
    if (!dropped && lift) { lift.release(); reflowTiles(null, null); }
    rootCls.remove('ocw-tab-capture');
    shield.remove();
    shield.removeAttribute('data-tiled');
    showPreview(null);
    for (const el of halves) { delete el.dataset.hot; el.hidden = false; el.removeAttribute('style'); el.replaceChildren(); }
    for (const el of [...shield.querySelectorAll('[data-dyn]')]) el.remove();
    if (pill.hasPointerCapture?.(pointer)) pill.releasePointerCapture(pointer);
    pill.removeAttribute('data-drag');
  }
  function beginPillPress(tile, e) {
    if (e.button !== 0 || !e.isPrimary || e.pointerType === 'touch' || tileMove || splitDrag) return;
    e.preventDefault();
    const pill = e.currentTarget, pointer = e.pointerId, abort = new AbortController();
    const st = tileMove = { abort, pill, pointer, started: false };
    pill.setPointerCapture(pointer);
    const x0 = e.clientX, y0 = e.clientY;
    const SIDES = ['left', 'right', 'top', 'bottom'];
    const active = splitActive(), tg = active && liveTile(active);
    const members = tg ? groupOf([...tabsById.values()], tg) : [];
    const source = tabOfView(tile.id);
    // Builds the shield and the zones; false when this split cannot take a move (the press then only opens the chips).
    function begin() {
      const targets = splitTiles.map(t => ({ tab: tabOfView(t.id), rect: viewBox(t.view).nat }));
      if (!tg || !source || members.length < 2 || members.length > MAX_TILES || !usesRail() ||
          targets.length !== members.length || targets.some(v => !v.tab || !members.some(t => t.id === v.tab.id))) return false;
      const r = {
        left: Math.min(...targets.map(v => v.rect.left)), right: Math.max(...targets.map(v => v.rect.right)),
        top: Math.min(...targets.map(v => v.rect.top)), bottom: Math.max(...targets.map(v => v.rect.bottom)),
      };
      const left = Math.max(r.left, rail.getBoundingClientRect().right), height = r.bottom - r.top;
      if (r.right - left < 240 || height < 100) return false;
      const area = { left: 0, top: 0, width: r.right - left, height };
      Object.assign(shield.style, { left: left + 'px', top: r.top + 'px', width: area.width + 'px', height: height + 'px' });
      shield.setAttribute('data-tiled', '');
      for (const el of halves) el.hidden = true;
      const zones = [], edges = [], tileHits = [];
      // A zone for a planned outcome: no zone when the shape is not allowed, a no-op zone when it changes nothing.
      const zone = (kind, side, box, extra, plan) => {
        if (!plan) return null;
        const el = h('div', 'ocw-split-half');
        Object.assign(el.dataset, { kind, side: side || '', dyn: '' });
        Object.assign(el.style, {
          left: box.left - left + 'px', top: box.top - r.top + 'px', bottom: 'auto',
          width: Math.max(0, box.width) + 'px', height: Math.max(0, box.height) + 'px',
        });
        shield.append(el);
        const z = { el, kind, side, noop: !!plan.noop, ...extra };
        if (!plan.noop) z.preview = treeRects(plan.next, area).map(rc => ({ ...rc, isNew: rc.id === source.id }));
        zones.push(z);
        return z;
      };
      for (const side of SIDES) {
        const W = 24;
        const box = side === 'left' ? { left, top: r.top, width: W, height }
          : side === 'right' ? { left: r.right - W, top: r.top, width: W, height }
          : side === 'top' ? { left, top: r.top, width: area.width, height: W }
          : { left, top: r.bottom - W, width: area.width, height: W };
        const z = zone('edge', side, box, {}, planMove(members, tg, source.id, 'edge', null, side));
        if (z) edges.push(z);
      }
      for (const { tab, rect } of targets) {
        const l = Math.max(rect.left, left);
        const box = { left: l + 8, top: rect.top + 8, width: rect.right - l - 16, height: rect.height - 16 };
        const hit = { left: l, right: rect.right, top: rect.top, bottom: rect.bottom, splits: {} };
        hit.replace = zone('replace', '', box, { tab }, planMove(members, tg, source.id, 'replace', tab.id));
        if (tab.id === source.id) { tileHits.push(hit); continue; } // the source's own tile is a no-op
        for (const side of SIDES) {
          const z = zone('split', side, box, { tab }, planMove(members, tg, source.id, 'split', tab.id, side));
          if (z) hit.splits[side] = z;
        }
        tileHits.push(hit);
      }
      // Same pointer-to-zone rule as dragging a tab: outer bands (24px) first, then the nearest tile; its outer 30%
      // per side is that side's split zone (when allowed) and the rest is the swap zone.
      st.pick = (x, y) => {
        const d = { left: x - left, right: r.right - x, top: y - r.top, bottom: r.bottom - y };
        const edge = edges.filter(z => d[z.side] < 24).sort((p, q) => d[p.side] - d[q.side])[0];
        if (edge) return edge;
        let best = null, bestD = Infinity;
        for (const t of tileHits) {
          const dx = Math.max(t.left - x, 0, x - t.right), dy = Math.max(t.top - y, 0, y - t.bottom);
          if (dx * dx + dy * dy < bestD) { best = t; bestD = dx * dx + dy * dy; }
        }
        if (!best) return null;
        const w = best.right - best.left, ht = best.bottom - best.top;
        const rd = { left: (x - best.left) / w, right: (best.right - x) / w, top: (y - best.top) / ht, bottom: (best.bottom - y) / ht };
        const side = SIDES.reduce((a, k) => rd[k] < rd[a] ? k : a, 'left');
        return rd[side] < 0.3 && best.splits[side] || best.replace;
      };
      st.zones = zones;
      // Layout rects and the shield origin, for the live reflow and the landing glide (M5a).
      st.nat = new Map(splitTiles.map(t => [t.id, viewBox(t.view).nat]));
      st.origin = { left, top: r.top };
      document.body.append(shield);
      return true;
    }
    function move(ev) {
      if (ev.pointerId !== pointer) return;
      if (!pill.isConnected || (!ev.buttons && ev.type === 'pointermove')) return endTileMove();
      const x = ev.clientX, y = ev.clientY;
      if (!st.started) {
        if (Math.hypot(x - x0, y - y0) <= 4) return;
        st.started = true;
        if (!begin()) { endTileMove(); return; }
        clearNear(); chipFade.hide(true);
        if (pill.hasPointerCapture(pointer)) pill.releasePointerCapture(pointer);
        pill.setAttribute('data-drag', '');
        rootCls.add('ocw-tab-capture');
        cancelTileAnims();
        st.lift = tileLift(tile.view);
      }
      st.lift?.move(x - x0, y - y0);
      const hit = document.elementFromPoint(x, y);
      const zone = hit === shield ? st.pick(x, y) : null;
      for (const z of st.zones) { if (z === zone) z.el.dataset.hot = ''; else delete z.el.dataset.hot; }
      if (st.previewZone !== (zone || null)) {
        st.previewZone = zone || null;
        const next = zone && !zone.noop ? zone.preview : null;
        showPreview(next, !next);
        if (st.lift) reflowTiles(tile.id, next, st.origin);
      }
      if (ev.type !== 'pointerup') return;
      const { lift, nat } = st, landed = !!zone && !zone.noop;
      st.dropped = landed;
      endTileMove();
      if (!landed) return;
      // The carried tile and the previewed layout stay as they are until the real layout arrives, then glide into place.
      if (lift) motionArm('move', { nat, settle: lift.drop });
      requestPair(active, source, 'move', zone.kind === 'edge' ? source : zone.tab, { kind: zone.kind, side: zone.side })
        .then(ok => { if (lift) motionDone(ok); });
    }
    const opts = { signal: abort.signal, capture: true };
    window.addEventListener('pointermove', move, opts);
    window.addEventListener('pointerup', ev => {
      if (ev.pointerId !== pointer) return;
      if (st.started) return move(ev);
      endTileMove();
      // No movement: a click opens this tile's chips.
      chipOpenAt = uiMoveAt = performance.now();
      showTileChips(tile);
    }, opts);
    window.addEventListener('pointercancel', endTileMove, opts);
    window.addEventListener('blur', endTileMove, { signal: abort.signal });
    window.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault(); ev.stopImmediatePropagation(); endTileMove();
    }, opts);
  }
  splitRot.addEventListener('pointerenter', rotFade.show);
  splitRot.addEventListener('pointerleave', () => rotFade.hide());
  splitRot.addEventListener('focusin', rotFade.show);
  splitRot.addEventListener('focusout', () => rotFade.hide());
  // The divider lives in the UI, so hovering its gap reaches this document (pages never do).
  let rotIdle = 0;
  const onSplitMove = e => {
    uiMoveAt = performance.now();
    const g = splitGeo;
    if (!g || !splitRot.isConnected) return;
    const onBtn = splitRot.contains(e.target);
    if (e.buttons && !onBtn) return rotFade.hide(true);
    if (e.clientX >= g.x0 && e.clientX <= g.x1 && e.clientY >= g.y0 && e.clientY <= g.y1) {
      rotFade.show();
      // Leaving the gap into a page sends nothing here (pages swallow pointer events), so the button
      // hides once moves in the gap stop, unless the pointer is resting on it.
      clearTimeout(rotIdle);
      rotIdle = setTimeout(() => { if (!splitRot.matches(':hover, :focus-within')) rotFade.hide(true); }, 700);
    }
    else if (!onBtn) rotFade.hide();
  };
  document.addEventListener('pointermove', onSplitMove, { passive: true, capture: true });
  const removeSplitUi = () => {
    splitGeo = null; undim(); for (const t of splitTiles) t.group.removeAttribute('data-show'); chipFade.hide(true);
    rotFade.hide(true); clearInterval(chipWatch); chipWatch = 0; clearNear(); endTileMove();
    for (const el of [splitRot, ...tileEls()]) el.remove();
  };
  const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  function positionSplitUi() {
    if (splitTiles.length < 2 || appearanceDisposed || carrying) return;
    // Layout rects: a running tile animation must not drag the handles and chips along.
    const rects = splitTiles.map(t => viewBox(t.view).nat);
    if (rects.some(r => !r.width || !r.height) || rects.some((r, i) => rects.some((o, j) => j > i && overlaps(r, o)))) return removeSplitUi();
    // Every tile has a hot strip along its own top edge and its chip pair at its own top centre.
    for (const el of tileEls()) if (!el.isConnected) document.body.append(el);
    // Clamped to the window so a narrow or resized window never pushes a chip pair past an edge.
    const clampX = (x, halfWidth) => Math.max(8 + halfWidth, Math.min(innerWidth - 8 - halfWidth, x));
    splitTiles.forEach((t, i) => {
      const r = rects[i];
      t.group.style.left = Math.round(clampX((r.left + r.right) / 2, (t.group.offsetWidth || 220) / 2)) + 'px';
      t.group.style.top = Math.round(r.top + 6) + 'px';
      Object.assign(t.handle.style, { left: t.group.style.left, top: Math.round(r.top) + 'px' });
      Object.assign(t.edge.style, { left: Math.round(r.left) + 'px', top: Math.round(r.top) + 'px', width: Math.round(r.width) + 'px' });
      Object.assign(t.dim.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    });
    // Swap button: only for two tiles, centered on the divider; hovering the gap (plus a little slack) reveals it.
    if (splitTiles.length !== 2) { splitGeo = null; rotFade.hide(true); splitRot.remove(); return; }
    const [a, b] = [...rects].sort((a, b) => splitStacked ? a.top - b.top : a.left - b.left);
    const tol = 6;
    splitGeo = splitStacked
      ? { x0: Math.max(a.left, b.left), x1: Math.min(a.right, b.right), y0: a.bottom - tol, y1: b.top + tol }
      : { x0: a.right - tol, x1: b.left + tol, y0: Math.max(a.top, b.top), y1: Math.min(a.bottom, b.bottom) };
    splitRot.toggleAttribute('data-stacked', splitStacked);
    splitRot.style.left = Math.round((splitGeo.x0 + splitGeo.x1) / 2) + 'px';
    splitRot.style.top = Math.round((splitGeo.y0 + splitGeo.y1) / 2) + 'px';
    if (!splitRot.isConnected) document.body.append(splitRot);
  }
  // Tiles can move without a resize event (divider, a tile added or removed, a tree applied, a pushed panel), so
  // every size or style change of the views or their stack schedules one placement per frame. Style changes only
  // place the UI when a tile's rect really changed.
  let posRaf = 0, posForce = false, posSig = '';
  const rectSig = () => splitViews.map(v => { const r = viewBox(v).nat; return [r.left, r.top, r.width, r.height].map(Math.round).join(','); }).join('|') + '@' + innerWidth + 'x' + innerHeight;
  function schedulePosition(force = true) {
    posForce ||= force;
    if (posRaf) return;
    posRaf = requestAnimationFrame(() => {
      posRaf = 0;
      const sig = rectSig(), forced = posForce;
      posForce = false;
      if (!forced && sig === posSig) return;
      posSig = sig;
      positionSplitUi();
    });
  }
  const splitResize = new ResizeObserver(() => schedulePosition());
  const splitStyleMo = new MutationObserver(recs => {
    if (splitTiles.length && !recs.every(r => r.target.closest?.('.ocw-start'))) schedulePosition(false);
  });
  function bindSplitViews() {
    const views = splitIds ? [...document.querySelectorAll(SPLIT_VIEW)].filter(v => splitIds.has(v.dataset.id)) : [];
    if (splitTiles.length === views.length && views.length === splitViews.length && views.every((v, i) => splitViews[i] === v)) return;
    splitResize.disconnect(); splitStyleMo.disconnect();
    if (!splitIds || views.length < 2 || views.length !== splitIds.size) {
      // Tab data and the tiled views update at different moments: forget these views so the next pass rebuilds.
      splitViews = [];
      removeSplitUi();
      for (const t of splitTiles) { t.group.remove(); t.dim.remove(); t.handle.remove(); }
      splitTiles = [];
      return;
    }
    splitViews = views;
    for (const view of views) splitResize.observe(view);
    const stack = document.getElementById('webpage-stack');
    if (stack) { splitResize.observe(stack); splitStyleMo.observe(stack, { attributes: true, attributeFilter: ['style', 'class'], subtree: true }); }
    buildSplitTiles(views);
    positionSplitUi();
    posSig = rectSig();
  }
  function syncSplitExit(active) {
    const tile = active && tilingOf(active);
    if (!tile && !splitIds) return;
    const group = tile ? groupOf([...tabsById.values()], tile) : [];
    splitIds = group.length >= 2 && group.length <= MAX_TILES ? new Set(group.map(t => String(t.id))) : null;
    splitStacked = isStacked(tile);
    bindSplitViews();
    positionSplitUi();
    retryBind(0);
  }
  const splitStale = () => splitIds && (splitTiles.length !== splitIds.size || splitViews.some(v => !v.isConnected));
  // The views can settle after the last UI mutation, so a short retry catches a group that is still out of step.
  let bindRetry = 0;
  function retryBind(n) {
    clearTimeout(bindRetry);
    if (n < 8 && splitStale()) bindRetry = setTimeout(() => { bindSplitViews(); retryBind(n + 1); }, 250);
  }
  uiWatch(() => { if (splitStale()) bindSplitViews(); else if (splitTiles.length) schedulePosition(false); });
  window.addEventListener('resize', positionSplitUi);
  disposers.push(() => {
    document.removeEventListener('pointermove', onSplitMove, true);
    window.removeEventListener('resize', positionSplitUi);
    clearTimeout(rotIdle); clearTimeout(bindRetry);
    document.removeEventListener('pointerdown', onChipOutside, true);
    document.removeEventListener('keydown', onChipKey, true);
    cancelAnimationFrame(posRaf); posRaf = 0;
    splitResize.disconnect(); splitStyleMo.disconnect(); removeSplitUi(); splitIds = null; splitViews = [];
    for (const t of splitTiles) { t.group.remove(); t.dim.remove(); t.handle.remove(); }
    splitTiles = [];
  });

  // Window controls live in the top edge of the frame, beside the drag strip.
  document.body.appendChild(controls);
  disposers.push(() => controls.remove());

  // Both layouts share one search form inside Vivaldi's native Start Page.
  const start = document.createElement('div');
  start.className = 'ocw-start';
  start.innerHTML = `
    <div class="ocw-st-inner">
      <form class="ocw-st-search" role="search">
        <input type="text" name="q" placeholder="Search or enter a URL" aria-label="Search or enter a URL" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ocw-st-results">
        <div class="ocw-st-results ocw-qs-list" id="ocw-st-results" role="listbox" aria-label="Suggestions" hidden></div>
      </form>
    </div>
    <div class="ocw-st-wallctl">
      <button type="button" class="ocw-st-wallbtn" data-act="pick" aria-label="Change wallpaper" title="Change wallpaper"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="3"/><circle cx="7" cy="8" r="1.5"/><path d="m3 15 4-4 3 3 4-5 4 5"/></svg></button>
      <button type="button" class="ocw-st-wallbtn" data-act="none" aria-label="Remove wallpaper" title="Remove wallpaper"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14m-9 0V3h4v2M5 5l1 12h8l1-12M9 8v6m3-6v6"/></svg></button>
      <input type="file" accept="image/*" hidden>
    </div>`;
  const stForm = start.querySelector('form');
  const stInput = start.querySelector('input');
  const suggestions = start.querySelector('.ocw-st-results');
  let homeResults;
  function hideSuggestions() {
    homeResults?.cancel();
    suggestions.hidden = true;
    stInput.setAttribute('aria-expanded', 'false');
    stInput.removeAttribute('aria-activedescendant');
  }
  const favicon = url => 'chrome://favicon2/?size=32&pageUrl=' + encodeURIComponent(url);
  const activeTab = () => new Promise(r => chrome.tabs.query({ windowId, active: true }, t => r(t[0])));
  async function go(url, background) {
    if (background) { chrome.tabs.create({ windowId, url, active: false }); return; }
    const t = await activeTab();
    if (t) chrome.tabs.update(t.id, { url });
  }
  const looksLikeUrl = q => /^[a-z][a-z0-9+.-]*:\/\//i.test(q) ||
    /^[^\s/?#:]*:[^\s/?#]*@(?=[^\s/?#])/.test(q) || // Bare userinfo belongs to the destination, never to search.
    /^(?:localhost|[^\s/?#:]+\.(?:[\p{L}]{2,}|xn--[\w-]+)\.?|(?:\d{1,3}\.){3}\d{1,3}|\[[\da-f:]+\])(?::\d+)?(?:[/?#]\S*)?$/iu.test(q);
  stForm.addEventListener('submit', async e => {
    e.preventDefault();
    const q = stInput.value.trim();
    if (!q) return;
    hideSuggestions();
    if (looksLikeUrl(q)) { go(/^[a-z][a-z0-9+.-]*:\/\//i.test(q) ? q : 'https://' + q); return; }
    const url = await searchUrl(q);
    if (url && realHome() && q === stInput.value.trim()) go(url);
  });

  // Wallpaper is opt-in. Keep existing data URLs and IndexedDB images.
  // The UI document has no localStorage; chrome.storage.local is async, so keep a copy.
  const WALL_KEY = 'ocw-wallpaper';
  let wallValue = null;
  const setWall = v => { wallValue = v; chrome.storage.local.set({ [WALL_KEY]: v }); applyWall(); };
  // The user's image lives as a Blob in IndexedDB (storage value 'idb') and is shown through an object URL,
  // not a multi-megabyte data: URL inside a CSS custom property. Older data: values migrate once.
  const WALL_DB = 'ocw-wall-db';
  const wallDb = () => new Promise((res, rej) => {
    const r = indexedDB.open(WALL_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('b');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const wallIdb = (mode, fn) => wallDb().then(db => new Promise((res, rej) => {
    const tx = db.transaction('b', mode), req = fn(tx.objectStore('b'));
    tx.oncomplete = () => { db.close(); res(req.result); };
    tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
  }));
  const wallGet = () => wallIdb('readonly', s => s.get('wall'));
  const wallPut = blob => wallIdb('readwrite', s => s.put(blob, 'wall'));
  let wallUrl = '';
  const setWallBlob = blob => { if (wallUrl) URL.revokeObjectURL(wallUrl); wallUrl = blob ? URL.createObjectURL(blob) : ''; applyWall(); };
  disposers.push(() => { if (wallUrl) URL.revokeObjectURL(wallUrl); });
  async function migrateWall(dataUrl) {
    try {
      const blob = await downscale(await (await fetch(dataUrl)).blob());
      await wallPut(blob);
      wallValue = 'idb';
      chrome.storage.local.set({ [WALL_KEY]: 'idb' });
      setWallBlob(blob);
    } catch { /* keep the old data: URL wallpaper */ }
  }
  function applyWall() {
    const v = wallValue;
    // Private windows ignore the wallpaper setting (it is not changed); CSS paints the purple fade instead.
    const src = document.documentElement.classList.contains('ocw-private') || v === 'none' ? '' : v === 'idb' ? wallUrl : (v || '');
    start.style.setProperty('--ocw-wall', src ? `url("${src}")` : 'none');
    start.classList.toggle('ocw-has-wall', !!src);
  }
  function downscale(file) {
    return new Promise((ok, ko) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob(b => (b ? ok(b) : ko(new Error('encode failed'))), 'image/jpeg', 0.86);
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
    try {
      const blob = await downscale(f);
      await wallPut(blob);
      wallValue = 'idb';
      chrome.storage.local.set({ [WALL_KEY]: 'idb' });
      setWallBlob(blob);
    }
    catch { /* unreadable image: keep the current wallpaper */ }
  });
  applyWall();
  chrome.storage.local.get(WALL_KEY, r => {
    wallValue = (r && r[WALL_KEY]) || null;
    applyWall();
    if (wallValue === 'idb') wallGet().then(b => { if (b && !appearanceDisposed) setWallBlob(b); }).catch(() => {});
    else if (typeof wallValue === 'string' && wallValue.startsWith('data:')) migrateWall(wallValue);
  });

  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'now';
    if (m < 60) return m + ' min';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' h';
    const d = Math.round(h / 24);
    return d === 1 ? 'yesterday' : d + ' days';
  }
  // Keep the live form (including its focus and handlers) across layout changes.
  const homeMark = h('span', 'ocw-home-mark', LOGO);
  homeMark.querySelector('defs').remove();
  homeMark.querySelector('rect').remove();
  homeMark.firstElementChild.setAttribute('viewBox', '5.5 5.5 17 17');
  stForm.before(homeMark);
  // Private windows: a ghost with the same size and stroke instead of the Frost mark (decorative only).
  const homeLogo = homeMark.innerHTML;
  const homeGhost = '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><path fill="#6b69b0" fill-rule="evenodd" d="M12 30 A20 20 0 0 1 52 30 V50 Q48 56.4 44 50 Q40 56.4 36 50 Q32 56.4 28 50 Q24 56.4 20 50 Q16 56.4 12 50 Z M22 32 a3 4.6 0 1 0 6 0 a3 4.6 0 1 0 -6 0Z M36 32 a3 4.6 0 1 0 6 0 a3 4.6 0 1 0 -6 0Z"/></svg>';
  window.__ocwSyncHomeMark = () => {
    applyWall();
    const html = document.documentElement.classList.contains('ocw-private') ? homeGhost : homeLogo;
    if (homeMark.dataset.mark !== html.length + '') { homeMark.dataset.mark = html.length + ''; homeMark.innerHTML = html; }
  };
  window.__ocwSyncHomeMark();
  disposers.push(() => { delete window.__ocwSyncHomeMark; document.documentElement.classList.remove('ocw-private'); });
  const START_RE = /^chrome:\/\/(vivaldi-webui\/startpage|newtab)/;
  const realHome = () => start.isConnected &&
    !!start.closest('.webpageview.active.internal .startpage') && rootCls.contains('ocw-d-home');
  function focusHome() {
    if (!realHome() || qw.session || popOwner || !sw.hidden) return false;
    edExit();
    stInput.focus({ preventScroll: true });
    stInput.select();
    return true;
  }
  // Internal views are drawn by the browser UI, not a capturable page guest.
  function setFrameSurface(surface) {
    if ((layoutRoot.dataset.ocwSurface || '') === surface) return;
    if (surface) layoutRoot.dataset.ocwSurface = surface;
    else delete layoutRoot.dataset.ocwSurface;
    window.dispatchEvent(new Event('ocw-frame-change'));
  }
  let lastHomeId;
  // While Home is held over the startup branding bridge: it must stay the active tab, so Home moves
  // onto its page (webview hidden by CSS) and back to the real start page without a visible change.
  let bridgeHop = false;
  // The tab snapshot lags activation by a few frames, so the bridge is tracked from creation and
  // the active tab is read from the DOM view first; otherwise Home would follow the stale tab.
  let bridgeTabId = null;
  const asking = new Set();
  const onBridgeCreated = tab => { if (tab.windowId === windowId && isBridgeUrl(tab.pendingUrl || tab.url)) bridgeTabId = tab.id; };
  const onBridgeRemoved = id => { if (id === bridgeTabId) { bridgeTabId = null; mountStart(); } };
  chrome.tabs.onCreated.addListener(onBridgeCreated);
  chrome.tabs.onRemoved.addListener(onBridgeRemoved);
  disposers.push(() => { chrome.tabs.onCreated.removeListener(onBridgeCreated); chrome.tabs.onRemoved.removeListener(onBridgeRemoved); });
  function mountStart() {
    const view = document.querySelector('#webpage-stack .webpageview.active');
    const viewId = Number(view?.querySelector('webview')?.getAttribute('tab_id'));
    let t = tabsById.get(viewId);
    if (!t) for (const tab of tabsById.values()) if (tab.active) { t = tab; break; }
    const tUrl = t?.pendingUrl || t?.url || '';
    // The DOM can switch to a brand-new tab before tabs.onCreated names it. While Home was up, hold
    // it over an unknown view and ask; a plain new tab is released as soon as the answer arrives.
    const unknown = lastHomeId != null && viewId > 0 && !tabsById.has(viewId) && bridgeTabId == null;
    if (unknown && !asking.has(viewId)) {
      asking.add(viewId);
      chrome.tabs.get(viewId, tab => {
        void chrome.runtime.lastError;
        asking.delete(viewId);
        if (tab && isBridgeUrl(tab.pendingUrl || tab.url)) bridgeTabId = tab.id;
        else if (tab && !tabsById.has(tab.id)) tabsById.set(tab.id, tab);
        mountStart();
      });
    }
    const onBridge = bridgeTabId != null ? viewId === bridgeTabId : unknown || (isBridgeUrl(tUrl) && !tilingOf(t));
    const realSp = /^chrome:\/\/(?:vivaldi-webui\/startpage|newtab)\/?(?:[?#].*)?$/.test(tUrl) &&
      !tilingOf(t) && document.querySelector('#webpage-stack .webpageview.active.internal .startpage');
    // Hold Home in the stable view stack, never inside the bridge's view: that view is removed when
    // the bridge closes, and the opener's start page only re-renders a few frames later. Keep holding
    // until it does, so Home (and a first-run intro flying into it) never detaches.
    const returning = !onBridge && bridgeHop && !realSp && viewId === lastHomeId && START_RE.test(tUrl);
    const bridgeHost = lastHomeId != null && (onBridge || returning) && document.getElementById('webpage-stack');
    const sp = bridgeHost || realSp;
    const hop = !bridgeHost && bridgeHop && sp && lastHomeId === t.id;
    const fresh = !bridgeHost && !hop && sp && (lastHomeId !== t.id || start.parentElement !== sp);
    const settings = isNativeSettings(tUrl) &&
      !tilingOf(t) && document.querySelector('#webpage-stack .webpageview.active.internal .vivaldi-settings');
    setFrameSurface(sp ? 'home' : settings ? 'settings-' + appearance.scheme : '');
    rootCls.toggle('ocw-d-home', !!sp);
    rootCls.toggle('ocw-on-bridge', !!bridgeHost);
    if (bridgeHost) {
      bridgeHop = true;
      if (start.parentElement !== bridgeHost) {
        // The stack is unpositioned; pin Home to the exact box it had so nothing moves a pixel.
        const r = (start.isConnected ? start : bridgeHost).getBoundingClientRect();
        Object.assign(start.style, { inset: 'auto', position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        bridgeHost.append(start);
      }
      return; // lastHomeId keeps naming the opener, so the return is not a fresh Home.
    }
    if (start.parentElement?.id === 'webpage-stack') for (const k of ['inset', 'position', 'left', 'top', 'width', 'height']) start.style.removeProperty(k);
    lastHomeId = sp ? t.id : null;
    // patch.mjs paints a startup mark from window.html's head. It only bridges launch: drop it once
    // Home is up or the first real view is something else, so later new tabs never show it.
    if (sp || (view && tUrl && !START_RE.test(tUrl))) document.querySelector('.ocw-boot')?.remove();
    if (!sp) {
      bridgeHop = false;
      if (start.isConnected) { hideSuggestions(); start.remove(); }
      return;
    }
    if (hop) { // Back from the bridge: same Home, keep what the user typed.
      bridgeHop = false;
      sp.append(start);
      requestAnimationFrame(() => { if (!appearanceDisposed && lastHomeId === t.id) focusHome(); });
    } else if (fresh) {
      hideSuggestions();
      sp.append(start);
      stInput.value = '';
      requestAnimationFrame(() => { if (!appearanceDisposed && lastHomeId === t.id) focusHome(); });
    }
  }
  disposers.push(() => { delete layoutRoot.dataset.ocwSurface; rootCls.remove('ocw-d-home', 'ocw-on-bridge'); });
  uiWatch(mountStart);
  const onStartActivated = info => {
    if (info.windowId !== windowId) return;
    // The bridge (or Home returning from it) keeps Home up; mountStart settles the rest.
    if (info.tabId === bridgeTabId || (bridgeHop && info.tabId === lastHomeId)) return;
    const known = tabsById.get(info.tabId);
    if (known && isBridgeUrl(known.pendingUrl || known.url)) return;
    if (known) return void rootCls.toggle('ocw-d-home', false);
    // Not snapshotted yet: ask, so a brand-new bridge tab does not drop Home for a frame.
    chrome.tabs.get(info.tabId, tab => {
      void chrome.runtime.lastError;
      // lastHomeId already naming this tab means mountStart settled it as Home meanwhile.
      if ((!tab || !isBridgeUrl(tab.pendingUrl || tab.url)) && lastHomeId !== info.tabId) rootCls.toggle('ocw-d-home', false);
    });
  };
  const onStartUpdated = (id, change, tab) => {
    if (tab && tab.windowId === windowId && ('url' in change || 'status' in change)) {
      tabsById.set(id, tab);
      if (tab.active && !saving) mountStart();
    }
  };
  chrome.tabs.onUpdated.addListener(onStartUpdated);
  disposers.push(() => chrome.tabs.onUpdated.removeListener(onStartUpdated));
  chrome.tabs.onActivated.addListener(onStartActivated);
  disposers.push(() => { chrome.tabs.onActivated.removeListener(onStartActivated); start.remove(); });
  mountStart();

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
    ghost: '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round"><path d="M3 7.5A5 5 0 0 1 13 7.5V12.5Q12 14.1 11 12.5Q10 14.1 9 12.5Q8 14.1 7 12.5Q6 14.1 5 12.5Q4 14.1 3 12.5Z"/></g><path fill="currentColor" d="M5.6 8a.7 1 0 1 0 1.4 0a.7 1 0 1 0 -1.4 0Z M9 8a.7 1 0 1 0 1.4 0a.7 1 0 1 0 -1.4 0Z"/></svg>',
    undo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.6-3.4"/><path d="M3.5 3v3h3"/></svg>',
    split: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="9" rx="2"/><path d="M8 3.5v9"/></svg>',
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/></svg>',
    pin: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.5h4l-.7 4 2.2 2.2h-7l2.2-2.2z"/><path d="M8 8.7v4.8"/></svg>',
    mute: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z"/><path d="m11 6 3.5 4M14.5 6 11 10"/></svg>',
    spark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 9.5 6.5 14 8 9.5 9.5 8 14 6.5 9.5 2 8 6.5 6.5z"/></svg>',
    spk: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z"/><path d="M11 6a2.8 2.8 0 0 1 0 4"/><path d="M12.8 4.2a5.4 5.4 0 0 1 0 7.6"/></svg>',
    out: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="4.5" width="9" height="9" rx="1.8"/><path d="M9 2.5h4.5V7M13.5 2.5 8 8"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    grid: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1.2"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1.2"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1.2"/><rect x="9" y="9" width="4.5" height="4.5" rx="1.2"/></svg>',
    gear: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><path d="M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M3.8 12.2l1.1-1.1M11.1 4.9l1.1-1.1"/></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg>',
    note: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h6l2.5 2.5v8.5h-8.5z"/><path d="M9.5 2.5v3h3M6 8.5h4.5M6 11h3"/></svg>',
    archive: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="3.5" rx="1"/><path d="M3.3 6.5v6.2h9.4V6.5M6.5 9.3h3"/></svg>',
    puzzle: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h3.2a1.8 1.8 0 1 1 3.6 0h3.2v2.95a1.8 1.8 0 1 1 0 3.6V14h-10z"/></svg>',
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
    const ai = window.__ocwAi && window.__ocwAi.enabled() ? window.__ocwAi : null;
    const aiHttp = !!(cur && /^https?:/.test(cur.url || ''));
    const aiCtx = async () => ({ url: cur && cur.url, title: cur && cur.title, text: aiHttp ? await ai.selection(cur) : '' });
    const aiTyped = (String(q || '').match(/^\s*ask(?:\s+ai)?\s*:?\s+(.+)$/i) || [])[1] || '';
    const aiRows = ai ? [
      aiHttp && { id: 'ai-sum', icon: AI.spark, title: 'Ask AI: Summarize this page', kw: 'ask ai summarize page tldr claude chatgpt gemini', rightText: ai.providerName() || 'Choose your AI', run: async () => ai.ask('summarize', await aiCtx()) },
      aiHttp && { id: 'ai-exp', icon: AI.spark, title: 'Ask AI: Explain selected text', kw: 'ask ai explain selection claude chatgpt gemini', rightText: ai.providerName() || 'Choose your AI', run: async () => { const c = await aiCtx(); if (c.text) ai.ask('explain', c); else ai.ask('typed', { typed: 'Explain this page: ' + (c.title || '') + '\n' + (c.url || '') }); } },
      aiTyped && { id: 'ai-typed', icon: AI.spark, title: 'Ask AI: \u201c' + aiTyped + '\u201d', kw: aiTyped, rightText: 'Opens the panel with your text', run: () => ai.ask('typed', { typed: aiTyped }) },
    ].filter(Boolean) : [];
    const A = [
      ...aiRows,
      { id: 'newtab', icon: AI.plus, title: 'New tab', kw: 'open blank', keys: 'Ctrl T', run: () => newTab() },
      { id: 'newwin', icon: AI.win, title: 'New window', kw: 'open', keys: 'Ctrl N', run: () => chrome.windows.create({}) },
      { id: 'newprivate', icon: AI.ghost, title: 'New private window', kw: 'private incognito privada incognita incógnito incognito ghost open', keys: 'Ctrl Shift N', run: () => chrome.windows.create({ incognito: true }) },
      { id: 'reopen', icon: AI.undo, title: 'Reopen closed tab', kw: 'restore undo last', keys: 'Ctrl Shift T', run: () => { chrome.sessions.restore(); if (window.__ocwSites) window.__ocwSites.tip('reopen'); } },
      usesRail() ? { id: 'split', icon: AI.split, title: inSplit ? 'Change the other side...' : 'New split view',
        sub: 'Choose a tab in this workspace', kw: 'split tile side by side', run: () => splitOrPick() } :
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
      { id: 'history', icon: QI.clock, title: 'History', kw: 'visited past', keys: 'Ctrl H', run: () => showManager(1) },
      { id: 'downloads', icon: AI.down, title: 'Downloads', kw: 'files', keys: 'Ctrl J', run: () => showManager(2) },
      { id: 'ext', icon: AI.puzzle, title: 'Extensions', kw: 'addons plugins', run: () => (window.__ocwExt ? window.__ocwExt.open() : chrome.tabs.create({ windowId, url: 'vivaldi://extensions', active: true })) },
      window.__ocwNotes && { id: 'notes', icon: AI.note, title: 'Notes', sub: 'Quick notes for this site', kw: 'note write jot memo', keys: 'Alt N', run: () => window.__ocwNotes.open() },
      window.__ocwArch && { id: 'later', icon: AI.archive, title: 'Read later', sub: 'Archived idle tabs', kw: 'archive saved closed idle', run: () => window.__ocwArch.open() },
      ...(window.__ocwWs ? window.__ocwWs.list().filter(w => w.id !== window.__ocwWs.active()).map(w => ({ id: 'ws:' + w.id, icon: AI.grid, title: 'Switch to ' + w.name, sub: 'Workspace', kw: 'workspace space ' + w.name, run: () => window.__ocwWs.switchTo(w.id) })) : []),
      ...(window.__ocwWs && cur ? window.__ocwWs.list().filter(w => w.id !== window.__ocwWs.wsOf(cur)).map(w => ({ id: 'mv:' + w.id, icon: AI.out, title: 'Move tab to ' + w.name, sub: 'Workspace', kw: 'workspace move send ' + w.name, run: () => window.__ocwWs.moveTab(cur, w.id) })) : []),
      window.__ocwWs && { id: 'newws', icon: AI.plus, title: 'New workspace…', sub: q && !/^new/i.test(q) ? 'Create "' + q + '"' : 'Name it in the switcher', kw: 'workspace space create group', run: () => (q && !/^new/i.test(q) ? window.__ocwWs.create(q) : window.__ocwWs.openPicker()) },
      window.__ocwWs && { id: 'wspick', icon: AI.grid, title: 'Workspaces', sub: 'Switch, rename or delete', kw: 'workspace space switcher', keys: 'Alt `', run: () => window.__ocwWs.openPicker() },
      { id: 'adblock', icon: AI.puzzle, title: 'Ad blocking', sub: 'uBlock Origin Lite status', kw: 'ublock adblock ads blocker privacy', run: () => (window.__ocwExt ? window.__ocwExt.open() : chrome.tabs.create({ windowId, url: 'vivaldi://extensions', active: true })) },
      window.__ocwKeys && { id: 'sheet', icon: AI.grid, title: 'All shortcuts', sub: 'Keyboard shortcuts, grouped by task', kw: 'shortcuts keys help keyboard cheat sheet hotkeys', keys: '?', run: () => window.__ocwKeys.open() },
      window.__ocwSites && { id: 'sites', icon: AI.grid, title: 'Site shortcuts', sub: 'Choose which sites open on Alt + letter', kw: 'site shortcuts alt letter keys jump favorites edit hotkeys', run: () => window.__ocwSites.openEditor() },
      { id: 'settings', icon: AI.gear, title: 'Settings', kw: 'preferences options', run: () => usesRail() ? openSettings('vivaldi://settings') : chrome.tabs.create({ windowId, url: 'vivaldi://settings', active: true }) },
    ].filter(Boolean);
    // Notes whose text matches become actions that open them.
    if (q && q.length > 1 && window.__ocwNotes) {
      const all = window.__ocwNotes.all();
      for (const [s, n] of Object.entries(all)) {
        const line = n.text.split('\n').find(l => l.toLowerCase().includes(q.toLowerCase()));
        if (line) A.push({ id: 'note:' + s, icon: AI.note, title: line.trim().slice(0, 80), sub: 'Note · ' + (s || 'General'), kw: '', run: () => window.__ocwNotes.openSite(s) });
      }
    }
    const row = a => ({ key: 'act:' + a.id, icon: a.icon, title: a.title, hl: q, sub: a.sub || '', right: a.rightText || keys(a.keys), run: () => { closeQs(); a.run(); } });
    if (!q) return ['newtab', 'reopen', 'split', 'all'].map(id => A.find(a => a.id === id)).filter(Boolean).map(row);
    if (aiRows.length && /^\s*ask\b/i.test(q)) return aiRows.map(row);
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
  const SEARCH_KEY = 'ocw-search';
  // Defaults: Frost search = Google with Google suggestions on. A missing saved value means these defaults.
  const SEARCH_DEFAULT = Object.freeze({ engine: 'google', suggest: true });
  let searchPref, searchRevision = 0, searchWrite = 0, searchBlocked = false;
  const useGoogle = () => libraryAllowed && searchPref?.engine === 'google';
  const googleUrl = q => 'https://www.google.com/search?q=' + encodeURIComponent(q.toWellFormed());
  const nativeEngine = e => libraryAllowed ? e.defaultSpeeddials || e.defaultSearch : e.defaultSpeeddialsPrivate || e.defaultPrivate;
  // Template URLs rarely change: one cached list (60s TTL, dropped on a change event when the API has one).
  let tplCache = null, tplAt = 0;
  async function templateUrls() {
    if (tplCache && Date.now() - tplAt < 60000) return tplCache;
    const e = await vivaldi.searchEngines.getTemplateUrls();
    tplCache = e; tplAt = Date.now();
    return e;
  }
  try { vivaldi.searchEngines.onTemplateURLsChanged?.addListener?.(() => { tplCache = null; }); } catch { /* no change event */ }
  setTimeout(() => { if (!appearanceDisposed) templateUrls().catch(() => {}); }, 4000);
  async function engineName() {
    if (useGoogle()) return 'Google';
    try {
      const e = await templateUrls();
      return e.templateUrls?.find(x => x.guid === nativeEngine(e))?.name || 'default engine';
    } catch { return 'default engine'; }
  }
  async function searchUrl(q) {
    if (useGoogle()) return googleUrl(q);
    try {
      const guid = nativeEngine(await templateUrls());
      if (guid) {
        const req = await vivaldi.searchEngines.getSearchRequest(guid, q);
        if (/^https?:\/\//i.test(req?.url) && !req.postParams) return req.url;
      }
    } catch {}
    window.__ocwSites?.toast({ title: 'Search unavailable. Check Vivaldi search settings.' });
    return '';
  }
  function searchSelect(cls, value) {
    const select = h('select', cls);
    select.append(new Option('Google', 'google'), new Option('Keep Vivaldi', 'vivaldi'));
    select.value = value;
    select.setAttribute('aria-label', 'Frost search engine');
    return select;
  }
  function syncSearchControls(scope) {
    const select = scope.querySelector('.ocw-search-engine'), box = scope.querySelector('.ocw-search-suggest');
    if (!select || !box) return;
    select.value = useGoogle() ? 'google' : 'vivaldi';
    box.disabled = !useGoogle();
    box.checked = useGoogle() && searchPref.suggest === true;
  }
  function mountSearchPrefs(section) {
    if (!libraryAllowed) return;
    const row = h('label', 'ocw-about-row', '<span>Frost search engine</span>');
    const select = searchSelect('ocw-search-engine', 'vivaldi');
    const help = h('label', 'ocw-about-row', '<span>Google suggestions<small class="ocw-ai-hint">Send search text typed on Home, in the address bar and in Ctrl+K to Google for suggestions.</small></span>');
    const box = Object.assign(h('input', 'ocw-search-suggest'), { type: 'checkbox' });
    row.append(select); help.append(box); section.append(row, help);
    syncSearchControls(section);
    const warning = h('small', 'ocw-ai-hint');
    warning.setAttribute('role', 'alert');
    const retry = Object.assign(h('button', '', 'Retry'), { type: 'button', hidden: true });
    help.querySelector('span').append(warning);
    section.append(retry);
    let failed;
    async function persist(value) {
      const id = ++searchWrite;
      searchBlocked = true;
      updateSearch({ engine: value.engine, suggest: false });
      warning.textContent = '';
      retry.hidden = true;
      try {
        await new Promise((resolve, reject) => {
          const pending = chrome.storage.local.set({ [SEARCH_KEY]: value }, () => {
            const error = chrome.runtime.lastError;
            if (error) reject(error); else resolve();
          });
          pending?.then(resolve, reject);
        });
        if (id !== searchWrite || appearanceDisposed) return;
        searchBlocked = false;
        updateSearch(value);
      } catch {
        if (id !== searchWrite || appearanceDisposed) return;
        failed = value;
        warning.textContent = 'Could not save. Suggestions are off in this window only. Retry before restarting.';
        retry.hidden = false;
      }
    }
    const save = () => persist({ engine: select.value, suggest: select.value === 'google' && box.checked });
    retry.addEventListener('click', () => persist(failed));
    select.addEventListener('change', save);
    box.addEventListener('change', save);
  }
  // Private windows read Vivaldi's own private engines (Startpage by default), so with Frost on Google a private
  // window searched elsewhere. Point the private defaults at Google too; "Keep Vivaldi" leaves them alone.
  const PRIVATE_TYPES = ['defaultPrivate', 'defaultSearchFieldPrivate', 'defaultSpeeddialsPrivate'];
  async function syncPrivateEngine() {
    if (!libraryAllowed || !useGoogle() || !vivaldi.searchEngines?.setDefault) return;
    try {
      const e = await templateUrls();
      const google = e.templateUrls?.find(x => x.name === 'Google' || /^(\{google:baseURL\}|https:\/\/www\.google\.)/.test(x.url || ''));
      if (!google) return;
      for (const type of PRIVATE_TYPES) if (e[type] !== google.guid) await vivaldi.searchEngines.setDefault(type, google.guid);
    } catch { /* engine API unavailable: private windows keep their own engine */ }
  }
  function updateSearch(value) {
    if (appearanceDisposed) return;
    const revision = ++searchRevision;
    searchPref = value || SEARCH_DEFAULT;
    syncPrivateEngine();
    hideSuggestions();
    document.querySelectorAll('.ocw-set-searchpage').forEach(syncSearchControls);
    engineName().then(name => { if (revision === searchRevision) qsEngine = name; });
  }
  const searchChanged = (changes, area) => {
    if (!searchBlocked && area === 'local' && changes[SEARCH_KEY]) updateSearch(changes[SEARCH_KEY].newValue);
  };
  chrome.storage.onChanged.addListener(searchChanged);
  chrome.storage.local.get(SEARCH_KEY, r => { if (!searchRevision) updateSearch(r?.[SEARCH_KEY]); });
  disposers.push(() => chrome.storage.onChanged.removeListener(searchChanged));

  // Result list shared by the Ctrl+K palette and the address bar suggestions:
  // search/open row, open tabs, history and bookmarks, with a debounced, stale-guarded query.
  // opts: { limits: {tabs, hist, marks}, close(), emptyText, onRender(count) }.
  // ---- Start Page Google suggestions: session cache + helpers (Home only, never private) ----
  const sugCache = new Map(); // lower-cased query -> titles (small LRU, memory only)
  const SUG_MAX = 100;
  const sugPut = (lq, titles) => { sugCache.delete(lq); sugCache.set(lq, titles); if (sugCache.size > SUG_MAX) sugCache.delete(sugCache.keys().next().value); };
  const sugAllowed = q => useGoogle() && searchPref.suggest === true && /^[\p{L}\p{M} ]{2,80}$/u.test(q) &&
    !/\S{22}|\b(?:pass(?:word|code)?|secret|token|bearer|api ?key|private key|pin|otp|localhost|https?|www)\b/i.test(q);
  let sugWarmAt = 0;
  // Warm the connection to the suggestion host (a bare HEAD: no query text leaves the browser).
  function sugWarm() {
    if (Date.now() - sugWarmAt < 30000 || !useGoogle() || searchPref.suggest !== true) return;
    sugWarmAt = Date.now();
    fetch('https://suggestqueries.google.com/', { method: 'HEAD', mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }).catch(() => {});
  }
  const homeTabOk = () => { const t = tabsById.get(lastHomeId); return !!t && t.incognito === false && t.active && !t.pendingUrl && START_RE.test(t.url || ''); };
  const sugDebug = () => dbgFlag('suggest');
  function makeResults(listEl, opts) {
    const st = { gen: 0, timer: 0, rows: [], sel: 0 };
    const nav = (url, alt) => { if (!url) return; opts.close(); if (alt) chrome.tabs.create({ windowId, url, active: true }); else go(url); };
    function hot(i) {
      if (!st.rows.length) return;
      st.sel = (i + st.rows.length) % st.rows.length;
      st.rows.forEach((r, k) => r.el.classList.toggle('ocw-qs-hot', k === st.sel));
      const active = st.rows[st.sel].el;
      if (opts.input) {
        st.rows.forEach(({ el }, k) => {
          el.id = listEl.id + '-' + k;
          el.setAttribute('aria-selected', String(k === st.sel));
        });
        opts.input.setAttribute('aria-activedescendant', active.id);
      }
      active.scrollIntoView({ block: 'nearest' });
    }
    function rowEl(r) {
      const el = h('div', 'ocw-qs-row');
      if (r.source) el.dataset.source = r.source;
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
      el.addEventListener('click', e => { window.__ocwPickedAt = performance.now(); r.run(e.altKey); });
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
      if (surface !== 'palette') m.google?.forEach(put);
      const groups = [[m.q ? 'OPEN TABS' : 'RECENT TABS', m.tabs], ['SITES', m.sites], ['ACTIONS', m.acts], ['HISTORY', m.hist], ['BOOKMARKS', m.marks]];
      for (const [name, items] of groups) { if (items.length) { sec(name); items.forEach(put); } }
      if (surface === 'palette' && m.google?.length) { sec('SUGGESTIONS'); m.google.forEach(put); }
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
      if (opts.input && window.__ocwKeyAt && sugDebug()) console.debug('[ocw] suggestions painted +' + Math.round(performance.now() - window.__ocwKeyAt) + 'ms, rows ' + rows.length + ', google ' + (m.google?.length || 0));
    }
    function palAsyncRows(m, tabs) {
      const openUrls = new Set(tabs.map(t => t.url));
      const seen = new Set();
      m.hist = m.raw.hist.filter(i => i.url && !openUrls.has(i.url) && !seen.has(i.url) && seen.add(i.url)).slice(0, opts.limits.hist)
        .map(i => ({ key: 'h:' + i.url, icon: favicon(i.url), title: qspClean(i.title || i.url), hl: m.q, subUrl: i.url, right: QI.clock, run: alt => nav(i.url, alt) }));
      m.marks = m.raw.marks.filter(b => b.url).slice(0, opts.limits.marks)
        .map(b => ({ key: 'b:' + b.url, icon: favicon(b.url), title: qspClean(b.title || b.url), hl: m.q, subUrl: b.url, right: QI.star, run: alt => nav(b.url, alt) }));
    }
    // Home only. Do not start the shared native omnibox or send URLs, credentials or IDs.
    let suggestTimer, request;
    function cancelGoogle() {
      clearTimeout(suggestTimer);
      request?.abort();
      request = null;
    }
    // Where these results are shown: the Start Page, the address bar dropdown or the Ctrl+K palette.
    const surface = opts.input ? 'home' : opts.firstRow ? 'edit' : 'palette';
    const sugSurfaceOk = () => surface === 'home' ? homeTabOk() : surface === 'edit' ? edOn : !qs.hidden;
    const sugRows = (q, titles) => {
      const out = [], seen = new Set([q.toLowerCase()]);
      for (const title of titles) {
        if (typeof title !== 'string' || !title.trim() || title.length > 120 || /[\p{C}<>]/u.test(title) || seen.has(title.toLowerCase())) continue;
        seen.add(title.toLowerCase());
        out.push({ source: 'google', key: 'google:' + title, title, sub: surface === 'home' ? 'Google' : '', icon: QI.search,
          run: alt => { if (useGoogle() && searchPref.suggest === true) nav(googleUrl(title), alt); } });
        if (out.length === 5) break;
      }
      return out;
    };
    // Instant rows from the session cache: the exact query, else the longest cached prefix filtered to it.
    function sugSeed(m) {
      const q = m.q, lq = q.toLowerCase();
      if (!sugAllowed(q) || !sugSurfaceOk()) return false;
      let titles = sugCache.get(lq);
      if (titles) { sugPut(lq, titles); m.sugExact = true; }
      else for (let n = lq.length - 1; n >= 2 && !titles; n--) {
        const p = sugCache.get(lq.slice(0, n));
        if (p) titles = p.filter(x => typeof x === 'string' && x.toLowerCase().startsWith(lq));
      }
      if (titles?.length) m.google = sugRows(q, titles);
      return !!m.sugExact;
    }
    function suggestGoogle(m, gen) {
      const q = m.q, lq = q.toLowerCase();
      if (m.sugExact || !sugAllowed(q)) return;
      const surfaceCur = () => surface === 'home'
        ? realHome() && document.activeElement === stInput && !suggestions.hidden && stInput.value.trim() === q
        : surface === 'edit' ? edOn && document.activeElement === edInput() && edTyped(edInput()) === q
        : !qs.hidden && qsInput.value.trim() === q;
      const current = () => !appearanceDisposed && gen === st.gen && st.m === m && document.hasFocus() && !document.hidden &&
        !minimized && surfaceCur() && useGoogle() && searchPref.suggest === true;
      suggestTimer = setTimeout(async () => {
        if (!current()) return;
        if (surface === 'home' && !homeTabOk()) {
          const tab = await activeTab();
          if (!current() || tab?.incognito !== false || !tab.active || tab.pendingUrl ||
              tab.id !== lastHomeId || !START_RE.test(tab.url || '')) return;
        }
        const controller = request = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2500);
        try {
          const res = await fetch('https://suggestqueries.google.com/complete/search?client=firefox&q=' + encodeURIComponent(q), {
            credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal
          });
          if (!res.ok || Number(res.headers?.get('content-length')) > 65536) return;
          const data = await res.json();
          if (controller.signal.aborted || data?.[0] !== q || !Array.isArray(data[1])) return;
          const titles = data[1].slice(0, 12).filter(x => typeof x === 'string');
          sugPut(lq, titles); // cache even if the user already typed on: backspacing is then instant
          if (!current()) return;
          m.google = sugRows(q, titles);
          if (m.google.length) palRender(st.rows[st.sel]?.key);
        } catch {} // Local results and submission stay available offline.
        finally { clearTimeout(timeout); if (request === controller) request = null; }
      }, 40);
    }
    async function palBuild(q, gen, fresh) {
      clearTimeout(st.hTimer);
      cancelGoogle();
      if (opts.input) {
        // Home already has the live window snapshot; don't refetch all tabs on each key.
        st.tabs = [...tabsById.values()].filter(t => !t.active && isPage(t));
      } else {
        // First paint from the live window snapshot; refresh it in the background.
        if (fresh || !st.tabs) {
          if (tabsById.size) st.tabs = [...tabsById.values()].filter(isPage);
          else {
            const tabs = await queryTabs();
            if (gen !== st.gen) return;
            st.tabs = tabs.filter(isPage);
          }
        }
        queryTabs().then(t => { if (gen === st.gen) st.tabs = t.filter(isPage); });
      }
      const tabs = st.tabs;
      const lim = opts.limits;
      const sites = window.__ocwSites ? window.__ocwSites.list() : [];
      const siteOf = t => { const hn = host(t); return hn ? sites.find(s => hn === s.host || hn.endsWith('.' + s.host)) : null; };
      const tabRow = t => {
        const s = siteOf(t);
        const subUrl = opts.input ? host(t) : t.url || '';
        const title = opts.input ? previewText(t, t.pendingUrl || t.url || '').fullName : label(t);
        return { key: 'tab:' + t.id, icon: favOf(t), title: qspClean(title), hl: q, subUrl, right: s ? qspKey('Alt ' + s.key) : 'Switch', run: () => { opts.close(); chrome.tabs.update(t.id, { active: true }); } };
      };
      let openTabs;
      if (q) {
        openTabs = tabs.map(t => [t, Math.max(fuzzy(q, qspClean(label(t))), fuzzy(q, opts.input ? host(t) : t.url || '') * 0.5)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, lim.tabs);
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
      if (opts.input && m.urlRow) m.urlRow.run = () => stForm.requestSubmit();
      palAsyncRows(m, tabs);
      st.m = m;
      try { m.acts = opts.actions ? await opts.actions(q, tabs) : []; } catch { m.acts = []; }
      if (gen !== st.gen) return;
      if (q && !u) sugSeed(m);
      palRender(null);
      if (!q) return;
      if (!u) suggestGoogle(m, gen);
      st.hTimer = setTimeout(async () => {
        const [hist, marks] = await Promise.all([
          !libraryAllowed ? [] : new Promise(r => chrome.history.search({ text: q, maxResults: 20, startTime: 0 }, x => r(x || []))),
          new Promise(r => chrome.bookmarks.search(q, x => r(x || []))),
        ]);
        if (gen !== st.gen) return; // the query changed meanwhile
        m.raw = { hist, marks };
        palAsyncRows(m, tabs);
        const cur = st.rows[st.sel];
        palRender(cur && cur.key);
      }, 0);
    }
    return {
      st,
      hot,
      run: alt => { const r = st.rows[st.sel]; if (r) { window.__ocwPickedAt = performance.now(); r.run(alt); } },
      now: q => (opts.palette ? palBuild(q, ++st.gen, true) : build(q, ++st.gen)),
      query: (q, delay = 80, first = '') => { st.first = first; if (opts.palette) { clearTimeout(st.timer); palBuild(q, ++st.gen, false); return; } clearTimeout(st.timer); const gen = ++st.gen; st.timer = setTimeout(() => build(q, gen), delay); },
      cancel: () => {
        cancelGoogle();
        clearTimeout(st.timer);
        clearTimeout(st.hTimer);
        const gen = ++st.gen;
        st.m = st.tabs = st.first = null;
        st.rows = [];
        st.sel = 0;
        // Let the exit animation take its snapshot; don't clear a reopened list.
        if (listEl.firstChild) setTimeout(() => { if (st.gen === gen) listEl.replaceChildren(); }, 0);
      },
    };
  }
  // Reuse the local palette; the form still submits to the configured Home engine.
  homeResults = makeResults(suggestions, {
    palette: true, firstRow: true, input: stInput, limits: { tabs: 3, hist: 3, marks: 2 },
    close: hideSuggestions,
    onRender: n => {
      suggestions.hidden = !n;
      stInput.setAttribute('aria-expanded', String(!!n));
    },
  });
  function suggestHome() {
    const q = stInput.value.trim();
    if (q && realHome()) homeResults.query(q);
    else hideSuggestions();
  }
  stInput.addEventListener('input', e => { if (!e.isComposing) { window.__ocwKeyAt = performance.now(); suggestHome(); } });
  stInput.addEventListener('focus', () => { if (realHome() && homeTabOk()) sugWarm(); });
  stInput.addEventListener('compositionstart', hideSuggestions);
  stInput.addEventListener('blur', hideSuggestions);
  window.addEventListener('blur', hideSuggestions);
  document.addEventListener('visibilitychange', hideSuggestions);
  disposers.push(() => {
    window.removeEventListener('blur', hideSuggestions);
    document.removeEventListener('visibilitychange', hideSuggestions);
  });
  stInput.addEventListener('click', () => { if (suggestions.hidden) suggestHome(); });
  stInput.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.hidden) homeResults.query(stInput.value.trim());
      else homeResults.hot(homeResults.st.sel + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (!suggestions.hidden && e.key === 'Escape') {
      e.preventDefault();
      hideSuggestions();
    } else if (e.key === 'Enter' && !suggestions.hidden && homeResults.st.m?.q === stInput.value.trim() &&
        (homeResults.st.sel || !stInput.value.trim())) {
      e.preventDefault();
      homeResults.run(e.altKey);
    }
  });
  disposers.push(hideSuggestions);
  const qsR = makeResults(qsList, { palette: true, limits: { tabs: 3, hist: 4, marks: 3 }, actions: q => paletteActions(q), emptyText: 'No other open tabs', close: () => closeQs(), onRender: n => { qsList.hidden = !qsList.children.length; } });
  const qsFocus = () => { window.focus(); qsInput.focus({ preventScroll: true }); };
  async function openQs() {
    if (qw.session) cancelQw();
    closeSwitcher();
    if (!qs.hidden) { qsFocus(); return; }
    qsInput.value = '';
    qs.hidden = false;
    sugWarm();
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

  const quickPreviews = previewQueue(qwStrip);
  function qwDraw() {
    quickPreviews.reset();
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
      const metaIcon = internalGlyph(t.url) ? h('span','ocw-internal-icon',internalGlyph(t.url))
        : isHome ? homeIcon('ocw-qw-home')
        : favOf(t) ? Object.assign(document.createElement('img'), { src: favOf(t), alt: '' }) : null;
      // Asleep: the moon sits in a notch cut out of the small icon (CSS), like the tab lists.
      if (metaIcon && t.discarded && !t.active) {
        const wrap = document.createElement('i');
        wrap.className = 'ocw-qw-ic';
        wrap.append(metaIcon);
        meta.appendChild(wrap);
      } else if (metaIcon) meta.appendChild(metaIcon);
      const mt = h('div', 'ocw-qw-mt');
      mt.append(Object.assign(document.createElement('span'), { className: 'ocw-qw-tt', textContent: qspClean(label(t)) }), Object.assign(document.createElement('span'), { className: 'ocw-qw-hs', textContent: host(t) }));
      meta.appendChild(mt);
      const x = Object.assign(document.createElement('button'), { type: 'button', className: 'ocw-qw-x', title: 'Close tab', innerHTML: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>' });
      x.setAttribute('aria-label', 'Close tab');
      x.addEventListener('mousedown', e => e.stopPropagation());
      x.addEventListener('click', e => { e.stopPropagation(); qw.idx = i; closeQwTab(); qwFocus(); });
      if (t.discarded) pv.classList.add('ocw-qw-asleep');
      if (t.mutedInfo?.muted || t.audible) pv.append(previewState(t));
      pv.append(x);
      card.append(pv, meta);
      card.addEventListener('click', () => { qw.idx = i; commitQw(true); });
      // Middle click closes the tab, like on a tab strip.
      card.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); qw.idx = i; closeQwTab(); qwFocus(); } });
      card.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
      // While Ctrl is held the mouse can pick too: hovering moves the highlight.
      card.addEventListener('mouseenter', () => { if (qw.session && qw.idx !== i) { qw.idx = i; qwMark(); } });
      qwStrip.appendChild(card);
    });
    // Last card: open a new tab (not part of the Tab cycle; click or T).
    const add = h('button', 'ocw-qw-card ocw-qw-new');
    add.type = 'button';
    add.setAttribute('aria-label', 'New tab');
    add.innerHTML = '<div class="ocw-qw-pv"><span class="ocw-qw-new-ic"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg></span></div><div class="ocw-qw-meta"><div class="ocw-qw-mt"><span class="ocw-qw-tt">New tab</span><span class="ocw-qw-hs">T</span></div></div>';
    add.addEventListener('mousedown', e => e.stopPropagation());
    add.addEventListener('click', e => { e.stopPropagation(); endQw(); newTab(); });
    qwStrip.appendChild(add);
    // A quick Ctrl+Tab tap needs no live thumbnail captures.
    clearTimeout(qw.timer);
    qw.timer = setTimeout(() => {
      if (!qw.session || saving) return;
      qw.list.forEach((tab, i) => {
        const card = qwStrip.children[i];
        quickPreviews.add(card, tab, card.querySelector('.ocw-qw-shot'));
      });
    }, 180);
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
  function endQw() { clearTimeout(qw.timer); clearTimeout(qwLiveTimer); qw.session = false; qw.shown = false; qwEl.hidden = true; qwCatch.blur(); quickPreviews.reset(); qwStrip.replaceChildren(); qw.list = []; }
  function commitQw(now) {
    if (!qw.session) return;
    const target = qw.list[qw.idx];
    // Let Vivaldi's own cycling land first, so our switch is the last word.
    // If Vivaldi's own cycling already activated the target, no wait; otherwise at most ~30ms (the post-check still corrects).
    const landed = !!target && lastAct.id === target.id && lastAct.at >= qw.t0;
    const wait = now || landed ? 0 : Math.max(0, Math.min(30, qw.t0 + 90 - Date.now()));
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
    if ((combo === 'Ctrl+L' || combo === 'Ctrl+K') && focusHome()) {
      e.preventDefault(); e.stopPropagation(); return;
    }
    if (combo === 'Ctrl+K') { e.preventDefault(); e.stopPropagation(); if (qs.hidden) openQs(); else closeQs(); }
    else if (combo === 'Ctrl+Tab' || combo === 'Ctrl+Shift+Tab') { e.preventDefault(); e.stopPropagation(); lastQDown = Date.now(); beginQw(e.shiftKey ? -1 : 1); }
  };
  document.addEventListener('keydown', onQuickKey, true);
  const onQuickViv = (win, combo) => {
    if (win !== windowId) return;
    if ((combo === 'Ctrl+L' || combo === 'Ctrl+K') && focusHome()) return;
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
      const w = Math.min(r.width, Math.max(fr.width, usesRail() ? 320 : 480));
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
    if (focusHome() || edOn) return;
    // Live preview can land on a Start Page, which focuses the address field on its own:
    // keep the quick switch open and take focus back instead of entering edit mode.
    if (qw.session) { const i = edInput(); if (i) i.blur(); qwFocus(); return; }
    edOn = true;
    sugWarm();
    closeQs();
    document.documentElement.classList.add('ocw-editing');
    const f = edField();
    if (f) { if (edIcon.parentElement !== f) f.append(edIcon, edRight); }
    edRight.classList.remove('ocw-ed-touched');
    // Paint at once from the live tab snapshot; the exact tab and the engine name fill in afterwards.
    const urlOf = x => (x && (x.pendingUrl || x.url)) || '';
    edPageUrl = urlOf([...tabsById.values()].find(x => x.active));
    edRefresh();
    activeTab().then(tab => { if (edOn && tab && urlOf(tab) !== edPageUrl) { edPageUrl = urlOf(tab); edRefresh(); } });
    engineName().then(name => { if (name !== qsEngine) { qsEngine = name; if (edOn) edRefresh(); } });
  }
  function edExit() {
    if (!edOn) return;
    edOn = false;
    edR.cancel();
    edZeroGen++; edZeroOff = true; edZero.hidden = true; edDd.classList.remove('ocw-ed-zeroed');
    edZero.replaceChildren();
    edShow(false);
    document.documentElement.classList.remove('ocw-editing');
  }
  const onEdFocusIn = e => { if (isEdInput(e.target)) edEnter(); };
  // Focus can bounce while Vivaldi re-renders; judge by where it settles.
  const onEdFocusOut = e => { if (isEdInput(e.target)) setTimeout(() => { if (document.activeElement !== edInput()) edExit(); }, 0); };
  const onEdInput = e => { if (isEdInput(e.target)) edRefresh(); };
  // A click on non-focusable UI, or into the page, does not always move focus away from the field.
  // Blur it ourselves (Vivaldi then reverts the text) and leave edit mode once focus has settled.
  const edLeave = () => {
    edInput()?.blur();
    setTimeout(() => { if (edOn && document.activeElement !== edInput()) edExit(); }, 60);
  };
  const onEdOutside = e => {
    if (!edOn || e.button !== 0 || qw.session) return;
    const t = e.target;
    if (!(t instanceof Element) || edField()?.contains(t) || copyAddress.contains(t) || t.closest('.ocw-ed-dd, .ocw-ed-ic, .ocw-ed-right, .ocw-pop, .ocw-qs, .ocw-qw, [class*="BookmarkPopup" i], [class*="bookmark-popup" i], [class*="BookmarkEdit" i]')) return;
    edLeave();
  };
  const isWebview = el => !!el && el.tagName === 'WEBVIEW';
  const onEdPageFocus = e => { if (edOn && isWebview(e.target)) edLeave(); };
  const onEdWinBlur = () => setTimeout(() => { if (edOn && isWebview(document.activeElement)) edLeave(); }, 0);
  const onEdKey = e => {
    if (!edOn || !isEdInput(e.target)) return;
    if (usesRail() && e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation(); copyAddress.focus(); return;
    }
    if (e.key === 'Escape') { edR.cancel(); edZeroGen++; edShow(false); setTimeout(() => { const i = edInput(); if (i && document.activeElement === i) i.blur(); }, 90); return; } // Vivaldi reverts the text and blurs; blur only as a fallback
    if (e.key === 'Enter' && !e.isComposing && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey &&
        useGoogle() && edTouched(e.target) && (edDd.hidden || !edR.st.sel)) {
      const q = edTyped(e.target);
      if (q && !looksLikeUrl(q) && !/^(?:[a-z][\w+.-]*:|[./\\~@]|[^\s]*[.:/\\@]\S*$|localhost\b)/i.test(q)) {
        e.preventDefault(); e.stopImmediatePropagation();
        edExit(); e.target.blur(); go(googleUrl(q)); return;
      }
    }
    if (edDd.hidden || !edZeroOff) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); edR.hot(edR.st.sel + (e.key === 'ArrowDown' ? 1 : -1)); return; }
    // Leave the default row to Vivaldi outside plain Google searches.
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
  document.addEventListener('pointerdown', onEdOutside, true);
  document.addEventListener('focusin', onEdPageFocus, true);
  window.addEventListener('blur', onEdWinBlur);
  disposers.push(() => {
    document.removeEventListener('focusin', onEdFocusIn, true);
    document.removeEventListener('focusout', onEdFocusOut, true);
    document.removeEventListener('input', onEdInput, true);
    document.removeEventListener('keydown', onEdKey, true);
    document.removeEventListener('pointerdown', onEdOutside, true);
    document.removeEventListener('focusin', onEdPageFocus, true);
    window.removeEventListener('blur', onEdWinBlur);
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

  // Browser permission prompts keep their native actions, device lists and warnings; only the
  // sentence is restated as a question title plus a site line. The native h1 stays as the
  // accessible name (CSS hides it visually), and unknown sentences are left untouched.
  {
    const PERM_COPY = [
      [/would like to show notifications\.$/, 'Allow notifications?', 'wants to send you notifications'],
      [/would like to access your location\.$/, 'Share your location?', 'wants to know where you are'],
      [/would like to use your microphone and camera\.$/, 'Use your microphone and camera?', 'wants to use your microphone and camera'],
      [/would like to use your microphone\.$/, 'Use your microphone?', 'wants to use your microphone'],
      [/would like to use your camera\.$/, 'Use your camera?', 'wants to use your camera'],
      [/would like to access your clipboard\.$/, 'Access your clipboard?', 'wants to see what you copy'],
      [/would like to use motion sensors\.$/, 'Use motion sensors?', 'wants to use your device motion sensors'],
      [/would like to use idle detection\.$/, 'Detect when you are idle?', 'wants to know when you are away'],
      [/would like to use JavaScript\.$/, 'Run JavaScript?', 'wants to run JavaScript'],
      [/would like to access other services on this device\.$/, 'Reach services on this device?', 'wants to connect to other services on this device'],
      [/would like to use MIDI devices, including SYSEX access\.$/, 'Use MIDI devices?', 'wants full control of your MIDI devices'],
      [/would like to use MIDI devices\.$/, 'Use MIDI devices?', 'wants to use your MIDI devices'],
      [/would like to allow the download of multiple files\.$/, 'Allow multiple downloads?', 'wants to download several files'],
      [/would like to access USB devices\.$/, 'Access USB devices?', 'wants to use your USB devices'],
      [/would like to access serial devices\.$/, 'Access serial devices?', 'wants to use your serial devices'],
      [/would like to access HID devices\.$/, 'Access HID devices?', 'wants to use your HID devices'],
      [/would like to access Bluetooth devices\.$/, 'Access Bluetooth devices?', 'wants to use your Bluetooth devices'],
    ];
    const siteOf = raw => {
      try { const u = new URL(raw); return (u.host || raw).replace(/^www\./, ''); } catch { return String(raw).replace(/^[a-z]+:\/\//i, '').replace(/^www\./, '').replace(/\/$/, ''); }
    };
    const permCopy = text => {
      let m = /^Website “([^”]*)” (would like .*)$/.exec(text);
      if (m) {
        for (const [re, title, sub] of PERM_COPY) if (re.test(m[2])) return [title, `${siteOf(m[1])} ${sub}`];
        return null;
      }
      if ((m = /^Allow “([^”]*)” to keep the screen awake\?$/.exec(text))) return ['Keep the screen awake?', `${siteOf(m[1])} wants to keep your screen on`];
      if ((m = /^Allow “([^”]*)” to open all “([^”]*)” links\?$/.exec(text))) return [`Open ${m[2]} links?`, `${siteOf(m[1])} wants to open all ${m[2]} links`];
      if ((m = /^Allow “([^”]*)” to access cookies and site data on “([^”]*)”\?$/.exec(text))) return ['Allow cookies and site data?', `${siteOf(m[1])} wants to use them on ${siteOf(m[2])}`];
      return null;
    };
    const restyle = () => {
      for (const pop of document.querySelectorAll('.addressfield-popup-container.permission-popup')) {
        const head = pop.querySelector('.addressfield-popup-header');
        const h1 = head && head.querySelector('h1');
        if (!h1) continue;
        const text = h1.textContent.trim();
        const old = head.querySelector('.fn-perm-copy');
        if (old && old.dataset.src === text) continue; // Already restated; stay idempotent.
        old?.remove();
        const copy = permCopy(text);
        if (!copy) continue; // Unknown sentence: the native text stays visible.
        const box = document.createElement('div');
        box.className = 'fn-perm-copy';
        box.dataset.src = text;
        box.setAttribute('aria-hidden', 'true');
        const t = document.createElement('div'); t.className = 'fn-perm-title'; t.textContent = copy[0];
        const s = document.createElement('div'); s.className = 'fn-perm-sub'; s.textContent = copy[1];
        box.append(t, s);
        h1.before(box);
      }
    };
    uiWatch(restyle);
    restyle();
    disposers.push(() => document.querySelectorAll('.fn-perm-copy').forEach(e => e.remove()));
  }

  // ---- Seamless frame (Figma 5C): the window takes the page background ----
  // Samples the top rows of the visible page and paints the frame with that
  // color, so the page looks like it continues to the window edge.
  {
    const root = document.documentElement;
    let surface = '', sampleEpoch = 0;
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
    // Per-origin color cache (memory + small persisted LRU) so a tab switch tints at once.
    const capGate = window.__ocwCapGate || (window.__ocwCapGate = { tint: 0, thumb: 0 });
    const TINT_KEY = 'ocw-tint-cache', TINT_MAX = 200;
    const tintCache = new Map();
    let tintSaveTimer = 0;
    const originOf = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch { return ''; } };
    try {
      chrome.storage.local.get(TINT_KEY, r => {
        const list = r && r[TINT_KEY];
        if (!Array.isArray(list)) return;
        for (const [o, c] of list) if (!tintCache.has(o) && Array.isArray(c) && c.length === 3) tintCache.set(o, c);
      });
    } catch { /* no storage: memory only */ }
    const tintPut = (origin, c) => {
      if (!origin) return;
      const old = tintCache.get(origin);
      tintCache.delete(origin);
      tintCache.set(origin, c);
      while (tintCache.size > TINT_MAX) tintCache.delete(tintCache.keys().next().value);
      if (old && old[0] === c[0] && old[1] === c[1] && old[2] === c[2]) return;
      clearTimeout(tintSaveTimer);
      tintSaveTimer = setTimeout(() => { try { chrome.storage.local.set({ [TINT_KEY]: [...tintCache] }); } catch { /* ignore */ } }, 3000);
    };
    // earlyExit: the tint was applied while leaving a surface (Settings, Start Page) for a cached web
    // page, before the layout watcher cleared the surface; onFrameChange must not blank --ocw-page then.
    let earlyExit = false;
    // fromTab: the page itself is now shown (tab activation or its address changed), so a cached
    // origin is applied at once even though the previous view was a surface.
    const tintFromCache = (url, fromTab) => {
      if (stopped || (surface && !fromTab)) return;
      const origin = originOf(url);
      const c = origin && tintCache.get(origin);
      if (!c) return;
      tintCache.delete(origin); tintCache.set(origin, c);
      if (surface) { surface = ''; lastKey = ''; earlyExit = true; }
      apply(c[0], c[1], c[2]);
    };
    let idleTicks = 0, pageTimer = null, stopped = false;
    let stableRuns = 0, failures = 0;
    const calm = () => stableRuns >= 3 || failures >= 2;
    // One alarm per window. Keep the watchdog for lost callbacks, not seven
    // empty ticks between probes of a stable or unavailable page.
    const arm = force => {
      clearTimeout(pageTimer);
      if (gaming || stopped || surface || saving || document.hidden) return;
      // Once the color is stable nothing is sampled until a load, navigation, tab switch or theme change.
      if (!force && calm()) return;
      pageTimer = setTimeout(() => sample(force), force ? 350 : 2500);
    };
    const finish = () => {
      busy = false;
      arm(false);
    };
    const sample = (force) => {
      arm(false);
      // At browser startup a capture callback can never arrive; don't let that freeze sampling.
      if (busy && Date.now() - busyAt > 4000) busy = false;
      if (gaming || surface || stopped || busy || windowId == null || document.hidden || window.__ocwSleep?.saving) return;
      if (document.getElementById('browser')?.classList.contains('fullscreen')) return;
      const epoch = ++sampleEpoch;
      busy = true; busyAt = Date.now();
      // The page, not this UI document, holds keyboard focus, so ask the window.
      chrome.windows.get(windowId, w => {
        if (epoch !== sampleEpoch) return;
        if (chrome.runtime.lastError || stopped || !w || w.state === 'minimized' || document.hidden || window.__ocwSleep?.saving) { busy = false; return; }
        // Unfocused but visible (e.g. side by side): sample every third tick.
        if (!w.focused && !force && (++idleTicks % 3)) { busy = false; return; }
        // Never overlap a tab thumbnail capture: retry shortly.
        if (Date.now() < capGate.thumb) { busy = false; clearTimeout(pageTimer); pageTimer = setTimeout(() => sample(force), 200); return; }
        chrome.tabs.query({ active: true, windowId }, tabs => {
          if (epoch !== sampleEpoch) return;
          capture(epoch, originOf(tabs && tabs[0] && tabs[0].url));
        });
      });
    };
    const capture = (epoch, origin) => {
      try {
        capGate.tint = Date.now() + 3000;
        // Keep JPEG quality high to preserve dark shades.
        chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 92 }, url => {
          capGate.tint = 0;
          if (epoch !== sampleEpoch) return;
          if (chrome.runtime.lastError || !url) { failures++; finish(); return; }
          if (stopped || document.hidden || window.__ocwSleep?.saving) { busy = false; return; }
          failures = 0;
          const img = new Image();
          img.onload = () => {
            try {
              if (epoch !== sampleEpoch || stopped || document.hidden || window.__ocwSleep?.saving) return;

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
              tintPut(origin, m);
            } catch (e) { /* tainted or empty capture: keep the current color */ }
            finally { release(); }


          };
          function release() {
            img.onload = img.onerror = null;
            img.removeAttribute('src');
            if (epoch === sampleEpoch) finish();
          }
          img.onerror = release;
          img.src = url;
        });
      } catch { failures++; finish(); }
    };
    const cancelSample = () => {
      ++sampleEpoch;
      busy = false;
      clearTimeout(pageTimer);
    };
    const soon = () => {
      cancelSample();
      stableRuns = failures = 0;
      arm(true);
    };
    powerListeners.push(hidden => hidden ? cancelSample() : soon());
    const onFrameChange = () => {
      surface = root.dataset.ocwSurface || '';
      cancelSample();
      const keep = earlyExit && !surface && root.classList.contains('ocw-page-tinted') && !!lastKey;
      earlyExit = false;
      if (!keep) {
        lastKey = '';
        root.style.removeProperty('--ocw-page');
        root.classList.toggle('ocw-page-tinted', !!surface);
        root.classList.toggle('ocw-light', surface === 'settings-light');
      }
      if (!surface) soon();
    };
    window.addEventListener('ocw-frame-change', onFrameChange);
    if (root.dataset?.ocwSurface) onFrameChange();
    const onPageTab = event => {
      if (event.windowId != null && event.windowId !== windowId) return;
      if (event.tabId != null) { try { chrome.tabs.get(event.tabId, t => { if (!chrome.runtime.lastError && t && t.active) tintFromCache(t.url, true); }); } catch { /* ignore */ } }
      soon();
    };
    const onPageUpdated = (id, info, tab) => {
      if (!(tab && tab.active && tab.windowId === windowId)) return;
      if (info.url) tintFromCache(info.url, true);
      if (info.status === 'complete' || info.url) soon();
    };
    let schemeMq = null;
    try { schemeMq = window.matchMedia('(prefers-color-scheme: dark)'); schemeMq.addEventListener('change', soon); } catch { /* ignore */ }
    chrome.tabs.onActivated.addListener(onPageTab);
    chrome.tabs.onUpdated.addListener(onPageUpdated);
    window.addEventListener('focus', onPageTab);
    soon();
    disposers.push(() => {
      chrome.tabs.onActivated.removeListener(onPageTab);
      chrome.tabs.onUpdated.removeListener(onPageUpdated);
      try { schemeMq && schemeMq.removeEventListener('change', soon); } catch { /* ignore */ }
      clearTimeout(tintSaveTimer);
      window.removeEventListener('ocw-frame-change', onFrameChange);
      window.removeEventListener('focus', onPageTab);
      stopped = true;
      cancelSample();
      root.classList.remove('ocw-page-tinted', 'ocw-light');
      root.style.removeProperty('--ocw-page');
    });
  }

  // ---- A8 windowed fullscreen: hide the bar while a page of the active tab fills the window ----
  {
    const wfsTabs = new Set();
    // Split view: a page's fullscreen stays inside its tile. Frost Helper treats tiled tabs as "not maximized", so
    // windowed fullscreen fills the tile instead of the screen, and the bar stays for the other half.
    let tiled = new Set(), tiledKey = '', tiledTimer = 0, helperId = null;
    const tellTiled = ids => {
      const send = id => chrome.runtime.sendMessage(id, { type: 'frost-tiled', windowId, tabs: ids })?.catch?.(() => {});
      if (helperId) return send(helperId);
      try {
        chrome.management.getAll(list => {
          const helper = (list || []).find(x => x.enabled && x.name === 'Frost Helper');
          if (helper) { helperId = helper.id; send(helper.id); }
        });
      } catch { /* no management API: fullscreen keeps its window-wide behavior */ }
    };
    const syncTiled = () => {
      clearTimeout(tiledTimer);
      tiledTimer = setTimeout(() => {
        if (windowId == null) return;
        chrome.tabs.query({ windowId }, ts => {
          if (chrome.runtime.lastError || !ts) return;
          const ids = ts.filter(t => tilingOf(t)).map(t => t.id).sort((a, b) => a - b);
          const key = ids.join(',');
          if (key === tiledKey) return;
          tiledKey = key; tiled = new Set(ids);
          tellTiled(ids); wfsApply();
        });
      }, 150);
    };
    const wfsApply = () => {
      if (!wfsTabs.size) { document.documentElement.classList.toggle('ocw-wfs', false); return; }
      chrome.tabs.query({ active: true, windowId }, ts => {
        if (chrome.runtime.lastError) return;
        document.documentElement.classList.toggle('ocw-wfs', !!ts && ts.length > 0 && wfsTabs.has(ts[0].id) && !tiled.has(ts[0].id));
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
    const tiledOnUpdated = (id, change) => { if ('vivExtData' in change) syncTiled(); };
    chrome.tabs.onUpdated.addListener(tiledOnUpdated);
    chrome.tabs.onRemoved.addListener(syncTiled);
    chrome.tabs.onAttached.addListener(syncTiled);
    chrome.tabs.onDetached.addListener(syncTiled);
    setTimeout(syncTiled, 1500);
    disposers.push(() => {
      clearTimeout(tiledTimer);
      chrome.tabs.onUpdated.removeListener(tiledOnUpdated);
      chrome.tabs.onRemoved.removeListener(syncTiled);
      chrome.tabs.onAttached.removeListener(syncTiled);
      chrome.tabs.onDetached.removeListener(syncTiled);
      chrome.runtime.onMessageExternal.removeListener(wfsOnExternal);
      chrome.tabs.onActivated.removeListener(wfsApply);
      chrome.tabs.onRemoved.removeListener(wfsOnRemoved);
      document.documentElement.classList.remove('ocw-wfs');
    });
  }

  // ---- Split view: every tile hides its scrollbars; wheel, touchpad and keyboard scrolling keep working. The state
  // only changes when a page joins or leaves a split (when its tile resizes anyway), so removing the scrollbar
  // causes no extra reflow. The CSS is a user stylesheet injected into the tile's <webview> (not subject to the
  // page's CSP); a page attribute switches it. ----
  // Every page also gets Frost's scrollbar (Figma 165 · S4): a thin rounded thumb with no track or arrows,
  // invisible while idle, shown while the page (or a box inside it) scrolls or the pointer is near the right edge.
  // User-origin !important beats the page's own scrollbar styles; the split rule above is more specific, so tiles
  // in a split keep no scrollbar at all.
  {
    const SB_CSS = 'html[data-ocw-idle], html[data-ocw-idle] * { scrollbar-width: none !important; }';
    const THIN_CSS = [
      'html, html * { scrollbar-width: auto !important; scrollbar-color: auto !important; }',
      '::-webkit-scrollbar { width: 10px !important; height: 10px !important; background: transparent !important; }',
      '::-webkit-scrollbar-track, ::-webkit-scrollbar-track-piece, ::-webkit-scrollbar-corner { background: transparent !important; border: 0 !important; box-shadow: none !important; }',
      '::-webkit-scrollbar-button { display: none !important; width: 0 !important; height: 0 !important; }',
      '::-webkit-scrollbar-thumb { min-height: 32px; min-width: 32px; border: 2px solid transparent !important; border-radius: 99px !important; background: transparent padding-box !important; box-shadow: none !important; }',
      'html[data-ocw-sb]::-webkit-scrollbar-thumb, html[data-ocw-sb] ::-webkit-scrollbar-thumb { background-color: rgb(var(--ocw-sb-ink, 128 128 128) / 0.32) !important; }',
      'html[data-ocw-sb]::-webkit-scrollbar-thumb:hover, html[data-ocw-sb] ::-webkit-scrollbar-thumb:hover, html[data-ocw-sb]::-webkit-scrollbar-thumb:active, html[data-ocw-sb] ::-webkit-scrollbar-thumb:active { background-color: rgb(var(--ocw-sb-ink, 128 128 128) / 0.5) !important; }',
    ].join('\n');
    // Runs once per document: shows the thumb for 900ms after the last scroll or pointer move near the right edge,
    // and picks a light or dark thumb from the page background.
    const THIN_JS = `(() => {
      if (window.__ocwSb) return; window.__ocwSb = 1;
      const d = document.documentElement; let t = 0;
      const ink = () => {
        const bg = [document.body, d].map(e => e && getComputedStyle(e).backgroundColor).find(c => c && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(c)) || 'rgb(255, 255, 255)';
        const [r, g, b] = (bg.match(/[\\d.]+/g) || [255, 255, 255]).map(Number);
        d.style.setProperty('--ocw-sb-ink', (0.299 * r + 0.587 * g + 0.114 * b) < 128 ? '230 231 236' : '30 32 40');
      };
      const show = () => { if (!t) ink(); d.setAttribute('data-ocw-sb', ''); clearTimeout(t); t = setTimeout(() => { t = 0; d.removeAttribute('data-ocw-sb'); }, 900); };
      addEventListener('scroll', show, { capture: true, passive: true });
      addEventListener('mousemove', e => { if (innerWidth - e.clientX < 24) show(); }, { passive: true });
    })()`;
    const sbStyle = wv => {
      try {
        wv.insertCSS({ code: THIN_CSS }, () => void chrome.runtime.lastError);
        wv.executeScript({ code: THIN_JS }, () => void chrome.runtime.lastError);
      } catch { /* webview gone or not ready */ }
    };
    // Keyed by tab id, not by <webview>: leaving a split moves the same page into a new <webview> element.
    const sbState = new Map(); // tab id -> true while its page is marked idle
    const sbHooked = new WeakSet();
    const sbTimers = [];
    const sbSet = (id, wv, idle) => {
      if ((sbState.get(id) || false) === idle) return;
      if (idle) sbState.set(id, true); else sbState.delete(id);
      try {
        if (idle) wv.insertCSS({ code: SB_CSS }, () => void chrome.runtime.lastError);
        wv.executeScript({ code: `document.documentElement.toggleAttribute('data-ocw-idle', ${idle})` }, () => void chrome.runtime.lastError);
      } catch { /* webview gone or not ready */ }
    };
    const sbRun = () => {
      if (windowId == null) return;
      {
        const inSplit = new Set(document.querySelectorAll('#webpage-stack > .tiled.visible .webpageview.tiled[data-id]'));
        for (const view of document.querySelectorAll('#webpage-stack .webpageview[data-id]')) {
          const wv = view.querySelector('webview');
          if (!wv) continue;
          if (!sbHooked.has(wv)) {
            sbHooked.add(wv);
            // A new document starts without the stylesheet and the attribute: forget the state and mark it again.
            const reset = e => { if (e.isTopLevel === false) return; sbStyle(wv); sbState.delete(view.dataset.id); sbSync(); };
            wv.addEventListener('loadcommit', reset);
            wv.addEventListener('contentload', reset);
            sbStyle(wv);
          }
          sbSet(view.dataset.id, wv, inSplit.has(view));
        }
      }
    };
    // Vivaldi updates the tile classes shortly after the tab events, so check again a little later.
    const sbSync = () => {
      sbTimers.splice(0).forEach(clearTimeout);
      sbTimers.push(setTimeout(sbRun, 120), setTimeout(sbRun, 700));
    };
    const sbOnUpdated = (id, change) => { if ('vivExtData' in change || change.status) sbSync(); };
    chrome.tabs.onActivated.addListener(sbSync);
    chrome.tabs.onUpdated.addListener(sbOnUpdated);
    setTimeout(sbSync, 1500);
    disposers.push(() => {
      sbTimers.splice(0).forEach(clearTimeout);
      chrome.tabs.onActivated.removeListener(sbSync);
      chrome.tabs.onUpdated.removeListener(sbOnUpdated);
      for (const view of document.querySelectorAll('#webpage-stack .webpageview[data-id]')) {
        const wv = view.querySelector('webview');
        if (wv && sbState.get(view.dataset.id)) sbSet(view.dataset.id, wv, false);
      }
    });
  }

  // ---- AI side panel (Figma "47 AI panel"): the official claude.ai / chatgpt.com / gemini.google.com page in a
  // <webview> that shares the normal profile, so the user's own signed-in account (and plan) is used.
  // No provider API, no cookies or tokens are read, and nothing is ever submitted for the user: prompts are only
  // typed into the page's input box and the user presses Enter. The ONE scoped exception to "never click inside the
  // AI page": on a fresh new-chat page of a signed-in Gemini, Frost clicks only its own
  // temporary-chat toggle, once per load and only if it is not already on (see clickIncog). Claude and ChatGPT
  // need no click (incognito/temporary-chat URL). No keydown, no send button, no other element is ever clicked.
  // Toggle: Alt+Shift+A (Ctrl+Shift+A is Vivaldi's own). ----
  {
    const KEY = 'ocw-ai';
    const PROV = {
      claude: { name: 'Claude', host: 'claude.ai', url: 'https://claude.ai/new', input: 'div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"], textarea', login: /\/(login|logout|signup|magic-link)\b|accounts\.google\.com/,
        fresh: /^\/new\/?$/ },
      chatgpt: { name: 'ChatGPT', host: 'chatgpt.com', url: 'https://chatgpt.com/', input: '#prompt-textarea, div.ProseMirror[contenteditable="true"], textarea', login: /\/(auth|log-in|login)\b|auth\.openai\.com/, fresh: /^\/$/ },
      gemini: { name: 'Gemini', host: 'gemini.google.com', url: 'https://gemini.google.com/app', input: 'rich-textarea .ql-editor, div.ql-editor[contenteditable="true"], [contenteditable="true"][role="textbox"], textarea', login: /accounts\.google\.com|\/(signin|ServiceLogin)/,
        fresh: /^(\/u\/\d+)?\/app\/?$/,
        incog: { sels: ['button[aria-label*="emporary" i]', 'button[aria-label*="emporal" i]', '[data-test-id*="temporary" i]'], on: /temporary chats? (won|aren|isn|don|will|is not|are not|can)|chats? temporales? (no|se)/i } },
    };
    const ORDER = ['claude', 'chatgpt', 'gemini'];
    const urls = {}; // test override: provider -> url
    let st = { provider: null, width: 420, wide: false, off: false, incognito: true, pageContext: true };
    const inco = () => st.incognito !== false, wantCtx = () => st.pageContext !== false;
    let ready = false;
    const persist = () => { try { chrome.storage.local.set({ [KEY]: st }); } catch { /* storage unavailable */ } };
    const SPARK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 9.6 6.4 14.4 8 9.6 9.6 8 14.4 6.4 9.6 1.6 8 6.4 6.4z"/></svg>';
    const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5"/></svg>';
    const WIDE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 3H13v3.5M6.5 13H3V9.5M13 3 9 7M3 13l4-4"/></svg>';
    const XSVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

    const el = h('aside', 'ocw-ai');
    el.setAttribute('aria-label', 'AI panel');
    el.innerHTML = '<div class="ocw-ai-grip" title="Drag to resize"></div>' +
      '<header class="ocw-ai-top"><div class="ocw-ai-seg" role="tablist">' + ORDER.map(id => '<button type="button" role="tab" data-p="' + id + '">' + PROV[id].name + '</button>').join('') + '</div><span class="ocw-ai-sp"></span>' +
      '<button type="button" class="ocw-ai-ic" data-a="tab" title="Open in a tab" aria-label="Open in a tab">' + ARROW + '</button>' +
      '<button type="button" class="ocw-ai-ic" data-a="wide" title="Wider panel" aria-label="Wider panel">' + WIDE + '</button>' +
      '<button type="button" class="ocw-ai-ic" data-a="close" title="Close (Alt Shift A)" aria-label="Close AI panel">' + XSVG + '</button></header>' +
      '<div class="ocw-ai-stat"></div><div class="ocw-ai-body"></div><div class="ocw-ai-toast" hidden></div>';
    document.body.appendChild(el);
    const body = el.querySelector('.ocw-ai-body');
    const stat = el.querySelector('.ocw-ai-stat');
    const toastEl = el.querySelector('.ocw-ai-toast');
    const seg = el.querySelector('.ocw-ai-seg');

    // First run: "Choose your AI".
    const pick = h('div', 'ocw-ai-pick', '<div class="ocw-ai-card"><b>Choose your AI</b><p>Frost opens the official site in the side panel. Sign in once with your own account — it uses your plan, no API keys, nothing is sent through Frost.</p>' +
      ORDER.map(id => '<button type="button" class="ocw-ai-opt" data-p="' + id + '"><span>' + PROV[id].name + '</span><em>' + PROV[id].host + '</em></button>').join('') + '</div>');
    body.appendChild(pick);
    pick.addEventListener('click', e => { const b = e.target.closest('.ocw-ai-opt'); if (b) choose(b.dataset.p); });

    // The bar button (placed next to + by the tab dots renderer).
    const btn = h('button', 'ocw-grid ocw-ai-btn', SPARK + '<span>AI</span>');
    btn.type = 'button';
    btn.title = 'AI panel (Alt Shift A)';
    btn.setAttribute('aria-label', 'AI panel');
    window.__ocwAiBtn = btn;
    btn.addEventListener('click', () => toggle());

    const views = {};
    const pending = {};
    const loadedSet = new Set();
    let pickWait = null;
    const isOpen = () => el.classList.contains('ocw-ai-open');
    const panelSpace = () => innerWidth - (rootCls.contains('ocw-rail-folded') ? 0 : railWidth) - 16;
    const maxW = () => Math.max(320, dPanel() ? Math.min(640, panelSpace()) : Math.min(900, innerWidth - 380));
    const widthPx = () => Math.max(320, Math.min(maxW(), dPanel() ? (st.dWide ? 640 : st.dWidth || 360) : st.wide ? 640 : st.width));
    // Claude and ChatGPT start incognito/temporary from the URL (Claude's own ghost link is /new?incognito=true).
    const INCO_URL = { claude: 'https://claude.ai/new?incognito=true', chatgpt: 'https://chatgpt.com/?temporary-chat=true' };
    const urlOf = id => urls[id] || (inco() && INCO_URL[id]) || PROV[id].url;
    let aiEpoch = 0, detectEpoch = 0, disposed = false;
    let retry = null, pendingTimeout = null;
    const current = (id, v) => !disposed && !st.off && isOpen() && st.provider === id && views[id] === v && !!v;
    function cancelAiWork() {
      aiEpoch++;
      detectEpoch++;
      if (retry) retry();
      clearTimeout(pendingTimeout);
      clearTimeout(toast.t);
      toastEl.hidden = true;
      pickWait = null;
      for (const id of ORDER) delete pending[id];
    }
    let ctxP = null; // page-context text (promise), set when the panel is opened by the button or shortcut
    const incoDone = {}; // provider -> 'run' | 'done' for the current page load
    const unload = h('button', 'ocw-ai-ic');
    unload.type = 'button';
    unload.dataset.a = 'unload';
    unload.textContent = 'Unload';
    unload.style.cssText = 'float:right;width:auto;height:22px;padding:0 6px;margin-top:-4px;color:#b9c4ff;font:inherit';
    const statusText = h('span');
    stat.append(unload, statusText);
    unload.addEventListener('click', () => {
      const id = st.provider, v = views[id];
      if (!current(id, v)) return;
      const question = 'Unload ' + PROV[id].name + ' to free memory? Unsaved drafts may be lost and active responses may stop. Close the panel instead to keep them.';
      if (!window.confirm(question) || !current(id, v)) return;
      close();
      loadedSet.delete(id);
      delete views[id];
      v.remove();
      notify();
      statusText.textContent = '';
      btn.focus({ preventScroll: true });
    });
    // D controls share the existing guests. Closing and switching never remove a view.
    const providerBtn = railAction('ocw-ai-provider', 'Choose provider', () => providerList.hidden ? openProviders() : closeProviders(true));
    providerBtn.setAttribute('aria-haspopup', 'menu');
    providerBtn.setAttribute('aria-expanded', 'false');
    const providerList = h('div', 'ocw-ai-providers');
    providerList.hidden = true;
    providerList.setAttribute('role', 'menu');
    providerList.setAttribute('aria-label', 'AI provider');
    const floatBtn = railAction('ocw-ai-ic', 'Float panel', () => {
      st.dFloat = !floating(); persist(); layout();
    });
    floatBtn.dataset.a = 'float';
    floatBtn.innerHTML = AI.split;
    const panelTop = el.querySelector('.ocw-ai-top');
    const tabAction = panelTop.querySelector('[data-a="tab"]');
    const wideAction = panelTop.querySelector('[data-a="wide"]');
    const brands = h('div', 'ocw-ai-brands');
    brands.setAttribute('role', 'group');
    brands.setAttribute('aria-label', 'AI providers. Right-click for panel options.');
    const marks = {
      claude: Array.from({ length: 12 }, (_, i) => '<path transform="rotate(' + i * 30 + ' 12 12)" d="M11 12 10 2 13 1 13 12Z"/>').join(''),
      chatgpt: Array.from({ length: 6 }, (_, i) => '<path transform="rotate(' + i * 60 + ' 12 12)" d="M8.5 14V6.7a5 5 0 0 1 9.5-1.9L19 7" fill="none" stroke="currentColor" stroke-width="1.9"/>').join(''),
      gemini: '<path d="M12 0Q13 11 24 12Q13 13 12 24Q11 13 0 12Q11 11 12 0"/>',
    };
    ORDER.forEach(id => {
      const b = railAction('', PROV[id].name, () => choose(id));
      b.dataset.p = id;
      b.title += ' - Right-click for panel options. Alt+Shift+A to close.';
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + marks[id] + '</svg>';
      brands.append(b);
    });
    panelTop.prepend(brands, providerBtn);
    let optionsAnchor;
    const panelOptions = e => {
      if (!dPanel()) return;
      e.preventDefault();
      optionsAnchor = e.target.closest('button[data-p]') || brands.querySelector('[aria-pressed=true]') || brands.firstChild;
      openProviders();
    };
    panelTop.oncontextmenu = panelOptions;
    panelTop.onkeydown = e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) panelOptions(e); };
    tabAction.before(floatBtn);
    el.append(providerList);
    // Leave enough space for the page; restore dock mode without persisting a resize.
    const needsOverlay = () => panelSpace() - widthPx() < 480;
    const floating = () => needsOverlay() || (st.dFloat ?? (innerWidth <= 1040));
    function closeProviders(focus = false) {
      providerList.hidden = true;
      providerBtn.setAttribute('aria-expanded', 'false');
      if (focus) (optionsAnchor || providerBtn).focus();
    }
    function openProviders() {
      providerList.replaceChildren();
      for (const id of ORDER) {
        const choice = railAction('', PROV[id].name, () => { closeProviders(); choose(id); });
        choice.dataset.p = id;
        choice.textContent = PROV[id].name;
        choice.setAttribute('role', 'menuitemradio');
        choice.setAttribute('aria-checked', String(st.provider === id));
        providerList.append(choice);
      }
      for (const action of [floatBtn, wideAction, tabAction, panelTop.querySelector('[data-a="close"]')]) {
        const b = railAction('', action.title, () => { closeProviders(true); action.click(); });
        b.setAttribute('role', 'menuitem');
        b.textContent = action.title;
        b.disabled = action.disabled;
        providerList.append(b);
      }
      if (st.provider) {
        const release = railAction('', unload.title, () => { closeProviders(true); unload.click(); });
        release.textContent = 'Unload ' + PROV[st.provider].name;
        release.setAttribute('role', 'menuitem');
        providerList.append(release);
      }
      providerList.hidden = false;
      providerBtn.setAttribute('aria-expanded', 'true');
      (providerList.querySelector('[aria-checked="true"]') || providerList.firstChild).focus();
    }
    providerBtn.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); openProviders(); } };
    providerList.onkeydown = e => {
      const items = [...providerList.children].filter(b => !b.disabled), i = items.indexOf(e.target);
      if (e.key === 'Escape') closeProviders(true);
      else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[n].focus();
      } else return;
      e.stopPropagation(); e.preventDefault();
    };
    providerList.onfocusout = e => {
      if (!providerList.contains(e.relatedTarget) && e.relatedTarget !== providerBtn) closeProviders();
    };
    const grip = el.querySelector('.ocw-ai-grip');
    const dPanel = () => usesRail();
    function syncPanelD() {
      const d = dPanel();
      rootCls.toggle('ocw-ai-floating', d && floating() && isOpen());
      for (const b of brands.children) b.setAttribute('aria-pressed', String(b.dataset.p === st.provider));
      providerBtn.hidden = !d;
      floatBtn.hidden = !d;
      if (!d || !isOpen()) closeProviders();
      const attrs = { role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Resize AI panel',
        'aria-valuemin': 320, 'aria-valuemax': maxW(), 'aria-valuenow': widthPx() };
      for (const [key, value] of Object.entries(attrs)) {
        if (d) grip.setAttribute(key, value); else grip.removeAttribute(key);
      }
      if (!d) { tabAction.disabled = false; return; }
      const label = st.provider ? PROV[st.provider].name : 'Choose AI';
      if (providerBtn.textContent !== label) providerBtn.textContent = label;
      providerBtn.setAttribute('aria-label', 'Choose provider: ' + label);
      floatBtn.disabled = needsOverlay() && st.dFloat === false;
      floatBtn.title = floatBtn.disabled ? 'Will dock when space allows' :
        needsOverlay() ? 'Dock when space allows' : floating() ? 'Dock panel' : 'Float panel';
      floatBtn.setAttribute('aria-label', floatBtn.title);
      floatBtn.setAttribute('aria-pressed', String(floating()));
      tabAction.disabled = !st.provider;
      wideAction.title = st.dWide ? 'Narrower panel' : 'Wider panel';
      wideAction.setAttribute('aria-label', wideAction.title);
      grip.dataset.width = widthPx() + ' px';
      el.classList.toggle('ocw-ai-loading', !!st.provider && isOpen() && !loadedSet.has(st.provider));
    }
    function layout() {
      if (disposed) return;
      const root = document.documentElement;
      el.style.setProperty('--ocw-ai-w', widthPx() + 'px');
      root.style.setProperty('--ocw-ai-w', widthPx() + 'px');
      root.classList.toggle('ocw-ai-on', isOpen());
      btn.classList.toggle('ocw-ai-active', isOpen());
      btn.setAttribute('aria-pressed', String(isOpen()));
      btn.hidden = !!st.off;
      el.querySelector('[data-a="wide"]').classList.toggle('ocw-ai-on2', !!st.wide);
      el.querySelector('[data-a="wide"]').title = st.wide ? 'Narrower panel' : 'Wider panel';
      seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.p === st.provider)));
      el.classList.toggle('ocw-ai-first', !st.provider);
      pick.hidden = !!st.provider;
      seg.hidden = !st.provider;
      for (const [id, v] of Object.entries(views)) v.hidden = !isOpen() || id !== st.provider;
      if (st.provider) {
        unload.title = 'Unload ' + PROV[st.provider].name + ' to free memory';
        unload.setAttribute('aria-label', unload.title);
      }
      stat.hidden = !st.provider;
      syncPanelD();
    }
    const execp = (v, code) => new Promise(res => { try { v.executeScript({ code }, r => res(r && r[0])); } catch { res(undefined); } });
    function toast(t, ms = 3200) {
      toastEl.textContent = t; toastEl.hidden = false;
      clearTimeout(toast.t); toast.t = setTimeout(() => { toastEl.hidden = true; }, ms);
    }
    function copyText(t) {
      try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0;left:-999px'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); if (ok) return true; } catch { /* fall through */ }
      try { navigator.clipboard.writeText(t); return true; } catch { return false; }
    }
    // Is the user signed in on this site? Looks at the address and whether a sign-in button / the composer is there. No cookies.
    async function probe(id, v) {
      const sel = JSON.stringify(PROV[id].input);
      const r = await execp(v, '(function(){var q=function(s){try{return !!document.querySelector(s)}catch(e){return false}};return JSON.stringify({u:location.origin+location.pathname,c:q(' + sel + '),b:q(\'[data-testid="login-button"],[data-testid="signup-button"],a[href*="accounts.google.com/ServiceLogin"],a[href^="https://accounts.google.com/"][aria-label*="Sign in"]\')})})()');
      try { return JSON.parse(r); } catch { return null; /* not ready */ }
    }
    async function detect(id) {
      const v = views[id];
      if (!current(id, v) || !loadedSet.has(id)) return;
      const epoch = ++detectEpoch;
      const d = await probe(id, v);
      if (epoch !== detectEpoch || !current(id, v)) return;
      if (!d) { setStat(id, PROV[id].host, ''); return; }
      const out = PROV[id].login.test(d.u) || d.b || !d.c;
      setStat(id, PROV[id].host + (out ? ' — not signed in' : ' — signed in with your account'), out ? 'out' : 'in', d.u);
    }
    function setStat(id, text, cls, u) {
      if (id !== st.provider) return;
      statusText.textContent = text;
      stat.dataset.s = cls || '';
      if (cls === 'out') stat.title = 'Sign in once (use ↗ to open it in a tab); the panel shares that login.'; else stat.title = u || '';
    }
    function ensureView(id) {
      if (views[id]) return views[id];
      const v = document.createElement('webview');
      v.className = 'ocw-ai-view';
      v.dataset.p = id;
      v.addEventListener('loadstart', e => {
        if (!e.isTopLevel || views[id] !== v) return;
        if (current(id, v) && loadedSet.has(id)) cancelAiWork();
        loadedSet.delete(id);
        delete incoDone[id];
        if (current(id, v)) el.classList.add('ocw-ai-loading');
      });
      v.addEventListener('loadstop', () => {
        if (views[id] !== v || disposed) return;
        loadedSet.add(id);
        if (!current(id, v)) return;
        el.classList.remove('ocw-ai-loading');
        detect(id);
        // Let the incognito toggle settle first so a queued prompt lands in the incognito chat.
        settle(id).then(() => { if (pending[id] != null && current(id, v)) flushPrompt(id); });
      });
      v.addEventListener('newwindow', e => { try { e.preventDefault(); } catch { /* ignore */ } if (current(id, v) && /^https?:/.test(e.targetUrl)) chrome.tabs.create({ windowId, url: e.targetUrl, active: true }); });
      v.addEventListener('loadabort', e => { if (current(id, v) && e.isTopLevel && e.reason !== 'ERR_ABORTED' && e.code !== -3) { el.classList.remove('ocw-ai-loading'); setStat(id, PROV[id].host + ' — could not load', 'out'); if (dPanel()) toast('Could not load ' + PROV[id].name); } });
      // Claude's incognito frame is a huge box-shadow in its primary text colour, so it turns white in dark mode.
      // Style only: paint that frame the panel's own dark and keep the 'Incognito' header readable on it.
      // (webview.addContentScripts is ignored here; insertCSS on each committed load works.)
      if (id === 'claude') {
        const css = '[data-incognito],[class*="incognito-frame-in"]{box-shadow:0 0 0 6.25rem #0f0f0f!important}[data-testid="incognito-frame"]{color:#e8e6e3!important}';
        v.addEventListener('loadcommit', e => { if (e.isTopLevel) try { v.insertCSS({ code: css }); } catch { /* keep Claude\'s own frame */ } });
      }
      // A <webview> denies downloads unless the embedder allows them, so the site's own download buttons did nothing.
      v.addEventListener('permissionrequest', e => {
        if (e.permission === 'download' && current(id, v)) try { e.request.allow(); } catch { /* keep the default deny */ }
      });
      body.appendChild(v);
      views[id] = v;
      v.src = urlOf(id);
      return v;
    }
    // Put the prompt into the site's own input box. Never sends: no Enter key, no click on a send button.
    async function fill(id, text, valid, onlyEmpty) {
      const v = views[id];
      if (!v) return 'noview';
      const origin = new URL(urlOf(id)).origin;
      const code = '(function(){if(location.origin!==' + JSON.stringify(origin) + '||document.hidden)return "blocked";var sels=' + JSON.stringify(PROV[id].input) + ',text=' + JSON.stringify(text) + ';var el=null;' +
        'sels.split(",").forEach(function(s){if(el)return;var e=document.querySelector(s.trim());if(e&&e.getClientRects().length)el=e;});' +
        'if(!el)return "noinput";el.focus();var isT=/^(TEXTAREA|INPUT)$/.test(el.tagName);var cur=(isT?el.value:el.innerText)||"";var has=cur.replace(/\\s+/g,"")!=="";if(' + !!onlyEmpty + '&&has)return "skip";' +
        'if(isT){el.setSelectionRange(el.value.length,el.value.length);}else{var r=document.createRange();r.selectNodeContents(el);r.collapse(false);var s=getSelection();s.removeAllRanges();s.addRange(r);}' +
        'document.execCommand("insertText",false,(has?"\\n\\n":"")+text);' +
        'var got=((isT?el.value:el.innerText)||"").replace(/\\s+/g," ");return got.indexOf(text.replace(/\\s+/g," ").slice(0,24))>=0?"ok":"mismatch";})()';
      for (let i = 0; i < 40; i++) {
        if (!valid()) return 'cancelled';
        const r = await execp(v, code);
        if (!valid() || r === 'blocked') return 'cancelled';
        if (r === 'ok' || r === 'mismatch' || r === 'skip') return r;
        await new Promise(res => {
          const timer = setTimeout(() => { retry = null; res(); }, 300);
          retry = () => { clearTimeout(timer); retry = null; res(); };
        });
      }
      return 'noinput';
    }
    // Active tab of this window as "About this page: title — url". Never from a private window or a non-web page.
    const pageContext = () => new Promise(res => {
      try {
        if (chrome.extension.inIncognitoContext) return res(null);
        chrome.tabs.query({ active: true, windowId }, tabs => {
          const t = !chrome.runtime.lastError && tabs && tabs[0];
          let u = null; try { u = t && new URL(t.url); } catch { /* bad url */ }
          if (!t || t.incognito || !u || !/^https?:$/.test(u.protocol) || ORDER.some(i => u.hostname === PROV[i].host)) return res(null);
          const title = String(t.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
          res('About this page: ' + (title ? title + ' \u2014 ' : '') + t.url + '\n\n');
        });
      } catch { res(null); }
    });
    // The single scoped click: the provider's own incognito/temporary toggle, polled for ~5s, clicked once, only if
    // not already on (aria-pressed/checked/selected, "incognito" in the URL, or the provider's incognito banner text).
    // When unsure it does not click. Nothing else in the page is ever clicked.
    async function clickIncog(id, v, valid) {
      const P = PROV[id], origin = new URL(P.url).origin;
      const code = '(function(){if(location.origin!==' + JSON.stringify(origin) + '||document.hidden)return "wait";var b=null;' + JSON.stringify(P.incog.sels) + '.forEach(function(s){if(b)return;try{var e=document.querySelector(s);if(e&&e.getClientRects().length&&!e.disabled)b=e}catch(x){}});' +
        'if(!b)return "absent";var p=function(n){return b.getAttribute(n)==="true"};var own=b.innerText||"";var txt=(document.body.innerText||"");if(own)txt=txt.split(own).join("");' +
        'if(p("aria-pressed")||p("aria-checked")||p("aria-selected")||/incognito|temporary/i.test(location.href)||' + P.incog.on.toString() + '.test(txt))return "active";b.click();return "clicked";})()';
      for (let i = 0; i < 13; i++) {
        if (!valid()) return;
        const r = await execp(v, code);
        if (r === 'active') return;
        if (r === 'clicked') { await new Promise(res => setTimeout(res, 800)); return; }
        await new Promise(res => setTimeout(res, 400));
      }
    }
    // After a page load (or reopen) on a signed-in fresh new-chat page: incognito toggle first, then the page context.
    async function settle(id) {
      const v = views[id], P = PROV[id];
      const doInco = inco() && !!P.incog && !incoDone[id];
      if (!v || !current(id, v) || !loadedSet.has(id) || (!doInco && !ctxP)) return;
      const epoch = aiEpoch;
      const valid = () => epoch === aiEpoch && current(id, v) && loadedSet.has(id);
      if (doInco) incoDone[id] = 'run';
      let d = null;
      for (let i = 0; i < 14 && valid(); i++) {
        d = await probe(id, v);
        if (d && (P.login.test(d.u) || d.b || d.c)) break;
        await new Promise(res => setTimeout(res, 400));
      }
      let path = ''; try { path = new URL(d.u).pathname; } catch { /* no probe */ }
      const ok = valid() && d && d.c && !d.b && !P.login.test(d.u) && P.fresh.test(path);
      if (doInco) { if (ok) { await clickIncog(id, v, valid); incoDone[id] = valid() ? 'done' : undefined; } else incoDone[id] = valid() ? 'done' : undefined; }
      if (!ok || !valid() || !ctxP) return;
      const cp = ctxP; ctxP = null;
      const t = await cp;
      // Claude may re-render the composer after the toggle: fill re-queries the input on every try.
      if (!t || !valid()) return;
      if (await fill(id, t, valid, true) === 'ok') { try { v.focus(); } catch { /* ignore */ } }
      // ChatGPT can re-mount its composer after first paint and drop the text: refill only if it came back empty.
      for (const ms of [1500, 2500]) {
        await new Promise(res => setTimeout(res, ms));
        if (!valid()) return;
        await fill(id, t, valid, true);
      }
    }
    async function flushPrompt(id) {
      const text = pending[id];
      if (text == null) return;
      delete pending[id];
      clearTimeout(pendingTimeout);
      const v = views[id], epoch = aiEpoch;
      const deadline = Date.now() + 15000;
      const valid = () => epoch === aiEpoch && current(id, v) && loadedSet.has(id) && Date.now() < deadline;
      const r = await fill(id, text, valid);
      if (!valid() || r === 'cancelled') return;
      if (r === 'ok') { try { views[id].focus(); } catch { /* ignore */ } toast('Prompt filled in. Press Enter to send.'); }
      else { const ok = copyText(text); toast(ok ? 'Prompt copied, press Ctrl+V' : 'Could not fill the prompt. Type it by hand.', 5000); }
      return r;
    }
    // Guests can hold unsent drafts and live responses. Never navigate, detach or inspect
    // a hidden guest to guess whether it is safe to unload. Retire only the host UI.
    let restTimer;
    function restPanel() {
      clearTimeout(restTimer);
      if (disposed || isOpen()) return;
      closeProviders();
      providerList.replaceChildren();
      toastEl.textContent = statusText.textContent = '';
      stat.removeAttribute('title');
      el.classList.remove('ocw-ai-loading');
      el.classList.add('ocw-ai-resting');
    }
    function releaseClosed() {
      if (disposed || isOpen()) return;
      const ids = ORDER.filter(id => views[id]);
      if (!ids.length) return;
      const names = ids.map(id => PROV[id].name).join(', ');
      const guests = ids.map(id => views[id]);
      if (!window.confirm('Unload ' + names + ' in this window to free memory? Unsaved drafts may be lost and active responses may stop.')) return;
      if (disposed || isOpen() || ids.some((id, i) => views[id] !== guests[i])) return;
      cancelAiWork();
      ids.forEach((id, i) => {
        loadedSet.delete(id);
        delete views[id];
        guests[i].remove();
      });
      restPanel();
      notify();
    }
    powerListeners.push(hidden => { if (hidden && !isOpen()) restPanel(); });
    // The panel belongs to the page it was opened on: switching tabs, or that tab moving to another page (hash
    // changes aside), closes it so its "About this page" context never describes a page you have left.
    let openedOn = null;
    const pageKey = u => { try { const x = new URL(u); x.hash = ''; return x.href; } catch { return String(u || ''); } };
    const onTabActivated = info => { if (isOpen() && openedOn && info.windowId === windowId && info.tabId !== openedOn.id) close(); };
    const onTabUpdated = (tabId, change) => { if (isOpen() && openedOn && tabId === openedOn.id && change.url && pageKey(change.url) !== openedOn.key) close(); };
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    function open(focus = true) {
      if (disposed || st.off) return;
      clearTimeout(restTimer);
      el.classList.remove('ocw-ai-resting');
      el.classList.add('ocw-ai-open');
      chrome.tabs.query({ active: true, windowId }, tabs => {
        const t = !chrome.runtime.lastError && tabs && tabs[0];
        if (isOpen()) openedOn = t ? { id: t.id, key: pageKey(t.url || t.pendingUrl) } : null;
      });
      if (st.provider) { setStat(st.provider, PROV[st.provider].host, ''); ensureView(st.provider); }
      layout();
      notify();
      if (st.provider) detect(st.provider);
      if (focus && st.provider && views[st.provider]) { try { views[st.provider].focus(); } catch { /* ignore */ } }
    }
    function close() {
      cancelAiWork();
      ctxP = null;
      openedOn = null;
      el.classList.remove('ocw-ai-open');
      layout();
      clearTimeout(restTimer);
      if (saving) restPanel(); else restTimer = setTimeout(restPanel, 60000);
      notify();
    }
    // Button / shortcut: open and add the current page as context (never for ask(), which brings its own prompt).
    function toggle() {
      if (isOpen()) { close(); return; }
      ctxP = wantCtx() ? pageContext() : null;
      open();
      const id = st.provider;
      if (id && loadedSet.has(id)) settle(id);
    }
    function choose(id) {
      if (!ORDER.includes(id) || disposed || st.off) return;
      const queued = pickWait;
      cancelAiWork();
      st.provider = id; persist();
      setStat(id, PROV[id].host, '');
      if (!isOpen()) return;
      ensureView(id);
      layout();
      detect(id);
      try { views[id].focus(); } catch { /* ignore */ }
      if (queued != null && isOpen()) deliver(id, queued);
    }
    function setProvider(id) { choose(id); }
    seg.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setProvider(b.dataset.p); });
    el.querySelector('.ocw-ai-top').addEventListener('click', async e => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'close') close();
      else if (b.dataset.a === 'wide') {
        if (dPanel()) st.dWide = !st.dWide; else st.wide = !st.wide;
        persist(); layout();
      }
      else if (b.dataset.a === 'tab' && st.provider) {
        const v = views[st.provider], epoch = aiEpoch;
        let u = await execp(v, 'location.href');
        if (epoch !== aiEpoch || !current(st.provider, v)) return;
        if (!/^https?:/.test(u || '')) u = urlOf(st.provider);
        chrome.tabs.create({ windowId, url: u, active: true }, tab => {
          if (!chrome.runtime.lastError && tab && dPanel() && epoch === aiEpoch && current(st.provider, v)) close();
        });
      }
    });
    // Resize by dragging the left edge (the webview is shielded while dragging so it cannot swallow the pointer).
    let finishDrag;
    grip.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.classList.add('ocw-ai-drag');
      const move = ev => {
        if (ev.buttons === 0) { up(); return; }
        const width = Math.round(Math.max(320, Math.min(maxW(), innerWidth - 8 - ev.clientX)));
        if (dPanel()) { st.dWide = false; st.dWidth = width; } else { st.wide = false; st.width = width; }
        layout();
      };
      const up = () => {
        window.removeEventListener('mousemove', move, true); window.removeEventListener('mouseup', up, true);
        window.removeEventListener('blur', up); el.classList.remove('ocw-ai-drag'); finishDrag = null;
        if (!disposed) persist();
      };
      finishDrag = up;
      window.addEventListener('mousemove', move, true); window.addEventListener('mouseup', up, true); window.addEventListener('blur', up);
    });
    grip.addEventListener('dblclick', () => {
      if (dPanel()) { st.dWide = false; st.dWidth = 360; } else { st.wide = false; st.width = 420; }
      persist(); layout();
    });
    grip.onkeydown = e => {
      if (!dPanel() || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const width = e.key === 'Home' ? 320 : e.key === 'End' ? maxW() : widthPx() + (e.key === 'ArrowLeft' ? 16 : -16);
      st.dWide = false; st.dWidth = Math.max(320, Math.min(maxW(), width)); persist(); layout();
    };
    window.addEventListener('resize', layout);

    // ---- Prompts ----
    const langName = code => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(String(code || navigator.language || 'en').split(/[-_]/)[0]) || 'English'; } catch { return 'English'; } };
    const uiLang = () => { try { return chrome.i18n.getUILanguage(); } catch { return navigator.language; } };
    function build(mode, c) {
      const text = (c.text || '').trim();
      const src = c.url ? (c.title ? c.title + ' — ' : '') + c.url : '';
      if (mode === 'typed') return c.typed || '';
      if (mode === 'explain') return 'Explain this in simple terms:\n\n"' + text + '"' + (src ? '\n\n(From: ' + src + ')' : '');
      if (mode === 'translate') return 'Translate to ' + langName(c.lang || uiLang()) + ':\n\n"' + text + '"';
      if (mode === 'summarize') return text ? 'Summarize this:\n\n"' + text + '"' + (src ? '\n\n(From: ' + src + ')' : '') : 'Summarize this page: ' + (c.title ? c.title + '\n' : '') + (c.url || '');
      return text ? 'About this text' + (src ? ' from ' + src : '') + ':\n\n"' + text + '"\n\n' : '';
    }
    // Opens the panel and prefills the prompt (the user presses Enter). With no provider chosen yet, the choice card
    // shows first and the prompt waits for the choice.
    function ask(mode, ctx) {
      if (disposed || st.off) return false;
      cancelAiWork();
      ctxP = null;
      const prompt = build(mode, ctx || {});
      open(false);
      if (!st.provider) { pickWait = prompt; return true; }
      deliver(st.provider, prompt);
      return true;
    }
    function deliver(id, prompt) {
      if (!prompt) { try { views[id].focus(); } catch { /* ignore */ } return; }
      pending[id] = prompt;
      pendingTimeout = setTimeout(() => { delete pending[id]; }, 15000);
      ensureView(id);
      if (loadedSet.has(id)) flushPrompt(id);
    }
    // ---- Wiring: keys, selection pill and options sync from Frost Helper ----
    const ext = async msg => { try { const l = await new Promise(r => chrome.management.getAll(r)); const e = (l || []).find(x => x.enabled && x.name === 'Frost Helper'); if (!e) return null; return await chrome.runtime.sendMessage(e.id, msg); } catch { return null; } };
    const selection = async tab => { const r = tab && await ext({ type: 'ai-sel', tabId: tab.id }); return (r && r.text) || ''; };
    const onExternal = (msg, sender) => {
      if (!msg) return;
      if (msg.type === 'ai-ask' && msg.windowId === windowId) { ask(msg.mode, { text: msg.text, url: msg.url, title: msg.title, lang: msg.lang }); }
      else if (msg.type === 'ai-cfg' && typeof msg.enabled === 'boolean') { if (st.off === msg.enabled) { st.off = !msg.enabled; persist(); if (st.off) close(); layout(); notify(); } }
    };
    chrome.runtime.onMessageExternal.addListener(onExternal);
    const escapePanel = e => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || !dPanel() || !isOpen() || !providerList.hidden ||
          popOwner || edOn || !sw.hidden || !qs.hidden || qw.session || peeking() ||
          (!el.contains(e.target) && e.target !== btn && e.target !== document.body)) return;
      e.preventDefault();
      close(); btn.focus();
    };
    document.addEventListener('keydown', escapePanel);
    disposers.push(() => document.removeEventListener('keydown', escapePanel));
    const isCombo = e => e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyA' || e.key === 'A' || e.key === 'a');
    const onKey = e => { if (isCombo(e)) { e.preventDefault(); e.stopPropagation(); if (!st.off) toggle(); } };
    document.addEventListener('keydown', onKey, true);
    let lastViv = 0;
    const onViv = (win, combo) => { if (win === windowId && /^Alt\+Shift\+A$/i.test(combo) && Date.now() - lastViv > 150) { lastViv = Date.now(); if (!st.off) toggle(); } };
    try { vivaldi.tabsPrivate.onKeyboardShortcut.addListener(onViv); } catch { /* no forwarded shortcuts */ }

    // Settings: other code can listen for changes.
    const subs = new Set();
    const notify = () => subs.forEach(f => { try { f(); } catch { /* ignore */ } });
    function setOff(off) {
      st.off = !!off; persist();
      if (st.off) close();
      layout(); notify();
      ext({ type: 'ai-set', enabled: !st.off });
    }
    function setFlag(k, on) { if ((k === 'incognito' || k === 'pageContext') && !disposed) { st[k] = !!on; persist(); notify(); } }
    function setDefault(id) {
      if (disposed || (id !== 'ask' && !ORDER.includes(id))) return;
      cancelAiWork();
      st.provider = id === 'ask' ? null : id;
      persist();
      if (isOpen()) open(false); else layout();
      notify();
    }

    chrome.storage.local.get(KEY, r => {
      if (disposed) return;
      if (r && r[KEY] && !isOpen()) st = { ...st, ...r[KEY] };
      if (!ORDER.includes(st.provider)) st.provider = null;
      ready = true;
      layout(); notify();
      ext({ type: 'ai-get' }).then(c => { if (!disposed && c && c.enabled === false && !st.off) { st.off = true; close(); notify(); } });
    });

    window.__ocwAi = {
      open, close, toggle, ask, choose, selection, build, ext, syncLayout: layout,
      enabled: () => !st.off,
      provider: () => st.provider,
      providerName: () => (st.provider ? PROV[st.provider].name : ''),
      state: () => ({ ...st, open: isOpen(), ready, width: widthPx() }),
      setOff, setDefault, releaseClosed, setFlag, subscribe: f => { subs.add(f); return () => subs.delete(f); },
      urls, views, providers: PROV, uiLang, langName, marks,
    };
    layout();
    disposers.push(() => {
      disposed = true; clearTimeout(restTimer); cancelAiWork(); finishDrag?.(); rootCls.remove('ocw-ai-floating');
      chrome.tabs.onActivated.removeListener(onTabActivated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
      chrome.runtime.onMessageExternal.removeListener(onExternal);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', layout);
      try { vivaldi.tabsPrivate.onKeyboardShortcut.removeListener(onViv); } catch { /* ignore */ }
      document.documentElement.classList.remove('ocw-ai-on');
      document.documentElement.style.removeProperty('--ocw-ai-w');
      btn.remove(); el.remove();
      delete window.__ocwAi; delete window.__ocwAiBtn;
    });
  }

  // ---- B2 Frost settings: brand header, FROST group with "About Frost", page title ----
  // The settings page is rendered inside this UI document (.vivaldi-settings); CSS does the restyling,
  // this adds the few elements CSS cannot (brand, About Frost, title). Native controls are never touched.
  {
    const FROST_VERSION = '1.0.20';
    const RELEASES = 'https://github.com/Mntrvcss/frost/releases';
    // The Frost mark (six-spoke asterisk, as in LOGO) drawn in currentColor for toasts and menu rows.
    const SNOW = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M8 1.75v12.5M2.6 4.88l10.8 6.24M2.6 11.12l10.8-6.24"/></svg>';
    const added = [];
    // ---- In-browser updates ----
    // Frost Helper relays "check" / "install" to the native host (Frost.exe in native-messaging mode), which runs the
    // verified updater. Without helper or host, a read-only GitHub check still works and "Update now" opens RELEASES.
    const UPD_API = 'https://api.github.com/repos/Mntrvcss/frost/releases/latest';
    const UPD_SEEN = 'ocw-upd-dismissed', UPD_LAST = 'ocw-upd-last';
    const upd = (() => {
      const st = { phase: 'idle', current: FROST_VERSION, latest: '', url: RELEASES, error: '', viaHost: false, hostReason: '' };
      const subs = new Set();
      const emit = () => subs.forEach(f => { try { f(st); } catch { /* ignore */ } });
      const set = patch => { Object.assign(st, patch); emit(); };
      const parts = v => String(v || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
      const isNewer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
      const helper = async msg => {
        try {
          const list = await new Promise(r => chrome.management.getAll(r));
          const e = (list || []).find(x => x.enabled && x.name === 'Frost Helper');
          if (!e) return { ok: false, hostMissing: true, error: 'Frost Helper is not running' };
          const r = await chrome.runtime.sendMessage(e.id, msg);
          return r || { ok: false, hostMissing: true, error: 'Frost Helper is out of date: reload it in the extensions page' };
        } catch (err) { return { ok: false, hostMissing: true, error: String((err && err.message) || err) }; }
      };
      // Why in-browser updates are off, in plain words, with the raw message kept for troubleshooting.
      const hostReason = raw => {
        const m = String(raw || 'unknown reason');
        if (/not running/i.test(m)) return 'Frost Helper is not loaded. Open Vivaldi from the Frost shortcut.';
        if (/out of date|receiving end|establish connection/i.test(m)) return 'Frost Helper is out of date. Close Vivaldi completely, then open it from the Frost shortcut. (' + m + ')';
        if (/not installed|not found/i.test(m)) return 'The Frost updater is not registered. Run FrostSetup.exe again. (' + m + ')';
        if (/forbidden|access/i.test(m)) return 'Vivaldi blocked the Frost updater for this Helper. (' + m + ')';
        return m;
      };
      async function githubLatest() {
        const r = await fetch(UPD_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
        if (!r.ok) throw new Error('GitHub answered ' + r.status);
        const j = await r.json();
        const tag = String(j.tag_name || '').replace(/^v/i, '');
        if (!/^\d+\.\d+\.\d+$/.test(tag)) throw new Error('Unexpected release version');
        return { latest: tag, url: typeof j.html_url === 'string' && j.html_url.startsWith(RELEASES) ? j.html_url : RELEASES };
      }
      async function check() {
        if (st.phase === 'checking' || st.phase === 'installing') return st;
        set({ phase: 'checking', error: '' });
        try { localStorage.setItem(UPD_LAST, String(Date.now())); } catch { /* ignore */ }
        const r = await helper({ type: 'frost-update-check' });
        if (r.ok) {
          set({ viaHost: true, hostReason: '', current: r.current || st.current, latest: r.latest || '', url: RELEASES, phase: r.newer ? 'available' : 'uptodate' });
        } else if (r.hostMissing) {
          try {
            const g = await githubLatest();
            set({ viaHost: false, hostReason: hostReason(r.error), latest: g.latest, url: g.url, phase: isNewer(g.latest, st.current) ? 'available' : 'uptodate' });
          } catch (err) { set({ phase: 'error', error: 'Could not check for updates (' + ((err && err.message) || 'offline') + ')' }); }
        } else set({ phase: 'error', error: r.error || 'Could not check for updates' });
        return st;
      }
      async function install() {
        if (st.phase !== 'available') return st;
        if (!st.viaHost) { try { chrome.tabs.create({ url: st.url || RELEASES }); } catch { /* ignore */ } return st; }
        set({ phase: 'installing', error: '' });
        const r = await helper({ type: 'frost-update-install' });
        if (r.ok) set({ phase: r.state === 'uptodate' ? 'uptodate' : 'restart', current: r.state === 'uptodate' ? st.current : (r.version || st.latest) });
        else set({ phase: 'error', error: r.error || 'The update failed. Nothing was changed.' });
        return st;
      }
      const canRestart = () => { try { return typeof vivaldi.runtimePrivate.restart === 'function'; } catch { return false; } };
      const restart = () => { try { vivaldi.runtimePrivate.restart(); } catch { /* ignore */ } };
      return { st, check, install, restart, canRestart, subscribe: f => { subs.add(f); return () => subs.delete(f); } };
    })();
    window.__ocwUpd = upd;
    disposers.push(() => { delete window.__ocwUpd; });

    // Startup notice: one quiet check per window start (at most every 6 hours), after the browser has settled.
    {
      let notice = null, off = null;
      const dismissed = v => { try { return localStorage.getItem(UPD_SEEN) === v; } catch { return false; } };
      const closeNotice = () => { notice?.remove(); notice = null; off?.(); off = null; };
      const paint = () => {
        if (!notice) return;
        const s = upd.st;
        const b = notice.querySelector('b'), d = notice.querySelector('span:not(.ocw-snd-toast-ic)'), go = notice.querySelector('.ocw-upd-go'), later = notice.querySelector('.ocw-upd-later');
        later.hidden = s.phase !== 'available' && s.phase !== 'error';
        go.disabled = s.phase === 'installing';
        if (s.phase === 'available') { b.textContent = 'Frost ' + s.latest + ' is available'; d.textContent = s.viaHost ? 'You have ' + s.current : 'Opens the download page'; go.textContent = 'Update now'; }
        else if (s.phase === 'installing') { b.textContent = 'Installing Frost ' + s.latest; d.textContent = 'Keep Vivaldi open'; go.textContent = 'Installing…'; }
        else if (s.phase === 'restart') { b.textContent = 'Frost ' + (s.current || s.latest) + ' is installed'; d.textContent = upd.canRestart() ? 'Restart Frost to apply' : 'Close and reopen Vivaldi to apply'; go.textContent = 'Restart'; go.hidden = !upd.canRestart(); }
        else if (s.phase === 'error') { b.textContent = 'Update failed'; d.textContent = s.error; go.textContent = 'Try again'; }
        else closeNotice();
      };
      function show() {
        if (notice) return;
        notice = h('div', 'ocw-snd-toast ocw-upd-toast');
        notice.setAttribute('role', 'status');
        const icon = h('span', 'ocw-snd-toast-ic', SNOW); icon.setAttribute('aria-hidden', 'true');
        const copy = h('div'); copy.append(h('b'), h('span'));
        const go = h('button', 'ocw-upd-go'); go.type = 'button';
        const later = h('button', 'ocw-upd-later'); later.type = 'button'; later.textContent = 'Later';
        later.addEventListener('click', () => { try { localStorage.setItem(UPD_SEEN, upd.st.latest); } catch { /* ignore */ } closeNotice(); });
        go.addEventListener('click', () => {
          const p = upd.st.phase;
          if (p === 'restart') upd.restart();
          else if (p === 'error') upd.check().then(() => { if (upd.st.phase === 'available') upd.install(); });
          else upd.install().then(() => { if (!upd.st.viaHost) closeNotice(); });
        });
        notice.append(icon, copy, go, later);
        dsStack().appendChild(notice);
        off = upd.subscribe(paint);
        paint();
      }
      const startup = () => {
        let last = 0; try { last = Number(localStorage.getItem(UPD_LAST)) || 0; } catch { /* ignore */ }
        if (Date.now() - last < 6 * 3600 * 1000) return;
        upd.check().then(s => { if (s.phase === 'available' && !dismissed(s.latest)) show(); });
      };
      let startTimer = 0;
      chrome.windows.getCurrent(w => {
        if (!w || w.incognito || w.type !== 'normal') return;
        startTimer = setTimeout(() => { (window.requestIdleCallback || (f => f()))(startup); }, 12000);
      });
      disposers.push(() => { clearTimeout(startTimer); closeNotice(); });
    }
    // Static artwork only: never sample a real page, favicon or bookmark.
    function layoutPreview(side) {
      const colors = ['#e38171','#8a9de0','#59a89b','#d7a055','#9d85c5','#739bbb'];
      const icon = (x,y,i) => `<g transform="translate(${x} ${y})">
        <rect width="8" height="8" rx="2.5" fill="${colors[i]}"/>
        <path d="${['M3 2v4l3-2Z','M2 3h4M2 5h3','M2 5l2-3 2 3','M4 2v4M2 4h4','M2 2l4 4M2 6l4-4','M2 4l2 2 2-4'][i]}" stroke="white" fill="none" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`;
      const shelf = colors.map((_,i) => icon(i*14,0,i)).join('');
      const sidebar = side ? `<g class="ocw-preview-rail">
        <rect x="5" y="22" width="60" height="131" rx="6" fill="var(--mini-rail)"/>
        ${colors.map((_,i) => icon(13 + (i%3)*18,29 + Math.floor(i/3)*15,i)).join('')}
        <path d="M12 59H58" stroke="currentColor" opacity=".16"/>
        <rect x="9" y="65" width="52" height="16" rx="4" fill="currentColor" opacity=".12"/>
        ${[2,4,1,0].map((id,i) => icon(13,69+i*16,id) +
          `<rect x="25" y="${71+i*16}" width="${[31,23,27,19][i]}" height="3" rx="1.5" fill="currentColor" opacity=".52"/>`).join('')}
        <path d="M13 142h6m-3-3v6M25 142h18" fill="none" stroke="currentColor" stroke-linecap="round" opacity=".65"/>
      </g>` : '';
      return `<svg class="ocw-layout-preview" viewBox="0 0 280 158" aria-hidden="true" focusable="false">
        <rect width="280" height="158" fill="var(--mini-page)"/>
        <g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M11 6v9m-4-7 8 5m-8 0 8-5"/>
          <path opacity=".6" d="M251 11h5m5-2 4 4m0-4-4 4"/>
          <path transform="translate(${side ? 28 : 73} 8)" d="M3 0 0 3l3 3m6-6 3 3-3 3m13-4a3 3 0 1 0 0 2m0-4v2h-2"/>
          <path transform="translate(${side ? 219 : 181} 11)" d="M-3 0H3M0-3V3M9 0l2-3 2 3-2 3Z"/>
        </g>
        <rect x="${side ? 71 : 103}" y="5" width="${side ? 135 : 73}" height="12" rx="5" fill="currentColor" opacity=".07"/>
        ${icon(side ? 78 : 108,7,2)}
        <rect x="${side ? 91 : 120}" y="9.5" width="${side ? 62 : 42}" height="3" rx="1.5" fill="currentColor" opacity=".48"/>
        ${side ? sidebar : icon(202,7,0) + icon(213,7,1) + icon(224,7,4)}
        <g class="ocw-preview-shelf" transform="translate(${side ? 133 : 101} 23)">${shelf}</g>
        <g transform="translate(${side ? 96 : 63} 0)">
          <g class="ocw-preview-story">
            <path d="M2 44h32" stroke="#69a69c" stroke-width="3" stroke-linecap="round"/>
            <path d="M4 55h108M4 66h72" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>
            <path d="M2 77h120m-120 6h96" stroke="currentColor" opacity=".45" stroke-width="2.5" stroke-linecap="round"/>
            <rect y="92" width="154" height="49" rx="4" fill="#bacfd6"/>
            <circle cx="116" cy="107" r="9" fill="#fff0ce"/>
            <path fill="#819eaf" d="M0 129l31-19 9 3 19-15 35 23 14-6 12 3 20-9 14 7v18H0Z"/>
            <path fill="#eaf1ee" d="M40 113l19-15 21 14-14-5-4 4-7-5-6 7-2-3Z"/>
            <path fill="#517c82" d="M0 118l16-7 31 14 10-3 22 8 26-7 14-1 35-11v26H0Z"/>
            <path fill="#294d55" d="M0 124l30 5 44 8 38-7 22-9 20-2v18q0 4-4 4H4q-4 0-4-4Z"/>
          </g>
        </g>
      </svg>`;
    }
    const themePreview = '<span aria-hidden="true" class="ocw-theme-preview"><i></i><i></i><i></i></span>';
    const choiceLabel = name => `<span class="ocw-choice-label">${name}<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="9"/><path d="m5 9 3 3 5-6"/></svg></span>`;
    const decorate = root => {
      if (root.dataset.ocwSet) return;
      const sb = root.querySelector('.settings-sidebar'), ct = root.querySelector('.settings-content');
      if (!sb || !ct) return;
      root.dataset.ocwSet = '1';
      const brand = h('div', 'ocw-set-brand', '<span class="ocw-set-logo">' + LOGO + '</span><b>Frost</b>');
      sb.prepend(brand);
      const grp = h('div', 'ocw-set-frost', '<div class="ocw-set-cap">FROST</div><button type="button" class="ocw-set-item ocw-set-aboutbtn"><span class="ocw-set-ic">' + SNOW + '</span><span>About Frost</span></button><button type="button" class="ocw-set-item ocw-set-helper"><span class="ocw-set-ic"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M6.5 2.5h3v1.6a1.2 1.2 0 1 0 2.4 0V2.5H13.5v3h-1.6a1.2 1.2 0 1 0 0 2.4h1.6v5.6h-11V8.9h1.6a1.2 1.2 0 1 0 0-2.4H2.5v-4h4z"/></svg></span><span>Frost Helper</span></button>');
      const nativeNav = sb.querySelector('.settings-navigation');
      if (nativeNav) nativeNav.before(grp); else sb.append(grp);
      const aiItem = h('button', 'ocw-set-item ocw-set-aibtn', '<span class="ocw-set-ic"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8 9.6 6.4 14.2 8 9.6 9.6 8 14.2 6.4 9.6 1.8 8 6.4 6.4z"/></svg></span><span>AI panel</span>');
      aiItem.type = 'button';
      grp.querySelector('.ocw-set-cap').after(aiItem);
      const aiPage = h('div', 'ocw-set-about ocw-set-aipage', '<h1 class="ocw-set-title">AI panel</h1><section class="ocw-about-card">' +
        '<div class="ocw-about-row"><span>Default AI</span><span class="ocw-ai-segset" role="radiogroup"><button type="button" data-v="claude">Claude</button><button type="button" data-v="chatgpt">ChatGPT</button><button type="button" data-v="gemini">Gemini</button><button type="button" data-v="ask">Ask each time</button></span></div>' +
        '<div class="ocw-about-row"><span>Shortcut</span><span><kbd class="ocw-ai-kbd">Alt</kbd> <kbd class="ocw-ai-kbd">Shift</kbd> <kbd class="ocw-ai-kbd">A</kbd><small class="ocw-ai-hint">Ctrl Shift A is already Vivaldi\u2019s tab popout</small></span></div>' +
        '<div class="ocw-about-row"><span>Start chats in incognito<small class="ocw-ai-hint">Opens a temporary chat in Claude, ChatGPT and Gemini when you are signed in</small></span><button type="button" class="ocw-ai-sw" data-k="incognito" role="switch" aria-label="Start chats in incognito"><i></i></button></div>' +
        '<div class="ocw-about-row"><span>Include the current page<small class="ocw-ai-hint">Types its title and address into the box; never sent, never from private windows</small></span><button type="button" class="ocw-ai-sw" data-k="pageContext" role="switch" aria-label="Include the current page"><i></i></button></div>' +
        '<div class="ocw-about-row"><span>Turn off AI panel<small class="ocw-ai-hint">Hides the AI button and the shortcut</small></span><button type="button" class="ocw-ai-sw" role="switch" aria-label="Turn off AI panel"><i></i></button></div></section>' +
        '<p class="ocw-ai-note">The panel shows the official site, signed in with your own account. Frost never uses an API, reads your logins or sends a prompt for you.</p>');
      // Provider logos (the same marks as the panel header); the name stays as label and tooltip.
      aiPage.querySelectorAll('.ocw-ai-segset button').forEach(b => {
        const m = window.__ocwAi?.marks?.[b.dataset.v];
        if (!m) return;
        b.setAttribute('aria-label', b.textContent); b.title = b.textContent;
        b.classList.add('ocw-ai-logo');
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + m + '</svg>';
      });
      const release = h('button', 'ocw-about-check ocw-ai-release');
      release.type = 'button';
      release.textContent = 'Unload all';
      const releaseNote = h('small', 'ocw-ai-hint');
      const releaseLabel = h('span');
      releaseLabel.append('AI memory', releaseNote);
      const releaseRow = h('div', 'ocw-about-row');
      releaseRow.append(releaseLabel, release);
      aiPage.querySelector('section').append(releaseRow);
      release.onclick = () => window.__ocwAi?.releaseClosed();
      ct.append(aiPage);
      const aiSync = () => {
        const a = window.__ocwAi; if (!a) return;
        const stt = a.state();
        const count = Object.keys(a.views).length;
        release.disabled = stt.open || !count;
        releaseNote.textContent = stt.open ? 'Close the panel first' : count ? 'Loaded in this window: ' + count : 'No providers loaded';
        aiPage.querySelectorAll('.ocw-ai-segset button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === (stt.provider || 'ask'))));
        aiPage.querySelector('.ocw-ai-sw[aria-label="Turn off AI panel"]').setAttribute('aria-checked', String(!!stt.off));
        aiPage.querySelectorAll('.ocw-ai-sw[data-k]').forEach(b => b.setAttribute('aria-checked', String(stt[b.dataset.k] !== false)));
      };
      aiPage.querySelector('.ocw-ai-segset').addEventListener('click', e => { const b = e.target.closest('button'); if (b && window.__ocwAi) window.__ocwAi.setDefault(b.dataset.v); });
      aiPage.querySelector('.ocw-ai-sw[aria-label="Turn off AI panel"]').addEventListener('click', () => { if (window.__ocwAi) window.__ocwAi.setOff(!window.__ocwAi.state().off); });
      aiPage.querySelectorAll('.ocw-ai-sw[data-k]').forEach(b => b.addEventListener('click', () => { const a = window.__ocwAi; if (a) a.setFlag(b.dataset.k, a.state()[b.dataset.k] === false); }));
      const aiUnsub = window.__ocwAi ? window.__ocwAi.subscribe(aiSync) : null;
      aiSync();
      const title = h('h1', 'ocw-set-title', '');
      ct.prepend(title);
      const about = h('div', 'ocw-set-about', '');
      about.innerHTML = '<h1 class="ocw-set-title">About Frost</h1><section class="ocw-about-card"><div class="ocw-about-hero"><span class="ocw-about-logo">' + LOGO.replace('width="28" height="28"', 'width="56" height="56"') + '</span><div><b>Frost</b><span class="ocw-about-ver"></span></div></div>' +
        '<div class="ocw-about-row"><span>Browser engine</span><span class="ocw-about-viv"></span></div>' +
        '<div class="ocw-about-row"><span>Frost Helper</span><span class="ocw-about-helper"></span></div>' +
        '<div class="ocw-about-row"><span>Updates<small class="ocw-ai-hint ocw-upd-note" role="status"></small></span><button type="button" class="ocw-about-check">Check for updates</button></div></section>';
      ct.append(about);
      // Browser engine row: Vivaldi's own API first, then the user-agent data every Chromium build exposes.
      const eng = { viv: '', chromium: '' };
      const fillViv = () => {
        about.querySelector('.ocw-about-ver').textContent = 'Frost ' + (upd.st.current || FROST_VERSION) + (eng.viv ? ' \u2014 based on Vivaldi ' + eng.viv : '');
        about.querySelector('.ocw-about-viv').textContent = [eng.viv && 'Vivaldi ' + eng.viv, eng.chromium && 'Chromium ' + eng.chromium].filter(Boolean).join(' \u00b7 ') || 'Unknown';
      };
      const uaChromium = () => { const m = /Chrome\/(\d+(?:\.\d+){0,3})/.exec(navigator.userAgent || ''); return m ? m[1] : ''; };
      eng.chromium = uaChromium();
      fillViv();
      try {
        const ua = navigator.userAgentData;
        if (ua && ua.getHighEntropyValues) {
          ua.getHighEntropyValues(['fullVersionList']).then(d => {
            const pick = re => ((d.fullVersionList || []).find(b => re.test(b.brand)) || {}).version || '';
            eng.chromium = pick(/^Chromium$/) || pick(/^Google Chrome$/) || eng.chromium;
            eng.viv = eng.viv || pick(/^Vivaldi$/);
            fillViv();
          }, () => {});
        }
      } catch { /* no user-agent data */ }
      try {
        const gv = new Promise(res => { try { const p = vivaldi.utilities.getVersion(res); if (p && p.then) p.then(res, () => res(null)); } catch { res(null); } });
        gv.then(v => {
          if (!v) return;
          if (v.vivaldiVersion) eng.viv = v.vivaldiVersion;
          if (v.chromiumVersion) eng.chromium = v.chromiumVersion;
          fillViv();
        });
      } catch { /* older Vivaldi */ }
      try {
        chrome.management.getAll(l => {
          const e = (l || []).find(x => x.name === 'Frost Helper' || x.name === 'YouTube Clean');
          about.querySelector('.ocw-about-helper').textContent = e ? e.version + (e.enabled ? '' : ' (off)') : 'not installed';
        });
      } catch { about.querySelector('.ocw-about-helper').textContent = 'unknown'; }
      const chk = about.querySelector('.ocw-about-check'), note = about.querySelector('.ocw-upd-note');
      const offReason = s => !s.viaHost && s.hostReason ? '. In-browser updates are off: ' + s.hostReason : '';
      const paintUpd = () => {
        const s = upd.st;
        chk.disabled = s.phase === 'checking' || s.phase === 'installing';
        chk.hidden = false;
        if (s.phase === 'checking') { chk.textContent = 'Checking\u2026'; note.textContent = ''; }
        else if (s.phase === 'uptodate') { chk.textContent = 'Check again'; note.textContent = 'Frost is up to date' + offReason(s); }
        else if (s.phase === 'available') { chk.textContent = 'Update now'; note.textContent = 'Frost ' + s.latest + ' is available' + (s.viaHost ? '' : ' \u2014 opens the download page') + offReason(s); }
        else if (s.phase === 'installing') { chk.textContent = 'Installing\u2026'; note.textContent = 'Keep Vivaldi open'; }
        else if (s.phase === 'restart') {
          note.textContent = upd.canRestart() ? 'Restart Frost to apply the update' : 'Close and reopen Vivaldi to apply the update';
          chk.textContent = 'Restart now'; chk.hidden = !upd.canRestart();
        }
        else if (s.phase === 'error') { chk.textContent = 'Try again'; note.textContent = s.error; }
        else { chk.textContent = 'Check for updates'; note.textContent = ''; }
        fillViv();
      };
      chk.addEventListener('click', () => {
        const p = upd.st.phase;
        if (p === 'available') upd.install();
        else if (p === 'restart') upd.restart();
        else upd.check();
      });
      const updOff = upd.subscribe(paintUpd);
      paintUpd();
      const helperItem = grp.querySelector('.ocw-set-helper');
      helperItem.addEventListener('click', () => setAbout(true, false, false, false, true));
      const item = grp.querySelector('.ocw-set-aboutbtn');
      const layoutItem = h('button', 'ocw-set-item ocw-set-layout', '<span class="ocw-set-ic">' + GRID_SVG + '</span>Layout & appearance');
      layoutItem.type = 'button';
      grp.querySelector('.ocw-set-cap').after(layoutItem);
      const layoutPage = h('div', 'ocw-set-about ocw-layout-page',
        '<h1 class="ocw-set-title">Layout & appearance</h1><section class="ocw-about-card">' +
        '<div class="ocw-design-row"><h2>Layout</h2><div role="group" aria-label="Layout">' +
        '<button type="button" data-layout="a">' + layoutPreview(false) + choiceLabel('A · Top bar') + '</button>' +
        '<button type="button" data-layout="d">' + layoutPreview(true) + choiceLabel('D · Sidebar') + '</button></div></div>' +
        '<div class="ocw-about-row ocw-panel-mode-row"><span>Tabs panel<small class="ocw-ai-hint">Button, left edge and F6</small></span>' +
        '<div class="ocw-ai-segset" role="radiogroup" aria-label="Tabs panel">' +
        '<button type="button" role="radio" data-pmode="push">Push</button><button type="button" role="radio" data-pmode="over">Over</button></div></div>' +
        '<div class="ocw-design-row"><h2>Frost theme</h2><div role="group" aria-label="Frost theme">' +
        '<button type="button" data-scheme="dark">' + themePreview + choiceLabel('Dark') + '</button>' +
        '<button type="button" data-scheme="light">' + themePreview + choiceLabel('Light') + '</button></div></div></section>' +
        '<p class="ocw-ai-note">The address bar adapts to the page. The sidebar uses your first three site shortcuts.</p>');
      const shelfRow = h('label','ocw-about-row','<span>Show bookmarks bar<small class="ocw-ai-hint">Shows your saved sites below the address bar when available.</small></span>');
      const shelfBox = Object.assign(h('input','ocw-setting-shelf'), { type:'checkbox', checked: !shelfHidden });
      shelfBox.onchange = () => chrome.storage.local.set({ [shelfHiddenKey]: !shelfBox.checked }, () => {
        if (chrome.runtime.lastError) {
          shelfBox.checked = !shelfHidden;
          window.__ocwSites?.toast({ title: 'Could not save bookmarks bar preference.' });
        }
      });
      shelfRow.append(shelfBox);
      layoutPage.querySelector('section').append(shelfRow);
      const memoryRow = h('label', 'ocw-about-row', '<span>Memory saver<small class="ocw-ai-hint"></small></span>');
      const memoryBox = Object.assign(h('input', 'ocw-setting-memory'), { type: 'checkbox', disabled: true });
      const memoryHint = memoryRow.querySelector('small');
      memoryRow.append(memoryBox);
      layoutPage.querySelector('section').append(memoryRow);
      let memoryReleased = false, memoryWriting = false, memoryTimer = 0, memoryReadId = 0;
      const paintMemory = state => {
        if (memoryReleased) return;
        if (!state) {
          memoryBox.checked = false; memoryBox.disabled = true;
          memoryHint.textContent = 'Not available in this version of Vivaldi.';
          return;
        }
        memoryBox.disabled = false;
        memoryBox.checked = state.on;
        const levelName = state.on ? { 0: 'Minimum', 2: 'Maximum' }[state.level] : '';
        memoryHint.textContent = levelName
          ? 'On at Vivaldi\'s ' + levelName + ' level. Change the level in Vivaldi\'s Performance settings.'
          : 'Unloads tabs you have not used for a few hours. They reload when you open them.';
      };
      const refreshMemory = async () => {
        const id = ++memoryReadId;
        const state = await readMemorySaver();
        if (memoryReleased || memoryWriting || id !== memoryReadId) return;
        paintMemory(state);
      };
      memoryBox.onchange = async () => {
        const wanted = memoryBox.checked;
        memoryWriting = true;
        memoryReadId++;
        const hadFocus = document.activeElement === memoryBox;
        memoryBox.disabled = true;
        try { await writeMemorySaver(wanted); } catch { /* the read-back below reports the real state */ }
        const state = await readMemorySaver();
        memoryWriting = false;
        if (memoryReleased) return;
        paintMemory(state);
        if (hadFocus && !memoryBox.disabled && (document.activeElement === memoryBox || document.activeElement === document.body || !document.activeElement)) memoryBox.focus({ preventScroll: true });
        if (!state || state.on !== wanted) window.__ocwSites?.toast({ title: 'Could not change Memory saver' });
      };
      let memoryPrefsOff = null;
      try {
        const onChanged = window.vivaldi?.prefs?.onChanged;
        const memoryListener = path => {
          if (memoryWriting || (path !== MEMORY_STATE_PATH && path !== MEMORY_LEVEL_PATH)) return;
          clearTimeout(memoryTimer);
          memoryTimer = setTimeout(refreshMemory, 100);
        };
        onChanged?.addListener?.(memoryListener);
        memoryPrefsOff = () => { try { onChanged?.removeListener?.(memoryListener); } catch { /* already gone */ } };
      } catch { /* sync is best-effort */ }
      refreshMemory();
      const searchItem = h('button','ocw-set-item ocw-set-search','<span class="ocw-set-ic">' + QI.search + '</span>Frost search');
      searchItem.type = 'button';
      const searchPage = h('div','ocw-set-about ocw-set-searchpage',
        '<h1 class="ocw-set-title">Frost search</h1><section class="ocw-about-card"></section>' +
        '<p class="ocw-ai-note">Choose Google for ordinary Frost searches or keep your Vivaldi engine. Private windows use their own search settings.</p>');
      if (libraryAllowed) {
        layoutItem.after(searchItem);
        mountSearchPrefs(searchPage.querySelector('section'));
        ct.append(searchPage);
      }
      ct.append(layoutPage);
      // Frost Helper options, embedded (the extension serves options.html to this UI; see its manifest).
      const helperPage = h('div', 'ocw-set-about ocw-set-helperpage', '<div class="ocw-helper-head"><span class="ocw-helper-ic"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 2.5h3v1.6a1.2 1.2 0 1 0 2.4 0V2.5H13.5v3h-1.6a1.2 1.2 0 1 0 0 2.4h1.6v5.6h-11V8.9h1.6a1.2 1.2 0 1 0 0-2.4H2.5v-4z"/></svg></span><h1 class="ocw-set-title">Frost Helper</h1></div><p class="ocw-ai-note ocw-helper-note">Site tweaks and browser tools. Changes apply to open tabs where supported.</p><div class="ocw-helper-host"></div>');
      ct.append(helperPage);
      const helperHost = helperPage.querySelector('.ocw-helper-host');
      // The UI cannot frame the extension page (blocked by its own policy), so host it in a <webview> like the web panels.
      let helperTimer = 0, helperPoll = 0;
      const openHelperTab = e => chrome.tabs.query({}, tabs => {
        const open = (tabs || []).find(t => (t.url || '').startsWith(e.optionsUrl));
        if (open) chrome.tabs.update(open.id, { active: true }, () => { void chrome.runtime.lastError; chrome.windows.update(open.windowId, { focused: true }, () => void chrome.runtime.lastError); });
        else chrome.tabs.create({ url: e.optionsUrl });
      });
      const helperFallback = (e, why) => {
        clearTimeout(helperTimer);
        console.warn('[ocw] Frost Helper webview failed:', why);
        helperHost.replaceChildren(h('p', 'ocw-ai-note', 'Frost Helper opened in its own tab.'));
        openHelperTab(e);
      };
      const mountHelper = () => {
        clearTimeout(helperTimer); clearInterval(helperPoll);
        helperHost.replaceChildren();
        try {
          chrome.management.getAll(l => {
            if (!root.classList.contains('ocw-helperpage-on')) return;
            const e = (l || []).find(x => x.enabled && x.name === 'Frost Helper');
            if (!e || !e.optionsUrl) { helperHost.replaceChildren(h('p', 'ocw-ai-note', 'Frost Helper is not installed or is turned off. Turn it on in the extensions page, then open this page again.')); return; }
            const f = document.createElement('webview');
            f.className = 'ocw-helper-frame';
            f.setAttribute('allowtransparency', 'true');
            const scheme = document.documentElement.dataset.ocwScheme === 'light' ? 'light' : 'dark';
            let done = false;
            f.addEventListener('loadstop', () => { done = true; clearTimeout(helperTimer); });
            f.addEventListener('loadabort', ev => { if (ev.isTopLevel && ev.reason !== 'ERR_ABORTED' && ev.code !== -3) helperFallback(e, ev.reason || ev.code); });
            // Auto-height: the page logs its height; the webview has no cross-document postMessage to the UI.
            const grow = n => { if (n > 0) { done = true; clearTimeout(helperTimer); f.style.height = Math.max(120, Math.ceil(n) + 4) + 'px'; } };
            f.addEventListener('consolemessage', ev => {
              const m = /^frost-helper-height:(\d+)/.exec(ev.message || '');
              if (m) grow(Number(m[1]));
            });
            // Backup for the console message: ask the page for its height while it is shown.
            clearInterval(helperPoll);
            helperPoll = setInterval(() => {
              if (!f.isConnected) { clearInterval(helperPoll); return; }
              try { f.executeScript({ code: "Math.ceil(document.querySelector('main').getBoundingClientRect().height)" }, r => { void chrome.runtime.lastError; grow(Number(r && r[0])); }); } catch { /* not ready */ }
            }, 700);
            f.addEventListener('newwindow', ev => { try { ev.preventDefault(); } catch { /* ignore */ } if (/^https?:/.test(ev.targetUrl)) chrome.tabs.create({ url: ev.targetUrl }); });
            helperHost.replaceChildren(f);
            f.src = e.optionsUrl + '?embedded=1&scheme=' + scheme;
            helperTimer = setTimeout(() => { if (!done && helperHost.contains(f)) helperFallback(e, 'timeout'); }, 8000);
          });
        } catch { helperHost.replaceChildren(h('p', 'ocw-ai-note', 'Frost Helper could not be loaded.')); }
      };
      syncChoices();
      syncPanelModeRow();
      const pmodeGroup = layoutPage.querySelector('.ocw-panel-mode-row [role="radiogroup"]');
      const pickPanelMode = b => { if (!b) return; chrome.storage.local.set({ [PANEL_MODE_KEY]: b.dataset.pmode }); setPanelMode(b.dataset.pmode === 'over'); b.focus({ preventScroll: true }); };
      pmodeGroup.addEventListener('click', e => pickPanelMode(e.target.closest('[data-pmode]')));
      pmodeGroup.addEventListener('keydown', e => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const all = [...pmodeGroup.querySelectorAll('[data-pmode]')];
        pickPanelMode(all[(all.indexOf(e.target.closest('[data-pmode]')) + step + all.length) % all.length]);
      });
      layoutPage.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b?.matches('[data-layout],[data-scheme]')) return;
        appearanceChanged = true;
        applyAppearance({ ...appearance, ...b.dataset });
        chrome.storage.local.set({ [appearanceKey]: appearance });
      });
      const setAbout = (on, ai = false, layout = false, search = false, helper = false) => {
        root.classList.toggle('ocw-search-on', on && search);
        searchItem.classList.toggle('ocw-set-active', on && search);
        ct.scrollTop = 0;
        root.classList.toggle('ocw-about-on', on);
        root.classList.toggle('ocw-aipage-on', on && ai);
        root.classList.toggle('ocw-layout-on', on && layout);
        root.classList.toggle('ocw-helperpage-on', on && helper);
        helperItem.classList.toggle('ocw-set-active', on && helper);
        if (on && helper) mountHelper(); else { clearTimeout(helperTimer); clearInterval(helperPoll); helperHost.replaceChildren(); }
        item.classList.toggle('ocw-set-active', on && !ai && !layout && !search && !helper);
        aiItem.classList.toggle('ocw-set-active', on && ai);
        layoutItem.classList.toggle('ocw-set-active', on && layout);
        if (on && ai) aiSync();
      };
      searchItem.onclick = () => setAbout(true, false, false, true);
      layoutItem.addEventListener('click', () => { setAbout(true, false, true); refreshMemory(); });
      item.addEventListener('click', () => setAbout(true));
      aiItem.addEventListener('click', () => setAbout(true, true));
      const abort = new AbortController();
      sb.querySelector('.settings-navigation')?.addEventListener('click', () => setAbout(false), { capture: true, signal: abort.signal });
      // Keep native settings, search and navigation in charge. The compact selector
      // forwards the chosen category; no preference values are copied or written.
      const compact = h('select', 'ocw-settings-select');
      compact.setAttribute('aria-label', 'Settings category');
      const summary = h('div', 'ocw-settings-count');
      summary.setAttribute('role', 'status');
      const settingsSearch = sb.querySelector('.settings-search');
      const links = h('div','ocw-settings-links');
      const guide = h('p','ocw-settings-guide');
      const clearSearch = () => {
        if (!settingsSearch?.value) return;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(settingsSearch, '');
        settingsSearch.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const nativeCategory = id => sb.querySelector('.settings-navigation [data-id="' + id + '"] .button-category');
      let jumpEpoch = 0;
      for (const event of ['keydown','pointerdown','wheel']) root.addEventListener(event, () => jumpEpoch++,
        { signal: abort.signal, capture: true, passive: true });
      function revealSetting(id, selector, epoch) {
        const deadline = performance.now() + 1500;
        let settled = 0;
        function reveal() {
          if (abort.signal.aborted || !root.isConnected || document.hidden || epoch !== jumpEpoch ||
              performance.now() > deadline || settingsSearch?.value || root.classList.contains('ocw-about-on')) return;
          const el = nativeCategory(id)?.matches('.category-selected') && ct.querySelector(selector);
          if (!el || !el.getClientRects().length) settled = 0;
          else if (!settled) settled = performance.now() + 150;
          if (!settled || performance.now() < settled) return requestAnimationFrame(reveal);
          const block = el.closest('.setting-single') || el;
          block.scrollIntoView({block:'center'});
          const control = el.matches('input') ? el : block.querySelector('input[type="range"],[role="slider"]');
          control?.focus({preventScroll:true});
        }
        requestAnimationFrame(reveal);
      }
      const shortcuts = [
        ['Layout & appearance', 'frost theme dark light sidebar top bar layout tabs colors bookmarks bar', layoutItem],
        ['Frost search', 'google search engine suggestions autocomplete', searchItem],
        ['AI panel', 'ai panel assistant chatgpt claude gemini', aiItem],
        ['About Frost', 'about frost version check updates', item],
        ['Page zoom', 'page zoom webpage default scale text size', 'webpages', '#webpage_zoom_heading'],
        ['Interface zoom', 'interface zoom ui scale menu size', 'appearance', '#ui_zoom_heading'],
        ['Memory Saver', 'memory saver performance sleep tabs ram', 'performance', 'input[name="memorySaverAggressiveness"]:checked'],
        ['Download folder', 'download downloads files folder path location save', 'downloads'],
        ['Site permissions', 'privacy security site permissions cookies camera microphone', 'privacy'],
      ];
      function showLinks(q) {
        links.replaceChildren();
        if (!q) return;
        const words = q.split(/\s+/);
        for (const [name, tags, target, selector] of shortcuts) {
          if (!words.every(w => tags.includes(w))) continue;
          const category = typeof target === 'string';
          if (category ? !nativeCategory(target) : !target.isConnected) continue;
          const b = h('button', 'ocw-settings-link');
          b.type = 'button';
          b.textContent = name + ' ›';
          b.onclick = () => {
            const epoch = ++jumpEpoch;
            clearSearch();
            requestAnimationFrame(() => {
              if (!root.isConnected || abort.signal.aborted || epoch !== jumpEpoch) return;
              const control = category ? nativeCategory(target) : target;
              control?.click();
              (compact.getClientRects().length ? compact : control)?.focus({preventScroll:true});
              if (selector) revealSetting(target, selector, epoch);
            });
          };
          links.append(b);
        }
      }
      const events = { signal: abort.signal };
      const categories = () => [...sb.querySelectorAll('.settings-navigation .button-category,.ocw-set-item')];
      let lastChoices = '', lastQuery = '', filterTimer;
      const more = h('button', 'ocw-settings-more', 'Advanced');
      more.title = 'Show all native settings, including browser toolbars, themes, mail and calendar';
      more.type = 'button';
      let expanded = false;
      function syncMore() {
        const searching = !!settingsSearch?.value;
        more.hidden = searching;
        more.setAttribute('aria-expanded', String(expanded || searching));
        sb.classList.toggle('ocw-more-open', expanded || searching);
        root.toggleAttribute('data-ocw-advanced', expanded || searching);
        const label = expanded ? 'Hide advanced' : 'Advanced';
        if (more.textContent !== label) more.textContent = label;
      }
      more.onclick = () => {
        expanded = !expanded;
        syncMore();
        more.scrollIntoView({ block: 'nearest' });
      };
      // Native keyboard navigation may step through every tree item.
      sb.addEventListener('keydown', e => {
        if (usesRail() && e.target.closest('.settings-navigation') &&
            ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          expanded = true;
          syncMore();
        }
      }, { ...events, capture: true });
      const shortcutHint = aiPage.querySelector('.ocw-ai-hint');
      const originalHint = shortcutHint.textContent;
      const checkTitle = 'Check if Vivaldi is your default browser upon every startup';
      function syncDefault(d) {
        const hint = d ? 'Ctrl Shift A is reserved for tab popout' : originalHint;
        if (shortcutHint.textContent !== hint) shortcutHint.textContent = hint;
        for (const p of ct.querySelectorAll('.setting-single > p')) {
          const text = p.firstChild;
          if (text?.nodeType !== 3) continue;
          if (d && text.data === 'Vivaldi is set as your default browser.') {
            p.dataset.ocwDefault = '';
            text.data = 'This is your default browser.';
          } else if (!d && p.hasAttribute('data-ocw-default')) {
            if (text.data === 'This is your default browser.') text.data = 'Vivaldi is set as your default browser.';
            delete p.dataset.ocwDefault;
          }
        }
        const check = ct.querySelector('.setting-single label[title="' + checkTitle + '"], label[data-ocw-check]');
        if (check) {
          check.toggleAttribute('data-ocw-check', d);
          check.title = d ? 'Check whether this is your default browser at startup' : checkTitle;
        }
      }
      const syncSettingsD = () => {
        const d = usesRail();
        const note = layoutPage.querySelector('.ocw-ai-note');
        const noteText = 'A keeps your tabs beside the address. D puts them in a sidebar. The address bar follows the color of each page.';
        if (note.textContent !== noteText) note.textContent = noteText;
        const brandLabel = brand.querySelector('b');
        const label = 'Frost';
        if (brandLabel.textContent !== label) brandLabel.textContent = label;
        if (!d) {
          if (compact.isConnected) {
            compact.remove(); summary.remove(); more.remove(); syncDefault(false);
            sb.classList.remove('ocw-more-open');
            sb.removeAttribute('role'); sb.removeAttribute('aria-label');
            sb.querySelectorAll('[aria-current="page"]').forEach(b => b.removeAttribute('aria-current'));
            clearTimeout(filterTimer); filterTimer = null;
            filterSettings();
          }
          return;
        }
        if (!compact.isConnected) {
          sb.setAttribute('role', 'navigation');
          sb.setAttribute('aria-label', 'Settings');
          brand.after(compact);
          // Last in the sidebar: after every native category, so the revealed advanced items stay above it.
          const nav = sb.querySelector('.settings-navigation');
          if (nav) nav.after(more); else sb.append(more);
          syncDefault(true);
          title.before(summary, links);
          title.after(guide);
        }
        syncMore();
        const buttons = categories();
        const names = buttons.map(b => b.textContent.trim());
        const signature = JSON.stringify(names);
        if (signature !== lastChoices) {
          lastChoices = signature;
          compact.replaceChildren(...names.map((name, i) => new Option(name, String(i))));
        }
        const selected = sb.querySelector('.ocw-set-active') || sb.querySelector('.category-selected');
        for (const b of buttons) {
          if (b === selected) b.setAttribute('aria-current', 'page');
          else b.removeAttribute('aria-current');
        }
        const index = buttons.indexOf(selected);
        if (index >= 0 && compact.selectedIndex !== index) compact.selectedIndex = index;
        const q = settingsSearch?.value || '';
        const id = selected?.closest('.tree-item')?.dataset.id;
        const guidance = {
          webpages: 'Page zoom changes website content. To adjust just the current page, open the Frost menu and use Page zoom.',
          appearance: 'Interface zoom changes the size of browser controls. For websites, use Webpages → Page zoom.',
          performance: 'Memory Saver puts idle tabs to sleep. Those pages may reload when you return.',
          downloads: 'Choose where files are saved and when to ask for a location.',
          search: 'These are Vivaldi search engines. Choose Google for Frost in Frost search.',
          general: 'For the top bar, sidebar and color theme, open Layout & appearance.',
          tabs: 'Frost controls the visible tabs. Advanced shows additional native tab bar options.',
        };
        const description = q ? '' : guidance[id] || '';
        if (guide.textContent !== description) guide.textContent = description;
        if (lastQuery !== q || (!!q && !root.hasAttribute('data-ocw-filter') && !root.classList.contains('ocw-about-on'))) scheduleSettingsFilter();
      };
      function filterSettings() {
        const q = usesRail() ? settingsSearch?.value.trim().toLocaleLowerCase() : '';
        lastQuery = usesRail() ? settingsSearch?.value || '' : '';
        // Supplement native results, never hide React-managed settings or matches.
        if (links.dataset.query !== q) {
          links.dataset.query = q;
          showLinks(q);
        }
        root.toggleAttribute('data-ocw-filter', !!q);
        const message = q && links.childElementCount ? 'Quick matches' : '';
        if (summary.textContent !== message) summary.textContent = message;
      }
      function scheduleSettingsFilter() {
        if (!filterTimer) filterTimer = setTimeout(() => { filterTimer = null; filterSettings(); }, 90);
      }
      compact.onchange = () => {
        const target = categories()[compact.selectedIndex];
        if (!target) return;
        if (!target.closest('.ocw-set-frost')) setAbout(false);
        target.click();
        syncSettingsD();
      };
      settingsSearch?.addEventListener('input', () => {
        if (!usesRail()) return;
        if (root.classList.contains('ocw-about-on')) setAbout(false);
        syncMore();
        scheduleSettingsFilter();
      }, events);
      settingsSearch?.addEventListener('keydown', e => {
        if (!usesRail() || e.key !== 'Escape' || !settingsSearch.value) return;
        e.stopPropagation(); e.preventDefault();
        clearSearch();
      }, events);
      sb.addEventListener('click', e => {
        if (e.target === more) return;
        if (usesRail()) { scheduleSettingsFilter(); ct.scrollTop = 0; }
      }, events);
      const settingsWatch = new MutationObserver(records => {
        if (usesRail() && records.some(r => r.addedNodes.length && !r.target.closest('.ocw-set-about'))) syncDefault(true);
        if (usesRail() && settingsSearch?.value) scheduleSettingsFilter();
      });
      settingsWatch.observe(ct, { childList: true, subtree: true });
      const off = () => {
        abort.abort(); clearTimeout(filterTimer); settingsWatch.disconnect(); aiUnsub?.(); updOff(); memoryReleased = true; clearTimeout(memoryTimer); memoryPrefsOff?.(); clearTimeout(helperTimer); clearInterval(helperPoll);
        if (more.isConnected) syncDefault(false);
        sb.classList.remove('ocw-more-open'); more.remove();
        compact.remove(); summary.remove(); root.removeAttribute('data-ocw-filter');
        guide.remove(); links.remove(); root.removeAttribute('data-ocw-advanced');
        if (sb.getAttribute('aria-label') === 'Settings') { sb.removeAttribute('aria-label'); sb.removeAttribute('role'); }
      };
      added.push({ root, nodes: [brand, grp, title, about, aiPage, layoutPage, searchPage, helperPage], off, syncSettingsD });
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
    function releaseSettings(a) {
      a.off();
      a.nodes.forEach(n => n.remove());
      delete a.root.dataset.ocwSet;
      a.root.classList.remove('ocw-about-on', 'ocw-aipage-on', 'ocw-layout-on', 'ocw-search-on', 'ocw-helperpage-on');
    }
    const scan = () => {
      raf = 0;
      // Settings tabs can be detached and later remounted. Release subscriptions as well as DOM.
      for (let i = added.length - 1; i >= 0; i--) {
        const record = added[i];
        if (record.root.isConnected && record.root.contains(record.nodes[0])) continue;
        added.splice(i, 1);
        releaseSettings(record);
      }
      for (const r of document.querySelectorAll('.vivaldi-settings')) {
        watchRoot(r);
        const fresh = !r.dataset.ocwSet;
        decorate(r);
        if (!r.dataset.ocwSet) continue;
        syncTitle(r);
        added.find(a => a.root === r)?.syncSettingsD();
        const ct = r.querySelector(':scope > .settings-content');
        if (ct && fresh) brandText(ct);
      }
      for (const el of dirty) { if (el.isConnected) brandText(el); }
      dirty.clear();
    };
    // Two observers keep the whole-UI cost low. `mo` watches only for a settings view appearing (childList)
    // and for the layout flag; `moIn` (class/text changes) is attached to a settings view only while one exists,
    // so class and text churn elsewhere in the UI never queues records or calls closest().
    const mo = new MutationObserver(recs => {
      let relevant = !usesRail() || added.some(a => !a.root.isConnected);
      for (const r of recs) {
        if (relevant) break;
        if (r.target === layoutRoot) relevant = true;
        else if (r.type === 'childList') {
          relevant = [...r.addedNodes].some(n => n.nodeType === 1 &&
            (n.matches('.vivaldi-settings') || n.querySelector('.vivaldi-settings')));
        }
      }
      if (relevant && !raf) raf = requestAnimationFrame(scan);
    });
    const moIn = new MutationObserver(recs => {
      for (const r of recs) {
        if (r.type === 'attributes') continue;
        const t = r.type === 'characterData' ? r.target.parentElement : r.target;
        if (t?.closest('.settings-content')) dirty.add(t);
      }
      if (!raf) raf = requestAnimationFrame(scan);
    });
    const watchRoot = r => moIn.observe(r, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], characterData: true });
    mo.observe(document.body, { childList: true, subtree: true });
    mo.observe(layoutRoot, { attributes: true, attributeFilter: ['data-ocw-layout'] });
    scan();
    disposers.push(() => {
      mo.disconnect(); moIn.disconnect(); cancelAnimationFrame(raf);
      dirty.clear();
      added.splice(0).forEach(releaseSettings);
    });
  }

  // ---- Workspaces (Figma 123:351 · 1): named, colored tab groups. Tabs are keyed by Vivaldi's
  // persistent ext_id; "Main" holds every unassigned tab. Only the active workspace shows in the
  // bar, Ctrl+Tab and the switcher; activating any tab moves to its workspace. Alt+1-9 jumps,
  // Alt+` opens the switcher. Native Memory Saver controls idle tabs. ----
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

    // Switcher (click the active pill, Alt+`).
    const pk = h('div', 'ocw-ws-picker');
    pk.hidden = true;
    pk.setAttribute('role', 'dialog');
    pk.setAttribute('aria-label', 'Switch workspace');
    document.body.appendChild(pk);
    let pkSel = 0, pickerGeneration = 0;
    async function drawPicker() {
      const generation = ++pickerGeneration;
      const tabs = (await queryTabs()).filter(isPage);
      if (generation !== pickerGeneration || pk.hidden || !pk.isConnected) return;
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
      if (usesRail()) placePicker();
      return inp;
    }
    function editName(b, w) {
      const i = Object.assign(document.createElement('input'), { className: 'ocw-ws-edit', value: w.name, maxLength: 24 });
      b.replaceWith(i); i.focus(); i.select();
      const done = ok => { if (ok) wsRename(w.id, i.value); drawPicker(); };
      i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      i.addEventListener('blur', () => done(true));
    }
    function placePicker() {
      const anchor = usesRail() ? (createBtn.getClientRects().length ? createBtn : railToggle) : el;
      const a = anchor.getClientRects().length ? anchor.getBoundingClientRect() : null;
      if (usesRail() && a) {
        pk.style.left = Math.max(6, Math.min(innerWidth - 406, a.left)) + 'px';
        pk.style.top = anchor === createBtn ? 'auto' : a.bottom + 4 + 'px';
        pk.style.bottom = anchor === createBtn ? (innerHeight - a.top + 4) + 'px' : 'auto';
        return;
      }
      pk.style.left = (a ? Math.max(8, a.left - 8) : (window.innerWidth - 400) / 2) + 'px';
      pk.style.top = (a ? a.bottom + 10 : 64) + 'px';
    }
    function openPicker(create = false) {
      pkSel = Math.max(0, all().findIndex(w => w.id === st.active));
      pk.hidden = false;
      if (usesRail()) createBtn.setAttribute('aria-expanded', 'true');
      pk.style.removeProperty('bottom');
      placePicker();
      window.focus();
      drawPicker().then(input => { if (create === true && !pk.hidden) input?.focus(); });
    }
    function closePicker() {
      pickerGeneration++;
      pk.hidden = true;
      createBtn.setAttribute('aria-expanded', 'false');
      scheduleRailDismiss();
    }
    const onDown = e => { if (!pk.hidden && !pk.contains(e.target) && !el.contains(e.target)) closePicker(); };
    const isAlt = e => e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey;
    const onKey = e => {
      if (!pk.hidden && document.activeElement?.tagName !== 'INPUT') {
        const n = all().length;
        if (e.key === 'Escape') { e.preventDefault(); closePicker(); if (usesRail()) (createBtn.getClientRects().length ? createBtn : railToggle).focus(); return; }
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

    window.__ocwWs = { list: all, active: () => st.active, create: wsCreate, switchTo, moveTab, openPicker, togglePicker: () => pk.hidden ? openPicker() : closePicker(), wsOf, other: t => st.list.length > 0 && wsOf(t) !== st.active };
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

  // Only the browser can evaluate live calls, active media, pending forms and per-site exemptions.
  // Do not force tab discards on a timer or infer user consent from a default preference.
  {
    powerListeners.push(hidden => {
      dlPollSync();
      // An open switcher may outlive a minimize. Retain its search, selection and focus,
      // but release decoded images. Restore from the bounded store without waking a page.
      for (const [container, selector, pages, previews] of [
        [grid, '.ocw-sw-shot', visible, gridPreviews],
        [qwStrip, '.ocw-qw-shot', qw.list, quickPreviews],
      ]) {
        previews.reset();
        container.querySelectorAll(selector).forEach((img, i) => {
          if (hidden) { img.hidden = true; img.removeAttribute('src'); }
          else if (pages[i]) previews.add(img.parentElement.parentElement, pages[i], img, true);
        });
      }
      if (hidden) {
        ++shotEpoch;
        flushShots();
        shotsReady = null;
        shotStore.clear();
        trimCache(thumbs, true);
        hideRailPreview();
      } else {
        render();
        syncDl();
      }
    });
    document.addEventListener('visibilitychange', onVisibility);
    chrome.windows.onBoundsChanged?.addListener(onBounds);
    window.__ocwSleep = {
      get saving() { return saving; },
      state: () => ({ native: true, saving, thumbs: thumbs.size, thumbBytes: totalBytes(thumbs),
        shots: shotStore.size, shotBytes: totalBytes(shotStore) }),
      // Compatibility with previous local diagnostic scripts. No forced discards.
      preview: async () => [], run: async () => 0,
    };
    disposers.push(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      chrome.windows.onBoundsChanged?.removeListener(onBounds);
      powerListeners.length = 0;
      delete window.__ocwSleep;
    });
  }

  // ---- Auto-archive (Figma 123:351 · 5): tabs idle past the delay close into a "Read later"
  // list (bar icon with count). Never pinned, audible, split, active or notification apps. ----
  {
    const KEY = 'ocw-archive';
    const CFG = 'ocw-archive-delay';
    const DELAYS = [['Off', 0], ['1 hour', 60], ['2 hours', 120], ['4 hours', 240], ['8 hours', 480], ['1 day', 1440]];
    const MAX = 200;
    // Read later retention: archived items older than this are dropped (0 = keep forever).
    const KEEP_CFG = 'ocw-archive-keep';
    const KEEPS = [['Never', 0], ['1 day', 1440], ['7 days', 10080]];
    const archKeep = n => n === undefined || !KEEPS.some(([, m]) => m === n) ? 10080 : n;
    let items = [], delay = 0, keep = 10080, archiveDisposed = false;
    // Fail closed: a private window may share storage with the normal browser.
    const archCall = run => new Promise((resolve, reject) => run(value => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(value);
    }));
    const archNotice = title => {
      if (!archiveDisposed) window.__ocwSites?.toast({ slot: 'bottom', title });
    };
    const archReady = archCall(cb => chrome.windows.getCurrent(cb)).then(async w => {
      if (!w || w.incognito !== false || chrome.extension?.inIncognitoContext || archiveDisposed) return false;
      const data = await archRead();
      if (archiveDisposed) return false;
      items = data.list;
      delay = data.minutes; keep = data.keep;
      archRender();
      chrome.storage.onChanged.addListener(onStore);
      return true;
    }).catch(() => false);
    async function archRead() {
      const data = await archCall(cb => chrome.storage.local.get([KEY, CFG, KEEP_CFG], cb));
      const list = data[KEY] === undefined ? [] : data[KEY];
      if (!Array.isArray(list) || list.some(it => !it || typeof it.url !== 'string')) throw Error('Unreadable archive');
      return { list, minutes: archMinutes(data[CFG]), keep: archKeep(data[KEEP_CFG]) };
    }
    const archMinutes = n => n === undefined ? 120 : DELAYS.some(([, m]) => n === m) ? n : 0;
    const onStore = (ch, area) => {
      if (area !== 'local' || archiveDisposed) return;
      if (ch[KEY] && Array.isArray(ch[KEY].newValue || []) && (ch[KEY].newValue || []).every(it => it && typeof it.url === 'string')) {
        items = ch[KEY].newValue || [];
        archRender();
        if (!panel.hidden) archDraw();
      }
      if (ch[CFG]) delay = archMinutes(ch[CFG].newValue);
      if (ch[KEEP_CFG]) keep = archKeep(ch[KEEP_CFG].newValue);
    };
    // Every read-modify-write uses the same origin-wide lock. No unsafe fallback.
    async function archLocked(task, quiet = false) {
      try {
        if (!await archReady || archiveDisposed || windowId == null || !navigator.locks) throw Error('Archive unavailable');
        return await navigator.locks.request(KEY, async () => {
          const data = await archRead();
          if (archiveDisposed) return 0;
          return task(data);
        });
      } catch {
        if (!quiet) archNotice('Read later is unavailable. No more tabs will be changed.');
        return 0;
      }
    }
    const archMatches = (a, b) => a.id || b.id ? a.id === b.id : a.url === b.url && a.ts === b.ts && a.title === b.title;
    async function archCommit(next) {
      if (archiveDisposed) throw Error('Closed');
      await archCall(cb => chrome.storage.local.set({ [KEY]: next }, cb));
      const saved = await archRead();
      if (archiveDisposed || saved.list.length !== next.length || !next.every((it, i) =>
          it.url === saved.list[i].url && archMatches(it, saved.list[i]))) throw Error('Archive verification failed');
      items = saved.list;
      archRender();
      if (!panel.hidden) archDraw();
      return saved.minutes;
    }
    const ARCH = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="3.5" rx="1"/><path d="M3.3 6.5v6.2h9.4V6.5"/><path class="ocw-arch-slot" d="M6.5 9.3h3"/></svg>';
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
      btn.hidden = !topLayout() && !items.length;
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
    function archRestoreBatch(requested, active) {
      return archLocked(async ({ list }) => {
        let restored = 0;
        for (const it of requested) {
          const index = list.findIndex(x => archMatches(x, it));
          if (index < 0 || archiveDisposed || !/^https?:\/\//i.test(it.url)) continue;
          try {
            const tab = await archCall(cb => chrome.tabs.create({ windowId, url: it.url, active }, cb));
            if (!Number.isInteger(tab?.id)) continue;
            list.splice(index, 1);
            restored++;
          } catch { /* keep failed entries available for another attempt */ }
        }
        if (restored) await archCommit(list);
        if (restored < requested.length) archNotice('Some tabs could not be restored. Check Read later.');
      });
    }
    function archRestore(it) { return archRestoreBatch([it], true); }
    function archRestoreAll() { archConfirm = false; return archRestoreBatch(items.slice(), false); }
    function archDelete(requested, message) {
      return archLocked(async ({ list }) => {
        const removed = [];
        for (const it of requested) {
          const index = list.findIndex(x => archMatches(x, it));
          if (index >= 0) removed.push(...list.splice(index, 1));
        }
        if (!removed.length) return;
        await archCommit(list);
        archUndo(message, () => archLocked(async data => {
          const next = [...removed, ...data.list];
          if (next.length > MAX) return archNotice('Read later is full. Restore some tabs to free space.');
          await archCommit(next);
        }));
      });
    }
    // Drops items archived longer ago than the retention; the badge and an open panel refresh through archCommit.
    function archPrune() {
      return archLocked(async ({ list, keep: minutes }) => {
        if (!minutes) return 0;
        const cutoff = Date.now() - minutes * 60000;
        const kept = list.filter(it => !(Number(it.ts) > 0 && it.ts < cutoff));
        if (kept.length === list.length) return 0;
        await archCommit(kept);
        return list.length - kept.length;
      }, true);
    }
    function archRemove(it) { return archDelete([it], 'Removed from Read later'); }
    function archClear() { return archDelete(items.slice(), 'Read later cleared'); }
    function archMarkHot() { [...panel.querySelectorAll('.ocw-arch-item')].forEach((r, i) => { r.classList.toggle('ocw-arch-hot', i === archHot); if (i === archHot) r.scrollIntoView({ block: 'nearest' }); }); }
    function archDraw() {
      panel.innerHTML = `<header><b>Read later</b><i class="ocw-arch-cnt"></i><span class="ocw-arch-hbtns"></span></header><div class="ocw-arch-confirm" hidden></div><div class="ocw-arch-list" role="list"></div>
        <footer><div class="ocw-arch-row"><span>Archive idle tabs after</span></div><div class="ocw-arch-chips" role="radiogroup" aria-label="Archive idle tabs after"></div>
        <div class="ocw-arch-row"><span>Clear after</span></div><div class="ocw-arch-chips ocw-arch-keep" role="radiogroup" aria-label="Clear after"></div>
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
          delay = 0; // Pause sweeps immediately while the new preference is saved.
          archLocked(async () => {
            await archCall(cb => chrome.storage.local.set({ [CFG]: min }, cb));
            delay = min;
            if (!panel.hidden && !archiveDisposed) archDraw();
          });
        });
        chips.appendChild(c);
      }
      const keepChips = panel.querySelector('.ocw-arch-keep');
      for (const [name, min] of KEEPS) {
        const c = Object.assign(h('button', 'ocw-arch-chip' + (min === keep ? ' ocw-arch-on' : '')), { type: 'button', textContent: name });
        c.setAttribute('role', 'radio');
        c.setAttribute('aria-checked', String(min === keep));
        c.addEventListener('click', () => {
          archLocked(async () => {
            await archCall(cb => chrome.storage.local.set({ [KEEP_CFG]: min }, cb));
            keep = min;
            if (!panel.hidden && !archiveDisposed) archDraw();
            archPrune();
          });
        });
        keepChips.appendChild(c);
      }
      archMarkHot();
    }
    function archPlace() {
      if (!topLayout() || !btn.getClientRects().length) {
        panel.style.left = '8px';
        panel.style.top = Math.max(46, innerHeight - panel.offsetHeight - 46) + 'px';
        return;
      }
      const r = btn.getBoundingClientRect();
      panel.style.left = Math.max(8, Math.min(window.innerWidth - 368, r.right - 360 + 14)) + 'px';
      panel.style.top = (r.bottom + 10) + 'px';
    }
    function archOpen() { archHot = 0; archConfirm = false; archPrune(); archDraw(); panel.hidden = false; archActive(); if (usesRail() || (!btn.hidden && btn.isConnected)) archPlace(); else { panel.style.left = (window.innerWidth - 376) + 'px'; panel.style.top = '64px'; } }
    function archActive() { btn.classList.toggle('ocw-arch-active', !panel.hidden); btn.setAttribute('aria-expanded', String(!panel.hidden)); }
    function archClose() {
      panel.hidden = true;
      archActive();
      archOrder = [];
      // archOpen redraws from items. Release up to 200 rows after the exit snapshot.
      queueMicrotask(() => { if (panel.hidden) panel.replaceChildren(); });
      scheduleRailDismiss();
    }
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
    function archEligible(t, minutes) {
      return !!minutes && t && t.windowId === windowId && t.incognito === false
        && /^https?:\/\//i.test(t.url || '') && !t.pendingUrl && !t.active && !t.pinned && !t.audible
        && t.autoDiscardable !== false && (t.status === 'complete' || t.discarded)
        && !tilingOf(t) && t.lastAccessed > 0 && t.lastAccessed < Date.now() - minutes * 60000
        && !KEEP.test(hostName(t.url));
    }
    async function archSweep(dry) {
      if (!delay || archiveDisposed || windowId == null) return dry ? [] : 0;
      const result = await archLocked(async ({ list, minutes }) => {
        if (!minutes || !delay || list.length >= MAX) return 0;
        const tabs = await archCall(cb => chrome.tabs.query({ windowId }, cb));
        const backedUp = new Set(list.map(it => it.source).filter(Boolean));
        const source = t => t.id + ':' + t.lastAccessed;
        const idle = tabs.filter(t => archEligible(t, Math.max(minutes, delay)) && !backedUp.has(source(t)))
          .slice(0, MAX - list.length);
        if (dry) return idle.map(label);
        if (!idle.length || !delay || archiveDisposed) return 0;
        // Each tab gets its own recoverable record, even for duplicate URLs.
        const batch = idle.map(t => ({
          id: crypto.randomUUID(), source: source(t), url: t.url, title: label(t), fav: favOf(t) || '', ts: Date.now(),
        }));
        const savedDelay = await archCommit([...batch, ...list]);
        let closed = 0;
        for (const t of idle) {
          if (!savedDelay || !delay || archiveDisposed) break;
          try {
            const live = await archCall(cb => chrome.tabs.get(t.id, cb));
            if (!delay || archiveDisposed || !archEligible(live, Math.max(delay, savedDelay))
              || live.url !== t.url || live.lastAccessed !== t.lastAccessed) continue;
            await archCall(cb => chrome.tabs.remove(t.id, cb));
            closed++;
          } catch { /* If the tab changed or removal failed, keep its backup. */ }
        }
        return closed;
      }, true);
      return dry && !Array.isArray(result) ? [] : result;
    }
    const sweepTimer = setInterval(() => archSweep(false), 5 * 60000);
    const firstSweep = setTimeout(() => archSweep(false), 60000);
    // Retention: once on start, then hourly.
    archReady.then(ok => { if (ok) archPrune(); });
    const pruneTimer = setInterval(archPrune, 3600000);
    disposers.push(() => {
      archiveDisposed = true; clearInterval(sweepTimer); clearTimeout(firstSweep); clearInterval(pruneTimer);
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
    btn.innerHTML = '<svg class="ocw-equalizer" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 5v8"/><path d="M9 1v16"/><path d="M14 3.5v11"/></svg>';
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
      const d = usesRail();
      const hint = d ? 'Sound mixer' : 'Sound';
      if (btn.title !== hint) btn.title = hint;
      if (btn.hidden !== (!d && !live)) btn.hidden = !d && !live;
      const boosted = pages.some(t => t.audible && (levels[hostOf(t.url)] ?? 1) > 1);
      const allMuted = live && !pages.some(t => t.audible && !t.mutedInfo?.muted);
      const state = d && !live ? 'idle' : allMuted ? 'muted' : boosted ? 'boost' : 'play';
      if (btn.dataset.state !== state) btn.dataset.state = state;
      const inert = state === 'idle' && panel.hidden;
      if (btn.inert !== inert) btn.inert = inert;
      if (!panel.hidden && ((!live && !d) || panel.dataset.layout !== appearance.layout)) closePanel();
    };

    const pct = v => Math.round(v * 100) + '%';
    let sndOn = true, sndBoost = true; // from the Frost Helper options (snd-get reply)
    const sndCfg = s => { if (s) { sndOn = s.soundEnabled !== false; sndBoost = s.soundBoost !== false; } };
    let sndHeld = []; // tab ids that "Mute all" muted, so "Unmute all" restores only those
    function row(t, available) {
      const d = usesRail();
      const host = hostOf(t.url);
      const muted = !!t.mutedInfo?.muted;
      const el = h('div', 'ocw-snd-row' + (muted ? ' ocw-snd-off' : ''));
      const maxv = sndBoost ? 3 : 1;
      const v = Math.min(maxv, levels[host] ?? 1);
      el.innerHTML = `<div class="ocw-snd-head"><img alt=""><div class="ocw-snd-names"><b></b><span></span></div>${t.audible && !muted ? '<span class="ocw-snd-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}<em class="ocw-snd-pct"></em></div>
        <div class="ocw-snd-line"><button type="button" class="ocw-snd-mute"></button><div class="ocw-snd-track"><input type="range" min="0" max="${maxv * 100}" step="5"><i class="ocw-snd-tick"></i></div></div>`;
      el.dataset.tab = t.id;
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
      if (!sndOn || (d && (!available || !webUrl(t.url)))) {
        if (d && !muted) pctEl.hidden = true;
        el.querySelector('.ocw-snd-track').hidden = true;
      } // volume is off in Frost Helper: mute only
      mute.innerHTML = muted ? SPK_MUTE : SPK;
      mute.title = muted ? 'Unmute tab' : 'Mute tab';
      mute.setAttribute('aria-label', d ? mute.title + ': ' + qspClean(label(t)) : mute.title);
      mute.addEventListener('click', () => chrome.tabs.update(t.id, { muted: !muted }, scheduleSound));
      // Clicking the row itself (not the slider or mute button) jumps to that tab.
      el.addEventListener('click', e => {
        if (d || e.target.closest('.ocw-snd-line')) return;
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

    let soundEpoch = 0, soundTimer;
    function scheduleSound() {
      if (panel.hidden || !panel.isConnected) return;
      clearTimeout(soundTimer);
      soundTimer = setTimeout(drawPanel, 60);
    }
    async function drawPanel() {
      if (panel.hidden || !panel.isConnected) return;
      const epoch = ++soundEpoch, d = usesRail();
      const s = await ask({ type: 'snd-get' });
      if (epoch !== soundEpoch || panel.hidden) return;
      if (s) { levels = s.sndLevels || {}; auto = !!s.sndAuto; sndCfg(s); }
      const tabs = await new Promise(r => chrome.tabs.query(d ? { windowId } : {}, r));
      if (!tabs || epoch !== soundEpoch || panel.hidden || !panel.isConnected) return;
      const focus = d && panel.contains(document.activeElement) ? document.activeElement : null;
      const id = focus?.closest('.ocw-snd-row')?.dataset.tab;
      const scroll = panel.scrollTop;
      const live = tabs.filter(t => t.audible || t.mutedInfo?.muted);
      const playing = live.filter(t => t.audible && !t.mutedInfo?.muted);
      sndHeld = sndHeld.filter(id => live.some(t => t.id === id && t.mutedInfo?.muted)); // forget tabs the user already unmuted
      panel.textContent = '';
      const top = h('div', 'ocw-snd-top');
      top.innerHTML = '<b>Sound</b><span class="ocw-snd-tag"></span><button type="button" class="ocw-snd-all"></button>';
      if (d) top.querySelector('b').textContent = 'Sound mixer';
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
      if (d && !live.length) panel.appendChild(h('p', 'ocw-snd-empty', 'No tabs are playing audio.'));
      if (d && s && !sndOn) panel.appendChild(h('p', 'ocw-snd-note', 'Volume is disabled in Frost Helper.'));
      live.forEach(t => panel.appendChild(row(t, !!s)));
      const foot = h('div', 'ocw-snd-foot');
      foot.innerHTML = '<div><b>Auto-mute background tabs</b><span>When a tab starts playing, others pause</span></div><button type="button" class="ocw-snd-switch" role="switch"><i></i></button>';
      const sw = foot.querySelector('.ocw-snd-switch');
      sw.setAttribute('aria-checked', String(auto));
      sw.setAttribute('aria-label', 'Auto-mute background tabs');
      sw.addEventListener('click', () => { auto = !auto; sw.setAttribute('aria-checked', String(auto)); ask({ type: 'snd-auto', on: auto }); });
      if (d) foot.querySelector('span').textContent = 'Pause or mute other tabs when audio starts';
      if (!d || s) panel.appendChild(foot);
      if (d) {
        panel.scrollTop = scroll;
        const entry = id && panel.querySelector('[data-tab="' + id + '"]');
        if (focus) {
          const next = entry ? entry.querySelector(focus.matches('input') ? 'input' : 'button') :
            panel.querySelector(focus.matches('.ocw-snd-switch') ? '.ocw-snd-switch' : '.ocw-snd-all:not([hidden])');
          (next || panel).focus({ preventScroll: true });
        }
      }
      if ((!d || (s && live.length)) && sndOn && sndBoost) panel.appendChild(h('p', 'ocw-snd-note ocw-snd-boostnote', '<i class="ocw-snd-swatch"></i>Boost zone 100\u2013300% \u00b7 remembered per site'));
    }
    function place() {
      const r = btn.getBoundingClientRect();
      if (usesRail()) {
        panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, r.right - panel.offsetWidth + 8)) + 'px';
        panel.style.top = '46px';
        return;
      }
      const w = 380;
      panel.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w + 14)) + 'px';
      panel.style.top = (r.bottom + 10) + 'px';
    }
    function openPanel() {
      panel.dataset.layout = appearance.layout;
      if (usesRail()) { panel.tabIndex = -1; panel.replaceChildren(); }
      btn.inert = false;
      panel.hidden = false; place(); drawPanel(); btn.setAttribute('aria-expanded', 'true');
      if (usesRail()) {
        panel.focus({ preventScroll: true });
        window.addEventListener('resize', place);
      }
    }
    function closePanel() {
      ++soundEpoch;
      clearTimeout(soundTimer);
      window.removeEventListener('resize', place);
      panel.hidden = true; btn.setAttribute('aria-expanded', 'false');
      btn.inert = btn.dataset.state === 'idle';
      if (panel.dataset.layout) { panel.replaceChildren(); panel.removeAttribute('tabindex'); }
    }
    btn.addEventListener('click', e => { e.stopPropagation(); if (panel.hidden) openPanel(); else closePanel(); });
    const onDocDown = e => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) closePanel(); };
    const onKey = e => { if (e.key === 'Escape' && !panel.hidden) { closePanel(); if (usesRail()) (btn.dataset.state === 'idle' ? menuAnchor() : btn).focus(); } };
    document.addEventListener('mousedown', onDocDown, true);
    document.addEventListener('keydown', onKey, true);
    const onSndTab = (id, change, tab) => {
      if (!('audible' in change || 'mutedInfo' in change)) return;
      if (!usesRail()) render();
      else if (tab?.windowId != null && tab.windowId !== windowId) return;
      if (!panel.hidden) scheduleSound();
    };
    chrome.tabs.onRemoved.addListener(scheduleSound);
    chrome.tabs.onUpdated.addListener(onSndTab);

    // Toast from the extension when auto-mute held other tabs.
    let toast = null, toastTimer = 0;
    const onSndExternal = (msg, sender) => {
      if (!msg || msg.type !== 'snd-toast' || !Array.isArray(msg.held) || !msg.held.length || msg.windowId !== windowId) return;
      sndExt = sender.id;
      toast?.remove();
      clearTimeout(toastTimer);
      toast = h('div', 'ocw-snd-toast');
      toast.setAttribute('role', 'status');
      const first = msg.held[0];
      const player = siteName(msg.by?.url);
      const paused = siteName(first?.url);
      const icon = h('span', 'ocw-snd-toast-ic', SPK_MUTE);
      icon.setAttribute('aria-hidden', 'true');
      if (first?.favIconUrl) icon.style.backgroundImage = `url("${first.favIconUrl.replace(/"/g, '')}")`;
      const copy = h('div', 'ocw-snd-toast-copy');
      const heading = h('b'), detail = h('span');
      heading.textContent = msg.held.length > 1 ? msg.held.length + ' tabs paused'
        : paused ? paused + ' paused' : 'Tab paused';
      detail.textContent = !player || (msg.held.length === 1 && player === paused)
        ? 'Playback started in another tab' : player + ' started playing';
      copy.append(heading, detail);
      const undo = railAction('ocw-snd-undo', 'Undo', () => { ask({ type: 'snd-undo' }); toast.remove(); });
      undo.textContent = 'Undo';
      toast.append(icon, copy, undo);
      const sndBar = h('i', 'ocw-us-bar');
      sndBar.style.animationDuration = '6000ms';
      toast.appendChild(sndBar);
      const pause = () => { clearTimeout(toastTimer); sndBar.style.animationPlayState = 'paused'; };
      const resume = () => {
        if (toast?.contains(document.activeElement) || toast?.matches(':hover')) return;
        clearTimeout(toastTimer);
        sndBar.style.animationPlayState = '';
        toastTimer = setTimeout(() => toast?.remove(), 2500);
      };
      toast.addEventListener('mouseenter', pause);
      toast.addEventListener('focusin', pause);
      toast.addEventListener('mouseleave', resume);
      toast.addEventListener('focusout', resume);
      dsStack().appendChild(toast);
      toastTimer = setTimeout(() => toast?.remove(), 6000);
    };
    chrome.runtime.onMessageExternal.addListener(onSndExternal);
    ask({ type: 'snd-get' }).then(s => { if (s) { levels = s.sndLevels || {}; auto = !!s.sndAuto; sndCfg(s); render(); } });

    disposers.push(() => {
      chrome.runtime.onMessageExternal.removeListener(onSndExternal);
      closePanel();
      chrome.tabs.onRemoved.removeListener(scheduleSound);
      chrome.tabs.onUpdated.removeListener(onSndTab);
      document.removeEventListener('mousedown', onDocDown, true);
      document.removeEventListener('keydown', onKey, true);
      panel.remove(); btn.remove(); toast?.remove(); clearTimeout(toastTimer);
      delete window.__ocwSndBtn; delete window.__ocwSndSync;
    });
  }

  // ---- Extensions in the bar: pinned extension icons plus an "Extensions" menu. ----
  // Vivaldi still renders every extension action natively (its own React toolbar, hidden here), so popups,
  // badges, side panels and shortcuts keep working. Frost buttons only forward clicks: the native button is
  // moved under the Frost button for one synchronous click, so the popup anchors there.
  {
    const PINS_KEY = 'ocw-ext-pins';
    const HIDDEN_PREF = 'vivaldi.address_bar.extensions.hidden_extensions';
    const SHOW_ALL_PREF = 'vivaldi.address_bar.extensions.show_all_toggle';
    const SKIP = new Set(['ddkjiahejlhfcafbddmgiahcphecmpfh', 'glkpjbkiinmgnjadlmaffdkpkkfgpeco']); // uBlock Origin Lite and Frost Helper stay out of the bar
    const PIN_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.5h4l-.6 4 2.1 2.2v1H8.6V14H7.4V9.7H4.5v-1l2.1-2.2z"/></svg>';
    const unpinned = new Set();
    const names = new Map();
    const askedNames = new Set();
    let ready = false, items = [], syncTimer = 0, renderAsked = false, saved = '', menuSig = '';

    const wrap = h('div', 'ocw-ext');
    wrap.hidden = true;
    const divider = h('span', 'ocw-ext-div');
    divider.setAttribute('aria-hidden', 'true');
    const pinsEl = h('div', 'ocw-ext-pins');
    pinsEl.setAttribute('role', 'group');
    pinsEl.setAttribute('aria-label', 'Pinned extensions');
    const puzzle = h('button', 'ocw-grid ocw-ext-more', AI.puzzle);
    puzzle.type = 'button';
    puzzle.title = 'Extensions';
    puzzle.setAttribute('aria-label', 'Extensions');
    puzzle.setAttribute('aria-haspopup', 'menu');
    puzzle.setAttribute('aria-expanded', 'false');
    // Pinned icons sit before Read later; the puzzle stays after it.
    const pinsWrap = h('div', 'ocw-ext ocw-ext-pinned');
    pinsWrap.hidden = true;
    pinsWrap.append(divider, pinsEl);
    wrap.append(puzzle);
    window.__ocwExtEl = wrap;
    window.__ocwExtPinsEl = pinsWrap;

    // Vivaldi's own render of each action: <div class="<id> ExtensionIcon"><button><img></button></div>.
    const natives = () => {
      const m = new Map();
      for (const w of document.querySelectorAll('#browser .toolbar-extensions .ExtensionIcon')) {
        const id = [...w.classList].find(c => /^[a-p]{32}$/.test(c));
        if (id && !m.has(id)) m.set(id, w);
      }
      return m;
    };

    // Click (or right-click) the real button after parking it exactly over the Frost anchor.
    // Vivaldi measures the native button when the action answers (async), and again while the popup is open,
    // so it stays parked over the anchor until another extension is fired.
    let parked = null;
    const PARK = ['position', 'left', 'top', 'width', 'height', 'margin'];
    function fire(id, anchor, ctx) {
      const wrap = natives().get(id), b = wrap?.querySelector('button');
      if (parked && parked !== wrap) for (const k of PARK) parked.style.removeProperty(k);
      parked = null;
      if (!b) {
        try { window.vivaldi?.extensionActionUtils?.executeExtensionAction(id, windowId, () => {}); } catch { /* no native button: run the action without a popup */ }
        return;
      }
      const r = anchor.getBoundingClientRect();
      const box = { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0' };
      // Park the icon wrapper (Vivaldi measures it, not the button) so the popup opens under the anchor.
      for (const [k, v] of Object.entries(box)) wrap.style.setProperty(k, v, 'important');
      parked = wrap;
      {
        if (ctx) b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, button: 2, clientX: ctx.clientX, clientY: ctx.clientY }));
        else {
          // Vivaldi's toolbar buttons act on the pointer sequence, a bare click() does nothing.
          const at = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
          for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
            b.dispatchEvent(new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, { ...at, buttons: t.endsWith('down') ? 1 : 0, pointerId: 1, isPrimary: true }));
        }
      }
    }

    function save() {
      saved = JSON.stringify([...unpinned].sort());
      chrome.storage.local.set({ [PINS_KEY]: { unpinned: [...unpinned] } });
    }
    // Vivaldi's own "hidden" list would stop its (hidden) buttons from rendering, so it is folded into ours and kept empty.
    async function adoptVivaldiPrefs() {
      const prefs = window.vivaldi?.prefs;
      if (!prefs?.get || !prefs.set) return;
      try {
        const hid = await prefs.get(HIDDEN_PREF);
        if (Array.isArray(hid?.value) && hid.value.length) {
          for (const id of hid.value) unpinned.add(id);
          save();
          await prefs.set({ path: HIDDEN_PREF, value: [] });
        }
        const all = await prefs.get(SHOW_ALL_PREF);
        if (all?.value === true) await prefs.set({ path: SHOW_ALL_PREF, value: false });
      } catch { /* settings stay as they are */ }
    }
    function loadNames() {
      try { chrome.management.getAll(list => { if (chrome.runtime.lastError) return; for (const e of list || []) names.set(e.id, e.name); schedule(); }); } catch { /* names fall back to the native tooltip */ }
    }

    function paintBtn(b, x) {
      const img = b.querySelector('img');
      if (x.icon) { if (img.getAttribute('src') !== x.icon) img.src = x.icon; img.hidden = false; }
      else img.hidden = true;
      if (b.title !== x.name) { b.title = x.name; b.setAttribute('aria-label', x.name); }
      const badge = b.querySelector('.ocw-ext-badge');
      if (badge.textContent !== x.badge) badge.textContent = x.badge;
    }
    function makeBtn(id) {
      const b = h('button', 'ocw-grid ocw-ext-btn extensionId', '<img alt=""><span class="ocw-ext-badge" aria-hidden="true"></span>');
      b.type = 'button';
      b.dataset.ext = id;
      b.addEventListener('click', () => fire(id, b));
      b.addEventListener('contextmenu', e => { e.preventDefault(); fire(id, b, e); });
      return b;
    }

    function sync() {
      if (!ready) return;
      const list = [];
      for (const [id, w] of natives()) {
        if (SKIP.has(id) || id === chrome.runtime.id) continue;
        const nb = w.querySelector('button');
        const name = names.get(id) || nb?.title || nb?.getAttribute('aria-label') || 'Extension';
        if (!names.has(id) && !askedNames.has(id)) { askedNames.add(id); loadNames(); }
        list.push({ id, name, icon: w.querySelector('img')?.getAttribute('src') || '', badge: (w.querySelector('.button-badge')?.textContent || '').trim().slice(0, 4) });
      }
      items = list;
      const pinned = list.filter(x => !unpinned.has(x.id));
      wrap.hidden = !list.length;
      pinsWrap.hidden = !pinned.length;
      const old = new Map([...pinsEl.children].map(b => [b.dataset.ext, b]));
      pinned.forEach((x, i) => {
        const b = old.get(x.id) || makeBtn(x.id);
        old.delete(x.id);
        paintBtn(b, x);
        if (pinsEl.children[i] !== b) pinsEl.insertBefore(b, pinsEl.children[i] || null);
      });
      for (const b of old.values()) b.remove();
      if (list.length && !wrap.isConnected && !renderAsked) { renderAsked = true; render(); }
      const sig = JSON.stringify([list.map(x => [x.id, x.name, x.icon]), [...unpinned]]);
      if (popOwner === 'ext' && sig !== menuSig) repaintMenu();
      menuSig = sig;
    }
    function schedule() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { sync(); adoptVivaldiPrefs().then(() => { /* picked up by the next native change */ }); }, 80); }

    // The menu: every extension with a toolbar action, with a pin toggle.
    function fillMenu() {
      pop.append(h('div', 'ocw-menu-heading', 'Extensions'));
      for (const x of items) {
        const pinned = !unpinned.has(x.id);
        const row = h('div', 'ocw-pop-row ocw-ext-row');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', x.name);
        row.dataset.ext = x.id;
        const go = h('button', 'ocw-ext-go');
        go.type = 'button';
        go.title = x.name;
        if (x.icon) { const img = h('img'); img.alt = ''; img.src = x.icon; go.append(img); }
        else go.append(Object.assign(h('i'), { textContent: x.name.charAt(0).toUpperCase() }));
        go.append(Object.assign(h('span', 'ocw-pop-l'), { textContent: x.name }));
        const pin = h('button', 'ocw-ext-pin', PIN_SVG);
        pin.type = 'button';
        pin.setAttribute('aria-pressed', String(pinned));
        const hint = (pinned ? 'Unpin ' : 'Pin ') + x.name + (pinned ? ' from the bar' : ' to the bar');
        pin.title = hint;
        pin.setAttribute('aria-label', hint);
        row.append(go, pin);
        row.addEventListener('click', e => {
          if (e.target.closest('.ocw-ext-pin')) return;
          closePop();
          fire(x.id, puzzle);
        });
        row.addEventListener('contextmenu', e => { e.preventDefault(); closePop(); fire(x.id, puzzle, e); });
        row.addEventListener('mouseenter', () => setHot(popRows().indexOf(row)));
        pin.addEventListener('click', e => {
          e.stopPropagation();
          if (unpinned.has(x.id)) unpinned.delete(x.id); else unpinned.add(x.id);
          save();
          sync();
          pop.querySelector(`.ocw-ext-row[data-ext="${x.id}"] .ocw-ext-pin`)?.focus({ preventScroll: true });
        });
        pop.append(row);
      }
    }
    function repaintMenu() {
      if (!items.length) return closePop();
      const f = pop.contains(document.activeElement) ? document.activeElement : null;
      const id = f?.closest('.ocw-ext-row')?.dataset.ext, pinBtn = f?.classList.contains('ocw-ext-pin');
      pop.textContent = '';
      fillMenu();
      placePop();
      if (id) pop.querySelector(`.ocw-ext-row[data-ext="${id}"] ${pinBtn ? '.ocw-ext-pin' : '.ocw-ext-go'}`)?.focus({ preventScroll: true });
    }
    puzzle.addEventListener('click', () => {
      if (popOwner === 'ext') return closePop();
      if (items.length) openPop('ext', puzzle, 288, fillMenu);
    });
    // The shared popover marks the anchor "on"; mirror that into aria-expanded.
    const expandedWatch = new MutationObserver(() => puzzle.setAttribute('aria-expanded', String(puzzle.classList.contains('ocw-on'))));
    expandedWatch.observe(puzzle, { attributes: true, attributeFilter: ['class'] });

    // Follow Vivaldi's toolbar: icons, badges and the set of extensions all change in its DOM.
    const nativeWatch = new MutationObserver(schedule);
    const watched = new WeakSet();
    const watchNatives = () => {
      for (const c of document.querySelectorAll('#browser .toolbar-extensions')) {
        if (watched.has(c)) continue;
        watched.add(c);
        nativeWatch.observe(c, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src', 'class', 'title'] });
        schedule();
      }
    };
    const watchTimer = setInterval(watchNatives, 2000);

    const onPins = (changes, area) => {
      const c = changes[PINS_KEY];
      if (area !== 'local' || !c) return;
      const list = c.newValue?.unpinned || [];
      if (JSON.stringify([...list].sort()) === saved) return;
      unpinned.clear();
      for (const id of list) unpinned.add(id);
      saved = JSON.stringify([...unpinned].sort());
      sync();
    };
    chrome.storage.onChanged.addListener(onPins);
    const mgmt = ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled'].map(k => chrome.management?.[k]).filter(Boolean);
    for (const ev of mgmt) ev.addListener(loadNames);

    chrome.storage.local.get(PINS_KEY, r => {
      for (const id of r?.[PINS_KEY]?.unpinned || []) unpinned.add(id);
      saved = JSON.stringify([...unpinned].sort());
      ready = true;
      loadNames();
      adoptVivaldiPrefs().finally(() => {
        rootCls.add('ocw-ext-on'); // from here the native buttons are parked out of sight
        watchNatives();
        sync();
      });
    });

    disposers.push(() => {
      clearInterval(watchTimer); clearTimeout(syncTimer);
      nativeWatch.disconnect(); expandedWatch.disconnect();
      chrome.storage.onChanged.removeListener(onPins);
      for (const ev of mgmt) ev.removeListener(loadNames);
      if (popOwner === 'ext') closePop();
      rootCls.remove('ocw-ext-on');
      wrap.remove();
      pinsWrap.remove();
      delete window.__ocwExtEl;
      delete window.__ocwExtPinsEl;
    });
  }

  function cyclePanelFocus(event, panel) {
    if (event.key !== 'Tab' || !usesRail() || !panel.contains(event.target)) return;
    const stops = [...panel.querySelectorAll('button:enabled,input:enabled')].filter(el => el.getClientRects().length);
    if (!stops.length) return;
    const next = stops.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1);
    event.preventDefault();
    stops[(next + stops.length) % stops.length].focus();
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
        for (const [original, keys] of rows) {
          const label = usesRail() && original === 'Split with recent tab' ? 'Choose a split tab' : original;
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
    const kyCloseBtn = railAction('ocw-keys-close', 'Close shortcuts', kyClose);
    kyCloseBtn.textContent = 'Close';
    function kyOpen() {
      if (usesRail()) kyEl.querySelector('header').append(kyCloseBtn);
      else kyCloseBtn.remove();
      kyBuild();
      kyIn.value = '';
      kyFilter();
      kyEl.hidden = false;
      window.focus();
      kyIn.focus({ preventScroll: true });
    }
    function kyClose() {
      kyEl.hidden = true; kyIn.blur();
      if (usesRail()) menuAnchor().focus({ preventScroll: true });
    }
    kyIn.addEventListener('input', kyFilter);
    kyEl.addEventListener('mousedown', e => { if (e.target === kyEl) kyClose(); });
    const kyEditable = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    const kyKey = e => {
      if (!kyEl.hidden) {
        cyclePanelFocus(e, kyEl);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kyClose(); }
        return;
      }
      // "?" opens the sheet, only from the UI document and never while typing in a field.
      if (e.key === '?' && usesRail() && (e.target.closest?.('.ocw-xp,dialog') || document.querySelector('#modal-bg,.permission-popup'))) return;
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
    // Read extension state only. Installation and changes remain user actions.
    const XP_SHIELD = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 2.2 4 4.6v4.6c0 3.9 2.6 7.1 6 8.6 3.4-1.5 6-4.7 6-8.6V4.6z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 6.4v7.2M6.9 8.2l6.2 3.6M6.9 11.8l6.2-3.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
    const UB_LITE = 'ddkjiahejlhfcafbddmgiahcphecmpfh', UB_FULL = 'cjpalhdlnbpafiamejdnhcphjbkeiagm';
    const UB_STORE = 'https://chromewebstore.google.com/detail/ublock-origin-lite/' + UB_LITE;
    const xpEl = h('div', 'ocw-xp');
    xpEl.hidden = true;
    xpEl.innerHTML = '<div class="ocw-xp-panel" role="dialog" aria-modal="true" aria-label="Extensions"><header><span class="ocw-xp-logo">' + XP_LOGO + '</span><h2>Extensions</h2>' +
      '<label class="ocw-xp-find">' + XP_SEARCH + '<input type="text" placeholder="Search extensions" aria-label="Search extensions"></label>' +
      '<button type="button" class="ocw-xp-more">Get more</button></header>' +
      '<section class="ocw-xp-ub" aria-labelledby="ocw-xp-ub-t" hidden><span class="ocw-xp-ub-ic">' + XP_SHIELD + '</span><div class="ocw-xp-ub-txt"><b id="ocw-xp-ub-t"></b><span></span></div><div class="ocw-xp-ub-act"></div></section>' +
      '<div class="ocw-xp-list" role="list"></div><p class="ocw-xp-none" hidden>No extensions match.</p>' +
      '<footer><button type="button" class="ocw-xp-dev">Developer mode</button><span>Opens the original extensions page with IDs, inspect views and Load unpacked</span></footer></div>';
    document.body.appendChild(xpEl);
    const xpIn = xpEl.querySelector('.ocw-xp-find input');
    const xpListEl = xpEl.querySelector('.ocw-xp-list');
    const xpCloseBtn = railAction('ocw-xp-more ocw-xp-close', 'Close extensions', xpClose);
    xpCloseBtn.textContent = 'Close';
    const xpNotice = xpEl.querySelector('.ocw-xp-none');
    xpNotice.setAttribute('role', 'status');
    let xpData = [], xpMenu = null, xpAnchor, xpEpoch = 0, xpMessage = '';
    const xpD = () => usesRail();
    const xpTab = url => { try { chrome.tabs.create({ windowId, url, active: true }); } catch { /* ignore */ } xpClose(); };
    const xpIcon = e => {
      const ic = (e.icons || []).slice().sort((p, q) => q.size - p.size);
      const best = ic.find(i => i.size >= 32) || ic[0];
      return best ? best.url : '';
    };
    const xpHue = s => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 360; return n; };
    const xpCloseMenu = (restore = false) => {
      xpMenu?.remove(); xpMenu = null;
      if (xpAnchor && xpD()) {
        xpAnchor.setAttribute('aria-expanded', 'false');
        if (restore && xpAnchor.isConnected) xpAnchor.focus({ preventScroll: true });
      }
      xpAnchor = null;
    };
    const xpOpenMenu = (e, btn) => {
      xpCloseMenu();
      const m = h('div', 'ocw-xp-menu');
      m.setAttribute('role', 'menu');
      const item = (label, fn, off) => {
        const b = h('button', 'ocw-xp-mi');
        b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = label; b.disabled = !!off;
        b.addEventListener('click', () => { xpCloseMenu(true); fn(); });
        m.appendChild(b);
      };
      item('Details', () => xpTab('vivaldi://extensions/?id=' + e.id));
      if (e.optionsUrl) item('Options', () => xpTab(e.optionsUrl));
      item('Site access', () => xpTab('vivaldi://extensions/?id=' + e.id));
      item('Keyboard shortcuts', () => xpTab('vivaldi://extensions/shortcuts'));
      m.appendChild(h('div', 'ocw-xp-sep'));
      // chrome.management.uninstall always fails here (no user gesture reaches window.html); Vivaldi's own toolbar
      // remover shows its native confirmation, and onUninstalled refreshes the list.
      item('Remove', () => {
        try { if (vivaldi.extensionActionUtils?.removeExtension && windowId != null) return vivaldi.extensionActionUtils.removeExtension(e.id, windowId); } catch { /* fall back */ }
        try { chrome.management.uninstall(e.id, { showConfirmDialog: true }, () => { void chrome.runtime.lastError; xpLoad(); }); } catch { /* ignore */ }
      }, e.mayDisable === false || xpIsFrost(e));
      xpEl.appendChild(m);
      const r = btn.getBoundingClientRect();
      m.style.top = Math.min(r.bottom + 6, window.innerHeight - m.offsetHeight - 8) + 'px';
      m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
      xpMenu = m;
      xpAnchor = btn;
      if (xpD()) {
        btn.setAttribute('aria-expanded', 'true');
        m.setAttribute('aria-label', 'Actions for ' + e.name);
        m.style.top = Math.max(8, parseFloat(m.style.top)) + 'px';
        m.querySelector('button:enabled')?.focus();
      }
    };
    const xpIsFrost = e => e.name === 'Frost Helper';
    const xpRow = e => {
      const frost = xpIsFrost(e);
      const row = h('div', 'ocw-xp-row' + (frost ? ' ocw-xp-frost' : '') + (e.enabled ? '' : ' ocw-xp-off'));
      row.setAttribute('role', 'listitem');
      row.dataset.ext = e.id;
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
      if (xpD()) more.setAttribute('aria-expanded', 'false');
      more.addEventListener('click', ev => {
        ev.stopPropagation();
        if (xpMenu && (!xpD() || xpAnchor === more)) xpCloseMenu(true);
        else xpOpenMenu(e, more);
      });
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
      const focused = xpAnchor || document.activeElement;
      const id = xpD() && focused?.closest('.ocw-xp-row')?.dataset.ext;
      xpCloseMenu();
      xpListEl.textContent = '';
      const sorted = xpData.slice().sort((p, q) => (xpIsFrost(q) - xpIsFrost(p)) || p.name.localeCompare(q.name));
      for (const e of sorted) xpListEl.appendChild(xpRow(e));
      xpFilter();
      if (id) {
        const row = [...xpListEl.children].find(r => !r.hidden && r.dataset.ext === id);
        const next = row?.querySelector(focused.matches('input') ? 'input:enabled' : '.ocw-xp-dots');
        (next || xpIn).focus();
      }
    };
    function xpFilter() {
      const q = xpIn.value.trim().toLowerCase();
      let any = false;
      xpListEl.querySelectorAll('.ocw-xp-row').forEach(r => { const on = !q || q.split(/\s+/).every(w => r.dataset.s.includes(w)); r.hidden = !on; if (on) any = true; });
      xpNotice.hidden = any;
      if (!any) xpNotice.textContent = xpD() && xpMessage ? xpMessage : 'No extensions match.';
    }
    function xpLoad() {
      const epoch = ++xpEpoch;
      const receive = list => {
        if (epoch !== xpEpoch || xpEl.hidden || !xpEl.isConnected) return;
        const all = Array.isArray(list) ? list.filter(e => e.type === 'extension' && e.id !== chrome.runtime.id) : [];
        // uBlock Origin Lite already has the status card above; listing it again is noise.
        xpData = all.filter(e => e.id !== UB_LITE);
        xpMessage = !Array.isArray(list) ? 'Extensions unavailable. Open Manage extensions to check.' :
          xpData.length ? '' : 'No extensions installed.';
        xpDraw();
        xpUb(Array.isArray(list) ? all : null);
      };
      try { chrome.management.getAll(list => receive(chrome.runtime.lastError ? null : list)); }
      catch { receive(null); }
    }
    const xpUbEl = xpEl.querySelector('.ocw-xp-ub');
    function xpUb(list) {
      xpUbEl.hidden = !list;
      if (!list) return;
      const lite = list.find(e => e.id === UB_LITE);
      const full = list.find(e => e.id === UB_FULL);
      const status = e => e.enabled ? 'on' : 'off';
      const state = lite ? status(lite) : 'none';
      xpUbEl.dataset.state = state;
      xpUbEl.querySelector('b').textContent = 'uBlock Origin Lite ' + (lite ? 'is ' + state : 'is not installed');
      const details = lite ? 'Version ' + lite.version + (lite.installType === 'admin' ? ' (managed by policy).' : '.')
        : 'Optional extension. Review it in the Chrome Web Store.';
      xpUbEl.querySelector('.ocw-xp-ub-txt span').textContent = details +
        (full ? ' uBlock Origin is also installed and is ' + status(full) + '.' : '');
      const actions = xpUbEl.querySelector('.ocw-xp-ub-act');
      actions.replaceChildren();
      if (!lite || (lite.enabled && lite.optionsUrl)) {
        const button = h('button', 'ocw-xp-opt');
        button.type = 'button';
        button.textContent = lite ? 'Blocker settings' : 'View in Chrome Web Store';
        button.addEventListener('click', () => xpTab(lite ? lite.optionsUrl : UB_STORE));
        actions.appendChild(button);
      }
    }
    function xpOpen() {
      xpUbEl.hidden = true;
      xpIn.value = '';
      const manage = xpEl.querySelector('.ocw-xp-dev');
      if (xpD()) {
        xpEl.querySelector('header').append(xpCloseBtn);
        xpMessage = 'Loading extensions...';
        xpData = [];
        xpDraw();
      } else xpCloseBtn.remove();
      manage.textContent = xpD() ? 'Manage extensions' : 'Developer mode';
      xpEl.hidden = false;
      window.focus();
      xpLoad();
      xpIn.focus({ preventScroll: true });
    }
    function xpClose() {
      ++xpEpoch;
      xpCloseMenu(); xpEl.hidden = true; xpIn.blur();
      if (xpD()) {
        xpData = [];
        xpListEl.replaceChildren();
        menuAnchor().focus({ preventScroll: true });
      }
    }
    xpIn.addEventListener('input', xpFilter);
    xpEl.addEventListener('mousedown', e => { if (xpMenu && !e.target.closest('.ocw-xp-menu, .ocw-xp-dots')) xpCloseMenu(); if (e.target === xpEl) xpClose(); });
    xpEl.querySelector('.ocw-xp-more').addEventListener('click', () => xpTab('https://chromewebstore.google.com/category/extensions'));
    xpEl.querySelector('.ocw-xp-dev').addEventListener('click', () => xpTab('vivaldi://extensions'));
    const xpKey = e => {
      if (xpEl.hidden) return;
      if (xpD() && xpEl.contains(e.target)) {
        if (xpMenu && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          const items = [...xpMenu.querySelectorAll('button:enabled')];
          const index = items.indexOf(document.activeElement) + (e.key === 'ArrowUp' ? -1 : 1);
          e.preventDefault(); e.stopPropagation();
          items[e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (index + items.length) % items.length]?.focus();
          return;
        }
        if (xpMenu && e.key === 'Tab') { e.preventDefault(); xpCloseMenu(true); return; }
        cyclePanelFocus(e, xpEl);
      }
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      if (xpMenu) xpCloseMenu(true); else xpClose();
    };
    document.addEventListener('keydown', xpKey, true);
    const xpEvents = ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled'].map(n => chrome.management && chrome.management[n]).filter(Boolean);
    const xpOnChange = () => { if (!xpEl.hidden) xpLoad(); };
    xpEvents.forEach(ev => ev.addListener(xpOnChange));
    window.__ocwExt = { open: xpOpen, close: xpClose, load: xpLoad };
    disposers.push(() => { document.removeEventListener('keydown', xpKey, true); xpEvents.forEach(ev => ev.removeListener(xpOnChange)); xpEl.remove(); delete window.__ocwExt; });
  }

  // Intro sound "Crystal" (preview option A, verify/intro-sound/make.mjs) built from Web Audio nodes: the audio thread
  // renders it, so the intro never stalls, and every voice decays to silence on its own. Cues follow the animation:
  // bloom with the spokes, flight with the unfold.
  // Rendered by brand/render-intro-sound.mjs (Ogg Opus, base64). Do not edit by hand.
  const INTRO_CUES = { bloom: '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', flight: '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' };
  // The cues are pre-rendered: synthesizing them live starved the audio thread during startup and crackled.
  function introSound() {
    let ctx, master;
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.32; // quiet: a first-run flourish, not an alert
      master.connect(ctx.destination);
    } catch { return null; }
    // fetch() unpacks the base64 off the main thread, which is still busy starting the browser.
    const decode = b64 => fetch('data:audio/ogg;base64,' + b64).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b));
    let bloomCue, flightCue;
    try { bloomCue = decode(INTRO_CUES.bloom); flightCue = decode(INTRO_CUES.flight); } catch { ctx.close().catch(() => {}); return null; }
    // Asked for at t0; if decoding lands late, join the cue where it would be by now.
    const play = cue => {
      const t0 = ctx.currentTime + 0.02;
      cue.then(buf => {
        if (ctx.state === 'closed') return;
        const late = Math.max(0, ctx.currentTime - t0);
        if (late >= buf.duration) return;
        const src = ctx.createBufferSource();
        src.buffer = buf; src.connect(master);
        src.start(Math.max(t0, ctx.currentTime), late);
      }).catch(() => {});
    };
    let flown = false;
    const close = ms => setTimeout(() => ctx.close().catch(() => {}), ms);
    return {
      bloom() { play(bloomCue); },
      // Once per intro: a replayed flight (helper bridge over Home) stays silent.
      flight() {
        if (flown) return;
        flown = true;
        play(flightCue);
      },
      // Skip or an early end: a short fade, never a cut.
      stop() { try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.12); } catch { /* closed */ } close(900); },
      // Natural end: the landing tink and the room tail die out by themselves before the context goes.
      release() { close(6000); },
      // Frozen with the flight while the bridge covers Home, so the landing tink stays on the magnifier.
      pause() { ctx.suspend().catch(() => {}); },
      resume() { ctx.resume().catch(() => {}); },
    };
  }

  // Fusion: bloom once, then unfold the same seam into the active Home search.
  function playIntro(resolve) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const spokes = [0, 60, 120, 180, 240, 300].map(deg => {
      const a = (deg - 90) * Math.PI / 180, x = (Math.cos(a) * 7.5).toFixed(2), y = (Math.sin(a) * 7.5).toFixed(2);
      return '<path pathLength="1" d="M0 0L' + x + ' ' + y + '"/><circle cx="' + x + '" cy="' + y + '" r="0.9"/>';
    }).join('');
    const word = 'Frost'.split('').map(c => '<span>' + c + '</span>').join('');
    const el = h('div', 'ocw-intro' + (reduce ? ' ocw-intro-still' : ' ocw-intro-hold'),
      '<div class="ocw-intro-glow" aria-hidden="true"><i class="g1"></i><i class="g2"></i><i class="g3"></i><i class="band"></i></div>' +
      '<div class="ocw-intro-stage">' +
        '<svg class="ocw-intro-mark" viewBox="-10 -10 20 20" aria-hidden="true">' + spokes + '</svg>' +
        '<div class="ocw-intro-lockup"><h1 class="ocw-intro-word" aria-label="Frost">' + word + '</h1>' +
        '<p class="ocw-intro-tag">A calmer way to browse</p></div>' +
      '</div>' +
      '<span class="ocw-intro-field" aria-hidden="true"><span class="f-glass"></span><span class="f-ray f-rt"></span><span class="f-ray f-rb"></span><span class="f-glint"></span></span>' +
      '<button type="button" class="ocw-intro-skip">Skip intro</button>');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Welcome to Frost');
    document.body.appendChild(el);
    const mark = el.querySelector('.ocw-intro-mark');
    const skip = el.querySelector('.ocw-intro-skip');
    const veil = el.querySelector('.ocw-intro-glow');
    const stage = el.querySelector('.ocw-intro-stage');

    const title = el.querySelector('.ocw-intro-word');
    const field = el.querySelector('.ocw-intro-field');
    const animations = [];
    let timer, frame, guard, ended = false, waiting = false, flying = false, svg, replays = 0, landed = false;
    const sound = reduce ? null : introSound();
    // Ask Frost Helper to hold its branding bridge tab, which would cover Home mid-flight, until the intro is done.
    const tellHelper = playing => {
      try {
        chrome.management.getAll(list => {
          const helper = (list || []).find(x => x.enabled && x.name === 'Frost Helper');
          if (helper) chrome.runtime.sendMessage(helper.id, { type: 'frost-intro', playing })?.catch?.(() => {});
        });
      } catch { /* no management API: branding just runs as before */ }
    };
    tellHelper(true);
    const anim = (node, frames, options) => {
      const animation = node.animate(frames, { easing: 'cubic-bezier(.2,0,0,1)', fill: 'both', ...options });
      animations.push(animation);
      return animation.finished.catch(() => {});
    };
    const FX = {
      mark, veil, field, tag: el.querySelector('.ocw-intro-tag'),
      spokes: mark.querySelectorAll('path'), tips: mark.querySelectorAll('circle'),
      letters: title.querySelectorAll('span'),
    };
    const measure = () => {
      const wr = title.getBoundingClientRect(), width = Math.round(wr.width * 1.7);
      const cx = wr.left + wr.width / 2;
      return { left: Math.round(cx - width / 2), top: Math.round(wr.bottom - 1.75), width, cx };
    };
    const resetFlight = () => {
      animations.splice(0).forEach(a => a.cancel());
      svg?.remove();
      svg = null;
      document.body.classList.remove('ocw-intro-flight');
      el.classList.remove('ocw-intro-out');
      mark.style.visibility = '';
      if (!ended) {
        const L = measure();
        Object.assign(field.style, { left: L.left + 'px', top: L.top + 'px', width: L.width + 'px', opacity: '1' });
      }
    };
    const done = () => {
      if (ended) return;
      ended = true;
      if (landed) sound?.release(); else sound?.stop();
      tellHelper(false);
      clearTimeout(timer);
      clearTimeout(guard);
      cancelAnimationFrame(frame);
      removeEventListener('keydown', onKey, true);
      resetFlight();
      el.remove();
      resolve();
    };
    async function draw() {
      sound?.bloom();
      const L = measure();
      field.style.top = L.top + 'px';
      anim(FX.mark, [{ transform: 'rotate(-30deg) scale(.86)' }, { transform: 'none' }], { duration: 1800 });
      FX.spokes.forEach((p, i) => anim(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 620, delay: 250 + i * 90 }));
      FX.tips.forEach((c, i) => anim(c, [{ opacity: 0, transform: 'scale(.25)' }, { opacity: 1, offset: .6 }, { opacity: .85, transform: 'scale(1)' }], { duration: 500, delay: 780 + i * 60 }));
      // the hairline draws out from the centre under the word
      anim(FX.field, [{ left: L.cx + 'px', width: '0px', opacity: 0 }, { left: L.left + 'px', width: L.width + 'px', opacity: 1, offset: .55 }, { left: L.left + 'px', width: L.width + 'px', opacity: 1 }], { duration: 1500, delay: 760, easing: 'cubic-bezier(.3,0,.2,1)' });
      FX.field.querySelectorAll('.f-ray').forEach((r) => anim(r, [{ opacity: 1 }, { opacity: 1, offset: .55 }, { opacity: .45 }], { duration: 1500, delay: 760 }));
      FX.letters.forEach((l, i) => anim(l, [{ opacity: 0, transform: 'translateY(105%)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 720, delay: 1120 + i * 70, easing: 'cubic-bezier(.2,.8,.2,1)' }));
      await anim(FX.tag, [{ opacity: 0, transform: 'translateY(6px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 600, delay: 1700 });
      if (!ended && !waiting && !flying) timer = setTimeout(() => leave(false), 1400);
    }
    async function unfold(home, search) {
      const L = measure(), S = search.getBoundingClientRect();
      const from = mark.getBoundingClientRect(), to = home.getBoundingClientRect();
      const dx = to.left + to.width / 2 - from.left - from.width / 2;
      const dy = to.top + to.height / 2 - from.top - from.height / 2;
      const scale = to.width / from.width * 20 / home.viewBox.baseVal.width;
      FX.search = search;
      // Match the Home mask exactly; only the stroke drawing needs an inline SVG.
      search.insertAdjacentHTML('afterbegin', '<svg class="ocw-intro-lens" viewBox="0 0 16 16" aria-hidden="true"><circle pathLength="1" cx="7" cy="7" r="4.5"/><path pathLength="1" d="m10.5 10.5 3 3"/></svg>');
      svg = search.firstElementChild;
      const lens = svg;
      document.body.classList.add('ocw-intro-flight');
      sound?.flight();
      el.classList.add('ocw-intro-out');
      const T = 3600;
      // One keyframe track per element over the whole exit: stops are [ms, props, easing-to-next].
      const track = (el, stops) => anim(el, stops.map(([t, props, easing]) => ({ ...props, offset: t / T, easing: easing || 'linear' })), { duration: T, easing: 'linear' });
      const MOVE = 'cubic-bezier(.45,0,.2,1)', OPEN = 'cubic-bezier(.2,0,0,1)', SOFT = 'cubic-bezier(.4,0,.2,1)';
      const line = { left: L.left + 'px', top: L.top + 'px', width: L.width + 'px', height: '1.5px', borderRadius: '1px' };
      const hair = { left: S.left + 'px', top: (S.top + S.height / 2 - 0.75) + 'px', width: S.width + 'px', height: '1.5px', borderRadius: '1px' };
      const box = { left: S.left + 'px', top: S.top + 'px', width: S.width + 'px', height: S.height + 'px', borderRadius: '10px' };

      // 1 · the word sinks into its hairline (0–600 ms)
      anim(FX.tag, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(4px)' }], { duration: 220 });
      FX.letters.forEach((l, i) => anim(l, [{ opacity: 1, transform: 'none' }, { opacity: .6, transform: 'translateY(105%)' }], { duration: 420, delay: i * 45, easing: 'cubic-bezier(.5,0,.75,0)' }));
      FX.tips.forEach((c) => anim(c, [{ opacity: .85 }, { opacity: 0 }], { duration: 600, delay: 260 }));
      anim(FX.veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 920, delay: 480, easing: 'cubic-bezier(.32,0,.18,1)' });

      // 2 · the hairline moves and widens to the search centre line (300–1100), 3 · opens gently into glass (1100–1650)
      track(FX.field, [[0, line], [300, line, MOVE], [1100, hair, OPEN], [1650, box], [T, box]]);
      track(FX.field, [[0, { opacity: 1 }], [2600, { opacity: 1 }, SOFT], [2900, { opacity: 0 }], [T, { opacity: 0 }]]);
      const rays = [[FX.field.querySelector('.f-rt'), '0%'], [FX.field.querySelector('.f-rb'), '100%']];
      rays.forEach(([r, edge]) => track(r, [
        [0, { opacity: .45, top: '50%', left: '0px', right: '0px' }, SOFT],
        [320, { opacity: 1, top: '50%', left: '0px', right: '0px' }],
        [1100, { opacity: 1, top: '50%', left: '0px', right: '0px' }, OPEN],   // the light splits and rides the opening edges
        [1650, { opacity: 1, top: edge, left: '10px', right: '10px' }],
        [1700, { opacity: 1, top: edge, left: '10px', right: '10px' }, SOFT],   // rims quieten so the glint reads as moving light
        [1900, { opacity: .3, top: edge, left: '10px', right: '10px' }, SOFT],
        [2450, { opacity: 0, top: edge, left: '10px', right: '10px' }],
        [T, { opacity: 0, top: edge, left: '10px', right: '10px' }],
      ]));
      track(FX.field.querySelector('.f-glass'), [[0, { opacity: 0 }], [1100, { opacity: 0 }, OPEN], [1650, { opacity: 1 }], [1950, { opacity: 1 }, SOFT], [2450, { opacity: 0 }], [T, { opacity: 0 }]]);

      // 4 · a soft split glint travels from the centre along the rim, both ways (1500–2250)
      const half = 80, c = S.width / 2 + 1.5 - half;
      const pos = (a, b) => `${a}px 50%, ${b}px 50%`;
      track(FX.field.querySelector('.f-glint'), [
        [0, { opacity: 0, backgroundPosition: pos(c, c) }],
        [1500, { opacity: 0, backgroundPosition: pos(c, c) }, 'cubic-bezier(.3,0,.25,1)'],
        [1680, { opacity: 1, backgroundPosition: pos(c - 70, c + 70) }, 'cubic-bezier(.3,0,.25,1)'],
        [2250, { opacity: 0, backgroundPosition: pos(-2 * half, S.width + 3) }],
        [T, { opacity: 0, backgroundPosition: pos(-2 * half, S.width + 3) }],
      ]);

      // Home is translucent. Crossfade directly to its actual background and border, not a second fill.
      track(FX.search, [[0, { opacity: 0 }], [1950, { opacity: 0 }, SOFT], [2450, { opacity: 1 }], [T, { opacity: 1 }]]);

      // 6 · the magnifier draws in, then the placeholder softly resolves (2750–3450)
      const [ring, handle] = svg.querySelectorAll('circle, path'), input = FX.search.querySelector('input');
      track(svg, [[0, { opacity: 0 }], [2750, { opacity: 0 }, SOFT], [2870, { opacity: 1 }], [T, { opacity: 1 }]]);
      track(ring, [[0, { strokeDashoffset: 1 }], [2750, { strokeDashoffset: 1 }, 'cubic-bezier(.4,0,.2,1)'], [3150, { strokeDashoffset: 0 }], [T, { strokeDashoffset: 0 }]]);
      track(handle, [[0, { strokeDashoffset: 1 }], [3020, { strokeDashoffset: 1 }, 'cubic-bezier(.2,0,0,1)'], [3260, { strokeDashoffset: 0 }], [T, { strokeDashoffset: 0 }]]);
      const last = track(input, [[0, { opacity: 0, filter: 'blur(4px)', transform: 'translateX(4px)' }], [3020, { opacity: 0, filter: 'blur(4px)', transform: 'translateX(4px)' }, 'cubic-bezier(.2,0,0,1)'], [3480, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], [T, { opacity: 1, filter: 'blur(0px)', transform: 'none' }]]);

      anim(mark, [{ transform: 'none' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')' }],
        { duration: 1250, delay: 300, easing: MOVE });
      // The helper may replace Home even after the reveal has started. Restore the opaque
      // lockup immediately, then measure the remounted Home without replaying the bloom.
      // The branding bridge can cover Home for a moment mid-flight. While Home is hidden, freeze the flight (and its
      // sound) and carry on from the same frame when it is back. Only a remounted or moved Home, or one that stays
      // hidden, restarts the flight from the lockup.
      let hiddenAt = 0, frozen = null;
      const check = () => {
        const rect = search.getBoundingClientRect();
        const shown = rect.width > 0 && !!(search.closest('.webpageview.active') || search.closest('#webpage-stack > .ocw-start'));
        const moved = shown && (Math.abs(rect.left - S.left) > 1 || Math.abs(rect.top - S.top) > 1 || Math.abs(rect.width - S.width) > 1);
        const stuck = !shown && hiddenAt && performance.now() - hiddenAt > 4000;
        if (!home.isConnected || moved || stuck) {
          if (++replays > 2) return done();
          hiddenAt = 0;
          frozen = null;
          sound?.resume();
          clearTimeout(timer);
          waiting = flying = false;
          resetFlight();
          return leave(false);
        }
        if (!shown && !hiddenAt) hiddenAt = performance.now();
        // A blink shorter than the grace is left alone: freezing for it would only chop the sound.
        else if (!shown && !frozen && performance.now() - hiddenAt > 250) { frozen = animations.filter(x => x.playState === 'running'); frozen.forEach(x => x.pause()); sound?.pause(); }
        // Resume only what was paused: play() on a finished animation would rewind it.
        else if (shown && hiddenAt) { hiddenAt = 0; if (frozen) { frozen.forEach(x => x.play()); frozen = null; sound?.resume(); } }
        frame = requestAnimationFrame(check);
      };
      frame = requestAnimationFrame(check);
      await last;
      if (ended || svg !== lens) return;
      // Landed: stop watching Home, or the layout settling after the flight class goes would replay the intro.
      cancelAnimationFrame(frame);
      landed = true;
      document.body.classList.remove('ocw-intro-flight');
      mark.style.visibility = 'hidden';
      timer = setTimeout(done, 520);
    }
    const dissolve = () => {
      flying = true;
      anim(stage, [{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
      anim(field, [{ opacity: getComputedStyle(field).opacity }, { opacity: 0 }], { duration: 120 });
      anim(veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 190, delay: 120 }).then(done);
    };
    let skipFlight = reduce;
    const leave = quick => {
      if (ended) return;
      skipFlight ||= quick;
      if (flying) {
        if (!svg || svg.closest('.webpageview.active, #webpage-stack > .ocw-start')) return done();
        cancelAnimationFrame(frame);
        resetFlight();
        waiting = flying = false;
      }
      if (waiting) return;
      waiting = true;
      clearTimeout(timer);
      // The temporary helper tab can delay the real Home mount. Hold the whole lockup until ready.
      const deadline = performance.now() + 9000;
      const begin = () => {
        const home = document.querySelector('.webpageview.active .ocw-home-mark svg');
        const search = home?.closest('.ocw-st-inner')?.querySelector('.ocw-st-search');
        const bounds = home?.getBoundingClientRect();
        if (!bounds || bounds.width < 8 || bounds.bottom <= 0 || bounds.top >= innerHeight || !search?.offsetWidth) {
          const tab = [...tabsById.values()].find(t => t.active);
          const url = tab?.pendingUrl || tab?.url || '';
          const bridge = isBridgeUrl(url);
          if (performance.now() >= deadline || (url && !bridge && !START_RE.test(url))) return dissolve();
          frame = requestAnimationFrame(begin);
          return;
        }
        if (skipFlight) return dissolve();
        flying = true;
        unfold(home, search).catch(done);
      };
      begin();
    };
    const onKey = e => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Tab') skip.focus();
      else if (!e.repeat) leave(true);
    };
    addEventListener('keydown', onKey, true);
    el.addEventListener('pointerdown', e => { e.preventDefault(); leave(true); });
    skip.addEventListener('click', () => leave(true));
    skip.focus({ preventScroll: true });
    // The startup mark from patch.mjs sits on top of everything; once it goes, the intro owns the screen.
    const own = () => { document.querySelector('.ocw-boot')?.remove(); el.classList.remove('ocw-intro-hold'); guard = setTimeout(done, 18000); };
    // The first launch after an install is the busiest the browser ever gets: profile creation, extension installs,
    // filter lists, the antivirus scanning fresh files. Played into that, the animation stutters and the sound
    // breaks up. Keep the startup mark up until frames run smooth for a moment (at most 5 s); the sound decodes
    // and the audio device opens in the meantime.
    const settle = () => new Promise(res => {
      const start = performance.now();
      let last = start, calmSince = start;
      const tick = now => {
        if (now - last > 34) calmSince = now;
        last = now;
        if (ended || now - calmSince >= 450 || now - start >= 5000) return res();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (reduce) { own(); timer = setTimeout(() => leave(false), 1400); }
    else settle().then(() => { if (ended) return; own(); draw().catch(done); });
    return done;
  }

  // Live previews remain local until Start browsing. Skip and Escape restore the previous look.
  function openWelcome() {
    if (appearanceDisposed || document.querySelector('.ocw-fr')) return () => {};
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const before = { ...appearance };
    const mini = side => '<svg class="ocw-fr-mini" viewBox="0 0 72 44" aria-hidden="true" focusable="false">' +
      '<rect width="72" height="44" rx="6" fill="var(--fr-mini-page)"/>' +
      (side ? '<rect x="3" y="3" width="17" height="38" rx="3" fill="currentColor" opacity=".14"/>' +
        '<rect x="6" y="9" width="11" height="2" rx="1" fill="currentColor" opacity=".5"/><rect x="6" y="14" width="8" height="2" rx="1" fill="currentColor" opacity=".35"/>'
        : '<rect x="24" y="4" width="24" height="4" rx="2" fill="currentColor" opacity=".22"/>') +
      '<g transform="translate(' + (side ? 46 : 36) + ' 18)" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"><path d="M0-4v8M-3.5-2l7 4M-3.5 2l7-4"/></g>' +
      '<rect x="' + (side ? 30 : 18) + '" y="27" width="' + (side ? 32 : 36) + '" height="6" rx="3" fill="currentColor" opacity=".18"/></svg>';
    const tone = dark => '<span class="ocw-fr-tone" aria-hidden="true" style="--t-bg:' + (dark ? '#17181f' : '#f4f5f9') + ';--t-fg:' + (dark ? '#e9ebf2' : '#252833') + '"><i></i><i></i></span>';
    const option = (group, value, label, hint, art) => '<label class="ocw-fr-opt"><input type="radio" name="' + group + '" value="' + value + '"' +
      (appearance[group] === value ? ' checked' : '') + '>' + art + '<span class="ocw-fr-opt-text"><b>' + label + '</b>' + (hint ? '<small>' + hint + '</small>' : '') + '</span></label>';
    const el = h('dialog', 'ocw-fr',
      '<form><header><h2 id="ocw-fr-title">Welcome to Frost</h2><p id="ocw-fr-sub">Choose a look. It applies to the window right away, and you can change it later in Settings.</p>' +
        '<button type="button" class="ocw-fr-skip">Skip</button></header>' +
      '<div class="ocw-fr-rows">' +
        '<fieldset><legend>Layout</legend><div class="ocw-fr-opts">' +
          option('layout', 'a', 'Frost', 'Tabs in the top bar', mini(false)) + option('layout', 'd', 'Sidebar', 'Tabs down the side', mini(true)) + '</div></fieldset>' +
        '<fieldset><legend>Theme</legend><div class="ocw-fr-opts">' +
          option('scheme', 'dark', 'Dark', '', tone(true)) + option('scheme', 'light', 'Light', '', tone(false)) + '</div></fieldset>' +
      '</div>' +
      '<details class="ocw-fr-more"><summary>Default browser and search</summary>' +
        '<p>To make Frost your default browser, open Windows Settings → Apps → Default apps. Windows lists Frost as <b>Vivaldi</b>.</p>' +
      '</details>' +
      '<footer><button type="button" class="ocw-fr-link ocw-fr-import">How to import bookmarks</button>' +
        '<button type="submit" class="ocw-fr-go">Start browsing</button></footer></form>');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'ocw-fr-title');
    el.setAttribute('aria-describedby', 'ocw-fr-sub');

    document.body.appendChild(el);
    el.showModal();
    const go = el.querySelector('.ocw-fr-go');
    const more = el.querySelector('.ocw-fr-more');
    if (libraryAllowed) {
      const prefs = h('div', 'ocw-set-searchpage', '<small>Search changes are saved immediately.</small>');
      more.append(prefs);
      mountSearchPrefs(prefs);
    } else more.querySelector('summary').textContent = 'Default browser';
    let closed = false, timer = 0, found = [], stopImport = () => {}, toStep2 = null;
    const step1 = el.querySelector('form');
    const finish = keep => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      stopImport();
      removeEventListener('keydown', onKey, true);
      const changed = appearance.layout !== before.layout || appearance.scheme !== before.scheme;
      if (keep && changed) chrome.storage.local.set({ [appearanceKey]: { layout: appearance.layout, scheme: appearance.scheme } });
      else if (!keep && changed && !appearanceDisposed) applyAppearance(before);
      const remove = () => { clearTimeout(timer); el.close(); el.remove(); };
      if (appearanceDisposed || reduce) return remove();
      el.inert = true;
      el.classList.add('ocw-fr-out');
      timer = setTimeout(remove, 200);
    };
    // Live preview: the same path Settings uses, without writing storage.
    el.addEventListener('change', e => {
      const input = e.target;
      if (closed || (input.name !== 'layout' && input.name !== 'scheme')) return;
      applyAppearance({ ...appearance, [input.name]: input.value });
      // Layout changes rebuild the bar; keep the keyboard where it was.
      if (document.activeElement !== input) input.focus({ preventScroll: true });
    });
    el.addEventListener('cancel', e => { e.preventDefault(); finish(!step1.isConnected); });
    // Start browsing: offer the import step when another browser was found, otherwise close as before.
    el.addEventListener('submit', e => {
      e.preventDefault();
      if (!closed && toStep2 && found.length && step1.isConnected) toStep2();
      else finish(true);
    });
    el.querySelector('.ocw-fr-skip').addEventListener('click', () => finish(false));
    const importBtn = el.querySelector('.ocw-fr-import');
    // A guide only: it explains Vivaldi's own importer and never starts or automates it.
    importBtn.addEventListener('click', () => {
      showImportHelp(true);
      importHelp.addEventListener('close', () => { if (!closed) importBtn.focus({ preventScroll: true }); }, { once: true });
    });
    const onKey = e => {
      if (closed || importHelp.open || !el.isConnected) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return finish(!step1.isConnected); }
      if (e.key !== 'Tab') return;
      // Keep Tab inside the card: one stop per radio group, as the platform does.
      const stops = [...el.querySelectorAll('button, input[type=radio]:checked, summary, select, input[type=checkbox]')]
        .filter(node => !node.disabled && node.getClientRects().length);
      const at = stops.indexOf(document.activeElement);
      e.preventDefault(); e.stopPropagation();
      stops[at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    };
    addEventListener('keydown', onKey, true);

    // ---- Step 2: bring data over from another browser. Nothing runs until "Import everything". ----
    const importApi = () => window.vivaldi?.importData || chrome.importData;
    const ITEMS = [['favorites', 'Bookmarks'], ['history', 'History'], ['passwords', 'Passwords'], ['extensions', 'Extensions']];
    const STATE_TEXT = { waiting: 'Waiting', copying: 'Copying…', done: 'Done', failed: 'Failed', skipped: 'Skipped' };
    const BRANDS = { chrome: '#4285f4', edge: '#0f7b6c', brave: '#fb542b', opera: '#e0203a', firefox: '#e66000', vivaldi: '#d93a3a', chromium: '#3b82c4' };
    // Real browser icons ship with Vivaldi for its own importer; same match order as its dialog (specific names first).
    const ICONS = [['chrome', 'chrome'], ['chromium', 'chromium'], ['mozilla firefox', 'firefox'], ['opera gx', 'operagx'], ['opera 12', 'opera-12'], ['opera', 'opera'], ['safari', 'safari'], ['edge legacy', 'edge'], ['explorer', 'explorer'], ['vivaldi', 'vivaldi'], ['brave', 'brave'], ['edge', 'edge-chromium'], ['yandex', 'yandex'], ['arc', 'arc']];
    const iconOf = name => { const n = name.toLowerCase(), hit = ICONS.find(([k]) => n.includes(k)); return hit ? 'resources/welcomepage-' + hit[1] + '.png' : ''; };
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const profilesOf = b => (Array.isArray(b.UserProfiles) ? b.UserProfiles : []).filter(p => p && typeof p.profileName === 'string');
    const typesOf = b => ITEMS.filter(([key]) => b[key]);
    const listText = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    // Importable = a browser profile folder Vivaldi's importer reads (dialogType "folder", not a single file),
    // with at least one profile or a path, bringing bookmarks, history or passwords. Opera 12, Opera Mail and
    // Thunderbird are legacy or mail-only sources, and Vivaldi's own profiles are skipped as its dialog does.
    const importable = (b, own) => !!b && b.dialogType === 'folder' && typeof b.name === 'string' &&
      !/opera\s*12|opera\s*mail|thunderbird/i.test(b.name) && !!(b.favorites || b.history || b.passwords) &&
      (profilesOf(b).length > 0 || !!b.profilePath) && !(b.profilePath && own.some(p => p.startsWith(b.profilePath)));
    const ownProfilePaths = done => {
      let called = false;
      const once = list => { if (!called) { called = true; done((Array.isArray(list) ? list : []).map(u => u?.path).filter(Boolean)); } };
      try { (window.vivaldi?.runtimePrivate || chrome.runtimePrivate).getUserProfiles(once); } catch { once([]); }
    };
    try {
      importApi().getProfiles(list => {
        if (chrome.runtime.lastError || closed || !Array.isArray(list)) return;
        ownProfilePaths(own => { if (!closed) found = list.filter(b => importable(b, own)); });
      });
    } catch { /* importer unavailable: Start browsing closes as before */ }

    const step2 = h('form', 'ocw-fr-step2', '');
    const imp = { phase: 'pick', b: 0, p: 0, status: {}, items: [], failed: [] };
    const live = () => step2.querySelector('.ocw-fr-sr');
    const say = text => { const node = live(); if (node) node.textContent = text; };
    const show = (html, focus) => {
      step2.innerHTML = html + '<span class="ocw-fr-sr" role="status" aria-live="polite"></span>';
      (step2.querySelector(focus || 'h2'))?.focus({ preventScroll: true });
    };
    const head = (title, sub, act) => '<header><h2 id="ocw-fr-title" tabindex="-1">' + title + '</h2><p id="ocw-fr-sub">' + sub + '</p>' +
      (act ? '<button type="button" class="ocw-fr-skip" data-act="' + act[0] + '">' + act[1] + '</button>' : '') + '</header>';
    const otherBtn = '<button type="button" class="ocw-fr-link" data-act="other">Other browser or file…</button>';

    const renderPick = focus => {
      const b = found[imp.b], profs = profilesOf(b);
      const rows = found.map((x, i) => {
        const n = profilesOf(x).length;
        const brand = Object.keys(BRANDS).find(k => x.name.toLowerCase().includes(k));
        return '<button type="button" class="ocw-fr-opt ocw-fr-brow" data-act="pick" data-i="' + i + '" aria-pressed="' + (i === imp.b) + '">' +
          '<span class="ocw-fr-glyph" aria-hidden="true"' + (brand ? ' style="--g:' + BRANDS[brand] + '"' : '') + '>' + esc(x.name.charAt(0).toUpperCase()) +
          (iconOf(x.name) ? '<img alt="" src="' + iconOf(x.name) + '">' : '') + '</span>' +
          '<span class="ocw-fr-opt-text"><b>' + esc(x.name) + '</b><small>' +
          (n > 1 ? n + ' profiles' : esc(listText(typesOf(x).map(t => t[1]).slice(0, 3)).toLowerCase())) + '</small></span></button>';
      }).join('');
      const chips = profs.length > 1 ? '<div role="group" aria-labelledby="ocw-fr-prof"><div class="ocw-fr-label" id="ocw-fr-prof">' + esc(b.name) + ' profile</div><div class="ocw-fr-chips">' +
        profs.map((p, i) => '<button type="button" class="ocw-fr-chip" data-act="prof" data-i="' + i + '" aria-pressed="' + (i === imp.p) + '">' + esc(p.profileDisplayName || p.profileName) + '</button>').join('') + '</div></div>' : '';
      show(head('Bring everything over', 'Pick the browser you used before. Frost copies your bookmarks, history, passwords and extensions.', ['skip', 'Skip']) +
        '<div class="ocw-fr-rows"><div role="group" aria-labelledby="ocw-fr-found"><div class="ocw-fr-label" id="ocw-fr-found">Found on this PC</div><div class="ocw-fr-list">' + rows + '</div></div>' + chips + '</div>' +
        '<p class="ocw-fr-note">Close ' + esc(b.name) + ' first so Frost can read it. You will sign in to Gmail and other sites once; your passwords fill in for you.</p>' +
        '<footer>' + otherBtn + '<button type="button" class="ocw-fr-link ocw-fr-back" data-act="back">Back</button>' +
        '<button type="button" class="ocw-fr-go" data-act="go">Import everything</button></footer>', focus);
      // A missing icon falls back to the letter tile underneath.
      for (const img of step2.querySelectorAll('.ocw-fr-glyph img')) img.addEventListener('error', () => img.remove(), { once: true });
    };
    toStep2 = () => {
      imp.phase = 'pick'; imp.b = 0; imp.p = 0;
      el.replaceChildren(step2);
      renderPick();
    };

    const renderRunning = () => {
      const b = found[imp.b];
      show(head('Importing from ' + esc(b.name) + '…', 'Keep Frost open. You can hide this and the import keeps going.', ['hide', 'Hide']) +
        '<ul class="ocw-fr-prog">' + imp.items.map(([key, label]) => '<li data-item="' + key + '"><span>' + label + '</span><span data-s="waiting">' + STATE_TEXT.waiting + '</span></li>').join('') + '</ul>' +
        '<div class="ocw-fr-bar" aria-hidden="true"><i></i></div>');
      say('Importing from ' + b.name);
    };
    const patchRunning = key => {
      const status = imp.status[key];
      const cell = step2.querySelector('[data-item="' + key + '"] [data-s]');
      if (!cell) return;
      cell.dataset.s = status;
      cell.textContent = STATE_TEXT[status];
      const settled = imp.items.filter(([k]) => imp.status[k] === 'done' || imp.status[k] === 'failed').length;
      const bar = step2.querySelector('.ocw-fr-bar > i');
      if (bar) bar.style.width = Math.round(100 * settled / imp.items.length) + '%';
      const label = imp.items.find(([k]) => k === key)[1];
      say(label + ': ' + STATE_TEXT[status].replace('…', ''));
    };
    const renderDone = () => {
      const b = found[imp.b];
      const doneNames = imp.items.filter(([k]) => imp.status[k] === 'done').map(t => t[1].toLowerCase());
      const failedNames = imp.items.filter(([k]) => imp.status[k] === 'failed').map(t => t[1].toLowerCase());
      const passwords = imp.status.passwords === 'done';
      show(head('You are all set', 'Copied from ' + esc(b.name) + ': ' + esc(listText(doneNames)) + '.' +
        (failedNames.length ? ' Could not copy ' + esc(listText(failedNames)) + '.' : '')) +
        '<p class="ocw-fr-note">Sign in to Gmail and other sites once.' + (passwords ? ' Your passwords fill in.' : '') + '</p>' +
        '<footer><button type="button" class="ocw-fr-go" data-act="done">Start browsing</button></footer>');
    };
    const renderError = () => {
      const b = found[imp.b];
      show(head('Could not import from ' + esc(b.name), 'Nothing was copied.') +
        '<p class="ocw-fr-note" data-tone="error">Close ' + esc(b.name) + ' completely, then try again.</p>' +
        '<footer>' + otherBtn + '<button type="button" class="ocw-fr-go" data-act="go">Try again</button></footer>');
    };

    // Vivaldi's own usage: startImport(browserIndex, profileName, types, masterPassword, profilePath, cb)
    // with events onImportStarted(), onImportItemStarted(item), onImportItemEnded(item),
    // onImportItemFailed(item, error) and onImportEnded(). Items are "favorites", "history", "passwords", "extensions".
    const runImport = () => {
      stopImport();
      const api = importApi(), b = found[imp.b], p = profilesOf(b)[imp.p];
      imp.items = typesOf(b);
      imp.status = Object.fromEntries(imp.items.map(([key]) => [key, 'waiting']));
      imp.phase = 'running';
      const types = { history: false, favorites: false, passwords: false, notes: false, speeddial: false, extensions: false, tabs: false };
      for (const [key] of imp.items) types[key] = true;
      const mark = (name, status) => {
        const key = String(name).toLowerCase();
        if (closed || !(key in imp.status) || imp.status[key] === 'failed') return;
        imp.status[key] = status;
        patchRunning(key);
      };
      const onStart = name => mark(name, 'copying');
      const onItem = name => mark(name, 'done');
      const onFail = name => mark(name, 'failed');
      const detach = () => {
        api.onImportItemStarted.removeListener(onStart);
        api.onImportItemEnded.removeListener(onItem);
        api.onImportItemFailed.removeListener(onFail);
        api.onImportEnded.removeListener(onEnd);
        stopImport = () => {};
      };
      const onEnd = () => {
        detach();
        if (closed) return;
        for (const [key] of imp.items) {
          if (imp.status[key] === 'copying') imp.status[key] = 'done';
          else if (imp.status[key] === 'waiting') imp.status[key] = 'skipped';
        }
        const any = imp.items.some(([key]) => imp.status[key] === 'done');
        imp.phase = any ? 'done' : 'error';
        any ? renderDone() : renderError();
      };
      const fail = () => { detach(); if (!closed) { imp.phase = 'error'; renderError(); } };
      try {
        api.onImportItemStarted.addListener(onStart);
        api.onImportItemEnded.addListener(onItem);
        api.onImportItemFailed.addListener(onFail);
        api.onImportEnded.addListener(onEnd);
        stopImport = detach;
        renderRunning();
        api.startImport(p ? (p.index ?? b.index) : b.index, p ? p.profileName : '', types, '', (p && p.profilePath) || b.profilePath || '',
          () => { if (chrome.runtime.lastError) fail(); });
      } catch { fail(); }
    };

    step2.addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); });
    step2.addEventListener('click', e => {
      const btn = e.target.closest?.('[data-act]');
      if (!btn || closed) return;
      const i = Number(btn.dataset.i);
      switch (btn.dataset.act) {
        case 'pick': imp.b = i; imp.p = 0; renderPick('[data-act="pick"][data-i="' + i + '"]'); break;
        case 'prof': imp.p = i; renderPick('[data-act="prof"][data-i="' + i + '"]'); break;
        case 'go': runImport(); break;
        case 'back':
          stopImport();
          el.replaceChildren(step1);
          go.focus({ preventScroll: true });
          break;
        case 'other':
          showImportHelp(true);
          importHelp.addEventListener('close', () => { if (!closed) btn.isConnected && btn.focus({ preventScroll: true }); }, { once: true });
          break;
        default: finish(true); // skip, hide, done
      }
    });

    window.focus();
    go.focus({ preventScroll: true });
    return () => finish(false);
  }


  // Never use the auto-seeded Google preference as evidence of a returning user.
  const introSeen = 'ocw-intro-seen', welcomeSeen = 'ocw-welcome-seen';
  const priorKeys = ['ocw-tour-seen', introSeen, welcomeSeen, appearanceKey, WALL_KEY, widthKey];
  let stopIntro, stopWelcome;
  chrome.windows.getCurrent(w => {
    if (chrome.runtime.lastError || appearanceDisposed || w?.incognito !== false || w.type !== 'normal' || chrome.extension?.inIncognitoContext) return;
    chrome.storage.local.get(priorKeys, state => {
      if (chrome.runtime.lastError || appearanceDisposed || !state || priorKeys.some(key => Object.hasOwn(state, key))) return;
      chrome.storage.local.set({ [introSeen]: Date.now(), [welcomeSeen]: Date.now() });
      stopIntro = playIntro(() => {
        stopIntro = null;
        if (!appearanceDisposed) stopWelcome = openWelcome();
      });
    });
  });
  disposers.push(() => { stopIntro?.(); stopWelcome?.(); });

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
    chrome.storage.local.get([US_SITES, US_ALWAYS, US_SEEN, US_OFF], r => { usApply(r || {}); if (!appearanceDisposed && usesRail()) render(); });
    const usSave = () => { try { chrome.storage.local.set({ [US_SITES]: usSites }); } catch { /* storage unavailable */ } };
    const onUsStore = (ch, area) => {
      if (area !== 'local' || !(ch[US_SITES] || ch[US_ALWAYS] || ch[US_SEEN] || ch[US_OFF])) return;
      const r = {};
      for (const k of [US_SITES, US_ALWAYS, US_SEEN, US_OFF]) if (ch[k]) r[k] = ch[k].newValue;
      usApply(r);
      if (US_SITES in r && r[US_SITES] == null) usSites = US_DEFAULTS.map(s => ({ ...s }));
      if (ch[US_SITES] && usesRail()) render();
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
      // A fresh bar already starts from 0 when it is attached. Only a pause/resume (mouseleave) restarts it,
      // through the Animation API, so no forced layout read is needed.
      const arm = restart => {
        clearTimeout(usTimers[slot]);
        usTimers[slot] = setTimeout(() => { usToastHide(slot); if (o.onExpire) o.onExpire(); }, ttl);
        if (bar && restart) {
          bar.style.animationPlayState = '';
          const a = bar.getAnimations()[0];
          if (a) { a.currentTime = 0; a.play(); }
        }
      };
      if (o.buttons && o.buttons.length) {
        el.addEventListener('mouseenter', () => { clearTimeout(usTimers[slot]); if (bar) bar.style.animationPlayState = 'paused'; });
        el.addEventListener('mouseleave', () => arm(true));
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
      if (gaming || saving || shotsDisposed) return;
      const epoch = shotEpoch;
      const gate = window.__ocwCapGate || (window.__ocwCapGate = { tint: 0, thumb: 0 });
      // Never overlap a tint capture: try again shortly.
      if (Date.now() < gate.tint) { clearTimeout(usGrabTimer); usGrabTimer = setTimeout(() => usThumbGrab(id), 200); return; }
      chrome.tabs.get(id, t => {
        if (chrome.runtime.lastError || gaming || !t || t.windowId !== windowId || !t.active || t.discarded || !usIsWeb(t.url) || epoch !== shotEpoch || shotsDisposed) return;
        try {
          gate.thumb = Date.now() + 3000;
          vivaldi.thumbnails.captureTab(id, { width: 360, height: 208, encodeFormat: 'jpg', encodeQuality: 72 }, src => {
            gate.thumb = 0;
            if (chrome.runtime.lastError || typeof src !== 'string' || !src) return;
            if (!gaming && epoch === shotEpoch) cacheThumb(t, src, false);
          });
        } catch { /* no picture: the card stays text only */ }
      });
    }
    let usGrabTimer = 0;
    const onUsActivated = ai => { if (gaming || saving || ai.windowId !== windowId) return; clearTimeout(usGrabTimer); usGrabTimer = setTimeout(() => usThumbGrab(ai.tabId), 700); };

    const onUsCreated = t => { usInfoPut(t); if (t.windowId === windowId) usNew.set(t.id, Date.now()); };
    const onUsUpdated = async (id, ch, t) => {
      usInfoPut(t);
      if (!gaming && !saving && t.windowId === windowId && ch.status === 'complete' && t.active) { clearTimeout(usGrabTimer); usGrabTimer = setTimeout(() => usThumbGrab(id), 500); }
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

  // ---- Default browser prompt: a centered Frost card in place of Vivaldi's SuggestDefault strip ----
  // The native form stays mounted (hidden) and every card action drives its own controls, so Vivaldi's logic and
  // the "Check on Startup" pref run unchanged. If any native control is missing the strip stays visible.
  {
    let dfl = null;
    const dflMark = '<svg viewBox="0 0 52 52" width="48" height="48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" transform="translate(26 26)"><path d="M0-18v36M-15.6-9l31.2 18M-15.6 9l31.2-18"/></g></svg>';
    const dflDrop = restore => {
      if (!dfl) return;
      const { card, prev, onKey } = dfl;
      dfl = null;
      document.removeEventListener('keydown', onKey, true);
      card.remove();
      document.documentElement.classList.remove('ocw-dfl-on');
      if (restore && prev?.isConnected) { try { prev.focus({ preventScroll: true }); } catch { /* ignore */ } }
    };
    const dflShow = (form, nativeSubmit, nativeBox, nativeClose) => {
      const card = h('div', 'ocw-dfl',
        '<div class="ocw-dfl-card" role="dialog" aria-modal="true" aria-labelledby="ocw-dfl-title" aria-describedby="ocw-dfl-sub">' +
        '<span class="ocw-dfl-mark">' + dflMark + '</span>' +
        '<h2 id="ocw-dfl-title">Make Frost your default?</h2>' +
        '<p id="ocw-dfl-sub">Links from other apps will open here, with your tabs and workspaces.</p>' +
        '<button type="button" class="ocw-dfl-pri">Make default</button>' +
        '<div class="ocw-dfl-links"><button type="button" class="ocw-dfl-later">Not now</button><button type="button" class="ocw-dfl-never">Don\u2019t ask again</button></div></div>');
      const pri = card.querySelector('.ocw-dfl-pri'), later = card.querySelector('.ocw-dfl-later'), never = card.querySelector('.ocw-dfl-never');
      const end = () => dflDrop(true);
      pri.addEventListener('click', () => {
        nativeSubmit.click();
        // The native handler closes the strip itself; close it explicitly only if it is still mounted.
        setTimeout(() => { if (form.isConnected) nativeClose.click(); }, 0);
        end();
      });
      later.addEventListener('click', () => { nativeClose.click(); end(); });
      never.addEventListener('click', () => {
        // A real click lets React write the pref; untick only when it is currently on.
        if (nativeBox.checked) nativeBox.click();
        nativeClose.click();
        end();
      });
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); later.click(); return; }
        if (e.key !== 'Tab') return;
        const order = [pri, later, never], i = order.indexOf(document.activeElement);
        e.preventDefault();
        order[(i + (e.shiftKey ? order.length - 1 : 1)) % order.length].focus();
      };
      dfl = { form, card, prev: document.activeElement, onKey };
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(card);
      document.documentElement.classList.add('ocw-dfl-on');
      pri.focus({ preventScroll: true });
    };
    uiWatch(() => {
      const form = document.querySelector('form.SuggestDefault');
      if (!form) { if (dfl) dflDrop(false); return; }
      if (dfl?.form === form) return;
      if (dfl) dflDrop(false);
      const submit = form.querySelector('input[type="submit"]'), box = form.querySelector('input[type="checkbox"]'), close = form.querySelector('button.close');
      if (submit && box && close) dflShow(form, submit, box, close);
    });
    disposers.push(() => dflDrop(false));
  }

  disposers.push(() => { dots.remove(); title.remove(); controls.remove(); });
  render();
  pm('end');
  dbgReady.then(() => { if (dbgFlag('perf')) try { performance.measure('ocw:startup', 'ocw:start', 'ocw:end'); console.debug('[ocw] startup script ' + Math.round(performance.getEntriesByName('ocw:startup').at(-1).duration) + 'ms (first render mark: ocw:first-render)'); } catch { /* ignore */ } });
  return 'ocw ready';
})(); } catch (e) { window.__ocwDiag(e, 'startup'); document.documentElement.classList.add('ocw-failed'); return 'ocw failed: ' + e.message; } })();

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
  document.querySelectorAll('.ocw-dots, .ocw-sep, .ocw-winctl, .ocw-hot-zone, .ocw-switcher, .ocw-start, .ocw-title, .ocw-load, .ocw-dl, .ocw-more, .ocw-shield, .ocw-pop, .ocw-split-head, .ocw-sp-pick, .ocw-qs, .ocw-qw, .ocw-qw-catch, .ocw-ed-dd, .ocw-ed-ic, .ocw-ed-right, .ocw-num, .ocw-us-toast, .ocw-us-strip, .ocw-us-dim, .ocw-us-edwrap').forEach(e => e.remove());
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
    if (libraryAllowed && w.type === 'normal') { initAltMenu().catch(() => {}); initSaveFolder().catch(() => {}); initSearchDefault().catch(() => {}); initPreload().catch(() => {}); initBlocker().catch(() => {}); initTrackerList().catch(() => {}); initWebRtc().catch(() => {}); }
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
    // Tail of the bar, in order: tabs, downloads (only while active), menu.
    if (!rail.isConnected) bar.closest('#browser').append(rail, railEdge);
    if (!topLayout() && bar.firstElementChild !== railToggle) bar.prepend(railToggle);
    const tail = [topLayout() ? plusTab : closeTabBtn, dots, library, sep, ...(dlShown ? [dlBtn] : []), ...(shieldShown ? [shieldBtn] : []), moreBtn];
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
        ? [window.__ocwAiBtn, topTabs, window.__ocwArchBtn, window.__ocwSndBtn]
        : [window.__ocwArchBtn, window.__ocwSndBtn, window.__ocwAiBtn]).filter(Boolean);
      if (topLayout()) syncTopTabs(pages);
      else topTabs.replaceChildren();
      if (dots.childElementCount !== actions.length || actions.some((el, i) => dots.children[i] !== el))
        dots.replaceChildren(...actions);
      mount();
      syncSplitExit(active);
    });
  }

  const events = ['onCreated', 'onRemoved', 'onActivated', 'onMoved', 'onAttached', 'onDetached'];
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
        if (topLayout()) syncTopTab(activeChip);
      }
    }
    const soundPages = updateSound && [...shownIds].map(id => tabsById.get(id)).filter(Boolean);
    if (topLayout()) {
      if (updateSound && !splitDrag)
        syncTopTabs(soundPages);
      else for (const b of topTabs.children) {
        if (b.members && b.members.some(id => ids.includes(id))) syncHostStack(b);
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
      (r.target.nodeType === 1 && r.target.closest('.ocw-qs, .ocw-ed-dd, .ocw-switcher, .ocw-qw, .ocw-pop, .ocw-manager, .ocw-us-stack, .ocw-snd-panel, .ocw-arch-panel, .ocw-notes, .ocw-start, .ocw-ds-ghost')))) return;
    uiRaf = requestAnimationFrame(uiFlush);
  });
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
      if (reduce.matches) return;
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
    const top = ['open-tabs','host-tabs','menu'].includes(popOwner) ? 40 : popOwner === 'shelf' || popOwner === 'bookmark' ? 72 : 46;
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
  railToggle.append(tabCount, chevron);
  const plusTab = barButton('ocw-a-plus', 'New tab', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>');
  plusTab.removeAttribute('aria-haspopup');
  plusTab.onclick = () => newTab();
  const activeSlot = h('div', 'ocw-a-slot ocw-a-current');
  const activeChip = h('button', 'ocw-a-tab');
  activeChip.type = 'button';
  activeChip.setAttribute('aria-current', 'page');
  activeChip.append(h('span', 'ocw-rail-icon'));
  activeChip.onclick = () => edInput()?.focus();
  activeSlot.append(activeChip);
  topTabs.addEventListener('pointerdown', startTabDrag);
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
        row.append(activate, railAction('ocw-host-mute', 'Mute tab', toggleRailAudio));
      }
      old.delete(t.id);
      const [show, mute] = row.children;
      show.querySelector('small')?.remove();
      show.title = show.lastChild.textContent = name;
      show.setAttribute('aria-label', t.discarded ? 'Asleep: ' + name : name);
      show.setAttribute('aria-current', t.active ? 'page' : 'false');
      if (t.active) show.append(Object.assign(h('small'), { textContent: 'Current' }));
      else if (t.discarded) show.append(Object.assign(h('small'), { textContent: 'Asleep' }));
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
  function syncTopTabs(pages) {
    const current = pages.find(t => t.active);
    if (current) {
      if (activeSlot.dataset.id !== String(current.id)) activeSlot.dataset.id = activeChip.dataset.id = current.id;
      syncTopTab(activeChip);
    } else {
      activeSlot.remove();
      railTitle = null;
    }
    capacity = tabCapacity();
    const visible = pages.filter(t => !t.active && topTabVisible(t));
    const groups = new Map();
    const singles = [];
    for (const t of visible) {
      const key = hostKey(t);
      if (!key) { singles.push(t); continue; }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    const live = new Set();
    const old = new Map([...topTabs.children].map(slot => [slot.dataset.id, slot]));
    const activeHost = current && hostKey(current);
    for (const [key, members] of groups) {
      if (activeHost === key) members.unshift(current);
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
    const priority = t => String(t.id) === focus ? 2 : sounding(t) ? 1 : 0;
    const strip = singles.sort((a,b) => priority(b) - priority(a)).slice(0, capacity - live.size);
    for (const t of strip) {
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
    const shownHere = new Set(current ? [current.id] : []);
    for (const t of strip) shownHere.add(t.id);
    for (const s of live) for (const id of s.members || []) shownHere.add(id);
    tabOverflow = Math.max(0, pages.length - shownHere.size);
    const count = tabOverflow ? '+' + (tabOverflow > 99 ? '99+' : tabOverflow) : '';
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
  function splitEligible(t, tiled = false) {
    const ws = window.__ocwWs;
    if (!ws || !t || t.windowId !== windowId || t.hidden || t.pendingUrl || !webUrl(t.url) ||
        ws.other(t) || ws.wsOf(t) !== ws.active() || !window.__ocwWsShow?.(t)) return false;
    try {
      const meta = JSON.parse(t.vivExtData);
      return stableUuid(meta.ext_id) && (tiled ? !!meta.tiling?.id : !meta.tiling);
    } catch { return false; }
  }
  function splitCandidate(t) {
    if (!t || t.active || !splitEligible(t)) return false;
    if (topLayout()) return topTabVisible(t);
    return !!railRows.querySelector('.ocw-rail-row[data-id="' + t.id + '"]');
  }
  const tileKey = value => JSON.stringify(value, Object.keys(value || {}).sort());
  function sameSplitTab(t, old) {
    return t && old && t.id === old.id && t.active === old.active && t.url === old.url &&
      memberKey(t) === memberKey(old) && tileKey(tilingOf(t)) === tileKey(tilingOf(old)) && splitEligible(t, !!tilingOf(old));
  }
  // Pair writes are not atomic. Restore only our own unchanged values after partial failure.
  async function changePair(active, source, side, half) {
    if (railSplitPending || !active?.active || !usesRail() || appearanceDisposed) return false;
    const ws = window.__ocwWs, workspace = ws?.active();
    const current = () => !appearanceDisposed && usesRail() && ws &&
      ws === window.__ocwWs && ws.active() === workspace;
    const previous = tilingOf(active);
    const pair = previous ? groupOf([...tabsById.values()], previous) : [];
    if (previous && (!half || pair.length !== 2 || !sameSplitTab(pair.find(t => t.id === half.id), half))) return false;
    railSplitPending = true;
    try {
      const tabs = await queryTabs();
      const fresh = old => tabs.find(t => t.id === old?.id);
      if (!current() || !sameSplitTab(fresh(active), active) ||
          (source && (!sameSplitTab(fresh(source), source) || !splitCandidate(fresh(source))))) return false;
      let changes;
      if (!previous) {
        if (!source || !['left', 'right'].includes(side)) return false;
        const id = crypto.randomUUID();
        changes = (side === 'left' ? [source, active] : [active, source]).map((tab, index) =>
          [tab, { layout: 'row', type: 'selection', id, index }]);
      } else {
        const members = groupOf(tabs, previous);
        if (members.length !== 2 || !members.every((t, i) => sameSplitTab(t, pair[i]))) return false;
        if (side === 'exit') changes = members.map(t => [t, null]);
        else if (side === 'swap') changes = members.map((t, i) => [t, { ...tilingOf(t), index: tilingOf(members[1-i]).index }]);
        else if (source && side === 'replace') changes = [[source, tilingOf(half)], [half, null]];
        else return false;
      }
      const write = (t, tiling) => nativeCall(chrome.tabs, 'update', t.id, { vivExtData: JSON.stringify({ tiling }) });
      const results = await Promise.allSettled(changes.map(([t, value]) => write(t, value)));
      const after = await queryTabs();
      const ours = ([old, value]) => {
        const t = after.find(x => x.id === old.id);
        return t && t.windowId === windowId && memberKey(t) === memberKey(old) &&
          tileKey(tilingOf(t)) === tileKey(value);
      };
      if (results.some(r => r.status === 'rejected') || !changes.every(ours)) {
        await Promise.allSettled(changes.filter(ours).map(([t]) => write(t, tilingOf(t))));
        return false;
      }
      if (side === 'replace' && half.active && current() && after.some(t => t.id === active.id && t.active)) {
        const replacement = after.find(t => t.id === source.id);
        if (!splitEligible(replacement, true) || replacement.url !== source.url) return false;
        await nativeCall(chrome.tabs, 'update', source.id, { active: true });
      }
      return true;
    } catch { return false; }
    finally { railSplitPending = false; render(); }
  }
  async function requestPair(active, source, side, half) {
    const ok = await changePair(active, source, side, half);
    if (!ok && !appearanceDisposed) splitNotice('Check the tabs and workspace before trying again');
    return ok;
  }
  function splitChoice(half = null, anchor = railToggle) {
    const active = splitActive();
    if (!splitEligible(active, !!half) || half && tilingOf(half)?.id !== tilingOf(active)?.id)
      return splitNotice('Start from an open web page');
    const choices = [...tabsById.values()].filter(splitCandidate);
    if (!choices.length) return splitNotice('Show another unsplit web tab in this workspace');
    openPop('split-choice', anchor, Math.min(innerWidth - 16, 316), () => {
      const prompt = half ? 'Choose a replacement tab' : 'Choose a tab for the right side';
      pop.setAttribute('aria-label', prompt);
      pop.append(h('div', 'ocw-split-prompt', prompt));
      for (const tab of choices) railItem(label(tab), host(tab), () =>
        requestPair(active, tab, half ? 'replace' : 'right', half), AI.split);
    });
    setHot(0);
  }
  function splitMenu() {
    const t = splitActive();
    if (t && tilingOf(t)) {
      const sides = groupOf([...tabsById.values()], tilingOf(t));
      if (sides.length === 2) {
        railItem('Replace left tab', '', () => splitChoice(sides[0]), AI.split);
        railItem('Replace right tab', '', () => splitChoice(sides[1]), AI.split);
        railItem('Swap sides', '', () => requestPair(t, null, 'swap', t), AI.split);
      }
      railItem('Exit split view', 'Ctrl Shift X', () => requestPair(t, null, 'exit', t), AI.split);
    }
    else railItem('New split view', 'Ctrl Alt S', () => splitChoice(), AI.split);
  }
  // Pointer capture keeps all drag state in this window. Never export tab IDs or URLs.
  let splitDrag = null;
  const shield = h('div', 'ocw-split-shield');
  const preview = h('div', 'ocw-split-preview');
  shield.append(preview);
  const ghost = h('div', 'ocw-split-ghost');
  ghost.setAttribute('aria-hidden', 'true');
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
    delete preview.dataset.side;
    preview.removeAttribute('style');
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
    const tile = active && tilingOf(active);
    const pair = tile && groupOf([...tabsById.values()], tile);
    const canSplit = splitEligible(active, !!tile) && splitCandidate(source);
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
          const targets = views.map(v => ({ tab: pair.find(t => t.id === Number(v.dataset.id)), rect: v.getBoundingClientRect() }))
            .filter(v => v.tab).sort((a, b) => a.rect.left - b.rect.left);
          if (tile ? pair.length === 2 && targets.length === 2 && targets[0].tab !== targets[1].tab : page && Number(page.dataset.id) === active.id) {
            const r = tile ? {
              left: targets[0].rect.left, right: targets[1].rect.right,
              top: Math.min(...targets.map(v => v.rect.top)),
              bottom: Math.max(...targets.map(v => v.rect.bottom)),
            } : page.getBoundingClientRect();
            const left = Math.max(r.left, rail.getBoundingClientRect().right);
            const height = r.bottom - r.top;
            if (r.right - left >= 240 && height >= 100) {
              Object.assign(shield.style, { left: left + 'px', top: r.top + 'px', width: (r.right - left) + 'px', height: height + 'px' });
              preview.innerHTML = '<span>' + AI.split + '<b></b></span>';
              document.body.append(shield);
              state.bounds = { left, right: r.right };
              if (tile) state.targets = targets;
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
      let side, half;
      if (hit === shield && state.targets) {
        const i = state.targets.findIndex(({ rect }) => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom);
        if (i >= 0) {
          const { tab, rect } = state.targets[i];
          half = tab;
          side = i ? 'right' : 'left';
          if (preview.dataset.side !== side) {
            const left = Math.max(rect.left, state.bounds.left);
            preview.style.left = left - state.bounds.left + 8 + 'px';
            preview.style.width = Math.max(0, rect.right - left - 16) + 'px';
          }
        }
      } else if (hit === shield && state.bounds && !tile) {
        const { left, right } = state.bounds;
        const ratio = (x - left) / (right - left);
        side = ratio <= .25 ? 'left' : ratio >= .75 ? 'right' : null;
      }
      if (side && preview.dataset.side !== side) {
        preview.dataset.side = side;
        preview.querySelector('b').textContent = (half ? 'Replace ' : 'Split ') + side;
      } else if (!side) delete preview.dataset.side;
      if (ev.type !== 'pointerup') return;
      stop();
      if (side) requestPair(active, source, half ? 'replace' : side, half);
      else if (group) {
        const match = groupsHere().find(g => g.header === group);
        if (match && tabsById.has(source.id)) assignGroup(source.id, match);
      }
    }
    const opts = { signal: abort.signal, capture: true };
    window.addEventListener('pointermove', move, opts);
    window.addEventListener('pointerup', ev => {
      if (ev.pointerId !== pointer) return;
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
  function syncRailToggle() {
    const open = topLayout() ? popOwner === 'open-tabs' : peeking() || !rootCls.contains('ocw-rail-folded');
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
    clearTimeout(railTimer);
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
    if (!peeking()) return;
    railTimer = setTimeout(() => {
      if (splitDrag || rail.matches(':hover,:focus-within') || railEdge.matches(':hover') || rail.contains(popAnchor) ||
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
  railEdge.onmouseenter = peekRail;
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
        pop.append(h('header','ocw-open-tabs','<b></b><span>F6</span>'), list);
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
    if (topLayout()) return openTabs();
    closePop();
    if (compactRail.matches) {
      if (peeking()) dismissRail();
      else { peekRail(); panelEntry().focus(); }
      return;
    }
    preferFolded = !rootCls.contains('ocw-rail-folded');
    syncRailMode();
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
    } else if (e.key === 'F6' && topLayout() && (!popOwner || popOwner === 'open-tabs' || popOwner === 'host-tabs')) openTabs();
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
    return !KEEP.test(url.hostname) && !/(^|\.)(meet\.google\.com|zoom\.us|webex\.com|meet\.jit\.si)$/.test(url.hostname) &&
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
        if (splitCandidate(live) && splitEligible(current)) {
          railItem('Split left', '', () => requestPair(current, live, 'left'), AI.split);
          railItem('Split right', '', () => requestPair(current, live, 'right'), AI.split);
        } else if (live && tilingOf(live) && tilingOf(live).id === tilingOf(current)?.id) {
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
      ? 'Start Page' : (tab.discarded ? 'Asleep · ' : '') + ((name !== url && name) || extPageName(url) || host({ url }) || url || 'New tab');
    const show = row.firstElementChild;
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
    if (show.lastElementChild.textContent !== label) {
      show.lastElementChild.textContent = label;
      show.setAttribute('aria-label', label);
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
  const onDlCreated = () => { syncLibraryDownloads?.(); syncDl(); };
  const onDlChanged = d => {
    if (d.state || d.filename || d.exists || d.error || d.danger || d.paused) syncLibraryDownloads?.();
    if (d.state && d.state.current === 'complete') {
      dlDone = Date.now() + 4000;
      clearTimeout(dlDoneTimer);
      dlDoneTimer = setTimeout(syncDl, 4100);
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
        gaming = !gaming;
        rootCls.toggle('ocw-gaming', gaming);
        syncMenuLabel();
        window.dispatchEvent(new Event('ocw-frame-change'));
        if (anchor.isConnected) anchor.focus({ preventScroll: true });
      });
      game.classList.add('ocw-gaming-toggle');
      game.setAttribute('role', 'menuitemcheckbox');
      game.setAttribute('aria-checked', String(gaming));
      game.title = 'This window only. Pause page tint, new previews and audio animations.';
      game.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 4h6q2 0 2.5 2l1 5q0 2-2 1.5L10 10H6l-2.5 2.5Q1.5 13 1.5 11l1-5Q3 4 5 4ZM4 7h3M5.5 5.5v3M10 7.5h.1M12 6h.1"/></svg>');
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
      add('Open tabs','F6', () => { if (topLayout()) openTabs(); else { peekRail(); panelEntry().focus(); } },AI.grid);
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
  disposers.push(() => rootCls.remove('ocw-gaming'));
  function syncMenuIcon() {
    const d = usesRail();
    moreBtn.innerHTML = topLayout() ? LOGO.replaceAll('ocw-set-lg', 'ocw-top-lg') : d ? '' : originalMenuIcon;
    syncMenuLabel();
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
    await setExt(id, { tiling: undefined });
    let i = 0;
    for (const x of g.filter(y => y.id !== id)) await setExt(x.id, { tiling: { ...tilingOf(x), index: i++ } });
  }
  async function splitTabs(leftId, rightId) {
    if (usesRail()) return requestPair(tabsById.get(leftId), tabsById.get(rightId), 'right');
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
  async function closeSplit() {
    if (usesRail()) return requestPair(splitActive(), null, 'exit', splitActive());
    const cur = await currentTab();
    const tg = cur && tilingOf(cur);
    if (!tg) return false;
    const tabs = await queryTabs();
    await Promise.all(groupOf(tabs, tg).map(x => setExt(x.id, { tiling: undefined })));
    return true;
  }
  // x on a card: that half leaves the split and the other tab stays active.
  async function closeHalf(id) {
    if (usesRail()) return requestPair(splitActive(), null, 'exit', tabsById.get(id));
    const tabs = await queryTabs();
    const t = tabs.find(x => x.id === id);
    const tg = t && tilingOf(t);
    if (!tg) return;
    const other = groupOf(tabs, tg).find(x => x.id !== id);
    await leaveTiles(tabs, id);
    if (other) chrome.tabs.update(other.id, { active: true });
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
      const other = groupOf([...tabsById.values()], tile).find(t => !t.active);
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
  const onVivKey = (win, combo) => {
    if (win !== windowId) return;
    if (splitDrag && (combo === 'Esc' || combo === 'Escape')) splitDrag.cancel();
    else if (combo === 'F6' && topLayout() && !popOwner) openTabs();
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
  // Native Vivaldi owns the divider and its drag handle. Track only a live pair.
  const splitExit = railAction('ocw-split-exit', 'Exit split view (Ctrl+Shift+X)', closeSplit);
  splitExit.setAttribute('aria-keyshortcuts', 'Control+Shift+X');
  splitExit.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>';
  let splitViews = [], splitIds = null;
  function positionSplitExit() {
    if (splitViews.length !== 2 || appearanceDisposed) return;
    const [a, b] = splitViews.map(v => v.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    if (!a.width || !b.width || !a.height || !b.height || a.right > b.left + 1) {
      splitExit.remove();
      return;
    }
    splitExit.style.left = Math.round((a.right + b.left) / 2) + 'px';
    splitExit.style.top = Math.round(Math.max(a.top, b.top) + 4) + 'px';
    if (!splitExit.isConnected) document.body.append(splitExit);
  }
  const splitResize = new ResizeObserver(positionSplitExit);
  function bindSplitViews() {
    const views = splitIds ? [...document.querySelectorAll(SPLIT_VIEW)].filter(v => splitIds.has(v.dataset.id)) : [];
    if (views.length === splitViews.length && views.every((v, i) => splitViews[i] === v)) return;
    splitResize.disconnect();
    splitViews = views;
    if (views.length !== 2) return splitExit.remove();
    for (const view of views) splitResize.observe(view);
    positionSplitExit();
  }
  function syncSplitExit(active) {
    const tile = active && tilingOf(active);
    if (!tile && !splitIds) return;
    const pair = tile ? groupOf([...tabsById.values()], tile) : [];
    splitIds = pair.length === 2 ? new Set(pair.map(t => String(t.id))) : null;
    bindSplitViews();
  }
  uiWatch(() => {
    if (splitIds && (splitViews.length !== 2 || splitViews.some(v => !v.isConnected))) bindSplitViews();
  });
  disposers.push(() => { splitResize.disconnect(); splitExit.remove(); splitIds = null; splitViews = []; });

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
  function updateSearch(value) {
    if (appearanceDisposed) return;
    const revision = ++searchRevision;
    searchPref = value || SEARCH_DEFAULT;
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
      if (internalGlyph(t.url)) meta.appendChild(h('span','ocw-internal-icon',internalGlyph(t.url)));
      else if (isHome) meta.appendChild(homeIcon('ocw-qw-home'));
      else if (favOf(t)) meta.appendChild(Object.assign(document.createElement('img'), { src: favOf(t), alt: '' }));
      const mt = h('div', 'ocw-qw-mt');
      mt.append(Object.assign(document.createElement('span'), { className: 'ocw-qw-tt', textContent: qspClean(label(t)) }), Object.assign(document.createElement('span'), { className: 'ocw-qw-hs', textContent: host(t) }));
      meta.appendChild(mt);
      const x = Object.assign(document.createElement('button'), { type: 'button', className: 'ocw-qw-x', title: 'Close tab', innerHTML: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>' });
      x.setAttribute('aria-label', 'Close tab');
      x.addEventListener('mousedown', e => e.stopPropagation());
      x.addEventListener('click', e => { e.stopPropagation(); qw.idx = i; closeQwTab(); qwFocus(); });
      if (t.discarded) pv.classList.add('ocw-qw-asleep');
      if (t.mutedInfo?.muted || t.audible || t.discarded) pv.append(previewState(t));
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

  // Browser permission prompts stay entirely native, including origin, actions and warnings.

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
    const wfsApply = () => {
      if (!wfsTabs.size) { document.documentElement.classList.toggle('ocw-wfs', false); return; }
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
    let st = { provider: 'claude', width: 420, wide: false, off: false, incognito: true, pageContext: true };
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
    function open(focus = true) {
      if (disposed || st.off) return;
      clearTimeout(restTimer);
      el.classList.remove('ocw-ai-resting');
      el.classList.add('ocw-ai-open');
      if (st.provider) { setStat(st.provider, PROV[st.provider].host, ''); ensureView(st.provider); }
      layout();
      notify();
      if (st.provider) detect(st.provider);
      if (focus && st.provider && views[st.provider]) { try { views[st.provider].focus(); } catch { /* ignore */ } }
    }
    function close() {
      cancelAiWork();
      ctxP = null;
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
    const FROST_VERSION = '1.0.5';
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
      const st = { phase: 'idle', current: FROST_VERSION, latest: '', url: RELEASES, error: '', viaHost: false };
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
          set({ viaHost: true, current: r.current || st.current, latest: r.latest || '', url: RELEASES, phase: r.newer ? 'available' : 'uptodate' });
        } else if (r.hostMissing) {
          try {
            const g = await githubLatest();
            set({ viaHost: false, latest: g.latest, url: g.url, phase: isNewer(g.latest, st.current) ? 'available' : 'uptodate' });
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
      const paintUpd = () => {
        const s = upd.st;
        chk.disabled = s.phase === 'checking' || s.phase === 'installing';
        chk.hidden = false;
        if (s.phase === 'checking') { chk.textContent = 'Checking\u2026'; note.textContent = ''; }
        else if (s.phase === 'uptodate') { chk.textContent = 'Check again'; note.textContent = 'Frost is up to date'; }
        else if (s.phase === 'available') { chk.textContent = 'Update now'; note.textContent = 'Frost ' + s.latest + ' is available' + (s.viaHost ? '' : ' \u2014 opens the download page'); }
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
      layoutItem.addEventListener('click', () => setAbout(true, false, true));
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
        abort.abort(); clearTimeout(filterTimer); settingsWatch.disconnect(); aiUnsub?.(); updOff(); clearTimeout(helperTimer); clearInterval(helperPoll);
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
    const mo = new MutationObserver(recs => {
      let relevant = !usesRail() || added.some(a => !a.root.isConnected);
      for (const r of recs) {
        const t = r.type === 'characterData' ? r.target.parentElement : r.target;
        if (t === layoutRoot || t?.closest('.vivaldi-settings')) {
          relevant = true;
          if (r.type !== 'attributes' && t.closest('.settings-content')) dirty.add(t);
        } else if (!relevant && r.type === 'childList') {
          relevant = [...r.addedNodes].some(n => n.nodeType === 1 &&
            (n.matches('.vivaldi-settings') || n.querySelector('.vivaldi-settings')));
        }
      }
      if (relevant && !raf) raf = requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], characterData: true });
    mo.observe(layoutRoot, { attributes: true, attributeFilter: ['data-ocw-layout'] });
    scan();
    disposers.push(() => {
      mo.disconnect(); cancelAnimationFrame(raf);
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
    function archOpen() { archHot = 0; archConfirm = false; archPrune(); archDraw(); panel.hidden = false; if (usesRail() || (!btn.hidden && btn.isConnected)) archPlace(); else { panel.style.left = (window.innerWidth - 376) + 'px'; panel.style.top = '64px'; } }
    function archClose() {
      panel.hidden = true;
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
  function introSound() {
    let ctx, master, wet;
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.32; // quiet: a first-run flourish, not an alert
      master.connect(ctx.destination);
      // Small generated room: two seconds of decaying noise.
      const len = Math.round(ctx.sampleRate * 2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
      const conv = ctx.createConvolver(); conv.buffer = ir;
      wet = ctx.createGain(); wet.gain.value = 0.35;
      wet.connect(conv); conv.connect(master);
    } catch { return null; }
    const out = node => { node.connect(master); node.connect(wet); };
    const now = () => ctx.currentTime + 0.02;
    // Bell: inharmonic partials, each fading on its own exponential curve.
    const bell = (at, f, amp, decay) => {
      for (const [r, a] of [[1, 1], [2.76, 0.35], [5.4, 0.16], [8.93, 0.07]]) {
        const o = ctx.createOscillator(), g = ctx.createGain(), end = at + decay * 5 / r;
        o.frequency.value = f * r;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(a * amp, at + 0.004);
        g.gain.setTargetAtTime(0, at + 0.004, decay / r);
        o.connect(g); out(g); o.start(at); o.stop(end);
      }
    };
    const pad = (at, freqs, amp, attack, dur) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(amp, at + attack);
      g.gain.setValueAtTime(amp, at + dur);
      g.gain.setTargetAtTime(0, at + dur, 0.9);
      out(g);
      for (const f of freqs) for (const [m, a] of [[1, 1], [1.003, 0.5]]) {
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.frequency.value = f * m; og.gain.value = a / freqs.length;
        o.connect(og); og.connect(g); o.start(at); o.stop(at + dur + 6);
      }
    };
    const whoosh = (at, dur, f0, f1, amp) => {
      const n = Math.round(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = b; bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(f0, at); bp.frequency.exponentialRampToValueAtTime(f1, at + dur);
      // sin² swell, as in the preview
      g.gain.setValueCurveAtTime(Float32Array.from({ length: 64 }, (_, i) => amp * Math.sin(Math.PI * i / 63) ** 2), at, dur);
      src.connect(bp); bp.connect(g); out(g); src.start(at); src.stop(at + dur);
    };
    let flown = false;
    const close = ms => setTimeout(() => ctx.close().catch(() => {}), ms);
    return {
      bloom() {
        const t = now();
        [[0.25, 1318.5], [0.34, 1975.5], [0.46, 2637]].forEach(([d, f]) => bell(t + d, f, 0.28, 1.4));
        pad(t, [659.3, 987.8], 0.08, 1.1, 2.2);
        let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 9; i++) bell(t + 0.8 + rnd() * 1.4, 2400 + rnd() * 2800, 0.06 * (0.4 + rnd() * 0.6), 0.25);
      },
      // Once per intro: a replayed flight (helper bridge over Home) stays silent.
      flight() {
        if (flown) return;
        flown = true;
        const t = now();
        whoosh(t + 0.25, 1.5, 500, 3800, 0.55);
        bell(t + 2.75, 2637, 0.3, 0.9); bell(t + 2.79, 3951, 0.12, 0.6);
      },
      // Skip or an early end: a short fade, never a cut.
      stop() { try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.12); } catch { /* closed */ } close(900); },
      // Natural end: the voices and the room tail die out by themselves before the context goes.
      release() { close(6000); },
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
    const el = h('div', 'ocw-intro' + (reduce ? ' ocw-intro-still' : ''),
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
    // The startup mark from patch.mjs sits on top of everything; the intro owns the screen now.
    document.querySelector('.ocw-boot')?.remove();
    const mark = el.querySelector('.ocw-intro-mark');
    const skip = el.querySelector('.ocw-intro-skip');
    const veil = el.querySelector('.ocw-intro-glow');
    const stage = el.querySelector('.ocw-intro-stage');

    const title = el.querySelector('.ocw-intro-word');
    const field = el.querySelector('.ocw-intro-field');
    const animations = [];
    let timer, frame, guard, ended = false, waiting = false, flying = false, svg, replays = 0, landed = false;
    const sound = reduce ? null : introSound();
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
      const check = () => {
        // Home held in the view stack over the branding bridge is still the same, unmoved Home.
        // A moved or resized search (the branding bridge briefly covering Home) gets the same treatment:
        // hold the lockup and fly again once Home is back, instead of cutting the intro short.
        const rect = search.getBoundingClientRect();
        const moved = Math.abs(rect.left - S.left) > 1 || Math.abs(rect.top - S.top) > 1 || Math.abs(rect.width - S.width) > 1;
        if (!home.isConnected || moved || !(search.closest('.webpageview.active') || search.closest('#webpage-stack > .ocw-start'))) {
          if (++replays > 2) return done();
          clearTimeout(timer);
          waiting = flying = false;
          resetFlight();
          return leave(false);
        }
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
    guard = setTimeout(done, 18000);
    if (reduce) timer = setTimeout(() => leave(false), 1400);
    else draw().catch(done);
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

  disposers.push(() => { dots.remove(); title.remove(); controls.remove(); });
  render();
  pm('end');
  dbgReady.then(() => { if (dbgFlag('perf')) try { performance.measure('ocw:startup', 'ocw:start', 'ocw:end'); console.debug('[ocw] startup script ' + Math.round(performance.getEntriesByName('ocw:startup').at(-1).duration) + 'ms (first render mark: ocw:first-render)'); } catch { /* ignore */ } });
  return 'ocw ready';
})(); } catch (e) { window.__ocwDiag(e, 'startup'); document.documentElement.classList.add('ocw-failed'); return 'ocw failed: ' + e.message; } })();

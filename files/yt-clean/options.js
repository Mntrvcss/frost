// Frost Helper options: every switch is stored in chrome.storage.local["frostHelper"] (missing = on).
(() => {
  const C = self.FrostCfg;
  // Local artwork, never a request for a site's favicon.
  const GROUPS = [
    { id: 'youtube', title: 'YouTube', sub: 'Video controls and playlists',
      icon: '<rect x="1" y="4.5" width="22" height="15" rx="5" fill="#ed2536" stroke="none"/><path d="M10 8.5v7l6-3.5Z" fill="white" stroke="none"/>', rows: [
      ['hideChips', 'Hide topic filters', 'On Home and beside videos'],
      ['hideMastheadExtras', 'Hide voice search, Create and notifications'],
      ['hideShareAsk', 'Hide Share and Ask below videos'],
      ['playlistRows', 'Round playlist rows and highlight the current video'],
      ['nextPreviewShuffle', 'Show the next video and Shuffle', 'When a playlist is collapsed'],
      ['keepPlaying', 'Keep playing while you are away', 'YouTube and YouTube Music no longer pause when you do not touch the page'] ] },
    { id: 'whatsapp', title: 'WhatsApp', sub: 'Chat appearance and notifications',
      icon: '<path d="M4 17a9 9 0 1 1 3 3l-5 2Z" fill="#168855" stroke="none"/><path stroke="white" stroke-width="2.6" d="m9 8-1 1q1 5 7 7l1-1M9 8l1 2m6 5-2-1"/>', rows: [
      ['waGlass', 'Use glass cards and wallpaper'] ] },
    { id: 'gmail', title: 'Gmail', sub: 'Appearance',
      icon: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 7 9 6.5L21 7"/>', rows: [
      ['gmailDark', 'Gmail dark mode', 'Frost tint colors, including message bodies'] ] },
    { id: 'x', title: 'X', sub: 'Navigation and trends',
      icon: '<path d="M4 3h4.7L21 21h-4.7ZM20 3l-6.8 7.6M10.8 13.4 4 21"/>', rows: [
      ['xDock', 'Use an icon-only sidebar and a round Post button'],
      ['xTabsTrends', 'Group tabs and show one trends panel'],
      ['xGlass', 'Use glass menus, dialogs and popovers'] ] },
    { id: 'twitch', title: 'Twitch', sub: 'Appearance',
      icon: '<path d="M4 3h17v11l-5 5h-4l-3 3v-3H4Z"/><path d="M16 8v4M11 8v4"/>', rows: [
      ['twitchGlass', 'Use a glass frame for the top bar, sidebar and chat'] ] },
    { id: 'soundEnabled', title: 'Sound', sub: 'Adjust the volume of individual tabs',
      icon: '<path d="M5 8v8M12 3v18M19 6v12" stroke-width="2.3"/>', rows: [
      ['soundBoost', 'Allow volume above 100%'] ] },
    { id: 'wfsEnabled', title: 'Windowed fullscreen', sub: 'Fill the browser window instead of the screen when the window is not maximized',
      icon: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 11V8h4m8 5v3h-4"/>', rows: [
      ['wfsHint', 'Show the “Esc · Shift+click” hint'] ] },
    { id: 'aiEnabled', title: 'AI', sub: 'Use the side panel and Ask AI with your account on the provider’s website',
      icon: '<path d="M10 3q1 8 8 10-7 1-8 9-2-8-8-9 7-2 8-10ZM19 2v6m-3-3h6"/>', rows: [
      ['aiPill', 'Show tools when selecting text', 'Ask AI, Explain, Summarize, Translate and Copy'] ] },
    { id: 'linkPreload', title: 'Faster links', sub: 'Start loading a page of the same site while the pointer rests on its link',
      icon: '<path d="M13 2 5 13.5h6L10 22l9-12h-6.5Z"/>', rows: [
      ['linkConnect', 'Connect early to other sites', 'Nothing is loaded, but the site sees a connection from you even if you do not click'] ] },
    { id: 'earlyDark', title: 'Dark first paint', sub: 'Dark pages start dark instead of flashing white while they load',
      icon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>', rows: [] },
  ];
  let st = {};
  const $ = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt) e.textContent = txt; return e; };
  const sw = (key, label) => {
    const b = $('button', 'sw'); b.type = 'button'; b.setAttribute('role', 'switch'); b.dataset.key = key; b.setAttribute('aria-label', label);
    b.appendChild($('i'));
    b.addEventListener('click', () => { if (b.disabled) return; st[key] = !C.val(st, key); save(); paint(); });
    return b;
  };
  const save = () => chrome.storage.local.set({ [C.KEY]: st });

  const root = document.getElementById('groups');
  const open = new Set(); // expanded groups, this page view only
  const CHEV = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>';
  for (const g of GROUPS) {
    if (!C.MASTERS.includes(g.id)) continue; // Older Helper kits omit AI.
    if (g.id === 'youtube' || g.id === 'soundEnabled')
      root.append($('h2', '', g.id === 'youtube' ? 'Sites' : 'Browser tools'));
    const box = $('section', 'grp'); box.dataset.group = g.id;
    const head = $('div', 'row head');
    const ic = $('span', 'gic');
    ic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + g.icon + '</svg>';
    const t = $('span', 'rt');
    const title = $('b', '', g.title);
    title.id = g.id + '-name';
    box.setAttribute('aria-labelledby', title.id);
    const hint = $('small', '', g.sub);
    hint.id = g.id + '-hint';
    const toggle = sw(g.id, g.title);
    toggle.setAttribute('aria-describedby', hint.id);
    t.append(title, hint);
    // Collapsed by default: the chevron (or the text) shows the sub-options.
    const subs = $('div', 'subs'); subs.id = g.id + '-subs';
    const twist = $('button', 'twist'); twist.type = 'button';
    twist.setAttribute('aria-controls', subs.id);
    twist.setAttribute('aria-label', g.title + ' options');
    twist.innerHTML = CHEV;
    const setOpen = on => { on ? open.add(g.id) : open.delete(g.id); subs.hidden = !on; twist.setAttribute('aria-expanded', String(on)); box.classList.toggle('open', on); };
    twist.addEventListener('click', () => setOpen(!open.has(g.id)));
    if (g.rows.length) t.addEventListener('click', () => setOpen(!open.has(g.id)));
    if (g.rows.length) head.append(ic, t, twist, toggle); else head.append(ic, t, toggle);
    box.appendChild(head);
    for (const [k, title, sub] of g.rows) {
      const r = $('label', 'row sub'); r.dataset.key = k;
      const rt = $('span', 'rt');
      const control = sw(k, title);
      rt.appendChild($('b', '', title));
      if (sub) {
        const hint = $('small', '', sub);
        hint.id = k + '-hint';
        control.setAttribute('aria-describedby', hint.id);
        rt.append(hint);
      }
      r.append(rt, control);
      subs.appendChild(r);
    }
    box.appendChild(subs);
    setOpen(false);
    root.appendChild(box);
  }
  const every = document.getElementById('everything');
  every.addEventListener('click', () => { st.everything = !C.val(st, 'everything'); save(); paint(); });

  function paint() {
    const all = C.val(st, 'everything');
    every.setAttribute('aria-checked', String(all));
    document.body.classList.toggle('all-off', !all);
    for (const b of document.querySelectorAll('#groups .sw')) {
      const k = b.dataset.key, parent = C.PARENT[k];
      b.setAttribute('aria-checked', String(C.val(st, k)));
      const dim = !all || (parent && !C.val(st, parent));
      b.disabled = !!dim;
      b.closest('.row').classList.toggle('dim', !!dim);
    }
  }
  chrome.storage.local.get(C.KEY).then(r => { st = r[C.KEY] || {}; paint(); });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[C.KEY]) { st = ch[C.KEY].newValue || {}; paint(); } });
})();

// Embedded in Frost's settings page (options.html?embedded=1): follow the Frost theme and report the height.
(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('embedded') !== '1') return;
  const root = document.documentElement;
  root.classList.add('embedded');
  if (q.get('scheme') === 'light' || q.get('scheme') === 'dark') root.classList.add('scheme-' + q.get('scheme'));
  // Height of the content, sent when it changes, after load, after fonts and a few late beats (read by the Settings webview).
  let last = 0;
  const post = () => {
    const main = document.querySelector('main');
    const hgt = Math.ceil((main || document.body).getBoundingClientRect().height);
    if (hgt && hgt !== last) { last = hgt; console.log('frost-helper-height:' + hgt); }
  };
  new ResizeObserver(post).observe(document.body);
  window.addEventListener('load', post);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(post);
  for (const t of [0, 150, 500, 1200]) setTimeout(() => { last = 0; post(); }, t);
  post();
})();

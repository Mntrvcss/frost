// Frost Helper options: every switch is stored in chrome.storage.local["frostHelper"] (missing = on).
(() => {
  const C = self.FrostCfg;
  const GROUPS = [
    { id: 'youtube', title: 'YouTube', sub: 'Cleaner layout and playlist touches', ic: ['#ff4444', '\u25B6'], rows: [
      ['hideChips', 'Hide topic chips', 'On Home and next to the video'],
      ['hideMastheadExtras', 'Hide voice search, Create and bell', 'Top bar'],
      ['hideShareAsk', 'Hide Share and Ask under the video', ''],
      ['playlistRows', 'Rounded playlist rows and now-playing bars', ''],
      ['nextPreviewShuffle', 'Next video preview and Shuffle pill', 'Collapsed playlist card'] ] },
    { id: 'whatsapp', title: 'WhatsApp', sub: 'Glass look and message bubbles', ic: ['#25d366', 'W'], rows: [
      ['waGlass', 'Glass cards and wallpaper', ''],
      ['waBubbles', 'Message bubbles instead of Windows notifications', 'Small pop-ups inside the browser'] ] },
    { id: 'x', title: 'X', sub: 'Quiet dock layout', ic: ['#1d1d22', 'X'], rows: [
      ['xDock', 'Icon-only sidebar and round Post button', ''],
      ['xTabsTrends', 'Segmented tabs and one trends panel', ''] ] },
    { id: 'soundEnabled', title: 'Sound', sub: 'Per-tab volume in the sound mixer', ic: ['#7b5cff', '\u266A'], rows: [
      ['soundBoost', 'Volume above 100% (boost)', ''] ] },
    { id: 'wfsEnabled', title: 'Windowed fullscreen', sub: 'Video fullscreen fills the window when it is not maximized', ic: ['#3b4458', '\u2922'], rows: [
      ['wfsHint', 'Show the \u201CEsc \u00B7 Shift+click\u201D hint', ''] ] },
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
  for (const g of GROUPS) {
    const box = $('section', 'grp'); box.dataset.group = g.id;
    const head = $('div', 'row head');
    const ic = $('span', 'gic', g.ic[1]); ic.style.background = g.ic[0];
    const t = $('div', 'rt'); t.append($('b', '', g.title), $('small', '', g.sub));
    head.append(ic, t, sw(g.id, g.title));
    box.appendChild(head);
    for (const [k, title, sub] of g.rows) {
      const r = $('div', 'row sub'); r.dataset.key = k;
      const rt = $('div', 'rt'); rt.appendChild($('b', '', title)); if (sub) rt.appendChild($('small', '', sub));
      r.append(rt, sw(k, title));
      box.appendChild(r);
    }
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

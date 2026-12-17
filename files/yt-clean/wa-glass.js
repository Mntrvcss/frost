// WhatsApp Glass: wallpaper picker in the icon rail.
// Stores the choice in the page's localStorage (key below); images are
// downscaled to 1920px JPEG first so they stay well under storage limits.
(() => {
  const KEY = 'ocw-wa-wallpaper';
  const BUBBLE_KEY = 'ocw-wa-bubbles';
  const PRESETS = {
    aurora: null, // default from wa-glass.css
    midnight: 'radial-gradient(600px 600px at 15% 10%, rgb(80 110 255 / 0.35), transparent 70%), radial-gradient(500px 500px at 90% 90%, rgb(120 70 255 / 0.25), transparent 70%), linear-gradient(160deg, #0b0e1f, #0a0a12)',
    sunset: 'radial-gradient(600px 600px at 10% 0%, rgb(255 120 90 / 0.4), transparent 70%), radial-gradient(560px 560px at 95% 100%, rgb(255 60 140 / 0.3), transparent 70%), linear-gradient(135deg, #2b1630, #3a1a22 60%, #1c1020)',
    forest: 'radial-gradient(600px 600px at 0% 100%, rgb(40 200 140 / 0.35), transparent 70%), radial-gradient(500px 500px at 100% 0%, rgb(120 220 90 / 0.18), transparent 70%), linear-gradient(135deg, #0d2420, #0b1a16)',
    ocean: 'radial-gradient(640px 640px at 85% 10%, rgb(60 190 255 / 0.35), transparent 70%), radial-gradient(520px 520px at 10% 95%, rgb(40 120 255 / 0.3), transparent 70%), linear-gradient(160deg, #0a1b2e, #081320)',
    mono: 'linear-gradient(#121212, #121212)',
  };
  const SWATCH = {
    aurora: 'linear-gradient(135deg, #6f7dff, #ff6aa8 55%, #22c9a0)',
    midnight: 'linear-gradient(135deg, #506eff, #0b0e1f)',
    sunset: 'linear-gradient(135deg, #ff785a, #ff3c8c)',
    forest: 'linear-gradient(135deg, #28c88c, #0d2420)',
    ocean: 'linear-gradient(135deg, #3cbeff, #0a1b2e)',
    mono: '#1e1e1e',
  };

  const root = document.documentElement;
  const apply = value => {
    if (!value || value === 'aurora') { root.style.removeProperty('--wag-wall'); return; }
    if (value.startsWith('data:image/')) {
      root.style.setProperty('--wag-wall', `linear-gradient(rgb(0 0 0 / 0.35), rgb(0 0 0 / 0.35)), url("${value}") center / cover no-repeat`);
    } else if (PRESETS[value]) {
      root.style.setProperty('--wag-wall', PRESETS[value]);
    }
  };
  const load = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = value => {
    try { value ? localStorage.setItem(KEY, value) : localStorage.removeItem(KEY); }
    catch { alert('This image is too large to save. Try a smaller one.'); return false; }
    return true;
  };
  apply(load());

  const svg = (d, size = 20) => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.7');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    for (const path of d) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', path); s.append(p); }
    return s;
  };
  const PALETTE = ['M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1-.1-2.2 1.1-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10Z', 'M7.5 11.5h.01', 'M10 7.5h.01', 'M14.5 7.5h.01', 'M17 11h.01'];

  const downscale = file => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1920 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });

  let pop = null;
  const close = () => { pop?.remove(); pop = null; };
  const choose = value => { if (save(value === 'aurora' ? null : value)) apply(value); mark(); };
  const mark = () => {
    if (!pop) return;
    const cur = load() || 'aurora';
    for (const b of pop.querySelectorAll('[data-wag]')) b.setAttribute('aria-pressed', String(b.dataset.wag === cur || (b.dataset.wag === 'image' && cur.startsWith('data:'))));
  };

  const open = anchor => {
    if (pop) { close(); return; }
    pop = document.createElement('div');
    pop.className = 'wag-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Wallpaper');
    const title = document.createElement('div');
    title.className = 'wag-pop-title'; title.textContent = 'Wallpaper';
    const grid = document.createElement('div');
    grid.className = 'wag-pop-grid';
    for (const name of Object.keys(PRESETS)) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.wag = name; b.title = name[0].toUpperCase() + name.slice(1);
      b.setAttribute('aria-label', b.title);
      b.style.background = SWATCH[name];
      b.addEventListener('click', () => choose(name));
      grid.append(b);
    }
    const file = document.createElement('input');
    file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try { choose(await downscale(f)); } catch { alert('Could not read that image.'); }
    });
    const up = document.createElement('button');
    up.type = 'button'; up.className = 'wag-pop-upload'; up.dataset.wag = 'image';
    up.textContent = 'Upload image…';
    up.addEventListener('click', () => file.click());
    const row = document.createElement('label');
    row.className = 'wag-pop-toggle';
    const txt = document.createElement('span');
    const t1 = document.createElement('b'); t1.textContent = 'Message bubbles';
    const t2 = document.createElement('small'); t2.textContent = 'Floating chat head for new messages';
    txt.append(t1, t2);
    const sw = document.createElement('input');
    sw.type = 'checkbox'; sw.role = 'switch'; sw.checked = bubblesOn();
    sw.addEventListener('change', () => { try { localStorage.setItem(BUBBLE_KEY, sw.checked ? 'on' : 'off'); } catch { /* storage blocked */ } try { self.__frostSet && self.__frostSet({ waBubbles: sw.checked }); } catch { /* ignore */ } });
    row.append(txt, sw);
    pop.append(title, grid, up, file, row);
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = `${r.right + 12}px`;
    pop.style.bottom = `${Math.max(12, innerHeight - r.bottom)}px`;
    mark();
  };

  document.addEventListener('pointerdown', e => {
    if (pop && !pop.contains(e.target) && !e.target.closest('.wag-btn')) close();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  const ensureButton = () => {
    const foot = document.querySelector('[data-testid="navbar-footer-section"] > div') || document.querySelector('[data-testid="navbar-footer-section"]');
    if (!foot || foot.querySelector('.wag-btn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'wag-btn';
    b.title = 'Wallpaper'; b.setAttribute('aria-label', 'Change wallpaper');
    b.append(svg(PALETTE));
    b.addEventListener('click', () => open(b));
    foot.prepend(b);
  };
  // Watch only the rail once it exists; until then, wait for the app shell.
  let railObs = null;
  const hookRail = () => {
    const rail = document.querySelector('#app .two > header');
    if (!rail) return false;
    ensureButton();
    railObs?.disconnect();
    railObs = new MutationObserver(ensureButton);
    railObs.observe(rail, { childList: true, subtree: true });
    return true;
  };
  const boot = new MutationObserver(() => { if (hookRail()) boot.disconnect(); });
  if (!hookRail()) boot.observe(document.documentElement, { childList: true, subtree: true });
  // WhatsApp can rebuild the whole shell (logout, reconnect): re-hook then.
  setInterval(() => { if (!document.querySelector('.wag-btn')) hookRail(); }, 5000);

  // ---- Message bubbles (Figma 104:351 A) ----
  // When the unread count in the title goes up, report the newest unread chat
  // (name, preview, avatar, count) to Vivaldi's UI through the background relay.
  function bubblesOn() { try { return localStorage.getItem(BUBBLE_KEY) !== 'off'; } catch { return true; } }
  const unreadOf = row => {
    const s = [...row.querySelectorAll('span[aria-label]')].find(x => /^\d+$/.test(x.textContent.trim()));
    return s ? Number(s.textContent.trim()) : 0;
  };
  const rowsByTop = () => [...document.querySelectorAll('#pane-side [role="row"]')]
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  const titleCount = () => { const m = document.title.match(/^\((\d+)\)/); return m ? Number(m[1]) : 0; };
  let lastCount = titleCount();
  let lastKey = '';
  const report = () => {
    const row = rowsByTop().find(r => unreadOf(r) > 0 && !r.querySelector('[aria-label="Muted chat"]'));
    if (!row) return;
    const spans = [...row.querySelectorAll('span[title]')];
    const name = spans[0] ? spans[0].title : '';
    const preview = spans.length > 1 ? spans[spans.length - 1].title.replace(/[\u202a-\u202e]/g, '') : '';
    const img = row.querySelector('img');
    const key = name + '|' + preview;
    if (!name || key === lastKey) return;
    lastKey = key;
    send({ name, preview, avatar: img && /^https:/.test(img.src) ? img.src : '', count: unreadOf(row) });
  };
  setInterval(() => {
    const n = titleCount();
    if (n > lastCount && bubblesOn()) setTimeout(report, 500);
    lastCount = n;
  }, 1500);

  // Clicking the chat head opens that chat here.
  chrome.runtime.onMessage.addListener(msg => {
    if (!msg || msg.type !== 'wa-open' || !msg.name) return;
    const row = rowsByTop().find(r => { const s = r.querySelector('span[title]'); return s && s.title === msg.name; });
    // WhatsApp opens a chat from pointer events on the row's inner block.
    const target = row && (row.querySelector('[aria-selected] > div') || row);
    if (!target) return;
    const rc = target.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, view: window, clientX: rc.x + rc.width / 2, clientY: rc.y + rc.height / 2, button: 0 };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      target.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { ...o, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(type, o));
    }
  });

  // Bubbles from WhatsApp's own notifications (wa-notify.js, page world).
  const recent = new Map(); // name -> time, to avoid double bubbles from both detectors
  function send(info) {
    const now = Date.now();
    if (now - (recent.get(info.name) || 0) < 4000) return;
    recent.set(info.name, now);
    try { chrome.runtime.sendMessage({ type: 'wa-bubble', ...info }); }
    catch { /* extension reloaded: this page needs a reload */ }
  }
  const toDataUrl = async url => {
    try {
      const blob = await (await fetch(url)).blob();
      return await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(''); r.readAsDataURL(blob); });
    } catch { return ''; }
  };
  window.addEventListener('message', async e => {
    const d = e.data;
    if (e.source !== window || !d || d.__ocwWaNotify !== true || !bubblesOn()) return;
    const name = String(d.title || '').slice(0, 120);
    if (!name) return;
    const row = rowsByTop().find(r => { const s = r.querySelector('span[title]'); return s && s.title === name; });
    let avatar = '';
    if (/^data:image\//.test(d.icon)) avatar = d.icon;
    else if (/^(blob:|https:)/.test(d.icon)) avatar = /^https:/.test(d.icon) ? d.icon : await toDataUrl(d.icon);
    if (!avatar && row) { const im = row.querySelector('img'); if (im && /^https:/.test(im.src)) avatar = im.src; }
    lastKey = name + '|';
    send({ name, preview: String(d.body || '').slice(0, 300), avatar, count: row ? unreadOf(row) : 0 });
  });
})();

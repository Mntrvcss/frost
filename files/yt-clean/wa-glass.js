// WhatsApp Glass: wallpaper picker in the icon rail.
// Stores the choice in the page's localStorage (key below); images are
// downscaled to 1920px JPEG first so they stay well under storage limits.
(() => {
  const KEY = 'ocw-wa-wallpaper';
  // Shown until the user picks something else; any explicit pick, aurora included, is stored.
  const DEFAULT = 'midnight';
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
  apply(load() || DEFAULT);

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
  const choose = value => { if (save(value === DEFAULT ? null : value)) apply(value); mark(); };
  const mark = () => {
    if (!pop) return;
    const cur = load() || DEFAULT;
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
    pop.append(title, grid, up, file);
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
  // Narrow layout shows one pane at a time (wa-glass.css); the chat header gets a back button that closes the chat,
  // the same as pressing Escape in WhatsApp.
  const BACK = ['M15 18l-6-6 6-6'];
  const ensureBack = () => {
    const head = document.querySelector('#main [data-testid="conversation-header"], #main header');
    if (!head || head.querySelector('.wag-back')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'wag-back';
    b.title = 'Back to chats'; b.setAttribute('aria-label', 'Back to chats');
    b.append(svg(BACK));
    b.addEventListener('click', e => {
      e.stopPropagation();
      const opts = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
      (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', opts));
    });
    head.prepend(b);
  };
  // A cheap poll instead of a subtree observer on the whole app, which would fire on every message render.
  const pollBack = () => { if (!document.hidden && matchMedia('(max-width: 760px)').matches) ensureBack(); };
  document.addEventListener('click', () => setTimeout(pollBack, 120), true);
  setInterval(pollBack, 1000);

  // Status story strip (Figma 145 B): "My status" plus the newest statuses as a horizontal strip above WhatsApp's own
  // list. Items are static copies of the native avatars; a click is forwarded to the native row, so WhatsApp does the
  // real work. Only the status list is observed, and only while the Status drawer is open.
  const STORIES = 12;
  const sel = id => `[data-testid="${id}"]`;
  let drawer = null, strip = null, listObs = null, statusQueued = false, statusSig = '', targets = [];
  const unmarkClone = node => {
    node.removeAttribute('data-testid'); node.removeAttribute('id'); node.removeAttribute('tabindex');
    for (const el of node.querySelectorAll('[data-testid], [id], [tabindex]')) { el.removeAttribute('data-testid'); el.removeAttribute('id'); el.removeAttribute('tabindex'); }
    return node;
  };
  const storyItem = (label, avatar, index, me) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = me ? 'wag-st wag-st-me' : 'wag-st'; b.dataset.wagIndex = String(index);
    b.setAttribute('aria-label', label);
    const av = document.createElement('span'); av.className = 'wag-st-av';
    avatar.classList.add('wag-st-thumb'); av.append(avatar);
    const name = document.createElement('span'); name.className = 'wag-st-name'; name.textContent = label;
    b.append(av, name);
    return b;
  };
  const buildStrip = () => {
    if (!drawer?.isConnected) return;
    const dz = drawer.querySelector(sel('status-list-file-drop-zone'));
    const list = drawer.querySelector(sel('status-list-drawer'));
    if (!dz || !list) return;
    const rows = [...list.querySelectorAll(sel('status-row-cell'))].slice(0, STORIES);
    const me = dz.querySelector(sel('status-header'));
    const meAv = me?.querySelector(sel('status-avatar-badge-cutout'))?.parentElement;
    const items = [];
    const next = [];
    if (me && meAv) {
      const label = me.querySelector(sel('my-status'))?.textContent?.trim() || 'My status';
      next.push(me);
      items.push([label, unmarkClone(meAv.cloneNode(true)), true]);
    }
    for (const row of rows) {
      const thumb = row.querySelector(sel('status-thumbnail'));
      if (!thumb) continue;
      const label = row.querySelector(sel('cell-frame-title'))?.textContent?.trim() || '';
      next.push(row);
      items.push([label, unmarkClone(thumb.cloneNode(true)), false]);
    }
    // Rebuild only when something visible changed: hovering and scrolling mutate the list constantly.
    const sig = items.map(([label, node]) => label + '|' + node.outerHTML.length + '|' + (node.querySelector('img')?.getAttribute('src') || '') + '|' + node.querySelector('svg')?.outerHTML.length).join('\n');
    if (strip?.isConnected && sig === statusSig && strip.parentElement === dz) return;
    statusSig = sig; targets = next;
    if (!strip) {
      strip = document.createElement('div');
      strip.className = 'wag-stories';
      strip.addEventListener('click', e => {
        const item = e.target.closest('[data-wag-index]');
        const native = item && targets[Number(item.dataset.wagIndex)];
        if (native?.isConnected) native.click();
      });
    }
    strip.replaceChildren(...items.map(([label, avatar, isMe], i) => storyItem(label, avatar, i, isMe)));
    if (strip.parentElement !== dz) dz.prepend(strip);
  };
  const syncStatus = () => {
    const open = document.querySelector(sel('status-drawer'));
    // WhatsApp re-rendered the panel under us (our strip went with it): hook it again from scratch.
    if (open === drawer && (!open || !strip || strip.isConnected)) return;
    listObs?.disconnect(); listObs = null; strip?.remove(); strip = null; statusSig = ''; targets = []; drawer = open;
    if (!open) return;
    const list = open.querySelector(sel('status-list-drawer'));
    if (!list) { drawer = null; return; }
    buildStrip();
    listObs = new MutationObserver(() => {
      if (statusQueued) return; statusQueued = true;
      setTimeout(() => { statusQueued = false; buildStrip(); }, 250);
    });
    listObs.observe(list, { childList: true, subtree: true });
    // "My status" sits outside the list, but its avatar can change too.
    const me = open.querySelector(sel('status-header'));
    if (me) listObs.observe(me, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  };
  document.addEventListener('click', () => { setTimeout(syncStatus, 150); setTimeout(syncStatus, 600); }, true);
  // The drawer slot is persistent and only gains children when a panel opens: watching it hooks the strip in the same
  // frame the Status panel mounts, so it never pops in on the next poll. The 1 s poll stays as a safety net (and
  // re-hooks the slot if WhatsApp rebuilds the shell).
  let slotObs = null, slotEl = null, slotQueued = false;
  const hookSlot = () => {
    const slot = document.querySelector(sel('drawer-left'));
    if (!slot || slot === slotEl) return;
    slotObs?.disconnect(); slotEl = slot;
    slotObs = new MutationObserver(() => { if (slotQueued) return; slotQueued = true; requestAnimationFrame(() => { slotQueued = false; syncStatus(); }); });
    slotObs.observe(slot, { childList: true, subtree: true });
  };
  hookSlot();
  setInterval(() => { if (!document.hidden) { hookSlot(); syncStatus(); } }, 1000);

  // Watch only the rail once it exists; until then, wait for the app shell.
  let railObs = null;
  const hookRail = () => {
    const rail = document.querySelector('#app .two > header');
    if (!rail) return false;
    ensureButton();
    railObs?.disconnect();
    let railQueued = false;
    railObs = new MutationObserver(() => { if (railQueued) return; railQueued = true; requestAnimationFrame(() => { railQueued = false; ensureButton(); }); });
    railObs.observe(rail, { childList: true, subtree: true });
    return true;
  };
  const boot = new MutationObserver(() => { if (hookRail()) boot.disconnect(); });
  if (!hookRail()) boot.observe(document.documentElement, { childList: true, subtree: true });
  // WhatsApp can rebuild the whole shell (logout, reconnect): re-hook then.
  setInterval(() => { if (!document.hidden && !document.querySelector('.wag-btn')) hookRail(); }, 5000);

})();

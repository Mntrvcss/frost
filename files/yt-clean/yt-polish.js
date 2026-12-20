// Frost Helper switches arrive as html[data-frost-off="..."] (see frost-flags.js); absent = on.
const frostIsOff = k => (document.documentElement.getAttribute('data-frost-off') || '').split(' ').includes(k);

// First visit with no cookies: YouTube serves its light page, then its own script sets PREF and reloads
// (?themeRefresh=1), about 800 ms of white. When no PREF cookie exists yet, set the dark-theme one first (f6=400) so
// that script finds it and does not need to reload. An existing PREF is never read, merged or changed. Gated by the
// YouTube switch, read straight from storage because html[data-frost-off] is not published yet at document_start.
(() => {
  const has = () => /(?:^|;\s*)PREF=/.test(document.cookie);
  try {
    if (has()) return;
    const C = self.FrostCfg;
    chrome.storage.local.get(C.KEY).then(r => {
      if (!C.isOn(r[C.KEY], 'youtube') || has()) return;
      document.cookie = 'PREF=f6=400; domain=.youtube.com; path=/; max-age=31536000; secure; SameSite=Lax';
      document.documentElement.setAttribute('dark', ''); // this page was already served light: dark it now instead of reloading
    }, () => {});
  } catch { /* cookies or storage unavailable */ }
})();

// One refresh drives every YouTube polish below. It runs on YouTube's own navigation events, when the
// playlist panel changes (observer scoped to that panel only), when a switch flips, and on a slow
// fallback timer that only works on watch pages. There is no document-wide observer.
(() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const KEY = 'ocw-yt-shuffle';
  const lsGet = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const isOn = () => lsGet() === '1';
  const panelOf = () => document.querySelector('ytd-playlist-panel-renderer#playlist');

  // Adds the next video's thumbnail to the collapsed playlist card.
  const syncNextThumb = () => {
    if (frostIsOff('nextPreviewShuffle')) { document.querySelector('.ocw-yt-next-thumb')?.remove(); return; }
    const panel = panelOf();
    if (!panel) return;
    const row = panel.querySelector('#header-top-row');
    if (!row) return;
    const items = [...panel.querySelectorAll('ytd-playlist-panel-video-renderer')];
    const next = items[items.findIndex(i => i.hasAttribute('selected')) + 1];
    const src = next?.querySelector('img')?.src || (() => {
      const id = next?.querySelector('a')?.href?.match(/[?&]v=([^&]+)/)?.[1];
      return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '';
    })();
    let img = row.querySelector('.ocw-yt-next-thumb');
    if (!src) { img?.remove(); return; }
    if (!img) {
      img = document.createElement('img');
      img.className = 'ocw-yt-next-thumb';
      img.alt = '';
      row.prepend(img);
    }
    if (img.src !== src) img.src = src;
  };

  // Shuffle for playlists that lack YouTube's own (Mixes): when the current
  // video is about to end, jump to a random other item instead of the next one.
  const makeButton = () => {
    const b = document.createElement('button');
    b.className = 'ocw-yt-shuffle';
    b.type = 'button';
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', 'M4 7h3.5l9 10H20M4 17h3.5l2.6-2.9M13.9 9.9 16.5 7H20M18 5l2 2-2 2M18 15l2 2-2 2');
    svg.appendChild(path);
    const label = document.createElement('span');
    label.textContent = 'Shuffle';
    b.append(svg, label);
    b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      try { localStorage.setItem(KEY, isOn() ? '0' : '1'); } catch { /* storage blocked */ }
      syncShuffle();
    });
    return b;
  };
  const syncShuffle = () => {
    const panel = panelOf();
    const actions = panel?.querySelector('#playlist-actions');
    if (frostIsOff('nextPreviewShuffle')) { actions?.querySelector('.ocw-yt-shuffle')?.remove(); return; }
    if (!actions) return;
    // Real playlists already show YouTube's loop/shuffle buttons.
    const native = panel.querySelector('#start-actions button');
    let btn = actions.querySelector('.ocw-yt-shuffle');
    if (native) { btn?.remove(); return; }
    if (!btn) { btn = makeButton(); actions.prepend(btn); }
    btn.setAttribute('aria-pressed', String(isOn()));
  };
  let jumped = false;
  const onTime = e => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !v.classList.contains('html5-main-video')) return;
    if (frostIsOff('nextPreviewShuffle') || !isOn() || jumped || !v.duration || v.duration - v.currentTime > 0.8) return;
    const panel = panelOf();
    if (!panel || panel.querySelector('#start-actions button')) return;
    const items = [...panel.querySelectorAll('ytd-playlist-panel-video-renderer:not([selected]) a#wc-endpoint')];
    if (!items.length) return;
    jumped = true;
    v.pause();
    items[Math.floor(Math.random() * items.length)].click();
  };
  document.addEventListener('timeupdate', onTime, true);
  document.addEventListener('loadstart', e => { if (e.target instanceof HTMLVideoElement) jumped = false; }, true);

  // Keeps the expanded playlist panel exactly as tall as the video player.
  let ro = null, watched = null;
  const applyHeight = () => {
    const player = document.querySelector('ytd-watch-flexy #player');
    const panel = panelOf();
    if (!player || !panel) return;
    const h = Math.round(player.getBoundingClientRect().height);
    if (h > 120) panel.style.setProperty('--ocw-player-h', h + 'px');
    else panel.style.removeProperty('--ocw-player-h');
  };
  const hookPlayer = () => {
    const player = document.querySelector('ytd-watch-flexy #player');
    if (player && player !== watched) {
      ro?.disconnect();
      ro = new ResizeObserver(applyHeight);
      ro.observe(player);
      watched = player;
    }
    applyHeight();
  };
  window.addEventListener('resize', applyHeight);

  // Default clean: YouTube opens a persistent guide on wide pages. Fold it away once per page load
  // (unless the user already used the hamburger); afterwards the hamburger opens the overlay drawer.
  let guideDone = false, guideTries = 0;
  document.addEventListener('click', e => { if (e.isTrusted && e.target.closest && e.target.closest('#guide-button')) guideDone = true; }, true);
  const foldGuide = () => {
    if (guideDone || frostIsOff('youtube')) return;
    const app = document.querySelector('ytd-app');
    if (!app || ++guideTries > 8) { guideDone = true; return; }
    if (app.hasAttribute('guide-persistent-and-visible')) {
      const btn = document.querySelector('ytd-masthead #guide-button button') || document.querySelector('ytd-masthead #guide-button');
      if (btn) { btn.click(); guideDone = true; }
    }
  };

  // ---- scheduling ----
  let panelObs = null, panelEl = null, timer = 0;
  const attachPanel = () => {
    const panel = panelOf();
    if (panel === panelEl) return;
    panelObs?.disconnect(); panelObs = null; panelEl = panel;
    if (!panel) return;
    panelObs = new MutationObserver(schedule);
    panelObs.observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ['selected', 'collapsed'] });
  };
  const refresh = () => {
    timer = 0;
    foldGuide();
    attachPanel();
    syncNextThumb();
    syncShuffle();
    hookPlayer();
  };
  function schedule() { clearTimeout(timer); timer = setTimeout(refresh, 250); }
  const burst = () => { for (const ms of [0, 400, 1200, 2800]) setTimeout(schedule, ms); };
  document.addEventListener('yt-navigate-finish', burst, true);
  document.addEventListener('yt-page-data-updated', burst, true);
  // A switch flipped in the options page: only the attribute on <html> is watched (no subtree).
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-frost-off'] });
  // Fallback if an event is missed: cheap, watch pages only, never while hidden.
  setInterval(() => { if (location.pathname === '/watch' && !document.hidden) schedule(); }, 4000);
  burst();
})();

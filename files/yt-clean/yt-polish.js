// Frost Helper switches arrive as html[data-frost-off="..."] (see frost-flags.js); absent = on.
const frostIsOff = k => (document.documentElement.getAttribute('data-frost-off') || '').split(' ').includes(k);
const frostAttr = { attributes: true, attributeFilter: ['data-frost-off'] };

// Adds the next video's thumbnail to the collapsed playlist card.
(() => {
  const sync = () => {
    if (frostIsOff('nextPreviewShuffle')) { document.querySelector('.ocw-yt-next-thumb')?.remove(); return; }
    const panel = document.querySelector('ytd-playlist-panel-renderer#playlist');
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
  let timer = 0;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(sync, 300); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['selected', 'collapsed', 'data-frost-off'] });
})();

// Shuffle for playlists that lack YouTube's own (Mixes): when the current
// video is about to end, jump to a random other item instead of the next one.
(() => {
  const KEY = 'ocw-yt-shuffle';
  const isOn = () => localStorage.getItem(KEY) === '1';
  const SVG = 'http://www.w3.org/2000/svg';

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
      localStorage.setItem(KEY, isOn() ? '0' : '1');
      sync();
    });
    return b;
  };

  const sync = () => {
    const panel = document.querySelector('ytd-playlist-panel-renderer#playlist');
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
    const panel = document.querySelector('ytd-playlist-panel-renderer#playlist');
    if (!panel || panel.querySelector('#start-actions button')) return;
    const items = [...panel.querySelectorAll('ytd-playlist-panel-video-renderer:not([selected]) a#wc-endpoint')];
    if (!items.length) return;
    jumped = true;
    v.pause();
    items[Math.floor(Math.random() * items.length)].click();
  };
  document.addEventListener('timeupdate', onTime, true);
  document.addEventListener('loadstart', e => { if (e.target instanceof HTMLVideoElement) jumped = false; }, true);

  let timer = 0;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(sync, 300); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-frost-off'] });
})();

// Keeps the expanded playlist panel exactly as tall as the video player.
(() => {
  let ro = null, watched = null;
  const apply = () => {
    const player = document.querySelector('ytd-watch-flexy #player');
    const panel = document.querySelector('ytd-playlist-panel-renderer#playlist');
    if (!player || !panel) return;
    const h = Math.round(player.getBoundingClientRect().height);
    if (h > 120) panel.style.setProperty('--ocw-player-h', h + 'px');
    else panel.style.removeProperty('--ocw-player-h');
  };
  const hook = () => {
    const player = document.querySelector('ytd-watch-flexy #player');
    if (player && player !== watched) {
      ro?.disconnect();
      ro = new ResizeObserver(apply);
      ro.observe(player);
      watched = player;
    }
    apply();
  };
  let timer = 0;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(hook, 300); })
    .observe(document.documentElement, { subtree: true, childList: true });
  window.addEventListener('resize', apply);
})();

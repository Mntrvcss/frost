// Gmail dark: keeps gmail-dark.css honest. CSS does the styling; this script only
//   1. mirrors the switch (chrome.storage.local["frostHelper"].gmailDark, also gmail and everything, missing = on) onto html[data-fh-gm="off"],
//   2. records whether Gmail's own theme is dark or light (html[data-fh-gm-base]) so icons can be flipped on light themes.
//   3. marks opened message bodies that are already dark (.a3s[data-fh-gm-dark]) so the CSS does not invert them back to light.
// No MutationObserver: bodies are checked after navigation and clicks only, with a short debounce.
(() => {
  if (self.__fhGmailDark) return;
  self.__fhGmailDark = true;
  const KEY = 'frostHelper';
  const el = document.documentElement;
  const off = s => !!s && (s.everything === false || s.gmail === false || s.gmailDark === false);
  const apply = s => { if (off(s)) el.setAttribute('data-fh-gm', 'off'); else if (el.getAttribute('data-fh-gm') === 'off') el.removeAttribute('data-fh-gm'); };
  try {
    chrome.storage.local.get(KEY).then(r => apply(r[KEY]), () => {});
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[KEY]) apply(ch[KEY].newValue); });
  } catch { /* extension reloaded: stay on */ }

  // Measure Gmail's own page background with our CSS switched off for one synchronous style read.
  const lum = c => { const m = c.match(/[\d.]+/g); if (!m || (m[3] !== undefined && +m[3] === 0)) return null; return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
  let tries = 0;
  const detect = () => {
    if (!document.body || el.getAttribute('data-fh-gm') === 'off') return;
    const prev = el.getAttribute('data-fh-gm');
    el.setAttribute('data-fh-gm', 'probe');
    const l = lum(getComputedStyle(document.body).backgroundColor);
    if (prev === null) el.removeAttribute('data-fh-gm'); else el.setAttribute('data-fh-gm', prev);
    if (l === null) return;
    el.setAttribute('data-fh-gm-base', l < 0.5 ? 'dark' : 'light');
  };
  const later = ms => setTimeout(() => { if (tries++ < 3) detect(); }, ms);
  if (document.readyState === 'complete') { later(300); later(2500); } else addEventListener('load', () => { later(300); later(2500); later(6000); }, { once: true });

  // Already-dark emails: sample what is actually painted. For a grid of points over the visible part of the
  // body, take the topmost opaque background that belongs to the email (none = Gmail's white). Dark if the median is dark.
  // Returns null while the body is not visible enough to judge (it is retried on the next trigger).
  const bodyDark = b => {
    const r = b.getBoundingClientRect();
    const top = Math.max(r.top, 0), bot = Math.min(r.bottom, innerHeight);
    if (r.width < 100 || bot - top < 60) return null;
    const ls = [];
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.15, 0.4, 0.65, 0.9]) {
      let l = 1;
      for (const e of document.elementsFromPoint(r.left + r.width * fx, top + (bot - top) * fy)) {
        if (e === b || !b.contains(e)) break;
        if (/dark/.test(e.style.colorScheme || '')) { l = 0; break; }
        const bg = getComputedStyle(e).backgroundColor, m = bg.match(/[\d.]+/g);
        if (!m || (m[3] !== undefined && +m[3] < 0.5)) continue;
        l = lum(bg); break;
      }
      ls.push(l);
    }
    ls.sort((x, y) => x - y);
    return ls[ls.length >> 1] < 0.3;
  };
  // Dark blocks inside a light email (header bands, buttons) stay as designed: flag them so the CSS restores them like media.
  // Blocks covering most of the body are page backdrops, not design elements: leave those to the inversion.
  const markDarkBlocks = b => {
    const br = b.getBoundingClientRect(), area = br.width * br.height;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_ELEMENT);
    let n = 0;
    while (w.nextNode() && n++ < 600) {
      const e = w.currentNode;
      if (e.parentElement.closest('[data-fh-gm-rev]')) continue;
      const bg = getComputedStyle(e).backgroundColor, m = bg.match(/[\d.]+/g);
      if (!m || (m[3] !== undefined && +m[3] < 0.5) || lum(bg) >= 0.3) continue;
      const r = e.getBoundingClientRect();
      if (r.width * r.height < area * 0.6) e.setAttribute('data-fh-gm-rev', '');
    }
  };
  const scan = () => {
    for (const b of document.querySelectorAll('.a3s:not([data-fh-gm-seen])')) { // .a3s = Gmail's message body container
      if (!b.firstElementChild && !b.textContent.trim()) continue; // not rendered yet, retry on the next trigger
      const d = bodyDark(b);
      if (d === null) continue;
      b.setAttribute('data-fh-gm-seen', '');
      if (d) b.setAttribute('data-fh-gm-dark', ''); else markDarkBlocks(b);
    }
  };
  let pend = 0;
  const kick = () => { clearTimeout(pend); pend = setTimeout(() => { scan(); setTimeout(scan, 1200); }, 250); };
  addEventListener('hashchange', kick);
  addEventListener('click', kick, { capture: true, passive: true });
  kick();
})();

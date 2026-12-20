// Dark first paint: pages that paint a white canvas first and only switch to dark from JavaScript flash white.
// Declaring `color-scheme: dark` on :root at document_start makes the default canvas dark from the first frame.
// Safety net: once the page has loaded, the declaration is dropped again when it would hurt (light-only page,
// page that owns its color-scheme, or text that is no longer readable on what is actually painted).
// Top frame only (the default for content scripts). Skins Frost already ships for a site paint their own background.
(() => {
  if (self.__frostEarlyDark) return;
  self.__frostEarlyDark = true;
  if (document.contentType !== 'text/html') return;
  if (/(^|\.)(youtube\.com|youtube-nocookie\.com|whatsapp\.com|x\.com|twitch\.tv|mail\.google\.com)$/.test(location.hostname)) return;

  const C = self.FrostCfg;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(':root{color-scheme:dark}');
  let on = false, done = false;
  const put = () => { if (!on) { on = true; document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; } };
  const drop = () => { if (on) { on = false; document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); } };

  const lum = c => { const m = c.match(/[\d.]+/g); return m ? (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 : 1; };
  const opaque = c => { const m = c.match(/[\d.]+/g); return !!m && (m[3] === undefined || +m[3] > 0.5); };
  const lightOnly = () => {
    const m = document.querySelector('meta[name="color-scheme" i]');
    return !!m && /\blight\b/i.test(m.content) && !/\bdark\b/i.test(m.content);
  };
  // Is dark first paint wrong for this page? Three signals, checked against what is really painted:
  //  - dark body text with no opaque html/body background: a light page that relies on the default white canvas;
  //  - a grid of sample points where the canvas shows through (nothing paints a background) on a page with content;
  //  - sample points whose text colour has too little contrast with the background behind it.
  const unreadable = () => {
    const html = document.documentElement, body = document.body, cs = getComputedStyle(body);
    if (lum(cs.color) < 0.4 && !opaque(getComputedStyle(html).backgroundColor) && !opaque(cs.backgroundColor)) return true;
    let bad = 0, bare = 0, n = 0;
    for (const fx of [0.02, 0.15, 0.5, 0.85, 0.98]) for (const fy of [0.15, 0.4, 0.65, 0.9]) {
      const e = document.elementsFromPoint(innerWidth * fx, innerHeight * fy)[0];
      if (!e || /^(IMG|VIDEO|CANVAS|SVG|IFRAME|PICTURE)$/i.test(e.tagName)) continue;
      let bg = 0.07, seen = false; // canvas under color-scheme: dark is about #121212
      for (let p = e; p; p = p.parentElement) { const b = getComputedStyle(p).backgroundColor; if (opaque(b)) { bg = lum(b); seen = true; break; } }
      n++;
      if (!seen) bare++;
      if (Math.abs(lum(getComputedStyle(e).color) - bg) < 0.25) bad++;
    }
    return n >= 3 && (bad / n >= 0.3 || (bare >= 2 && body.getElementsByTagName('*').length > 20));
  };
  const check = () => {
    if (done || !document.body) return;
    drop(); // style reads below run without our declaration, in the same task, so nothing paints in between
    const own = getComputedStyle(document.documentElement).colorScheme !== 'normal';
    if (own || lightOnly()) { done = true; return; }
    put();
    if (unreadable()) { drop(); done = true; }
  };

  // Applied right away (the storage read is async and can lose the race with the first paint); removed again if the switch is off.
  put();
  try {
    chrome.storage.local.get(C.KEY).then(r => {
      if (!C.isOn(r[C.KEY], 'earlyDark')) { done = true; drop(); return; }
      document.addEventListener('DOMContentLoaded', check, { once: true });
      addEventListener('load', () => { check(); setTimeout(check, 1500); }, { once: true });
      if (document.readyState !== 'loading') check();
    }, () => {});
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch[C.KEY] && !C.isOn(ch[C.KEY].newValue, 'earlyDark')) { done = true; drop(); }
    });
  } catch { /* extension reloaded */ }
})();

// X "Quiet dock" (Figma 111:351 D): tags the layout regions so x-glass.css can
// style them without depending on X's generated utility classes.
(() => {
  const KEEP = /^(What.s happening|Trending now|Trends for you)/i;
  function tag() {
    const nav = document.querySelector('nav[aria-label="Primary"]');
    const dock = nav && nav.closest('.sticky');
    if (dock) {
      dock.classList.add('ocw-x-dock');
      dock.parentElement.classList.add('ocw-x-left');
    }
    for (const s of document.querySelectorAll('aside section')) {
      if (s.dataset.ocwX || s.parentElement.closest('section')) continue; // top-level cards only
      const head = (s.querySelector('h1,h2,h3,[role="heading"]') || s).textContent.trim();
      if (!head) continue;
      s.dataset.ocwX = KEEP.test(head) ? 'keep' : 'hide';
    }
  }
  // X mutates constantly: run at most every ~250ms, when the browser is idle, and only watch the app root.
  let queued = false;
  const run = () => { queued = false; tag(); };
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { (window.requestIdleCallback || (f => f()))(run, { timeout: 500 }); }, 250);
  });
  mo.observe(document.getElementById('react-root') || document.documentElement, { childList: true, subtree: true });
  tag();
})();

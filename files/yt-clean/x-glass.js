// X skin helper: classifies right-column cards so x-glass.css can keep the trends card and hide the rest.
// The dock itself is matched in pure CSS (:has), so it needs no JS and cannot flash.
(() => {
  const KEEP = /^(What.s happening|Trending now|Trends for you|Qu[eé] est[aá] pasando|Tendencias)/i;
  function tag() {
    for (const s of document.querySelectorAll('aside section:not([data-ocw-x])')) {
      if (s.parentElement.closest('section')) continue; // top-level cards only
      const head = (s.querySelector('h1,h2,h3,[role="heading"]') || s).textContent.trim();
      if (!head) continue;
      s.dataset.ocwX = KEEP.test(head) ? 'keep' : 'hide';
    }
  }
  // Classify on the next frame after X mutates the DOM (before it paints), watching only the app subtree.
  // Untagged cards are hidden by CSS until then, so there is no polling delay to flash through.
  let queued = false;
  const run = () => { queued = false; tag(); };
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  });
  // Runs at document_start: wait for documentElement if it is missing. tag() only queries, so an empty DOM is harmless.
  const start = () => { mo.observe(document.documentElement, { childList: true, subtree: true }); tag(); };
  if (document.documentElement) start();
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();

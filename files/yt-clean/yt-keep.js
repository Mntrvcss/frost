// YouTube and YouTube Music stop by themselves when nobody touches the page for a long time ("Are you still there?"),
// which also happens during a game or while working in another window. Both compare window._lact, the time of the last
// activity, with a limit. While something is playing, keep it recent.
(() => {
  let last = 0;
  const isOff = () => (document.documentElement.getAttribute('data-frost-off') || '').split(' ').includes('keepPlaying');
  // timeupdate only fires while media plays, also in a hidden page, so there is no timer of our own.
  document.addEventListener('timeupdate', e => {
    const now = Date.now();
    if (now - last < 15000 || !(e.target instanceof HTMLMediaElement) || e.target.paused) return;
    last = now;
    if (!isOff() && typeof window._lact === 'number') window._lact = now;
  }, true);
})();

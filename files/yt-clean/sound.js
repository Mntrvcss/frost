// Per-site volume (0-300%) and pause/resume for auto-mute.
// Below 100% scales element.volume; above 100% needs a Web Audio gain node (boost).
(() => {
  if (window.__ocwSound) return;
  window.__ocwSound = true;

  let level = 1;
  let ctx = null;
  const routed = new WeakMap(); // media element -> GainNode
  const media = new Set();
  let paused = [];

  // Web Audio taints cross-origin media without CORS (it would play silence), so only
  // route sources we know are safe: blobs (MSE players), streams, same-origin, CORS-enabled.
  const canRoute = el => {
    if (el.srcObject) return true;
    const src = el.currentSrc || el.src || '';
    if (!src || src.startsWith('blob:') || src.startsWith('data:')) return true;
    if (el.crossOrigin) return true;
    try { return new URL(src, location.href).origin === location.origin; } catch { return false; }
  };

  function route(el) {
    if (routed.has(el)) return routed.get(el);
    if (!canRoute(el)) return null;
    try {
      ctx = ctx || new AudioContext();
      if (ctx.state !== 'running') { ctx.resume(); if (ctx.state !== 'running') return null; }
      const src = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      src.connect(gain).connect(ctx.destination);
      routed.set(el, gain);
      return gain;
    } catch { return null; }
  }

  function apply(el) {
    media.add(el);
    // Web Audio only for boost (>100%): it changes how the page's sound reaches the OS, which
    // breaks app audio capture (Discord/OBS window share) for that tab until it reloads.
    const gain = routed.get(el) || (level > 1 ? route(el) : null);
    if (gain) { gain.gain.value = level; document.documentElement.dataset.ocwSnd = String(level); if (el.dataset.ocwVol) { el.volume = Number(el.dataset.ocwVol); delete el.dataset.ocwVol; } return; }
    if (level === 1 && !el.dataset.ocwVol) return;
    // Fallback for media Web Audio cannot touch: scale the element volume (no boost possible).
    if (!el.dataset.ocwVol) el.dataset.ocwVol = String(el.volume);
    el.volume = Math.min(1, Number(el.dataset.ocwVol) * Math.min(1, level));
  }
  const applyAll = () => {
    document.querySelectorAll('video, audio').forEach(apply);
    media.forEach(el => { if (!el.isConnected && el.paused) media.delete(el); else apply(el); });
  };

  // `play` does not bubble but does pass through the capture phase.
  document.addEventListener('play', e => { if (e.target instanceof HTMLMediaElement) apply(e.target); }, true);

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'snd-level') { level = msg.level; applyAll(); }
    if (msg.type === 'snd-pause') {
      const playing = [...document.querySelectorAll('video, audio'), ...media].filter(el => !el.paused && !el.muted);
      paused = [...new Set(playing)];
      paused.forEach(el => el.pause());
      // Only frames that paused something answer, so the iframe that holds the player wins.
      if (paused.length) reply({ paused: paused.length });
    }
    if (msg.type === 'snd-resume') { paused.forEach(el => el.play().catch(() => {})); paused = []; }
  });

  chrome.runtime.sendMessage({ type: 'snd-hello' }).then(r => {
    if (r && typeof r.level === 'number' && r.level !== 1) { level = r.level; applyAll(); }
  }).catch(() => {});
})();

// Frost Helper settings model, shared by the background worker, the content scripts and the options page.
// Stored as one flat object under chrome.storage.local "frostHelper"; a missing key means ON.
(() => {
  const PARENT = {
    hideChips: 'youtube', hideMastheadExtras: 'youtube', hideShareAsk: 'youtube', playlistRows: 'youtube', nextPreviewShuffle: 'youtube', keepPlaying: 'youtube',
    waGlass: 'whatsapp',
    gmailDark: 'gmail',
    xDock: 'x', xTabsTrends: 'x', xGlass: 'x',
    twitchGlass: 'twitch',
    soundBoost: 'soundEnabled',
    wfsHint: 'wfsEnabled',
    aiPill: 'aiEnabled',
    linkConnect: 'linkPreload',
  };
  const MASTERS = ['youtube', 'whatsapp', 'gmail', 'x', 'twitch', 'soundEnabled', 'wfsEnabled', 'aiEnabled', 'linkPreload', 'earlyDark'];
  const KEYS = [...MASTERS, ...Object.keys(PARENT)];
  const val = (s, k) => !s || s[k] !== false;
  // Features that are effectively off: "Everything" off, own switch off, or the site master off.
  const offList = s => {
    const all = val(s, 'everything');
    return KEYS.filter(k => !all || !val(s, k) || (PARENT[k] && !val(s, PARENT[k])));
  };
  self.FrostCfg = { KEY: 'frostHelper', PARENT, MASTERS, KEYS, val, offList, isOn: (s, k) => !offList(s).includes(k) };
})();

// Relays WhatsApp message bubbles between the WhatsApp tab (content script)
// and Vivaldi's UI (custom.js), which draws the floating chat head.
const VIVALDI_UI = 'mpognobbkildjkofajifpdfhcoklimli';
importScripts('frost-config.js');
const frostGet = () => chrome.storage.local.get(FrostCfg.KEY).then(r => r[FrostCfg.KEY] || {}, () => ({}));
// Volume as the tabs should apply it: no sound feature -> 100%, no boost -> capped at 100%.
const sndEff = (level, f) => (!FrostCfg.isOn(f, 'soundEnabled') ? 1 : FrostCfg.isOn(f, 'soundBoost') ? level : Math.min(1, level));

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === 'wa-bubble' && sender.tab) {
    chrome.runtime.sendMessage(VIVALDI_UI, { ...msg, tabId: sender.tab.id, windowId: sender.tab.windowId })
      .catch(() => { /* Vivaldi UI not listening (customization not installed) */ });
  }
});

chrome.runtime.onMessageExternal.addListener((msg, sender) => {
  if (sender.id !== VIVALDI_UI || !msg || msg.type !== 'wa-open' || !msg.tabId) return;
  chrome.tabs.sendMessage(msg.tabId, msg).catch(() => {});
});

// ---- Sound: per-site volume (0-300%) and auto-mute of background tabs ----
const hostOf = url => { try { return new URL(url).hostname; } catch { return ''; } };
const sndStore = () => chrome.storage.local.get({ sndLevels: {}, sndAuto: false });
let sndSuppressUntil = 0;
const sndHeld = new Map(); // tabId -> 'paused' | 'muted' (held by auto-mute, for Undo)

// sound.js is not a static content script: it is injected on demand, when a tab becomes audible
// and whenever the mixer touches a tab. It guards against double injection (window.__ocwSound).
const sndInject = async tabId => {
  if (!FrostCfg.isOn(await frostGet(), 'soundEnabled')) return false; // Frost Helper: per-tab volume is off
  return chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['sound.js'] }).then(() => true).catch(() => false);
};
// Send to a tab; if nothing is listening yet, inject sound.js and retry once.
async function sndTell(tabId, msg) {
  try { return await chrome.tabs.sendMessage(tabId, msg); } catch { /* not injected yet */ }
  if (!(await sndInject(tabId))) return null;
  return chrome.tabs.sendMessage(tabId, msg).catch(() => null);
}
async function sndBroadcast(host, level) {
  level = sndEff(level, await frostGet());
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) if (hostOf(t.url) === host) { await sndInject(t.id); chrome.tabs.sendMessage(t.id, { type: 'snd-level', level }).catch(() => {}); }
}
// Tabs that are already making sound when the extension (re)starts.
chrome.tabs.query({ audible: true }).then(ts => ts.forEach(t => sndInject(t.id))).catch(() => {});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== 'snd-hello' || !sender.tab) return;
  Promise.all([sndStore(), frostGet()]).then(([s, f]) => reply({ level: sndEff(s.sndLevels[hostOf(sender.tab.url)] ?? 1, f) }));
  return true;
});

chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  if (sender.id !== VIVALDI_UI || !msg || typeof msg.type !== 'string' || !msg.type.startsWith('snd-')) return;
  if (msg.type === 'snd-get') {
    Promise.all([sndStore(), frostGet()]).then(([s, f]) => reply({ ...s, soundEnabled: FrostCfg.isOn(f, 'soundEnabled'), soundBoost: FrostCfg.isOn(f, 'soundBoost') }));
    return true;
  }
  if (msg.type === 'snd-set' && typeof msg.host === 'string') {
    frostGet().then(f => {
    const level = Math.max(0, Math.min(FrostCfg.isOn(f, 'soundBoost') ? 3 : 1, Number(msg.level) || 0));
    return sndStore().then(s => {
      if (level === 1) delete s.sndLevels[msg.host]; else s.sndLevels[msg.host] = level;
      chrome.storage.local.set({ sndLevels: s.sndLevels });
      sndBroadcast(msg.host, level);
    });
    });
  }
  if (msg.type === 'snd-auto') chrome.storage.local.set({ sndAuto: !!msg.on });
  if (msg.type === 'snd-undo') {
    sndSuppressUntil = Date.now() + 4000;
    for (const [id, how] of sndHeld) {
      if (how === 'muted') chrome.tabs.update(id, { muted: false }).catch(() => {});
      else sndTell(id, { type: 'snd-resume' });
    }
    sndHeld.clear();
  }
});

// When a tab starts making sound, pause (or mute, for media we cannot pause) the others.
chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.audible === true) sndInject(tabId); // on demand: only tabs that actually make sound get the script
  if (change.audible !== true || Date.now() < sndSuppressUntil) return;
  if (sndHeld.has(tabId)) sndHeld.delete(tabId);
  const { sndAuto } = await sndStore();
  if (!sndAuto) return;
  const others = (await chrome.tabs.query({ audible: true })).filter(t => t.id !== tabId && !t.mutedInfo?.muted);
  if (!others.length) return;
  sndHeld.clear();
  const held = [];
  for (const t of others) {
    const r = await sndTell(t.id, { type: 'snd-pause' });
    if (r && r.paused) sndHeld.set(t.id, 'paused');
    else { await chrome.tabs.update(t.id, { muted: true }).catch(() => {}); sndHeld.set(t.id, 'muted'); }
    held.push({ title: t.title, url: t.url, favIconUrl: t.favIconUrl });
  }
  chrome.runtime.sendMessage(VIVALDI_UI, { type: 'snd-toast', held, by: { title: tab.title, url: tab.url }, windowId: tab.windowId }).catch(() => {});
});

// ---- Windowed fullscreen: window state for the content scripts, bar hiding in the Vivaldi UI ----
const wfsIsMax = w => !!w && (w.state === 'maximized' || w.state === 'fullscreen');
const wfsFrames = new Map(); // tabId -> Set(frameId) that are windowed-fullscreen right now
const wfsTell = (tabId, windowId, on) => chrome.runtime.sendMessage(VIVALDI_UI, { type: 'wfs', tabId, windowId, on }).catch(() => {});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !sender.tab) return;
  if (msg.type === 'wfs-max?') {
    chrome.windows.get(sender.tab.windowId).then(w => reply({ max: wfsIsMax(w) }), () => reply(null));
    return true;
  }
  if (msg.type === 'wfs') {
    const id = sender.tab.id;
    const set = wfsFrames.get(id) || new Set();
    if (msg.on) set.add(sender.frameId); else set.delete(sender.frameId);
    if (set.size) wfsFrames.set(id, set); else wfsFrames.delete(id);
    wfsTell(id, sender.tab.windowId, set.size > 0);
  }
});

const wfsPush = id => chrome.windows.get(id).then(w => chrome.tabs.query({ windowId: id }).then(ts => {
  const max = wfsIsMax(w);
  for (const t of ts) chrome.tabs.sendMessage(t.id, { type: 'wfs-max', max }).catch(() => {});
})).catch(() => {});
// the state can settle just after the bounds event, so look again shortly after
chrome.windows.onBoundsChanged.addListener(w => { wfsPush(w.id); setTimeout(() => wfsPush(w.id), 400); });

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === 'loading' && change.url && wfsFrames.delete(tabId)) wfsTell(tabId, tab.windowId, false);
});
chrome.tabs.onRemoved.addListener((tabId, info) => {
  if (wfsFrames.delete(tabId)) wfsTell(tabId, info.windowId, false);
});

// Frost Helper options changed: re-apply the remembered volumes (boost cap, sound feature on/off).
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch[FrostCfg.KEY]) return;
  sndStore().then(s => { for (const [host, level] of Object.entries(s.sndLevels)) sndBroadcast(host, level); });
});

const VIVALDI_UI = 'mpognobbkildjkofajifpdfhcoklimli';
importScripts('frost-config.js');
const frostGet = () => chrome.storage.local.get(FrostCfg.KEY).then(r => r[FrostCfg.KEY] || {}, () => ({}));
// Volume as the tabs should apply it: no sound feature -> 100%, no boost -> capped at 100%.
const sndEff = (level, f) => (!FrostCfg.isOn(f, 'soundEnabled') ? 1 : FrostCfg.isOn(f, 'soundBoost') ? level : Math.min(1, level));

// One-time cleanup of the retired WhatsApp message-bubble flags.
chrome.runtime.onInstalled.addListener(async () => {
  const s = await frostGet();
  if ('waBubbles' in s || 'waMig' in s) { delete s.waBubbles; delete s.waMig; chrome.storage.local.set({ [FrostCfg.KEY]: s }).catch(() => {}); }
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
  if (msg.type === 'snd-undo') sndRelease();
});
function sndRelease() {
  sndSuppressUntil = Date.now() + 4000;
  for (const [id, how] of sndHeld) {
    if (how === 'muted') chrome.tabs.update(id, { muted: false }).catch(() => {});
    else sndTell(id, { type: 'snd-resume' });
  }
  sndHeld.clear();
}

// A message ping must not stop the music. Chat and mail pages only count once they keep sounding (a call, a video);
// anywhere else, a sound that ends within a few seconds gives the others back their turn.
const SND_CHAT = /(^|\.)(whatsapp\.com|mail\.google\.com|calendar\.google\.com|discord\.com|slack\.com|telegram\.org|messenger\.com|outlook\.(live|office)\.com|teams\.(microsoft|live)\.com)$/;
let sndBy = null; // { id, at }: the tab the others were paused for
// When a tab starts making sound, pause (or mute, for media we cannot pause) the others.
// Only wake for audible changes (Chromium 117+ event filters).
chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.audible === true) sndInject(tabId); // on demand: only tabs that actually make sound get the script
  if (change.audible === false && sndBy?.id === tabId) {
    if (Date.now() - sndBy.at < 10000 && sndHeld.size) sndRelease();
    sndBy = null;
  }
  if (change.audible !== true || Date.now() < sndSuppressUntil) return;
  if (sndHeld.has(tabId)) sndHeld.delete(tabId);
  const { sndAuto } = await sndStore();
  if (!sndAuto) return;
  if (SND_CHAT.test(hostOf(tab.url))) {
    await new Promise(done => setTimeout(done, 5000));
    if (!(await chrome.tabs.get(tabId).catch(() => null))?.audible || Date.now() < sndSuppressUntil) return;
  }
  const others = (await chrome.tabs.query({ audible: true })).filter(t => t.id !== tabId && !t.mutedInfo?.muted);
  if (!others.length) return;
  sndHeld.clear();
  sndBy = { id: tabId, at: Date.now() };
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
// Tabs tiled in split view (sent by the Vivaldi UI): their fullscreen stays windowed, inside the tile.
const wfsTiled = new Map(); // windowId -> Set(tabId)
// The worker is shut down when idle and the UI only reports changes, so the list is kept for the browser session.
const wfsTiledReady = chrome.storage.session.get('wfsTiled')
  .then(r => { for (const [w, ids] of r.wfsTiled || []) if (!wfsTiled.has(w)) wfsTiled.set(w, new Set(ids)); }, () => {});
const wfsTiledSave = () => chrome.storage.session.set({ wfsTiled: [...wfsTiled].map(([w, ids]) => [w, [...ids]]) }).catch(() => {});
const wfsTiledTab = id => { for (const s of wfsTiled.values()) if (s.has(id)) return true; return false; };
const wfsTell = (tabId, windowId, on) => chrome.runtime.sendMessage(VIVALDI_UI, { type: 'wfs', tabId, windowId, on }).catch(() => {});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !sender.tab) return;
  if (msg.type === 'wfs-max?') {
    wfsTiledReady.then(() => chrome.windows.get(sender.tab.windowId)).then(w => reply({ max: wfsIsMax(w) && !wfsTiledTab(sender.tab.id), tiled: wfsTiledTab(sender.tab.id) }), () => reply(null));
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

// Window bounds can fire for every pixel of a drag. Send only effective
// fullscreen transitions, with one trailing state check per window.
const wfsWindows = new Map();
function wfsPush(id, state, w) {
  if (!w.state || wfsWindows.get(id) !== state) return;
  const max = wfsIsMax(w);
  if (max === state.max) return;
  state.max = max;
  const seq = ++state.seq;
  clearTimeout(state.retry);
  wfsTiledReady.then(() => chrome.tabs.query({ windowId: id })).then(async ts => {
    if (wfsWindows.get(id) !== state || seq !== state.seq) return;
    const send = t => chrome.tabs.sendMessage(t.id, { type: 'wfs-max', max: max && !wfsTiledTab(t.id), tiled: wfsTiledTab(t.id) });
    const failed = new Set();
    await Promise.all(ts.map(t => send(t).catch(() => failed.add(t.id))));
    if (!failed.size || wfsWindows.get(id) !== state || seq !== state.seq) return;
    // A navigating tab may not have its receiver yet. Retry once, only in
    // the original window, and never replay a superseded maximize state.
    state.retry = setTimeout(async () => {
      try {
        const [latest, tabs] = await Promise.all([chrome.windows.get(id), chrome.tabs.query({ windowId: id })]);
        if (wfsWindows.get(id) !== state || seq !== state.seq || wfsIsMax(latest) !== max) return;
        for (const t of tabs) if (failed.has(t.id)) send(t).catch(() => {});
      } catch { /* window closed */ }
    }, 400);
  }, () => { if (seq === state.seq) state.max = undefined; });
}
chrome.windows.onBoundsChanged.addListener(w => {
  const id = w.id;
  const state = wfsWindows.get(id) || { seq: 0 };
  wfsWindows.set(id, state);
  wfsPush(id, state, w);
  clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    const timer = state.timer;
    chrome.windows.get(id).then(latest => {
      if (timer === state.timer) wfsPush(id, state, latest);
    }, () => {});
  }, 400);
});
chrome.runtime.onMessageExternal.addListener((msg, sender) => {
  if (sender.id !== VIVALDI_UI || !msg || msg.type !== 'frost-tiled' || typeof msg.windowId !== 'number' || !Array.isArray(msg.tabs)) return;
  wfsTiledReady.then(() => {
    const before = wfsTiled.get(msg.windowId) || new Set();
    const now = new Set(msg.tabs.filter(Number.isInteger));
    if (now.size) wfsTiled.set(msg.windowId, now); else wfsTiled.delete(msg.windowId);
    wfsTiledSave();
    const changed = [...new Set([...before, ...now])].filter(id => before.has(id) !== now.has(id));
    if (!changed.length) return;
    chrome.windows.get(msg.windowId).then(w => {
      const max = wfsIsMax(w);
      for (const id of changed) chrome.tabs.sendMessage(id, { type: 'wfs-max', max: max && !now.has(id), tiled: now.has(id) }).catch(() => {});
    }, () => {});
  });
});
chrome.windows.onRemoved.addListener(id => {
  if (wfsTiled.delete(id)) wfsTiledSave();
  clearTimeout(wfsWindows.get(id)?.timer);
  clearTimeout(wfsWindows.get(id)?.retry);
  wfsWindows.delete(id);
});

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

// ---- AI panel bridge (no AI service is contacted from here) ----
// Selection pill -> browser UI: the UI opens the side panel and prefills the prompt (never submitted).
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'ai-ask' || !sender.tab) return;
  chrome.runtime.sendMessage(VIVALDI_UI, { type: 'ai-ask', mode: msg.mode, text: String(msg.text || '').slice(0, 6000), lang: msg.lang || '', url: sender.tab.url || '', title: sender.tab.title || '', tabId: sender.tab.id, windowId: sender.tab.windowId })
    .catch(() => { /* Vivaldi UI not listening */ });
});
// Browser UI -> helper: current selection of a tab (palette "Explain selected text"), master switch sync.
chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  if (sender.id !== VIVALDI_UI || !msg) return;
  if (msg.type === 'ai-sel' && msg.tabId) {
    chrome.scripting.executeScript({ target: { tabId: msg.tabId }, func: () => { const a = document.activeElement; return /^(INPUT|TEXTAREA)$/.test(a && a.tagName) ? '' : String(getSelection()).trim().slice(0, 6000); } })
      .then(r => reply({ text: (r && r[0] && r[0].result) || '' }), () => reply({ text: '' }));
    return true;
  }
  if (msg.type === 'ai-get') { frostGet().then(f => reply({ enabled: FrostCfg.isOn(f, 'aiEnabled'), pill: FrostCfg.isOn(f, 'aiPill') })); return true; }
  if (msg.type === 'ai-set') {
    frostGet().then(f => chrome.storage.local.set({ [FrostCfg.KEY]: { ...f, aiEnabled: !!msg.enabled } })).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch[FrostCfg.KEY]) return;
  const f = ch[FrostCfg.KEY].newValue || {};
  chrome.runtime.sendMessage(VIVALDI_UI, { type: 'ai-cfg', enabled: FrostCfg.isOn(f, 'aiEnabled') }).catch(() => {});
});

// ---- In-browser update: Frost UI -> helper -> native host (com.frost.updater, Frost.exe in native-messaging mode) ----
const FROST_HOST = 'com.frost.updater';
const frostNative = cmd => new Promise(done => {
  try {
    chrome.runtime.sendNativeMessage(FROST_HOST, { cmd }, r => {
      const e = chrome.runtime.lastError;
      if (e) {
        const m = String(e.message || '');
        done({ ok: false, hostMissing: /not found|forbidden|access/i.test(m), error: /not found/i.test(m) ? 'The Frost update host is not installed' : m || 'The Frost update host did not answer' });
      } else done(r && typeof r === 'object' ? r : { ok: false, error: 'The Frost update host sent an empty reply' });
    });
  } catch (err) { done({ ok: false, hostMissing: true, error: String(err && err.message || err) }); }
});
chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  if (sender.id !== VIVALDI_UI || !msg) return;
  if (msg.type === 'frost-update-check') { frostNative('check').then(reply); return true; }
  if (msg.type === 'frost-update-install') { frostNative('install').then(reply); return true; }
});

importScripts('enroll.js');

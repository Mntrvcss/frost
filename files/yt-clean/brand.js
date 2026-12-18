(async () => {
  if (self !== top) return;
  const url = chrome.runtime.getURL('bridge.html');
  if (location.href !== url) return;
  const tab = await chrome.tabs.getCurrent();
  if (tab?.openerTabId == null) return;
  const key = 'brand:' + tab.windowId;
  try {
    for (const delay of [0, 300, 900]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (await chrome.runtime.sendMessage({ type: 'brandPermit' }) !== tab.windowId) return;
      const current = await chrome.tabs.getCurrent();
      const win = await chrome.windows.getCurrent();
      if (current?.id !== tab.id || current.windowId !== tab.windowId ||
          current.openerTabId !== tab.openerTabId || current.url !== url || current.pendingUrl ||
          !current.active || current.incognito !== false || win.id !== tab.windowId ||
          win.incognito !== false || win.type !== 'normal') return;
      if (!win.focused) continue;
      const { brandOptIn = true, frostHelper } = await chrome.storage.local.get(['brandOptIn', 'frostHelper']);
      if (brandOptIn !== true || frostHelper?.everything === false) return;
      const result = await requestBrand();
      if (result === null) {
        // A missing or unresponsive native host affects every window.
        await chrome.storage.session.set({ brandRetryAfter: Date.now() + 300_000 });
        return;
      }
      if (result) {
        await chrome.storage.session.set({ [key]: true });
        return;
      }
    }
  } finally {
    await chrome.runtime.sendMessage({ type: 'brandDone' });
  }

  async function requestBrand() {
    let port, timeout;
    try {
      port = chrome.runtime.connectNative('com.frost.window');
      return await new Promise(resolve => {
        port.onDisconnect.addListener(() => {
          resolve(chrome.runtime.lastError ? null : false);
        });
        port.onMessage.addListener(value => resolve(value === true));
        // Never retry while a slow reporter may still be processing.
        timeout = setTimeout(() => resolve(null), 5000);
        port.postMessage(true);
      });
    } finally {
      clearTimeout(timeout);
      port?.disconnect();
    }
  }
})();

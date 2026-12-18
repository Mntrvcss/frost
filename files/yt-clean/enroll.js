// One service-worker-owned bridge tab at a time.
// Only that focused extension page can request a native parent HWND.
const bridgeUrl = chrome.runtime.getURL('bridge.html');
let pendingBrand, brandTimer;
// The first-run intro flies into the Home search. A bridge tab over Home mid-flight made it restart and chopped
// its sound, so branding waits until the intro reports it is done. The hold expires by itself (and does not
// survive a service-worker restart), so a lost message can only delay branding, never block it.
let introUntil = 0, introTimer;
chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  if (sender.id !== VIVALDI_UI || msg?.type !== 'frost-intro') return;
  clearTimeout(introTimer);
  if (msg.playing) {
    introUntil = Date.now() + 30000;
    introTimer = setTimeout(scheduleBrand, 30000);
    if (pendingBrand) { pendingBrand.cancelled = pendingBrand.reschedule = true; pendingBrand.finish?.(); }
  } else {
    introUntil = 0;
    scheduleBrand();
  }
  reply(true);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.url !== bridgeUrl || sender.frameId !== 0 || !sender.tab) return;
  const job = pendingBrand;
  const own = () => job && sender.tab.id === job.id && sender.tab.windowId === job.windowId;
  if (msg?.type === 'brandPermit') {
    // A fast page can ask before tabs.create delivers its ID.
    const permit = () => reply(own() && !job.cancelled &&
      sender.tab.openerTabId === job.openerTabId ? job.windowId : null);
    if (job && job.id == null) {
      job.created.then(permit, () => reply(null));
      return true;
    }
    permit();
  } else if (msg?.type === 'brandDone') {
    if (own()) job.finish();
    reply(null);
  }
});

async function brandEnabled() {
  const { brandOptIn = true, frostHelper } = await chrome.storage.local.get(['brandOptIn', 'frostHelper']);
  return brandOptIn === true && frostHelper?.everything !== false;
}

async function brandFocused() {
  if (pendingBrand || introUntil > Date.now() || !await brandEnabled()) return;
  const win = await chrome.windows.getLastFocused();
  if (win.type !== 'normal' || !win.focused || win.incognito !== false) return;
  const key = 'brand:' + win.id;
  const session = await chrome.storage.session.get([key, 'brandRetryAfter']);
  if (session[key] || session.brandRetryAfter > Date.now()) return;
  const [tab] = await chrome.tabs.query({ windowId: win.id, active: true });
  if (!tab || tab.incognito !== false || tab.url === bridgeUrl || tab.pendingUrl === bridgeUrl) return;
  const current = await chrome.windows.get(win.id);
  if (!current.focused || introUntil > Date.now() || !await brandEnabled() || pendingBrand) return;
  const job = pendingBrand = { windowId: win.id, openerTabId: tab.id };
  let deadline;
  try {
    const done = new Promise(resolve => { job.finish = resolve; });
    job.created = chrome.tabs.create({
      windowId: win.id, openerTabId: tab.id, url: bridgeUrl, active: true
    });
    job.id = (await job.created).id;
    deadline = setTimeout(job.finish, 8000);
    await done;
    job.cancelled = true;
    const here = await chrome.tabs.get(job.id).catch(() => null);
    // Removing the active child restores its opener without stealing focus.
    if (here?.windowId === win.id && here.url === bridgeUrl && !here.pendingUrl)
      await chrome.tabs.remove(job.id);
  } finally {
    clearTimeout(deadline);
    pendingBrand = null;
    if (job.reschedule) scheduleBrand();
  }
}

function scheduleBrand() {
  clearTimeout(brandTimer);
  brandTimer = setTimeout(() => brandFocused().catch(() => {}), 1200);
}
chrome.runtime.onStartup.addListener(scheduleBrand);
chrome.windows.onCreated.addListener(win => {
  if (win.type === 'normal' && win.incognito === false && !pendingBrand) scheduleBrand();
});
chrome.windows.onFocusChanged.addListener(id => {
  if (!pendingBrand) scheduleBrand();
  else if (id < 0) pendingBrand.lostFocus = true;
  else if (pendingBrand.lostFocus || id !== pendingBrand.windowId) pendingBrand.reschedule = true;
});
chrome.tabs.onRemoved.addListener(id => {
  if (id === pendingBrand?.id) pendingBrand.finish();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const helper = changes.frostHelper;
  if (!changes.brandOptIn && (!helper ||
      (helper.oldValue?.everything === false) === (helper.newValue?.everything === false))) return;
  if (pendingBrand) {
    pendingBrand.cancelled = pendingBrand.reschedule = true;
    pendingBrand.finish();
  } else scheduleBrand();
});
scheduleBrand();

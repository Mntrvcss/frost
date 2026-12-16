// Runs in WhatsApp's own page world (manifest "world": "MAIN").
// WhatsApp already decides when a message deserves a notification (muted
// chats, focus, open chat). While message bubbles are on, its notifications
// are handed to the extension (wa-glass.js) instead of the system; when they
// are off, the native Notification API is left untouched.
(() => {
  const Native = window.Notification;
  if (!Native) return;
  const bubblesOn = () => { try { return localStorage.getItem('ocw-wa-bubbles') !== 'off'; } catch { return true; } };

  class BubbleNotification extends EventTarget {
    constructor(title, options = {}) {
      if (!bubblesOn()) return new Native(title, options);
      super();
      this.title = String(title || '');
      this.body = String(options.body || '');
      this.icon = String(options.icon || '');
      this.tag = String(options.tag || '');
      this.data = options.data;
      this.onclick = this.onclose = this.onshow = this.onerror = null;
      window.postMessage({ __ocwWaNotify: true, title: this.title, body: this.body, icon: this.icon, tag: this.tag }, location.origin);
      queueMicrotask(() => { const e = new Event('show'); this.dispatchEvent(e); this.onshow?.(e); });
      // Real notifications close by themselves; WhatsApp waits for that before
      // creating the next one for the same chat, so emulate it.
      this._timer = setTimeout(() => this.close(), 5000);
      window.__ocwWaNotifyCount = (window.__ocwWaNotifyCount || 0) + 1;
    }
    close() {
      if (this._closed) return;
      this._closed = true;
      clearTimeout(this._timer);
      const e = new Event('close'); this.dispatchEvent(e); this.onclose?.(e);
    }
    static get permission() { return bubblesOn() ? 'granted' : Native.permission; }
    static requestPermission(cb) {
      if (!bubblesOn()) return Native.requestPermission(cb);
      cb?.('granted');
      return Promise.resolve('granted');
    }
    static get maxActions() { return Native.maxActions || 0; }
  }
  Object.defineProperty(window, 'Notification', { value: BubbleNotification, configurable: true, writable: true });
  // Same for notifications shown through the service worker registration.
  const proto = window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype;
  const nativeShow = proto && proto.showNotification;
  if (nativeShow) {
    proto.showNotification = function (title, options = {}) {
      if (!bubblesOn()) return nativeShow.call(this, title, options);
      window.__ocwWaNotifyCount = (window.__ocwWaNotifyCount || 0) + 1;
      window.postMessage({ __ocwWaNotify: true, title: String(title || ''), body: String(options.body || ''), icon: String(options.icon || ''), tag: String(options.tag || '') }, location.origin);
      return Promise.resolve();
    };
  }
})();

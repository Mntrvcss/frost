// Link preloading: when the pointer rests on a link, or presses it, the browser fetches that page so the click opens it
// sooner. A preload is a real request made before the click, so only plain page links of the same site qualify, one at a
// time, and it is dropped as soon as anything else on the page is used (the fetched copy could be out of date).
// A link to another site loads nothing: Frost's interface only opens the connection to it (custom.js, connectTo). A
// connection opened from this page would not be reused by the click. Only on rest: after the press it would come too late.
(() => {
  if (window.top !== window || !HTMLScriptElement.supports?.('speculationrules')) return;
  const REST = 65, REST_OUT = 100, KEEP = 15e3, UI = 'mpognobbkildjkofajifpdfhcoklimli';
  // Links that do something instead of opening a page, in English and Spanish. A preload is a request: on a careless site
  // it would run the action. Skipping a harmless page only costs the head start, so the lists are generous.
  // Anywhere in the address:
  const ACTION = /log-?(?:out|off)|sign[-_]?(?:out|off)|delete|remove|unsubscribe|add-to-|checkout/i;
  // A step of the address, or the link's own text, that is just this word:
  const ALONE = new RegExp('^(?:register|auth|oauth2?|sso|callback|cart|basket|order|like|flag|report|new|print|cgi bin|wp admin|wp login|' +
    'exit|leave|save|share|send|join|start|stop|salir|entrar|acceso|registro|baja|carro|bolsa|pago|pagos|pedido|nuevo|nueva)(?: (?:php|html?|aspx?|jsp))?$');
  // Or that begins with one of these ("Cerrar sesión", /eliminar-cuenta, "Remove from cart"):
  const FIRST = new RegExp('^(?:(?:log|sign) ?(?:in|out|off|up)|delete|remove|erase|destroy|purge|clear|empty|cancel|undo|revoke|reset|restore|resend|disconnect|deactivate|' +
    'activate|disable|enable|unsubscribe|subscribe|unfollow|follow|block|unblock|mute|ban|hide|dismiss|accept|decline|reject|approve|confirm|verify|vote|upvote|downvote|' +
    'add to|buy|pay|checkout|purchase|redeem|claim|donate|renew|transfer|withdraw|book now|submit|publish|unpublish|edit|mark (?:all )?as|download|export|install|uninstall|' +
    'cerrar (?:la |mi )?(?:sesion|cuenta)|salir de|desconectar(?:se)?|desloguear(?:se)?|eliminar|borrar|quitar|remover|vaciar|limpiar|cancelar|anular|deshacer|revocar|' +
    'restablecer|restaurar|reenviar|desactivar|activar|deshabilitar|habilitar|desuscribir(?:se|me)?|suscribir(?:se|me)?|suscribite|suscribete|dar(?:se|me)? de baja|' +
    'dejar de|seguir a|bloquear|desbloquear|silenciar|ocultar|descartar|aceptar|rechazar|aprobar|confirmar|verificar|votar|agregar|anadir|sumar al?|comprar|pagar|' +
    'finalizar|canjear|reclamar|donar|renovar|transferir|retirar|reservar|enviar|publicar|editar|modificar|cambiar|guardar|marcar|denunciar|reportar|descargar|exportar|' +
    'imprimir|instalar|desinstalar|registrar(?:se|me)?|registrate|ingresar|iniciar sesion|inicia sesion|acceder)(?: |$)');
  const CART = /(?:^| )(?:carrito|cesta|cart|basket|checkout)(?: |$)/;
  // Whatever the language: where actions live (account menus, forms, dialogs), and links that run code or ask first.
  const PLACE = 'form,dialog,[role="menu"],[role="menubar"],[role="dialog"],[role="alertdialog"],[role="toolbar"],[popover],' +
    ':is([class*="user" i],[class*="account" i],[class*="profile" i]):is([class*="menu" i],[class*="dropdown" i])';
  const HOOK = '[onclick],[role="button"],[role^="menuitem"],[aria-haspopup],[data-method],[data-confirm],[data-turbo-method],[data-turbo-confirm],[data-remote],' +
    '[data-toggle],[data-bs-toggle],[data-action],[jsaction],[hx-get],[hx-post],[hx-put],[hx-patch],[hx-delete],[hx-confirm]';
  // Longer texts are titles ("Comprar o alquilar: lo que dicen los números de este año").
  function acts(text, most) {
    const words = text.replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g);
    if (!words || words.length > most) return false;
    const s = words.join(' ');
    return ALONE.test(s) || FIRST.test(s) || CART.test(s);
  }
  function risky(a, path) {
    try { path = decodeURIComponent(path); } catch { /* keep it as it is */ }
    if (ACTION.test(path) || path.split(/[/:]/).some(step => acts(step, 4))) return true;
    const said = [a.getAttribute('aria-label'), a.title, a.querySelector('img[alt]')?.alt];
    if (a.childElementCount < 12) said.push(a.textContent.slice(0, 200));
    return said.some(t => t && acts(t, 6));
  }
  const FILE = /\.(?!html?$|php$|aspx?$|jsp$|shtml$)[a-z0-9]{2,5}$/i;
  const off = key => (document.documentElement.getAttribute('data-frost-off') || '').split(' ').includes(key);
  let rules = null, ready = '', timer = 0, expiry = 0, own = false;

  const drop = () => { clearTimeout(expiry); rules?.remove(); rules = null; ready = ''; };
  const linkOf = e => e.composedPath().find(n => n instanceof HTMLAnchorElement && n.href);
  function target(a) {
    if (own || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('ping') || a.isContentEditable) return '';
    if (/\bnofollow\b/i.test(a.rel) || a.matches(HOOK) || a.closest(PLACE)) return '';
    let u;
    try { u = new URL(a.href); } catch { return ''; }
    if (!/^https?:$/.test(u.protocol) || u.origin !== location.origin || u.search || u.pathname === location.pathname) return '';
    if (FILE.test(u.pathname) || risky(a, u.pathname)) return '';
    return u.origin + u.pathname;
  }
  function preload(a) {
    const url = target(a);
    if (!url || url === ready || off('linkPreload') || navigator.connection?.saveData) return;
    // The site already preloads by itself.
    if (document.querySelector('script[type="speculationrules"]:not([data-frost])')) { own = true; return; }
    drop();
    try {
      rules = document.createElement('script');
      rules.type = 'speculationrules';
      rules.dataset.frost = '';
      rules.textContent = JSON.stringify({ prefetch: [{ source: 'list', urls: [url], eagerness: 'immediate' }] });
      document.head.append(rules);
      ready = url;
      expiry = setTimeout(drop, KEEP);
    } catch { drop(); }
  }
  // Public https sites only: no addresses of the local network.
  function outside(a) {
    let u;
    try { u = new URL(a.href); } catch { return ''; }
    if (u.protocol !== 'https:' || u.origin === location.origin || a.hasAttribute('download')) return '';
    return /^[^:[\]]+\.[a-z][a-z0-9-]*$/i.test(u.hostname) && !/\.(?:local|localhost|internal|lan|home|test|arpa)$/i.test(u.hostname) ? u.origin : '';
  }
  function connect(a) {
    const origin = outside(a);
    if (!origin || off('linkConnect') || navigator.connection?.saveData) return;
    try { chrome.runtime.sendMessage(UI, { type: 'link-near', origin }).catch(() => {}); } catch { /* extension reloaded */ }
  }
  const on = (type, fn) => window.addEventListener(type, fn, { capture: true, passive: true });
  on('pointerover', e => {
    clearTimeout(timer);
    if (!e.isTrusted || e.pointerType !== 'mouse') return;
    const a = linkOf(e);
    if (!a) return;
    const far = outside(a);
    timer = setTimeout(() => { if (a.isConnected && a.matches(':hover')) (far ? connect : preload)(a); }, far ? REST_OUT : REST);
  });
  on('pointerdown', e => {
    clearTimeout(timer);
    if (!e.isTrusted) return;
    const a = linkOf(e);
    if (!a || target(a) !== ready) drop();
    if (a && e.button === 0 && !e.ctrlKey && !e.shiftKey && !e.metaKey && !e.altKey) preload(a);
  });
  on('keydown', e => { if (e.isTrusted && e.key !== 'Enter' && ready) drop(); });
  // The site opens its links without loading a page (YouTube, X and similar): preloading would only waste requests.
  window.addEventListener('click', e => {
    if (e.isTrusted && ready && linkOf(e) && e.defaultPrevented) { own = true; drop(); }
  });
  window.addEventListener('pagehide', drop);
})();

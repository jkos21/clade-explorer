/* Clade Explorer Boot Recovery Guard (MIT, same-origin, zero dependencies)
 * Recovers automatically if a stale HTML shell references a missing hashed /assets/ bundle,
 * and shows a friendly reload button if #app remains empty after 7 seconds.
 */
(function () {
  'use strict';

  var RECOVER_KEY = 'clade_boot_asset_recover_at';
  var COOLDOWN_MS = 20000;
  var WATCHDOG_MS = 7000;

  function canAutoRecover() {
    try {
      var raw = window.sessionStorage.getItem(RECOVER_KEY);
      if (raw !== null) {
        var last = Number(raw);
        if (Number.isFinite(last) && Date.now() - last < COOLDOWN_MS) {
          return false;
        }
      }
      window.sessionStorage.setItem(RECOVER_KEY, String(Date.now()));
      return true;
    } catch {
      return false;
    }
  }

  function triggerReload() {
    try {
      if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === 'function') {
        navigator.serviceWorker
          .getRegistration('/')
          .then(function (reg) {
            return reg && typeof reg.update === 'function' ? reg.update() : undefined;
          })
          .catch(function () {});
      }
    } catch {
      // Non-fatal
    }
    window.location.reload();
  }

  window.addEventListener(
    'error',
    function (event) {
      var target = event && event.target;
      if (!target || typeof target.tagName !== 'string') return;
      var tag = target.tagName.toUpperCase();
      var url =
        tag === 'SCRIPT'
          ? target.getAttribute('src') || ''
          : tag === 'LINK' && (target.getAttribute('rel') || '').toLowerCase() === 'stylesheet'
            ? target.getAttribute('href') || ''
            : '';
      if (url.indexOf('/assets/') !== -1 && canAutoRecover()) {
        triggerReload();
      }
    },
    true,
  );

  function renderRecoveryCard() {
    var root = document.getElementById('app');
    if (!root || root.children.length > 0) return;

    var wrap = document.createElement('div');
    wrap.style.minHeight = '100dvh';
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.alignItems = 'center';
    wrap.style.justifyContent = 'center';
    wrap.style.gap = '14px';
    wrap.style.padding = '24px';
    wrap.style.textAlign = 'center';
    wrap.style.background = '#0B1410';
    wrap.style.color = '#ECFDF5';
    wrap.style.fontFamily = 'system-ui, -apple-system, sans-serif';

    var title = document.createElement('h1');
    title.textContent = 'Clade Explorer took longer than expected to load';
    title.style.margin = '0';
    title.style.fontSize = '1.1rem';
    title.style.fontWeight = '700';

    var desc = document.createElement('p');
    desc.textContent = 'A stale cache or interrupted connection may have paused startup.';
    desc.style.margin = '0';
    desc.style.maxWidth = '340px';
    desc.style.fontSize = '0.9rem';
    desc.style.color = '#A7F3D0';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Reload Clade Explorer';
    btn.style.minHeight = '44px';
    btn.style.padding = '0 18px';
    btn.style.borderRadius = '999px';
    btn.style.border = 'none';
    btn.style.background = '#10B981';
    btn.style.color = '#052E16';
    btn.style.fontWeight = '700';
    btn.style.fontSize = '0.9rem';
    btn.style.cursor = 'pointer';
    btn.addEventListener('click', triggerReload);

    wrap.appendChild(title);
    wrap.appendChild(desc);
    wrap.appendChild(btn);
    root.appendChild(wrap);
  }

  window.setTimeout(renderRecoveryCard, WATCHDOG_MS);
})();

/* Mecha · consentimiento de cookies (RGPD, LSSI y guia de la AEPD).
   - Consentimiento previo: nada que no sea necesario se carga antes de aceptar.
   - Rechazar cuesta lo mismo que aceptar: dos botones iguales, uno al lado del otro.
   - Granular con interruptores, y revocable: cualquier enlace con data-cookies-abrir abre el panel,
     y lo hay en el pie de las paginas y en la politica de cookies. Por eso ya no hay boton flotante.
   - Se recuerda 12 meses.
   Sin <style> inyectado ni atributos style: asi la CSP no necesita unsafe-inline. */
(function () {
  var STORAGE_KEY = 'mecha_cookie_consent';
  var VERSION = 1;
  var REASK_DAYS = 365;
  var GA_ID = window.MECHA_GA_ID || null;

  function readConsent() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || c.v !== VERSION || typeof c.ts !== 'number') return null;
      if ((Date.now() - c.ts) > REASK_DAYS * 24 * 60 * 60 * 1000) return null;
      return c;
    } catch (e) { return null; }
  }
  function saveConsent(analytics) {
    var c = { v: VERSION, ts: Date.now(), analytics: !!analytics };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(c)); } catch (e) { /* sin almacenamiento: se volvera a preguntar */ }
    return c;
  }

  /* Google Analytics, solo con consentimiento y solo si hay un id configurado. */
  var gaLoaded = false;
  function loadGA() {
    if (gaLoaded || !GA_ID) return;
    gaLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    gtag('config', GA_ID, { anonymize_ip: true });
  }
  function applyConsent(c) { if (c && c.analytics) loadGA(); }

  function hoja() {
    if (document.getElementById('mecha-cookies-css')) return;
    var l = document.createElement('link');
    l.id = 'mecha-cookies-css';
    l.rel = 'stylesheet';
    l.href = '/assets/cookies.css';
    document.head.appendChild(l);
  }

  var avisoEl = null, panelEl = null, analyticsOn = false;

  function buildAviso() {
    var d = document.createElement('div');
    d.className = 'mck-aviso';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'Aviso de cookies');
    d.innerHTML =
      '<p>Usamos las cookies necesarias para que esto funcione y, si aceptas, otras para medir el uso. <a href="/cookies.html">Política de cookies</a></p>' +
      '<div class="mck-acciones">' +
      '<button type="button" class="mck-boton" id="mckReject">Rechazar</button>' +
      '<button type="button" class="mck-boton mck-boton-tinta" id="mckAccept">Aceptar todas</button>' +
      '</div>' +
      '<button type="button" class="mck-enlace" id="mckConfig">Configurar</button>';
    document.body.appendChild(d);
    d.querySelector('#mckAccept').addEventListener('click', function () { decide(true); });
    d.querySelector('#mckReject').addEventListener('click', function () { decide(false); });
    d.querySelector('#mckConfig').addEventListener('click', openPanel);
    return d;
  }
  function buildPanel() {
    var p = document.createElement('dialog');
    p.className = 'mck-panel';
    p.setAttribute('aria-labelledby', 'mck-titulo');
    p.innerHTML =
      '<h2 id="mck-titulo">Preferencias de cookies</h2>' +
      '<p>Las necesarias no se pueden apagar: sin ellas no funciona la web.</p>' +
      '<div class="mck-fila"><div><b>Necesarias y de seguridad</b><span>Tu sesión y este consentimiento. Siempre activas.</span></div>' +
      '<label class="mck-interruptor"><input type="checkbox" checked disabled aria-label="Cookies necesarias"><i></i></label></div>' +
      '<div class="mck-fila"><div><b>Analíticas</b><span>Estadísticas de uso con la IP anonimizada, para mejorar Mecha.</span></div>' +
      '<label class="mck-interruptor"><input type="checkbox" id="mckSwAnalytics" aria-label="Cookies analíticas"><i></i></label></div>' +
      '<div class="mck-acciones">' +
      '<button type="button" class="mck-boton" id="mckSave">Guardar selección</button>' +
      '<button type="button" class="mck-boton mck-boton-tinta" id="mckAcceptAll">Aceptar todas</button>' +
      '</div>';
    document.body.appendChild(p);
    var cb = p.querySelector('#mckSwAnalytics');
    p.querySelector('#mckSave').addEventListener('click', function () { decide(cb.checked); });
    p.querySelector('#mckAcceptAll').addEventListener('click', function () { decide(true); });
    p.addEventListener('click', function (e) { if (e.target === p) p.close(); });
    return p;
  }
  function showAviso() {
    hoja();
    if (!avisoEl) avisoEl = buildAviso();
    avisoEl.hidden = false;
  }
  function hideAviso() { if (avisoEl) avisoEl.hidden = true; }
  function openPanel() {
    hoja();
    if (!panelEl) panelEl = buildPanel();
    panelEl.querySelector('#mckSwAnalytics').checked = analyticsOn;
    if (!panelEl.open) panelEl.showModal();
  }
  function decide(analytics) {
    analyticsOn = !!analytics;
    var c = saveConsent(analyticsOn);
    if (panelEl && panelEl.open) panelEl.close();
    hideAviso();
    applyConsent(c);
  }

  function init() {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-cookies-abrir]');
      if (a) { e.preventDefault(); openPanel(); }
    });
    // En el software privado no hay aviso: al registrarse ya se aceptan los terminos y la privacidad.
    if (window.location.pathname.indexOf('/app') === 0 || document.documentElement.hasAttribute('data-sin-aviso-cookies')) return;
    var c = readConsent();
    if (c) { analyticsOn = c.analytics; applyConsent(c); } else showAviso();
  }

  // API publica: la usan las paginas legales.
  window.MechaCookies = {
    open: openPanel,
    reset: function () {
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* nada que borrar */ }
      analyticsOn = false;
      showAviso();
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

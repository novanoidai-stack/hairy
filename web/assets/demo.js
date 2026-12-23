/* Mecha · la demo: abre el software de verdad con el salon de ejemplo, dentro de un iframe.
   - ?share=1 entra sin cuenta y sin gastar visitas. Con cuenta se cuentan 3 visitas por perfil.
   - La sesion de la demo la gestiona la propia app (?demo=1, sesion aislada con la cuenta compartida,
     ver lib/supabase.ts). Aqui no se inicia sesion: pisaria la del visitante.
   - Los tres recorridos guiados ya no estan: apuntaban a pantallas que se han rehecho y la landing
     cuenta lo mismo. Siguen en archive/web/demo-con-recorridos.html. */
(function () {
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var api = window.MechaAPI;
  var APP_URL = (api && api.APP_URL) || '/app';
  var VISIT_FLAG = 'mecha_demo_visit';
  var qs = new URLSearchParams(location.search);
  var preview = qs.get('preview') === '1';
  var shareMode = qs.get('share') === '1';

  var gate = $('#gate'), end = $('#end'), frame = $('#appFrame'), localnote = $('#localnote');
  var shareBtn = $('#shareBtn'), ctaAcceso = $('#ctaAcceso');

  function escHtml(s) {
    if (s == null) return '';
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function showGate() { gate.classList.remove('hide'); }
  function hideGate() { gate.classList.add('hide'); }
  function showEnd() { end.classList.add('show'); }

  /* La puerta de la barra: con sesion, al software; sin ella, crear la cuenta. */
  function pintarCtaAcceso(haySesion) {
    if (!ctaAcceso) return;
    ctaAcceso.href = haySesion ? '/app' : 'acceso.html?next=app#signup';
    ctaAcceso.textContent = haySesion ? 'Entrar a mi salón' : 'Empezar 30 días gratis';
  }

  /* ---------- recomendar ---------- */
  function shareLink() { return location.origin + location.pathname + '?share=1'; }
  function refLinkFor(code) { return location.origin + location.pathname + '?share=1&ref=' + code; }

  function revealShare(profile, isStaff) {
    pintarCtaAcceso(!!profile || isStaff === true);
    if (!shareBtn) return;
    shareBtn.hidden = false;
    var lbl = shareBtn.querySelector('.lbl');
    if (lbl) lbl.textContent = isStaff ? 'Compartir demo' : 'Recomendar';
  }

  var shareOverlay = $('#shareModalOverlay'), shareInput = $('#shareModalInput'), shareCopy = $('#shareModalCopy');
  function copiar(texto, boton, input) {
    var original = boton.textContent;
    function hecho() { boton.textContent = 'Copiado'; setTimeout(function () { boton.textContent = original; }, 1800); }
    function aMano() {
      try { input.select(); document.execCommand('copy'); hecho(); } catch (e) { window.prompt('Copia el enlace:', texto); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(hecho, aMano);
    else aMano();
  }
  function seleccionar(e) { e.target.select(); }
  if (shareInput) shareInput.addEventListener('click', seleccionar);
  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      if (shareInput) shareInput.value = shareLink();
      shareOverlay.classList.add('show');
      Promise.all([
        api && api.isStaff ? api.isStaff() : Promise.resolve(false),
        api && api.getProfile ? api.getProfile() : Promise.resolve(null)
      ]).then(function (chk) { pintarRecomendar(chk[1]); });
    });
  }
  $('#shareModalClose').addEventListener('click', function () { shareOverlay.classList.remove('show'); });
  shareOverlay.addEventListener('click', function (e) { if (e.target === shareOverlay) shareOverlay.classList.remove('show'); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shareOverlay.classList.remove('show'); });
  if (shareCopy) shareCopy.addEventListener('click', function () { copiar(shareLink(), shareCopy, shareInput); });

  /* ?ref=CODIGO: codigo opaco, sin ningun correo en la url. acceso.html lo canjea al crear la cuenta. */
  try {
    var refParam = qs.get('ref');
    if (refParam) {
      var refCode = refParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (refCode) {
        localStorage.setItem('mecha_ref_code', refCode);
        localStorage.removeItem('mecha_ref_email');
      }
    }
  } catch (e) { /* sin almacenamiento no hay atribucion */ }

  var refInput = $('#refLinkInput'), refCopy = $('#refLinkCopy');
  if (refInput) refInput.addEventListener('click', seleccionar);
  if (refCopy) refCopy.addEventListener('click', function () { if (refInput.value) copiar(refInput.value, refCopy, refInput); });

  function pintarRecomendar(profile) {
    var conCuenta = $('#refLoggedIn'), anonimo = $('#refAnon');
    var stats = $('#referralTrackerStats'), lista = $('#referralTrackerList');
    if (!profile || !profile.codigo_referido) {
      conCuenta.hidden = true;
      anonimo.hidden = false;
      return;
    }
    anonimo.hidden = true;
    conCuenta.hidden = false;
    refInput.value = refLinkFor(profile.codigo_referido);

    api.client.rpc('get_my_referral_stats').then(function (res) {
      var s = (res && res.data) || {};
      var pct = Number(s.descuento_pct != null ? s.descuento_pct : (profile.descuento_pct || 0));
      var tope = Number(s.descuento_tope || 30);
      var meses = Number(s.meses_pendientes || 0);
      var sub = pct <= 0 ? 'cuando entren contigo' : pct >= tope ? 'el máximo' : (s.descuento_aplicado === true ? 'activo en tu plan' : 'acumulado en tu plan');
      stats.innerHTML =
        '<div class="dm-red-cifra">−' + pct + '%</div>' +
        '<p class="dm-red-sub">' + sub + (meses > 0 ? ' · ' + meses + (meses === 1 ? ' mes gratis' : ' meses gratis') : '') + ' · ' +
        Number(s.total || 0) + ' salones en tu red, ' + Number(s.pagando || 0) + ' con plan activo</p>';
    });
    api.client.rpc('get_my_referrals').then(function (res) {
      if (res.error) { lista.textContent = ''; return; }
      var filas = res.data || [];
      if (!filas.length) { lista.innerHTML = '<p class="dm-red-sub">Aún no ha entrado nadie con tu enlace.</p>'; return; }
      lista.innerHTML = filas.map(function (r) {
        var fecha = new Date(r.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
        return '<div class="dm-red-fila"><span>' + escHtml(r.nombre_negocio) + '<small>' + (r.nivel === 1 ? 'Directo' : 'Nivel ' + r.nivel) + ' · ' + fecha + '</small></span>' +
          '<span>' + (r.paga === true ? 'Plan activo' : 'Prueba') + '</span></div>';
      }).join('');
    });
  }

  /* ---------- el software ---------- */
  function mountApp() {
    frame.hidden = false;
    var tipEl = $('#localTip'), tips = window.MechaLoadingTips, atascado = null;
    if (tipEl && tips) {
      tipEl.textContent = tips.pick();
      atascado = setTimeout(function () { tipEl.textContent = tips.STUCK_MESSAGE; }, tips.STUCK_TIMEOUT_MS);
    }
    frame.addEventListener('load', function () {
      if (atascado) clearTimeout(atascado);
      localnote.hidden = true;
    });
    // ?red=1 abre la red a domicilio, que no sale en ningun menu de la demo.
    var ruta = new URLSearchParams(location.search).get('red') === '1' && APP_URL.indexOf('?') < 0 ? '/red' : '';
    frame.src = APP_URL + ruta + (APP_URL.indexOf('?') >= 0 ? '&' : '?') + 'demo=1';
  }
  function enterDemo() { hideGate(); mountApp(); }

  function boot() {
    if (preview || shareMode) {
      revealShare();
      enterDemo();
      if (api && api.getSession) api.getSession().then(function (s) { pintarCtaAcceso(!!s); }).catch(function () {});
      return;
    }
    if (!api || !api.getSession) { showGate(); return; }

    // Una visita por sesion de navegador: si ya entraste, no se descuenta otra.
    var saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(VISIT_FLAG) || 'null'); } catch (e) { saved = null; }
    if (saved && saved.allowed) {
      enterDemo();
      api.getSession().then(function (s) {
        if (!s) { revealShare(null, false); return; }
        Promise.all([api.isStaff ? api.isStaff() : Promise.resolve(false), api.getProfile ? api.getProfile() : Promise.resolve(null)])
          .then(function (chk) { revealShare(chk[1], chk[0]); });
      });
      return;
    }

    api.getSession().then(function (s) {
      if (!s) { showGate(); revealShare(null, false); return; }
      Promise.all([api.isStaff ? api.isStaff() : Promise.resolve(false), api.getProfile ? api.getProfile() : Promise.resolve(null)]).then(function (chk) {
        var staff = chk[0] === true, profile = chk[1];
        revealShare(profile, staff);
        // Perfil completo antes de la demo, salvo el equipo Mecha: si falta algo, se completa y se vuelve.
        // Si no se ha podido leer, dentro: la pagina de entrar tampoco podria y lo devolveria aqui, sin fin.
        var sinLeer = !profile && !!(api.perfilSinLeer && api.perfilSinLeer());
        if (!staff && !sinLeer && api.profileComplete && !api.profileComplete(profile)) { location.href = 'acceso.html?next=demo'; return; }
        api.useDemoVisit().then(function (res) {
          if (res && res.allowed) {
            try { sessionStorage.setItem(VISIT_FLAG, JSON.stringify({ allowed: true, remaining: res.remaining })); } catch (e) { /* contara otra visita */ }
            enterDemo();
          } else if (sinLeer || (res && res.reason === 'no_profile')) {
            enterDemo();
          } else {
            showEnd();
          }
        });
      });
    });
  }

  /* ---------- dudas ---------- */
  var SB_URL = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
  var SB_ANON = (api && api.client && api.client.supabaseKey) || 'sb_publishable_7cHF-908rCrGKTaFoYZ4Wg__Znc3kLR';
  var dudasOverlay = $('#dudasOverlay'), dudasBtn = $('#dudasBtn'), dudasClose = $('#dudasClose'), dudasForm = $('#dudasForm');
  var dudasText = $('#dudasText'), dudasContacto = $('#dudasContacto'), dudasSend = $('#dudasSend'), dudasReply = $('#dudasReply'), dudasErr = $('#dudasErr');

  function openDudas() { dudasErr.classList.remove('show'); dudasOverlay.classList.add('show'); setTimeout(function () { dudasText.focus(); }, 120); }
  function closeDudas() { dudasOverlay.classList.remove('show'); }
  function errorDudas(t) { dudasErr.textContent = t; dudasErr.classList.add('show'); }
  dudasBtn.addEventListener('click', openDudas);
  dudasClose.addEventListener('click', closeDudas);
  dudasOverlay.addEventListener('click', function (e) { if (e.target === dudasOverlay) closeDudas(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDudas(); });

  function fmtAi(t) { return escHtml(String(t).replace(/^#{1,6}\s+/gm, '')).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'); }
  dudasForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = (dudasText.value || '').trim();
    if (q.length < 3) { errorDudas('Escribe tu duda para poder contestarte.'); return; }
    var contacto = (dudasContacto.value || '').trim();
    // El contacto es obligatorio: sin el, la duda llega al equipo y no hay forma de contestarla.
    if (!contacto) { errorDudas('Déjanos tu correo o tu WhatsApp para poder responderte.'); dudasContacto.focus(); return; }
    var isEmail = false, isPhone = false;
    if (contacto.indexOf('@') !== -1) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contacto)) { errorDudas('Escribe un correo válido.'); return; }
      isEmail = true;
    } else {
      if (!/^\+?[0-9]{9,15}$/.test(contacto.replace(/[\s().-]/g, ''))) { errorDudas('Escribe un teléfono o un correo válido.'); return; }
      isPhone = true;
    }
    dudasErr.classList.remove('show');
    dudasReply.classList.remove('show');
    dudasSend.disabled = true;
    dudasSend.textContent = 'Un momento…';
    var listo = function () { dudasSend.disabled = false; dudasSend.textContent = 'Preguntar'; };
    fetch(SB_URL + '/functions/v1/chispa-dudas-demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SB_ANON, Authorization: 'Bearer ' + SB_ANON },
      body: JSON.stringify({
        duda: q, contacto: contacto,
        email: isEmail ? contacto : undefined,
        telefono: isPhone ? contacto.replace(/[\s().-]/g, '') : undefined
      })
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (res) {
      listo();
      if (!res.ok || !res.j || !res.j.reply) {
        errorDudas((res.j && res.j.message) || 'Ahora mismo no podemos contestar. Escríbenos por WhatsApp y te respondemos enseguida.');
        return;
      }
      var marca = res.j.emailed ? 'Enviada a tu correo' : isPhone ? 'Anotado para WhatsApp' : '';
      var aviso = isEmail && res.j.email_error
        ? '<p class="aviso">No hemos podido enviártela por correo. Cópiala de aquí, o escríbenos por WhatsApp al +34 690 79 29 75.</p>' : '';
      dudasReply.innerHTML = '<div class="quien"><span>IA de Mecha</span><span>' + marca + '</span></div>' + fmtAi(res.j.reply) + aviso;
      dudasReply.classList.add('show');
    }).catch(function () {
      listo();
      errorDudas('Sin conexión. Escríbenos por WhatsApp al +34 690 79 29 75.');
    });
  });

  boot();
})();

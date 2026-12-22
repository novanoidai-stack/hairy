/* Mecha · entrar y crear cuenta. La logica de siempre, fuera del HTML para que la CSP no necesite
   unsafe-inline. Depende de auth.js, loading-tips.js y phone-e164.js, cargados antes con defer. */
(function () {
  var nextDest = new URLSearchParams(location.search).get('next');
  // La intencion de "ver demo" se guarda para que sobreviva al ida y vuelta del
  // SSO de Google (donde el ?next=demo de la URL se puede perder).
  var DEMO_INTENT_KEY = 'mecha_intent_demo';
  if (nextDest === 'demo') { try { sessionStorage.setItem(DEMO_INTENT_KEY, '1'); } catch (e) {} }
  function wantsDemo() {
    if (nextDest === 'demo') return true;
    try { return sessionStorage.getItem(DEMO_INTENT_KEY) === '1'; } catch (e) { return false; }
  }
  function clearDemoIntent() { try { sessionStorage.removeItem(DEMO_INTENT_KEY); } catch (e) {} }
  // "Mira la demo" desde el alta: la demo necesita cuenta (es la que lleva la
  // cuenta de visitas), asi que no es un atajo para saltarse el registro — es
  // decirle a Mecha que, en cuanto la cuenta exista, el destino sea la demo y
  // no el software. El aviso lo deja claro para que nadie se sienta enganado.
  var suVerDemo = document.getElementById('suVerDemo');
  if (suVerDemo) {
    suVerDemo.addEventListener('click', function (e) {
      e.preventDefault();
      nextDest = 'demo';
      try { sessionStorage.setItem(DEMO_INTENT_KEY, '1'); } catch (err) {}
      var p = document.querySelector('#paneSignup .auth-p');
      if (p) p.innerHTML = 'Al terminar te llevamos directo a la demo. La cuenta hace falta igual, '
        + 'pero es la misma que te da los <b>30 días</b> del software completo.';
      var b = document.getElementById('signupBtn');
      if (b) b.textContent = 'Crear cuenta y ver la demo';
    });
  }

  // LA ENTRADA CON LA MARCA DE UN NEGOCIO. /programa en su direccion trae aqui con ?negocio=<slug>, y
  // quien sale de un programa con marca vuelve a la suya (la recuerda lib/negocio/marca.ts). Se guarda
  // en la sesion porque Google devuelve a esta pagina sin parametros.
  var NEGOCIO_KEY = 'mecha_negocio';
  function negocioDeLaEntrada() {
    var s = new URLSearchParams(location.search).get('negocio');
    try {
      if (s) sessionStorage.setItem(NEGOCIO_KEY, s);
      else s = sessionStorage.getItem(NEGOCIO_KEY) || (JSON.parse(localStorage.getItem('mecha:marca') || '{}') || {}).slug;
    } catch (e) {}
    return /^[a-z0-9][a-z0-9-]{1,60}$/.test(s || '') ? s : null;
  }
  function ponerMarca(m) {
    var portada = m.dominio ? 'https://' + m.dominio + '/' : '/app/' + (m.paginas && m.paginas.inicio ? 'inicio' : 'r') + '/' + m.slug;
    var enlace = document.querySelector('.barra-marca');
    enlace.href = portada;
    enlace.setAttribute('aria-label', m.nombre);
    enlace.textContent = '';
    if (/^https?:/.test(m.logo || '')) {
      var logo = new Image();
      logo.alt = '';
      logo.className = 'barra-logo';
      logo.src = m.logo;
      logo.onerror = function () { enlace.textContent = m.nombre; };
      enlace.appendChild(logo);
    } else {
      enlace.textContent = m.nombre;
    }
    document.querySelector('.barra-final .enlace-mas').href = portada;
    document.title = m.nombre + ' | Entrar';
    // El de la pestana y el que queda si alguien guarda esta pagina en la pantalla de inicio.
    if (/^https?:/.test(m.icono || '')) {
      document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach(function (l) {
        l.removeAttribute('type');
        l.href = m.icono;
      });
    }
    if (m.tema === 'oscuro') {
      document.body.className = 'tono-negro';
      document.querySelector('.barra').classList.remove('clara');
      document.querySelector('meta[name="theme-color"]').content = '#000000';
      document.querySelector('meta[name="color-scheme"]').content = 'dark';
    }
    document.body.classList.add('con-marca');
    document.getElementById('pieMarca').textContent = 'Funciona con Mecha · Novanoid AI';
    // Aqui entra su equipo, con la cuenta que ya le han dado. Darse de alta solo tiene sentido para
    // quien viene a pedir entrar en su red a domicilio.
    if (nextDest === 'red') {
      document.querySelector('#paneSignup .auth-h').textContent = 'Crea tu cuenta.';
      document.querySelector('#paneSignup .auth-p').textContent = 'Con ella pides entrar en la red de ' + m.nombre
        + '. Te hacen una prueba y, si la pasas, sales en su página con su sello y con tu agenda dentro.';
      document.querySelector('label[for="suSalon"]').textContent = 'Nombre con el que trabajas';
    } else {
      document.body.classList.add('solo-entrar');
    }
  }
  var negocio = negocioDeLaEntrada();
  if (negocio) {
    // Hasta saber de quien es no se ensena ninguna marca: ver la de Mecha y que cambie parece un error.
    var raiz = document.documentElement;
    raiz.classList.add('marca-pendiente');
    var listo = function () { raiz.classList.remove('marca-pendiente'); };
    setTimeout(listo, 2500);
    var cliente = window.MechaAPI && window.MechaAPI.client;
    if (!cliente) listo();
    else cliente.rpc('negocio_contacto_publico', { p_slug: negocio }).then(function (r) {
      var m = r && r.data && r.data.marca;
      if (m && m.nombre) ponerMarca(m);
      listo();
    }, listo);
  }

  var tabLogin = document.getElementById('tabLogin');
  var tabSignup = document.getElementById('tabSignup');
  var paneLogin = document.getElementById('paneLogin');
  var paneSignup = document.getElementById('paneSignup');
  function show(which) {
    var signup = which === 'signup';
    tabSignup.classList.toggle('on', signup);
    tabLogin.classList.toggle('on', !signup);
    paneSignup.classList.toggle('on', signup);
    paneLogin.classList.toggle('on', !signup);
    try { history.replaceState(null, '', (location.search || '') + (signup ? '#signup' : '#login')); } catch (e) {}
  }
  tabLogin.addEventListener('click', function () { show('login'); });
  tabSignup.addEventListener('click', function () { show('signup'); });
  var goSignup = document.getElementById('goSignup');
  var goLogin = document.getElementById('goLogin');
  if (goSignup) goSignup.addEventListener('click', function (e) { e.preventDefault(); show('signup'); });
  if (goLogin) goLogin.addEventListener('click', function (e) { e.preventDefault(); show('login'); });

  // password visibility
  document.querySelectorAll('.pw-toggle').forEach(function (t) {
    t.addEventListener('click', function () {
      var inp = document.getElementById(t.getAttribute('data-target'));
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    });
  });
  // remember me
  var rem = document.getElementById('rememberMe');
  if (rem) rem.addEventListener('click', function () { rem.classList.toggle('on'); });

  window.MechaInitForms = function () {
    // Asegura que solo se ve el formulario: oculta el loader inicial y cualquier panel
    // post-login que pudiera haber quedado activo (el loader arranca con 'on' para evitar
    // el flash del formulario durante el callback de SSO).
    if (loadTimer) { clearInterval(loadTimer); loadTimer = null; }
    desarmarWatchdog();
    clearLoadTip();
    ['paneChooser', 'paneFree', 'paneComplete', 'paneLoading'].forEach(function (p) {
      var el = document.getElementById(p);
      if (el) el.classList.remove('on');
    });
    if (seg) seg.style.display = 'flex';
    var authContainer = document.querySelector('.auth');
    if (authContainer) authContainer.classList.remove('logged-in');
    var isSignup = (location.hash === '#signup') || (wantsDemo() && location.hash !== '#login');
    show(isSignup ? 'signup' : 'login');
  };

  // ---- Cableado Supabase (login / signup) ----
  var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
  if (window.PhoneE164) { PhoneE164.mount(document.getElementById('suPhone')); PhoneE164.mount(document.getElementById('cpPhone')); }
  function msg(el, type, text) {
    if (!el) return;
    el.className = 'auth-msg show ' + type;
    el.textContent = text;
  }
  function clearMsg(el) { if (el) { el.className = 'auth-msg'; el.textContent = ''; } }

  var api = window.MechaAPI;
  var seg = document.querySelector('.seg');

  var loadTimer = null;
  var currentProgress = 0;
  var loadStuckTimer = null;

  function setLoadTip() {
    var tipEl = document.getElementById('loadTip');
    var tips = window.MechaLoadingTips;
    if (!tipEl || !tips) return;
    if (loadStuckTimer) clearTimeout(loadStuckTimer);
    // Con la marca de un negocio no se dan consejos de Mecha: un momento y dentro.
    tipEl.textContent = negocio ? '' : tips.pick();
    loadStuckTimer = setTimeout(function () {
      tipEl.textContent = tips.STUCK_MESSAGE;
    }, tips.STUCK_TIMEOUT_MS);
  }

  function clearLoadTip() {
    if (loadStuckTimer) { clearTimeout(loadStuckTimer); loadStuckTimer = null; }
  }

  function setProgress(pct) {
    currentProgress = pct;
    var rect = document.getElementById('lavaFillRect');
    if (rect) {
      var yVal = 40 - (40 * pct / 100);
      rect.setAttribute('y', String(yVal));
    }
  }

  function ponerEstado(texto) {
    var el = document.getElementById('loadStatus');
    if (el && texto) el.textContent = negocio ? 'Un momento…' : texto;
  }

  function startLoading(statusText) {
    showStage('paneLoading');
    ponerEstado(statusText);
    setLoadTip();
    setProgress(0);
    if (loadTimer) clearInterval(loadTimer);
    armarWatchdog();

    var start = Date.now();
    var duration = 1200; // Llegará a 85% en 1.2s (más suave)
    loadTimer = setInterval(function () {
      var elapsed = Date.now() - start;
      // Easing cúbico para más suavidad
      var progress = Math.min(1, elapsed / duration);
      var eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      var pct = Math.min(85, Math.round(eased * 85));
      setProgress(pct);
      if (pct >= 85) clearInterval(loadTimer);
    }, 16);
  }

  function endLoading(callback) {
    if (loadTimer) clearInterval(loadTimer);
    desarmarWatchdog();
    clearLoadTip();
    setProgress(100);
    setTimeout(function () {
      if (callback) callback();
    }, 400); // Esperar 400ms al 100% de progreso (más tiempo para ver el completado)
  }

  // Perro guardián de la carga: si tras ENCARAR la carga no se ha llegado a
  // ninguna pantalla (ni error), se devuelve el formulario en vez de dejar el
  // spinner girando para siempre. Cubre promesas sin catch y red colgada.
  var WATCHDOG_MS = 15000;
  var watchdogTimer = null;
  function armarWatchdog() {
    if (watchdogTimer) clearTimeout(watchdogTimer);
    watchdogTimer = setTimeout(function () {
      watchdogTimer = null;
      var loading = document.getElementById('paneLoading');
      if (!loading || !loading.classList.contains('on')) return;
      if (window.MechaInitForms) window.MechaInitForms();
      var statusEl = document.getElementById('loadStatus');
      if (statusEl) statusEl.textContent = 'Ha tardado demasiado';
      msg(loginMsg, 'err', 'Esto está tardando más de lo normal. Revisa tu conexión y vuelve a intentarlo.');
    }, WATCHDOG_MS);
  }
  function desarmarWatchdog() {
    if (watchdogTimer) { clearTimeout(watchdogTimer); watchdogTimer = null; }
  }

  // Muestra una "pantalla" de la tarjeta. Las post-login (chooser/free/complete)
  // ocultan el selector iniciar sesion / crear cuenta.
  function showStage(id) {
    var postLogin = id === 'paneChooser' || id === 'paneFree' || id === 'paneComplete' || id === 'paneLoading';
    if (seg) seg.style.display = postLogin ? 'none' : 'flex';
    ['paneLogin', 'paneSignup', 'paneChooser', 'paneFree', 'paneComplete', 'paneLoading'].forEach(function (p) {
      var el = document.getElementById(p);
      if (el) el.classList.toggle('on', p === id);
    });
    var authContainer = document.querySelector('.auth');
    if (authContainer) authContainer.classList.toggle('logged-in', postLogin);
  }

  // Navegacion del boton "atras": en pantallas de transicion iniciadas por el
  // usuario (Conectando con Google, ¿Que quieres hacer?) empujamos un estado al
  // historial para que "atras" vuelva al formulario de login en vez de salir a
  // la landing. Se intercepta en popstate.
  var backGuardArmed = false;
  var stagePushed = false;
  function guardBackToLogin() {
    if (!stagePushed) {
      try { history.pushState({ mechaStage: true }, '', location.href); stagePushed = true; } catch (e) {}
    }
    if (backGuardArmed) return;
    backGuardArmed = true;
    window.addEventListener('popstate', function () {
      stagePushed = false;
      var authContainer = document.querySelector('.auth');
      // Si estabamos en una pantalla de transicion, volvemos al login.
      if (authContainer && authContainer.classList.contains('logged-in')) {
        if (window.MechaInitForms) window.MechaInitForms();
      }
    });
  }

  function gotoApp() { if (api && api.goToApp) api.goToApp(); else window.location.href = '/app'; }
  function gotoDemo() { clearDemoIntent(); window.location.href = 'demo.html'; }
  function gotoAdmin() { window.location.href = 'admin.html'; }

  // Un trabajador invitado NO es dueño de un salon: entro a uno que ya existe.
  // Ni se le piden datos de salon ni se le ofrece contratar nada.
  function esTrabajador(profile) {
    var rol = profile && profile.role ? String(profile.role).toLowerCase() : '';
    return rol === 'admin' || rol === 'recepcion' || rol === 'employee';
  }

  // Quien abre el programa desde la direccion de su negocio (?negocio=) y tiene ahi la sesion puesta no
  // viene a elegir nada: entra. Si la sesion es de otro negocio, se le pregunta como siempre.
  function vieneASuNegocio() {
    var pedido = new URLSearchParams(location.search).get('negocio');
    if (!pedido || !api || !api.client) return Promise.resolve(false);
    return Promise.resolve(api.client.rpc('mi_marca')).then(function (r) {
      return !!(r && r.data && r.data.slug === pedido);
    }, function () { return false; });
  }

  // Solo 'free' se queda en la pantalla limitada; el resto entra al software.
  // Desde el autoservicio (19 ago 2026) un alta nueva nace en 'esencial' con
  // suscripcion_estado 'prueba' y 30 dias, asi que cae por gotoApp() y entra al
  // software sin que nadie le active nada. 'free' = prueba ya consumida.
  // Los trabajadores invitados entran siempre directo al software de su salon.
  function routeByPlan(profile) {
    if (esTrabajador(profile)) { gotoApp(); return; }
    var plan = (profile && profile.plan) ? String(profile.plan).toLowerCase() : 'free';
    if (plan !== 'free') {
      // SESION YA ABIERTA (cookies del navegador, sin escribir credenciales):
      // aqui NO se entra a ciegas. Antes, abrir /acceso.html con la sesion viva
      // te metia directo en la cuenta sin darte opcion de ver la demo ni de
      // salirte, y encima el boton seguia diciendo "Iniciar sesion".
      // Si acabas de teclear la contraseña o vuelves del SSO, sesionPrevia es
      // false y se entra directo, que es lo que espera quien acaba de entrar.
      if (sesionPrevia) {
        vieneASuNegocio().then(function (si) { if (si) gotoApp(); else mostrarSelectorSesion(false); });
        return;
      }
      gotoApp(); return;
    }
    showStage('paneFree'); initFreePane(false);
  }

  // Reutiliza el paneChooser que ya existia solo para staff. Con esStaff=false
  // se esconde la opcion del panel interno.
  function mostrarSelectorSesion(esStaff) {
    var btnPanel = document.getElementById('chPanel');
    if (btnPanel) btnPanel.style.display = esStaff ? '' : 'none';
    var sub = document.getElementById('chSub');
    if (sub && !esStaff) sub.textContent = 'Ya tienes la sesión abierta en este navegador.';
    showStage('paneChooser');
    guardBackToLogin();
    // Los dias que quedan de prueba: es el dato que de verdad quiere saber
    // quien vuelve, y es lo que ya dice el selector de la landing. Sin esto,
    // las dos puertas al mismo sitio contaban historias distintas.
    if (!esStaff && api && api.estadoAcceso) {
      Promise.resolve(api.estadoAcceso()).then(function (est) {
        if (!est) return;
        var appSub = document.getElementById('chAppSub');
        if (est.tipo === 'prueba' && typeof est.dias === 'number') {
          var d = est.dias;
          if (sub) sub.innerHTML = (d === 1 ? 'Te queda ' : 'Te quedan ')
            + '<b>' + d + ' ' + (d === 1 ? 'día' : 'días')
            + '</b> de tus 30 días gratis.';
          if (appSub) appSub.textContent = d + (d === 1 ? ' día restante' : ' días restantes') + ' de prueba · sin tarjeta';
        } else if (est.tipo === 'agotado') {
          if (sub) sub.textContent = 'Tu periodo de prueba ha terminado.';
          if (appSub) appSub.textContent = 'Verás tus datos, con las funciones limitadas';
        } else if (appSub) {
          appSub.textContent = 'Acceso completo a tu salón';
        }
      }).catch(function () {});
    }
  }

  // Despues de autenticar: demo -> demo; equipo -> elige; perfil incompleto -> completar;
  // free -> pantalla limitada; full -> software.
  function routeAfterAuth() {
    startLoading('Conectando con Mecha...');
    Promise.resolve(api && api.isStaff ? api.isStaff() : false).then(function (staff) {
      setProgress(50);
      ponerEstado('Verificando salón...');
      Promise.resolve(api && api.getProfile ? api.getProfile() : null).then(function (profile) {
        setProgress(75);
        ponerEstado('Preparando entorno...');
        var incomplete = !!(api && api.profileComplete && !api.profileComplete(profile));

        // El staff nunca tiene perfil "incompleto" porque no tiene un salón asociado.
        if (staff) {
          incomplete = false;
        }

        // Tampoco un trabajador invitado: el salón ya existe y es de otra
        // persona. Antes se le pedía "nombre del salón y código postal", que no
        // son suyos, para dejarle pasar.
        if (esTrabajador(profile)) {
          incomplete = false;
        }

        // --- ATRIBUCIÓN AUTOMÁTICA DE REFERIDOS ---
        try {
          var refCode = localStorage.getItem('mecha_ref_code');
          if (refCode && profile && !profile.referido_por) {
            api.client.rpc('claim_referral', { p_code: refCode }).then(function (resRef) {
              var data = resRef && resRef.data;
              if (data && (data.ok || data.reason === 'already_referred' || data.reason === 'invalid_code')) {
                localStorage.removeItem('mecha_ref_code');
                localStorage.removeItem('mecha_ref_email');
              }
            }).catch(function () {});
          }
        } catch(e) { console.error('Error al asociar referido:', e); }

        // --- SEÑAL DE ORIGEN DEL ALTA (anti-multicuenta) ---
        try {
          var fp = '';
          try {
            var raw = [navigator.userAgent, (screen.width + 'x' + screen.height), screen.colorDepth,
                       new Date().getTimezoneOffset(), navigator.language, navigator.hardwareConcurrency || ''].join('|');
            var h = 0; for (var i = 0; i < raw.length; i++) { h = (h * 31 + raw.charCodeAt(i)) | 0; }
            fp = 'fp_' + (h >>> 0).toString(36);
          } catch (e) {}
          api.client.rpc('record_signup_signal', { p_fingerprint: fp || null }).catch(function () {});
        } catch (e) {}

        endLoading(function () {
          // El equipo Mecha elige destino (el panel admin no necesita datos de salon).
          if (staff) { showStage('paneChooser'); guardBackToLogin(); return; }
          // El perfil a medias se PRIMAN los datos, incluso viniendo a por la
          // demo: demo.html manda aqui a quien le falta telefono o salon
          // (acceso.html?next=demo) y si la intencion de demo saltase antes,
          // se le devolveria a la demo SIN completar nada y esta le volveria a
          // mandar aqui: demo -> acceso -> demo para siempre. El formulario de
          // completar conserva la intencion (al guardar, si queria la demo, a
          // la demo).
          if (incomplete) { prefillComplete(profile); showStage('paneComplete'); return; }
          // Con el perfil completo, la intencion de la demo guiada va directa.
          if (wantsDemo()) {
            gotoDemo();
            return;
          }
          routeByPlan(profile);
        });
      });
    });
  }

  // Guarda contra aperturas dobles (sesion previa + evento SIGNED_IN del SSO).
  var routed = false;
  // true solo si al abrir la pagina YA habia sesion guardada en el navegador.
  // Distingue "vengo con las cookies puestas" de "acabo de autenticarme".
  var sesionPrevia = false;

  // Mostrar carga inmediata al volver de Google (Supabase tarda en procesar el hash)
  var isSSOCallback = window.location.hash.indexOf('access_token=') !== -1 || window.location.search.indexOf('code=') !== -1;
  if (isSSOCallback) {
    startLoading('Autenticando...');
    routed = false;
    // Timeout de seguridad: si no se autentica en 4s, volvemos al formulario.
    setTimeout(function() {
      if (!routed) {
        console.warn('SSO callback timeout. Fallback to login form.');
        if (window.MechaInitForms) window.MechaInitForms();
      }
    }, 4000);
  } else {
    // Si no es un callback, mostramos la carga inicial de "verificando sesión..."
    startLoading('Verificando sesión...');
  }

  function go() { if (routed) return; routed = true; routeAfterAuth(); }

  // Reaccion al volver del SSO (Google): el hash trae la sesion y dispara SIGNED_IN.
  if (api && api.onAuth) {
    api.onAuth(function (event) { if (event === 'SIGNED_IN') go(); });
  }

  // Si ya hay sesion activa, enruta segun el tipo de cuenta.
  if (api && api.getSession) {
    api.getSession().then(function (s) {
      if (s) {
        if (!isSSOCallback) {
          routed = false;
          sesionPrevia = true;
          go();
        }
      } else {
        // No hay sesión activa y no estamos esperando callback del SSO
        if (!isSSOCallback) {
          setTimeout(function() {
            if (!routed) {
              if (window.MechaInitForms) window.MechaInitForms();
            }
          }, 100);
        }
      }
    }).catch(function() {
      if (window.MechaInitForms) window.MechaInitForms();
    });
  } else {
    if (window.MechaInitForms) window.MechaInitForms();
  }

  // ---- Pantallas post-login (chooser / free / complete) ----
  function bindClick(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); }

  function doLogout() {
    if (api && api.signOut) { api.signOut().then(function () { location.reload(); }); }
    else { location.reload(); }
  }

  // CHOOSER (equipo)
  bindClick('chPanel', gotoAdmin);
  bindClick('chApp', gotoApp);
  bindClick('chDemo', gotoDemo);
  bindClick('chLogout', function (e) { e.preventDefault(); doLogout(); });

  // FREE
  var freeInit = false;
  function initFreePane(esDelEquipo) {
    // Trabajador de un salon que aun no tiene el software activo: no puede
    // contratarlo el, asi que no se le ofrece "solicitar acceso".
    if (esDelEquipo) {
      var hFree = document.querySelector('#paneFree .auth-h');
      var pFree = document.querySelector('#paneFree .auth-p');
      if (hFree) hFree.textContent = 'La suscripción del salón ha caducado';
      if (pFree) pFree.textContent = 'Tu cuenta sigue activa. En cuanto la persona que gestiona el salón reactive Mecha, entrarás con este mismo correo.';
      // Un trabajador no paga la suscripcion del salon: ni contratar ni pedir
      // llamada comercial son cosas suyas.
      var btnReq = document.getElementById('frRequest');
      if (btnReq) btnReq.style.display = 'none';
      var btnCon = document.getElementById('frContratar');
      if (btnCon) btnCon.style.display = 'none';
    }
    if (freeInit) return; freeInit = true;
    if (api && api.demoVisitsStatus) {
      api.demoVisitsStatus().then(function (st) {
        var sub = document.getElementById('frDemoSub');
        if (sub && st && typeof st.remaining === 'number') {
          sub.textContent = st.remaining > 0
            ? ('Recorrido guiado · te quedan ' + st.remaining + (st.remaining === 1 ? ' visita' : ' visitas'))
            : 'Has usado tus visitas de demo';
        }
      });
    }
  }
  var freeMsg = document.getElementById('freeMsg');
  bindClick('frDemo', gotoDemo);
  bindClick('frLogout', function (e) { e.preventDefault(); doLogout(); });
  bindClick('frRequest', function () {
    clearMsg(freeMsg);
    var btn = document.getElementById('frRequest');
    if (!api || !api.insertSolicitud) { msg(freeMsg, 'err', 'No se pudo conectar. Recarga la página.'); return; }
    if (btn) btn.disabled = true;
    Promise.resolve(api.getProfile ? api.getProfile() : null).then(function (prof) {
      var getEmail = (api.client && api.client.auth)
        ? api.client.auth.getUser().then(function (u) { return u && u.data && u.data.user ? u.data.user.email : ''; })
        : Promise.resolve('');
      getEmail.then(function (email) {
        api.insertSolicitud({
          tipo: 'reserva_llamada',
          nombre: (prof && prof.nombre) || '',
          salon: (prof && prof.nombre_negocio) || '',
          email: email || '',
          telefono: (prof && prof.phone) || '',
          nota: 'Prueba de 30 dias agotada: pide llamada antes de reactivar.'
        }).then(function (r) {
          if (r && r.error) { msg(freeMsg, 'err', 'No se pudo enviar. Inténtalo de nuevo.'); if (btn) btn.disabled = false; return; }
          msg(freeMsg, 'ok', 'Recibido. Te llamamos muy pronto para resolver tus dudas.');
        });
      });
    });
  });

  // COMPLETE (perfil incompleto, p. ej. tras Google)
  function prefillComplete(profile) {
    if (!profile) return;
    var s = document.getElementById('cpSalon'); if (s && profile.nombre_negocio) s.value = profile.nombre_negocio;
    var t = document.getElementById('cpPhone'); if (t && profile.phone) { if (window.PhoneE164) PhoneE164.set(t, profile.phone); else t.value = profile.phone; }
    var c = document.getElementById('cpCp'); if (c && profile.codigo_postal) c.value = profile.codigo_postal;
  }
  var cpBtn = document.getElementById('cpBtn');
  var cpMsg = document.getElementById('cpMsg');
  if (cpBtn) {
    cpBtn.addEventListener('click', function () {
      clearMsg(cpMsg);
      var salon = val('cpSalon'), phone = PhoneE164.e164(document.getElementById('cpPhone')), cp = val('cpCp');
      if (!salon || !phone || !cp) { msg(cpMsg, 'err', 'Completa los tres campos para continuar.'); return; }
      if (!api || !api.updateProfile) { msg(cpMsg, 'err', 'No se pudo conectar. Recarga la página.'); return; }
      cpBtn.disabled = true; var prev = cpBtn.textContent; cpBtn.textContent = 'Guardando...';
      startLoading('Configurando tu salón...');
      api.updateProfile({ nombre_negocio: salon, phone: phone, codigo_postal: cp }).then(function (r) {
        if (r && r.error) {
          showStage('paneComplete');
          msg(cpMsg, 'err', 'No pudimos guardar. Inténtalo de nuevo.');
          cpBtn.disabled = false; cpBtn.textContent = prev;
          return;
        }
        // Modo de acceso del equipo. No bloquea la entrada: si falla se puede
        // cambiar despues en Ajustes > Equipo, que usa esta misma RPC.
        var modoEl = document.querySelector('input[name="cpModo"]:checked');
        if (modoEl && api.client && api.client.rpc) {
          api.client.rpc('set_acceso_salon_modo', { p_modo: modoEl.value }).then(function (rm) {
            if (rm && rm.error) console.error('set_acceso_salon_modo:', rm.error.message);
          });
        }

        // Datos completos: si venia a por la demo, a la demo; si es equipo, elige;
        // si no, segun su plan.
        if (wantsDemo()) { gotoDemo(); return; }
        var savedProfile = r && r.data ? r.data : { plan: 'free', nombre_negocio: salon, phone: phone, codigo_postal: cp };
        Promise.resolve(api && api.isStaff ? api.isStaff() : false).then(function (staff) {
          if (staff) { showStage('paneChooser'); guardBackToLogin(); return; }
          routeByPlan(savedProfile);
        });
      });
    });
  }

  // LOGIN
  var loginBtn = document.getElementById('loginBtn');
  var loginMsg = document.getElementById('loginMsg');
  if (loginBtn) {
    loginBtn.addEventListener('click', function () {
      clearMsg(loginMsg);
      var email = val('loginEmail');
      var password = val('loginPw');
      if (!email || !password) { msg(loginMsg, 'err', 'Escribe tu correo y contraseña.'); return; }
      if (!api) { msg(loginMsg, 'err', 'No se pudo conectar. Recarga la página.'); return; }
      loginBtn.disabled = true;
      var prev = loginBtn.textContent; loginBtn.textContent = 'Entrando...';
      startLoading('Verificando credenciales...');
      api.signIn({ email: email, password: password }).then(function (r) {
        if (r.error) {
          showStage('paneLogin');
          // Mensaje más específico según el tipo de error
          var errorMsg = 'No pudimos entrar. ';
          if (r.error.message && r.error.message.includes('Invalid login credentials')) {
            errorMsg = 'Contraseña incorrecta o el correo no existe.';
          } else if (r.error.message && r.error.message.includes('Email not confirmed')) {
            errorMsg = 'Confirma tu correo desde el enlace que te enviamos.';
          } else {
            errorMsg = 'Correo o contraseña incorrectos.';
          }
          msg(loginMsg, 'err', errorMsg);
          loginBtn.disabled = false; loginBtn.textContent = prev;
          return;
        }
        msg(loginMsg, 'ok', 'Listo, abriendo tu panel...');
        go();
      }).catch(function () {
        // Un fallo de red rechaza la promesa: sin este catch el boton queda en
        // "Entrando..." y la pantalla de carga girando para siempre, que es lo
        // que se vive como "el login se queda colgado".
        showStage('paneLogin');
        msg(loginMsg, 'err', 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
        loginBtn.disabled = false; loginBtn.textContent = prev;
      });
    });
  }

  // OLVIDE CONTRASENA: envia el correo de restablecimiento.
  var forgotLink = document.getElementById('forgotLink');
  if (forgotLink) {
    forgotLink.addEventListener('click', function (e) {
      e.preventDefault();
      clearMsg(loginMsg);
      var email = val('loginEmail');
      if (!email) { msg(loginMsg, 'err', 'Escribe tu correo arriba y vuelve a pulsar.'); return; }
      if (!api || !api.sendReset) { msg(loginMsg, 'err', 'No se pudo conectar. Recarga la página.'); return; }
      var prev = forgotLink.textContent; forgotLink.textContent = 'Enviando...';
      var redirectTo = window.location.origin + '/restablecer.html';
      // Correo branded de Mecha + aviso si el correo no existe (Edge Function).
      api.sendReset(email, redirectTo).then(function (r) {
        if (r && r.exists === false) {
          forgotLink.textContent = prev;
          msg(loginMsg, 'err', 'No hay ninguna cuenta con ese correo. Revisa la dirección o crea una cuenta nueva.');
          return;
        }
        if (r && r.sent) {
          forgotLink.textContent = prev;
          msg(loginMsg, 'ok', 'Te hemos enviado un correo para restablecer tu contraseña. Revisa tu bandeja (y el spam).');
          return;
        }
        // Funcion no lista (sin Resend) o fallo de envio: fallback al correo
        // nativo de Supabase para no dejar al usuario sin enlace.
        api.resetPassword(email, redirectTo).then(function () {
          forgotLink.textContent = prev;
          msg(loginMsg, 'ok', 'Te hemos enviado un correo para restablecer tu contraseña. Revisa tu bandeja (y el spam).');
        });
      });
    });
  }

  // SIGNUP
  var signupBtn = document.getElementById('signupBtn');
  var signupMsg = document.getElementById('signupMsg');
  if (signupBtn) {
    signupBtn.addEventListener('click', function () {
      clearMsg(signupMsg);
      var d = {
        salon: val('suSalon'), nombre: val('suName'), telefono: PhoneE164.e164(document.getElementById('suPhone')),
        email: val('suEmail'), password: val('signupPw')
      };
      if (!d.salon || !d.nombre || !d.email || !d.password) {
        msg(signupMsg, 'err', 'Completa el nombre del salón, tu nombre, correo y contraseña.'); return;
      }
      if (d.password.length < 8) { msg(signupMsg, 'err', 'La contraseña necesita al menos 8 caracteres.'); return; }
      if (!api) { msg(signupMsg, 'err', 'No se pudo conectar. Recarga la página.'); return; }
      signupBtn.disabled = true;
      var prev = signupBtn.textContent; signupBtn.textContent = 'Creando tu cuenta...';
      startLoading('Creando tu cuenta...');
      api.signUpFree(d).then(function (r) {
        if (r.error) {
          showStage('paneSignup');
          msg(signupMsg, 'err', r.error.message || 'No pudimos crear la cuenta. Inténtalo de nuevo.');
          signupBtn.disabled = false; signupBtn.textContent = prev;
          if (r.error.code === 'email_exists') {
            var le = document.getElementById('loginEmail'); if (le) le.value = d.email;
            setTimeout(function () { show('login'); }, 1400);
          }
          return;
        }
        if (r.needsManualLogin) {
          showStage('paneSignup');
          msg(signupMsg, 'ok', 'Cuenta creada. Inicia sesión para entrar.');
          var le2 = document.getElementById('loginEmail'); if (le2) le2.value = d.email;
          signupBtn.disabled = false; signupBtn.textContent = prev;
          setTimeout(function () { show('login'); }, 1400);
          return;
        }
        msg(signupMsg, 'ok', 'Cuenta lista, entrando a Mecha...');
        go();
      });
    });
  }

  // SSO GOOGLE. Misma puerta para el login y para el alta: quien entra por
  // Google con la cuenta todavia sin crear aterriza tras el callback en
  // "Completa tu salon" (routeAfterAuth), asi que no hace falta flujo aparte.
  function abrirGoogle(boton, msgEl, volverA) {
    clearMsg(msgEl);
    if (!api || !api.signInWithGoogle) { msg(msgEl, 'err', 'No se pudo conectar. Recarga la página.'); return; }
    // Al volver de Google conservamos el destino (p. ej. la demo).
    var redirectTo = location.origin + location.pathname + (nextDest ? ('?next=' + encodeURIComponent(nextDest)) : '');
    boton.disabled = true;
    var prev = boton.innerHTML;
    boton.textContent = 'Abriendo Google...';
    startLoading('Conectando con Google...');
    guardBackToLogin();
    api.signInWithGoogle({ redirectTo: redirectTo }).then(function (r) {
      if (r && r.error) {
        showStage(volverA);
        if (r.disabled) {
          msg(msgEl, 'ok', 'Entrar con Google estará disponible muy pronto. De momento usa tu correo.');
        } else {
          msg(msgEl, 'err', 'No se pudo abrir Google. Inténtalo de nuevo.');
        }
        boton.disabled = false; boton.innerHTML = prev;
      }
      // sin error: el navegador redirige a Google.
    }).catch(function () {
      // Sin esto, un fallo de red dejaba el spinner de carga para siempre y
      // el boton bloqueado: parecia que el login "se quedaba colgado en bucle".
      showStage(volverA);
      msg(msgEl, 'err', 'No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.');
      boton.disabled = false; boton.innerHTML = prev;
    });
  }

  var ssoGoogle = document.getElementById('ssoGoogle');
  var ssoMsg = document.getElementById('ssoMsg');
  if (ssoGoogle) {
    ssoGoogle.addEventListener('click', function () { abrirGoogle(ssoGoogle, ssoMsg, 'paneLogin'); });
  }
  var ssoGoogleSignup = document.getElementById('ssoGoogleSignup');
  var ssoSignupMsg = document.getElementById('ssoSignupMsg');
  if (ssoGoogleSignup) {
    ssoGoogleSignup.addEventListener('click', function () { abrirGoogle(ssoGoogleSignup, ssoSignupMsg, 'paneSignup'); });
  }

  // SSO APPLE (proximamente) - login y alta
  var ssoApple = document.getElementById('ssoApple');
  if (ssoApple) {
    ssoApple.addEventListener('click', function (e) {
      e.preventDefault();
      msg(ssoMsg, 'ok', 'Iniciar sesión con Apple estará disponible pronto. De momento usa Google o tu correo.');
    });
  }
  var ssoAppleSignup = document.getElementById('ssoAppleSignup');
  if (ssoAppleSignup) {
    ssoAppleSignup.addEventListener('click', function (e) {
      e.preventDefault();
      msg(ssoSignupMsg, 'ok', 'Crear la cuenta con Apple estará disponible pronto. De momento usa Google o tu correo.');
    });
  }
})();

/* Lo que antes iba en atributos del HTML. */
(function () {
  document.querySelectorAll('form').forEach(function (f) {
    f.addEventListener('submit', function (e) { e.preventDefault(); });
  });
  ['suPhone', 'cpPhone'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', function () { el.value = el.value.replace(/[^0-9+\s]/g, ''); });
  });
  var cp = document.getElementById('cpCp');
  if (cp) cp.addEventListener('input', function () { cp.value = cp.value.replace(/[^0-9]/g, ''); });
})();

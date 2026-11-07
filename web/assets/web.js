/* Mecha · comportamiento comun de la web publica. Sin librerias.
   - Menu del movil y linea de la barra.
   - Aparicion por pasos (.revelar), solo con html.con-movimiento.
   - Sesion bajo demanda: supabase-js pesa ~190 KB y un visitante nuevo no lo necesita para leer la
     landing. Solo se carga si ya hay sesion guardada o si va a mandar un formulario.
   - Formulario de "te llamamos". */
(function () {
  'use strict';
  var html = document.documentElement;
  var MechaWeb = window.MechaWeb = {};
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  MechaWeb.$ = $;
  MechaWeb.$$ = $$;
  MechaWeb.movimiento = function () { return html.classList.contains('con-movimiento'); };

  /* ------------------------------------------------------------ barra y menu */
  var barra = $('.barra');
  var botonMenu = $('.barra-menu');
  var capa = $('#barra-capa');
  function menu(abrir) {
    document.body.classList.toggle('menu-abierto', abrir);
    botonMenu.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    botonMenu.setAttribute('aria-label', abrir ? 'Cerrar menú' : 'Abrir menú');
    capa.inert = !abrir;
  }
  if (botonMenu && capa) {
    capa.inert = true;
    $$('a', capa).forEach(function (a, i) { a.style.setProperty('--i', i); });
    botonMenu.addEventListener('click', function () { menu(!document.body.classList.contains('menu-abierto')); });
    capa.addEventListener('click', function (e) { if (e.target.closest('a')) menu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('menu-abierto')) { menu(false); botonMenu.focus(); }
    });
    window.matchMedia('(min-width: 1001px)').addEventListener('change', function (m) { if (m.matches) menu(false); });
  }
  function lineaBarra() { if (barra) barra.classList.toggle('con-linea', window.scrollY > 4); }
  window.addEventListener('scroll', lineaBarra, { passive: true });
  lineaBarra();

  /* ------------------------------------------------------------ aparicion por pasos */
  function revelar() {
    var bloques = $$('.revelar');
    if (!MechaWeb.movimiento() || !('IntersectionObserver' in window)) {
      bloques.forEach(function (b) { b.classList.add('visto'); });
      return;
    }
    var vigia = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('visto'); vigia.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    bloques.forEach(function (b) { vigia.observe(b); });
  }
  var preferencia = window.matchMedia('(prefers-reduced-motion: reduce)');
  preferencia.addEventListener('change', function () { location.reload(); });
  revelar();

  /* ------------------------------------------------------------ sesion, bajo demanda */
  var CLAVE_SESION = 'sb-vtrggiogjrhqtwbhbgia-auth-token';
  var cargandoAuth = null;
  function cargarScript(src) {
    return new Promise(function (bien, mal) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = bien;
      s.onerror = function () { mal(new Error('No se ha podido cargar ' + src)); };
      document.head.appendChild(s);
    });
  }
  // Promesa de window.MechaAPI. Una sola carga, la pida quien la pida.
  MechaWeb.cargarAuth = function () {
    if (window.MechaAPI) return Promise.resolve(window.MechaAPI);
    if (!cargandoAuth) {
      cargandoAuth = cargarScript('/assets/vendor/supabase-2.45.4.js')
        .then(function () { return cargarScript('/assets/auth.js'); })
        .then(function () { return window.MechaAPI; });
    }
    return cargandoAuth;
  };
  function haySesionGuardada() {
    try { return !!localStorage.getItem(CLAVE_SESION); } catch (e) { return false; }
  }

  function hojaAcceso(api) {
    var hoja = $('#hoja-acceso');
    if (!hoja) {
      hoja = document.createElement('dialog');
      hoja.className = 'hoja tono-blanco';
      hoja.id = 'hoja-acceso';
      hoja.setAttribute('aria-labelledby', 'hoja-acceso-titulo');
      hoja.innerHTML =
        '<button class="hoja-cerrar" type="button" data-cerrar aria-label="Cerrar"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2 2 12"/></svg></button>' +
        '<div class="hoja-dentro"><h2 id="hoja-acceso-titulo">Tu cuenta de Mecha</h2><p class="hoja-sub" id="hoja-acceso-sub"></p>' +
        '<div id="hoja-acceso-opciones"></div>' +
        '<div class="acciones"><button class="enlace-boton" type="button" id="hoja-acceso-salir">Cerrar sesión</button></div></div>';
      document.body.appendChild(hoja);
      hoja.addEventListener('click', function (e) {
        if (e.target === hoja || e.target.closest('[data-cerrar]')) hoja.close();
      });
      $('#hoja-acceso-salir', hoja).addEventListener('click', function () {
        api.signOut().then(function () { location.reload(); });
      });
    }
    return hoja;
  }
  function opcion(cont, titulo, detalle, href, alPulsar) {
    var a = document.createElement('a');
    a.className = 'fila-opcion enlace-mas';
    a.href = href;
    var t = document.createElement('span');
    t.textContent = titulo;
    var d = document.createElement('small');
    d.textContent = detalle;
    t.appendChild(d);
    a.appendChild(t);
    if (alPulsar) a.addEventListener('click', alPulsar);
    cont.appendChild(a);
  }
  // Con sesion, la puerta no es registrarse: es entrar, y saber cuanto le queda de prueba.
  function abrirAcceso(api) {
    var hoja = hojaAcceso(api);
    var sub = $('#hoja-acceso-sub', hoja), opciones = $('#hoja-acceso-opciones', hoja);
    sub.textContent = 'Comprobando tu cuenta…';
    opciones.textContent = '';
    if (!hoja.open) hoja.showModal();
    var entrar = function (e) { if (api.goToApp) { e.preventDefault(); api.goToApp(); } };
    (api.estadoAcceso ? api.estadoAcceso() : Promise.resolve(null)).then(function (est) {
      opciones.textContent = '';
      if (est && est.tipo === 'prueba') {
        sub.textContent = (est.dias === 1 ? 'Te queda 1 día' : 'Te quedan ' + est.dias + ' días') + ' de tus 30 días gratis.';
        opcion(opciones, 'Entrar a mi salón', 'Sin tarjeta hasta que elijas plan', '/app', entrar);
      } else if (est && est.tipo === 'agotado') {
        sub.textContent = 'Tu periodo de prueba ha terminado.';
        opcion(opciones, 'Activar mi plan', 'Seguimos donde lo dejaste', '/#contacto', function () { hoja.close(); });
        opcion(opciones, 'Entrar de todas formas', 'Con las funciones limitadas', '/app', entrar);
      } else {
        sub.textContent = est ? 'Tienes acceso completo.' : 'Tu cuenta está lista.';
        opcion(opciones, 'Entrar a mi salón', 'Tu agenda, tus clientas y tu caja', '/app', entrar);
      }
      opcion(opciones, 'Ver la demo', 'El salón de ejemplo', '/demo.html');
    });
  }
  function pintarSesion(api, sesion) {
    if (!sesion || !sesion.user) return;
    var conAcceso = function (e) { e.preventDefault(); abrirAcceso(api); };
    var login = $('#navLogin'), cta = $('#navDemo'), heroe = $('#heroCta');
    if (login) { login.textContent = 'Mi cuenta'; login.href = '/app'; login.addEventListener('click', conAcceso); }
    if (cta) { cta.textContent = 'Entrar'; cta.href = '/app'; cta.addEventListener('click', conAcceso); }
    if (heroe) { heroe.textContent = 'Entrar a mi salón'; heroe.href = '/app'; heroe.addEventListener('click', conAcceso); }
    $$('[data-enlace-entrar]').forEach(function (a) { a.href = '/app'; a.addEventListener('click', conAcceso); });
    $$('[data-demo-link]').forEach(function (a) { a.href = '/demo.html'; });
  }
  if (haySesionGuardada()) {
    MechaWeb.cargarAuth().then(function (api) {
      if (!api || !api.getSession) return;
      api.getSession().then(function (s) { pintarSesion(api, s); });
    }).catch(function () { /* sin red: se queda como visitante */ });
  }

  /* ------------------------------------------------------------ te llamamos */
  var form = $('#contactStaffForm');
  if (form) {
    var aviso = $('#cFormMsg', form), boton = $('#cBtnSubmit', form);
    var avisar = function (texto, tipo) {
      aviso.className = 'aviso-formulario' + (tipo ? ' ' + tipo : '');
      aviso.textContent = texto;
      aviso.hidden = false;
    };
    // Se adelanta la carga al primer toque en el formulario: al pulsar el boton ya estara.
    form.addEventListener('focusin', function () { MechaWeb.cargarAuth().catch(function () {}); }, { once: true });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nombre = $('#cNombre', form).value.trim(), telefono = $('#cTelefono', form).value.trim();
      if (!nombre || !telefono) { avisar('Escribe tu nombre y tu teléfono.', 'error'); return; }
      boton.disabled = true;
      boton.classList.add('cargando-boton');
      var fin = function () { boton.disabled = false; boton.classList.remove('cargando-boton'); };
      var fallo = function () {
        fin();
        avisar('No se ha podido enviar. Escríbenos por WhatsApp al +34 690 79 29 75.', 'error');
      };
      MechaWeb.cargarAuth().then(function (api) {
        return api.insertSolicitud({
          tipo: 'quiero_software', nombre: nombre, telefono: telefono,
          meta: { origen: 'landing_express', fecha: new Date().toISOString() }
        });
      }).then(function (res) {
        if (res && res.error) { fallo(); return; }
        fin();
        form.reset();
        avisar('Hecho. Te llamamos hoy.', 'bien');
      }).catch(fallo);
    });
  }
})();

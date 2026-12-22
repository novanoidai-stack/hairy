/* Barberos a domicilio: codigo postal -> quien va, cuanto cobra y cuando puede. Lee y escribe solo por
   las funciones publicas red_buscar y red_avisame. La reserva se hace en la pagina de cada barbero.
   Todo el texto que viene de fuera entra con textContent: nada de HTML montado a mano. */
(function () {
  'use strict';

  var URL_BASE = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
  var CLAVE = 'sb_publishable_7cHF-908rCrGKTaFoYZ4Wg__Znc3kLR';
  var ZONA = 'Europe/Madrid';

  var $ = function (id) { return document.getElementById(id); };
  var consulta = new URLSearchParams(location.search);
  var deEjemplo = consulta.get('ejemplo') === '1';
  var red = null;       // La barberia que da el sello (la primera, si algun dia hay varias).
  var turno = 0;        // Solo pinta la ultima busqueda.

  function rpc(fn, args) {
    if (deEjemplo) return ejemplo(fn, args);
    return fetch(URL_BASE + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CLAVE, Authorization: 'Bearer ' + CLAVE },
      body: JSON.stringify(args || {})
    }).then(function (r) {
      if (r.ok) return r.json();
      var err = new Error('rpc ' + fn + ': ' + r.status);
      if (window.reportarError) window.reportarError(err, { origen: 'marketplace', tipo: 'operativo' });
      throw err;
    });
  }

  // El ejemplo se descarga aparte: en la pagina de verdad no hay barberos inventados ni en el codigo.
  function ejemplo(fn, args) {
    return new Promise(function (listo, mal) {
      if (window.RedEjemplo) { listo(window.RedEjemplo[fn](args || {})); return; }
      var s = document.createElement('script');
      s.src = '/assets/red-ejemplo.js';
      s.onload = function () { listo(window.RedEjemplo[fn](args || {})); };
      s.onerror = mal;
      document.head.appendChild(s);
    });
  }

  function el(etiqueta, clase, texto) {
    var n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function euros(n) {
    return Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }

  function cuando(iso) {
    var d = new Date(iso);
    var dia = function (x) { return x.toLocaleDateString('en-CA', { timeZone: ZONA }); };
    var hora = d.toLocaleTimeString('es-ES', { timeZone: ZONA, hour: '2-digit', minute: '2-digit' });
    var faltan = Math.round((new Date(dia(d)) - new Date(dia(new Date()))) / 86400000);
    var nombre = faltan === 0 ? 'hoy' : faltan === 1 ? 'mañana'
      : 'el ' + d.toLocaleDateString('es-ES', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: faltan > 6 ? 'long' : undefined });
    return nombre + ' a las ' + hora;
  }

  function enlaceDe(b, cp) {
    return '/app/r/' + encodeURIComponent(b.slug) + '?red=1&cp=' + encodeURIComponent(cp);
  }

  // --- La lista -----------------------------------------------------------------------------------

  function foto(b) {
    var inicial = (b.nombre || '?').trim().charAt(0).toUpperCase();
    if (!b.foto) { var s = el('span', 'red-foto', inicial); s.setAttribute('aria-hidden', 'true'); return s; }
    var img = el('img', 'red-foto');
    img.alt = '';
    img.width = 56; img.height = 56;
    img.addEventListener('error', function () { img.replaceWith(foto({ nombre: b.nombre })); });
    img.src = b.foto;
    return img;
  }

  function fila(b, cp) {
    var li = el('li', 'red-fila');
    li.appendChild(foto(b));
    var datos = el('div');
    datos.appendChild(el('h3', '', b.nombre));
    datos.appendChild(el('p', '', b.propia ? 'La barbería que da el sello' : b.sello ? 'Con el sello de ' + b.sello : 'Con sello'));
    if (b.resenas > 0) datos.appendChild(el('p', '', String(b.valoracion).replace('.', ',') + ' de 5 (' + b.resenas + (b.resenas === 1 ? ' reseña)' : ' reseñas)')));
    datos.appendChild(el('p', '', (b.servicios || []).map(function (s) { return s.nombre + ' ' + euros(s.precio); }).join(' · ')));
    datos.appendChild(el('p', '', Number(b.viaje) > 0 ? 'Ir a tu casa: ' + euros(b.viaje) : 'No cobra por ir'));
    datos.appendChild(el('p', 'red-cuando', b.hueco ? 'Puede ' + cuando(b.hueco) : 'Sin horas libres en dos semanas'));
    li.appendChild(datos);
    var a = el('a', 'boton' + (b.hueco ? '' : ' boton-sec'), b.hueco ? 'Reservar' : 'Ver su página');
    a.href = enlaceDe(b, cp);
    a.setAttribute('aria-label', (b.hueco ? 'Reservar con ' : 'Ver la página de ') + b.nombre);
    li.appendChild(a);
    return li;
  }

  function pintar(cp, r) {
    var caja = $('resultado');
    caja.textContent = '';
    caja.hidden = false;
    if (r.error) {
      caja.appendChild(el('h2', '', r.error === 'limite' ? 'Has buscado muchas veces seguidas' : 'Ese código postal no existe'));
      caja.appendChild(el('p', '', r.error === 'limite' ? 'Espera un minuto y prueba otra vez.' : 'Son cinco números. Míralo y prueba otra vez.'));
      return;
    }
    var n = r.barberos.length;
    if (n === 0) { nadie(caja, cp); return; }
    caja.appendChild(el('h2', '', n === 1 ? '1 barbero va a tu casa' : n + ' barberos van a tu casa'));
    var lista = el('ul', 'red-lista');
    r.barberos.forEach(function (b) { lista.appendChild(fila(b, cp)); });
    caja.appendChild(lista);
  }

  // --- Nadie va todavia: se deja el telefono --------------------------------------------------------

  function nadie(caja, cp) {
    caja.appendChild(el('h2', '', 'Todavía no va nadie a ' + cp));
    caja.appendChild(el('p', '', 'Deja tu móvil y te avisamos en cuanto vaya alguien.'));

    var form = el('form', 'formulario red-aviso');
    form.noValidate = true;
    var campo = el('div', 'campo');
    var tel = el('input');
    tel.id = 'telefono'; tel.type = 'tel'; tel.inputMode = 'tel'; tel.autocomplete = 'tel-national'; tel.placeholder = ' ';
    var etiqueta = el('label', '', 'Tu móvil');
    etiqueta.htmlFor = 'telefono';
    campo.appendChild(tel); campo.appendChild(etiqueta);

    var permiso = el('label', 'casilla-legal');
    var casilla = el('input');
    casilla.type = 'checkbox';
    var texto = el('span', '', 'Quiero que ' + ((red && red.nombre) || 'la barbería') + ' me escriba a este móvil solo para avisarme de esto. Se borra a los seis meses. ');
    var mas = el('a', '', 'Privacidad');
    mas.href = '/privacidad.html';
    texto.appendChild(mas);
    permiso.appendChild(casilla); permiso.appendChild(texto);

    var boton = el('button', 'boton', 'Avisadme');
    boton.type = 'submit';
    var aviso = el('p', 'aviso-formulario error');
    aviso.hidden = true;
    aviso.setAttribute('role', 'alert');
    [campo, permiso, boton, aviso].forEach(function (x) { form.appendChild(x); });
    caja.appendChild(form);
    if (window.PhoneE164) window.PhoneE164.mount(tel);

    var FALLOS = {
      permiso: 'Marca la casilla para que podamos avisarte.', telefono: 'Revisa el móvil: falta algún número.', cp: 'Revisa el código postal.',
      cerrada: 'Ahora mismo no se puede apuntar nadie.', limite: 'Demasiados intentos seguidos. Prueba dentro de un rato.'
    };
    function mal(codigo) { aviso.textContent = FALLOS[codigo] || 'No se ha podido guardar. Prueba otra vez.'; aviso.hidden = false; }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      aviso.hidden = true;
      if (window.PhoneE164 && !window.PhoneE164.valid(tel)) { mal('telefono'); tel.focus(); return; }
      if (!casilla.checked) { mal('permiso'); casilla.focus(); return; }
      boton.disabled = true;
      rpc('red_avisame', { p_cp: cp, p_telefono: window.PhoneE164 ? window.PhoneE164.e164(tel) : tel.value, p_acepta: true }).then(function (r) {
        if (r.error) { mal(r.error); return; }
        caja.textContent = '';
        caja.appendChild(el('h2', '', 'Apuntado'));
        caja.appendChild(el('p', '', 'Te escribimos en cuanto alguien vaya a ' + cp + '.'));
      }, function () { mal(''); }).then(function () { boton.disabled = false; });
    });
  }

  // --- Buscar ---------------------------------------------------------------------------------------

  function errorCp(texto) {
    $('cp-error').textContent = texto || '';
    $('cp-error').hidden = !texto;
    if (texto) $('cp').setAttribute('aria-invalid', 'true'); else $('cp').removeAttribute('aria-invalid');
  }

  function buscar(cp, moviendo) {
    var mio = ++turno;
    $('cp').value = cp;
    errorCp('');
    $('ver').disabled = true;
    var q = new URLSearchParams(location.search);
    q.set('cp', cp);
    history.replaceState(null, '', location.pathname + '?' + q);
    return rpc('red_buscar', { p_cp: cp }).then(function (r) {
      if (mio !== turno) return;
      pintar(cp, r);
      if (moviendo) $('resultado').scrollIntoView({ block: 'start' });
    }, function () {
      if (mio !== turno) return;
      var caja = $('resultado');
      caja.textContent = '';
      caja.hidden = false;
      caja.appendChild(el('h2', '', 'No se ha podido buscar'));
      caja.appendChild(el('p', '', 'Mira tu conexión y prueba otra vez.'));
    }).then(function () { if (mio === turno) $('ver').disabled = false; });
  }

  $('buscar').addEventListener('submit', function (e) {
    e.preventDefault();
    var cp = $('cp').value.replace(/\s/g, '');
    if (!/^\d{5}$/.test(cp)) { errorCp('Son cinco números.'); $('cp').focus(); return; }
    buscar(cp, true);
  });
  $('cp').addEventListener('input', function () { if (!$('cp-error').hidden) errorCp(''); });

  // --- Lo que depende de la red: donde hay gente y las condiciones para entrar -------------------------

  function condicion(titulo, texto) {
    var d = el('div');
    d.appendChild(el('dt', '', titulo));
    d.appendChild(el('dd', '', texto));
    $('barbero-condiciones').appendChild(d);
  }

  function presentar(r) {
    red = (r.redes || [])[0] || null;
    if (!red) {
      // Nadie da el sello todavia: no se pide un codigo postal para no contestar nada.
      $('entradilla').textContent = 'Abrimos muy pronto. Aquí pondrás tu código postal y verás quién va, cuánto cobra y cuándo puede.';
      $('buscar').hidden = true;
      $('resultado').hidden = true;
      return;
    }
    var codigos = (r.codigos || []).slice(0, 12);
    if (codigos.length) {
      var p = $('zonas');
      p.textContent = 'Ahora mismo van a ';
      codigos.forEach(function (c, i) {
        if (i) p.appendChild(document.createTextNode(i === codigos.length - 1 ? ' y ' : ', '));
        var b = el('button', 'enlace-boton', c);
        b.type = 'button';
        b.addEventListener('click', function () { buscar(c, true); });
        p.appendChild(b);
      });
      p.appendChild(document.createTextNode('.'));
      p.hidden = false;
    }
    if (!red.admite) return;
    $('barbero-titulo').textContent = red.nombre ? '¿Eres barbero? Entra en la red de ' + red.nombre : '¿Eres barbero?';
    condicion('La prueba', red.prueba_cents > 0 ? euros(red.prueba_cents / 100) + ', una vez. La haces en la barbería.' : 'Gratis. La haces en la barbería.');
    condicion('La cuota', red.cuota_cents <= 0 ? 'No se paga.'
      : (red.cuota_desde_cliente > 0 ? 'Gratis hasta que te lleguen ' + (red.cuota_desde_cliente === 1 ? '1 cliente nuevo' : red.cuota_desde_cliente + ' clientes nuevos') + '. Después, ' : '')
        + euros(red.cuota_cents / 100) + ' al mes + IVA.');
    condicion('Cada corte', 'Tú pones el precio y lo cobras tú. No hay comisión.');
    condicion('El programa', 'Agenda, página de reservas, recordatorios y caja. Va incluido.');
    condicion('Hace falta', 'Estar de alta como autónomo y tener seguro de responsabilidad civil.');
    $('barbero').hidden = false;
    $('ir-barbero').hidden = false;
  }

  if (deEjemplo) $('ejemplo').hidden = false;
  var inicial = (consulta.get('cp') || '').replace(/\s/g, '');
  var primera = rpc('red_buscar', {}).then(function (r) { if (!r.error) presentar(r); }, function () { /* Sin esto se puede buscar igual. */ });
  if (/^\d{5}$/.test(inicial)) primera.then(function () { if (!$('buscar').hidden) buscar(inicial, false); });
})();

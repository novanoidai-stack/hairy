/* Mecha · las escenas de la landing.
   Cada escena lee su avance del scroll (0 al fijarse, 1 al soltarse) y lo escribe en variables CSS.
   El avance se amortigua un poco en cada fotograma: con una rueda de ratón a saltos, el escenario
   se desliza en vez de dar tirones. Nunca se toca el scroll en sí: el dedo y la rueda siguen mandando. */
(function () {
  'use strict';
  var W = window.MechaWeb;
  if (!W) return;
  var $ = W.$, $$ = W.$$;

  function tramo(a, b, x) { return Math.min(1, Math.max(0, (x - a) / (b - a))); }
  function suave(t) { return t * t * (3 - 2 * t); }
  function mezcla(a, b, t) { return a + (b - a) * t; }
  function fijar(el, nombre, valor) { el.style.setProperty(nombre, valor.toFixed(4)); }

  var escenas = [];
  var enMarcha = 0;
  var barra = $('.barra');
  function altoBarra() { return barra ? barra.offsetHeight : 0; }

  function avance(e) {
    var r = e.pin.getBoundingClientRect();
    var recorrido = r.height - e.escenario.offsetHeight;
    return recorrido > 0 ? tramo(0, recorrido, altoBarra() - r.top) : 1;
  }
  function paso() {
    enMarcha = 0;
    var sigue = false;
    escenas.forEach(function (e) {
      var r = e.pin.getBoundingClientRect();
      var cerca = r.bottom > -200 && r.top < window.innerHeight + 200;
      var objetivo = e.avance ? e.avance(r) : avance(e);
      var d = objetivo - e.actual;
      if (!cerca || Math.abs(d) < 0.0005) e.actual = objetivo;
      else { e.actual += d * 0.14; sigue = true; }
      if (e.pintado !== e.actual) { e.pintado = e.actual; e.pintar(e.actual); }
    });
    if (sigue) pedir();
  }
  function pedir() { if (!enMarcha) enMarcha = window.requestAnimationFrame(paso); }

  /* ------------------------------------------------------------ heroe y reposo: una sola toma */
  function escenaAgenda() {
    var pin = $('[data-escena="agenda"]');
    if (!pin) return;
    var esc = $('.ag-escenario', pin), heroe = $('.heroe-texto', pin), camara = $('.ag-camara', pin);
    var agenda = $('.agenda', pin), blanco = $('.ag-blanco', pin), tinte = $('.tinte', pin), dentro = $('.dentro', pin);
    var col = $('.ag-col-sofia', pin), rejilla = $('.ag-rejilla', pin), notas = $('.ag-notas', pin), fin = $('.ag-final', pin);
    var lineas = $$('li', notas);
    var F = {}, vw = 0, vh = 0, ultima = -1;

    function medir() {
      vw = esc.clientWidth; vh = esc.clientHeight;
      var ancho = agenda.offsetWidth, alto = agenda.offsetHeight;
      var estrecho = vw < 1000;
      var lat = vw < 735 ? 16 : 40;
      var canal = parseFloat(getComputedStyle(agenda).getPropertyValue('--canal')) || 56;
      var bx = col.offsetLeft + tinte.offsetLeft, by = rejilla.offsetTop + tinte.offsetTop;
      var bw = tinte.offsetWidth, bh = tinte.offsetHeight;

      // F0: asomando bajo el titular. F1: la agenda entera a la vista.
      var s0 = Math.min(1.08, (vw - 2 * lat) / ancho);
      var bajoTexto = heroe.offsetTop + heroe.offsetHeight + (vw < 735 ? 26 : 40);
      F.asoma = { s: s0, x: (vw - ancho * s0) / 2, y: Math.max(bajoTexto, vh * 0.58) };
      var s1 = Math.min((vw - 2 * lat) / ancho, (vh - 36) / alto);
      F.entera = { s: s1, x: (vw - ancho * s1) / 2, y: (vh - alto * s1) / 2 };

      // F2: dentro del tinte. La hora a la izquierda y el bloque llenando la altura.
      var s2, x2, y2;
      if (estrecho) {
        s2 = Math.min((vw - 2 * lat) / (bw + canal), (vh * 0.62) / bh);
        x2 = lat + canal * s2 - bx * s2;
        y2 = 18 - by * s2;
        notas.style.left = lat + 'px';
        notas.style.top = (18 + bh * s2 + 22) + 'px';
        notas.style.width = (vw - 2 * lat) + 'px';
      } else {
        s2 = Math.min((vh * 0.74) / bh, (vw * 0.5) / bw);
        var izq = 24 + canal * s2;
        x2 = izq - bx * s2;
        y2 = (vh - bh * s2) / 2 - by * s2;
        var nx = izq + bw * s2 + 44;
        notas.style.left = nx + 'px';
        notas.style.top = ((vh - bh * s2) / 2) + 'px';
        notas.style.width = (vw - nx - 40) + 'px';
      }
      F.tinte = { s: s2, x: x2, y: y2 };

      // F3: la agenda otra vez entera, con el titular encima.
      var t = fin.offsetHeight;
      var s3 = Math.min((vw - 2 * lat) / ancho, (vh - t - 22) / alto);
      F.final = { s: s3, x: (vw - ancho * s3) / 2, y: t + 8 };
    }
    function pintaPrimera() { pin.classList.add('medida'); }
    // Se mezcla el punto de la agenda que queda en el centro, no la esquina: asi el zoom va recto.
    function entre(A, B, t) {
      var s = Math.exp(mezcla(Math.log(A.s), Math.log(B.s), t));
      var cx = mezcla((vw / 2 - A.x) / A.s, (vw / 2 - B.x) / B.s, t);
      var cy = mezcla((vh / 2 - A.y) / A.s, (vh / 2 - B.y) / B.s, t);
      return { s: s, x: vw / 2 - cx * s, y: vh / 2 - cy * s };
    }
    function pintar(p) {
      var c;
      pintaPrimera();
      if (p < 0.13) c = entre(F.asoma, F.entera, suave(tramo(0, 0.09, p)));
      else if (p < 0.76) c = entre(F.entera, F.tinte, suave(tramo(0.13, 0.27, p)));
      else c = entre(F.tinte, F.final, suave(tramo(0.76, 0.9, p)));
      camara.style.transform = 'translate3d(' + c.x.toFixed(2) + 'px,' + c.y.toFixed(2) + 'px,0) scale(' + c.s.toFixed(4) + ')';

      var sale = tramo(0, 0.05, p);
      heroe.style.opacity = (1 - sale).toFixed(3);
      heroe.style.transform = 'translateY(' + (-sale * 44).toFixed(1) + 'px)';
      heroe.style.visibility = sale >= 1 ? 'hidden' : 'visible';

      blanco.style.opacity = (tramo(0.16, 0.25, p) * (1 - tramo(0.78, 0.86, p))).toFixed(3);
      fijar(agenda, '--enf', 1 - tramo(0.15, 0.24, p) * (1 - tramo(0.8, 0.9, p)));
      fijar(tinte, '--cambio', tramo(0.33, 0.38, p));
      fijar(tinte, '--corte', suave(tramo(0.37, 0.41, p)));
      fijar(tinte, '--vacia', suave(tramo(0.42, 0.51, p)));
      fijar(dentro, '--cae', suave(tramo(0.56, 0.65, p)));

      var n = p < 0.27 ? 0 : p < 0.34 ? 1 : p < 0.45 ? 2 : p < 0.57 ? 3 : 4;
      if (n !== ultima) {
        ultima = n;
        lineas.forEach(function (li, i) {
          li.classList.toggle('vista', i < n - 1);
          li.classList.toggle('actual', i === n - 1);
        });
      }
      notas.style.opacity = (1 - tramo(0.74, 0.78, p)).toFixed(3);
      fin.style.opacity = tramo(0.87, 0.93, p).toFixed(3);
    }
    escenas.push({ pin: pin, escenario: esc, medir: medir, pintar: pintar, actual: 0 });
  }

  /* ------------------------------------------------------------ 23:40 */
  var chatLibre = false;
  var ajustarChat = function () {};
  function escenaNoche() {
    var pin = $('[data-escena="noche"]');
    if (!pin) return;
    var esc = $('.noche-escenario', pin), texto = $('.noche-texto', pin), chat = $('#chat', pin), lista = $('#chat-lista', pin);
    var mensajes = $$('.msg[data-en]', pin);
    var dx = 0, dy = 0, k = 1;

    ajustarChat = function () {
      var ultimo = null;
      $$('.msg', lista).forEach(function (m) { if (!m.hasAttribute('data-en') || m.classList.contains('visto')) ultimo = m; });
      var fondo = ultimo ? ultimo.offsetTop + ultimo.offsetHeight + 12 : 0;
      lista.style.transform = 'translateY(' + Math.min(0, chat.clientHeight - fondo) + 'px)';
    };
    function medir() {
      texto.style.transform = 'none';
      var r = texto.getBoundingClientRect(), e = esc.getBoundingClientRect();
      var ancho = esc.clientWidth, alto = esc.clientHeight;
      k = ancho < 735 ? 1.25 : Math.min(1.5, (ancho * 0.8) / r.width);
      // El bloque de texto arranca en el centro de la pantalla, solo, y luego deja sitio al movil.
      dx = ancho < 735 ? 0 : (e.left + ancho / 2) - (r.left + (r.width * k) / 2);
      dy = (e.top + alto / 2) - (r.top + r.height / 2) - (ancho < 735 ? 0 : 0);
      texto.style.transformOrigin = ancho < 735 ? '50% 50%' : '0 50%';
      ajustarChat();
    }
    function pintar(p) {
      var a = suave(tramo(0.05, 0.2, p));
      fijar(pin, '--a', a);
      var f = 1 - a;
      texto.style.transform = 'translate3d(' + (dx * f).toFixed(1) + 'px,' + (dy * f).toFixed(1) + 'px,0) scale(' + (1 + (k - 1) * f).toFixed(3) + ')';
      var cambio = false;
      mensajes.forEach(function (m) {
        var ver = chatLibre || p >= parseFloat(m.getAttribute('data-en'));
        if (m.classList.contains('visto') !== ver) { m.classList.toggle('visto', ver); cambio = true; }
      });
      if (cambio) ajustarChat();
      pin.classList.toggle('responde', p >= 0.38);
      pin.classList.toggle('apuntada', p >= 0.5);
      pin.classList.toggle('pagada', p >= 0.66);
      pin.classList.toggle('fin', p >= 0.82);
      var minuto = p >= 0.48 ? '41' : '40';
      if (pin.getAttribute('data-minuto') !== minuto) pin.setAttribute('data-minuto', minuto);
    }
    escenas.push({ pin: pin, escenario: esc, medir: medir, pintar: pintar, actual: 0 });
  }

  /* El telefono de la escena es de verdad: quien quiera puede escribirle. Responde la misma
     recepcionista, haciendo de un salon ficticio (edge chispa-recepcionista, con cupo por IP). */
  function chatEnVivo() {
    var form = $('#chat-form');
    if (!form) return;
    var input = $('#chat-input'), lista = $('#chat-lista'), estado = $('#chat-estado');
    var boton = $('button', form);
    var URL_BASE = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
    var CLAVE = 'sb_publishable_7cHF-908rCrGKTaFoYZ4Wg__Znc3kLR';
    var historial = [
      { role: 'user', content: 'Hola, ¿tenéis hueco el sábado para mechas?' },
      { role: 'assistant', content: 'Hola. Con Sofía, el sábado tengo a las 11:30 o a las 17:00. Mechas completas, 1 h 30, 85 €.' },
      { role: 'user', content: 'A las 11:30' },
      { role: 'assistant', content: 'Reservada. Sábado a las 11:30 con Sofía. Te lo recuerdo el viernes.' }
    ];
    var ocupado = false;
    function hora() {
      var d = new Date();
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    function pintar(clase, texto) {
      var p = document.createElement('p');
      p.className = 'msg ' + clase;
      p.textContent = texto;
      var t = document.createElement('time');
      t.textContent = hora();
      p.appendChild(t);
      lista.appendChild(p);
      ajustarChat();
    }
    // Si algo falla, una respuesta honesta: esto es una demo y no debe quedarse mudo.
    function respuestaDeReserva() {
      return 'Ahora mismo no puedo contestar. Prueba en un rato, o escríbenos por WhatsApp al +34 690 79 29 75.';
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (!q || ocupado) return;
      if (!chatLibre) { chatLibre = true; escenas.forEach(function (s) { s.pintado = -1; }); pedir(); }
      input.value = '';
      ocupado = true;
      boton.disabled = true;
      pintar('suyo', q);
      estado.textContent = 'escribiendo…';
      fetch(URL_BASE + '/functions/v1/chispa-recepcionista', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CLAVE, Authorization: 'Bearer ' + CLAVE },
        body: JSON.stringify({ message: q, history: historial.slice(-8) })
      }).then(function (r) {
        return r.json().then(function (j) { return { ok: r.ok, j: j }; });
      }).then(function (res) {
        var texto = '';
        if (res.ok && res.j && res.j.reply) texto = String(res.j.reply).replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
        else if (res.j && res.j.error === 'rate_limit_exceeded') texto = 'Has llegado al límite de la prueba. Sigue en la demo completa.';
        else texto = respuestaDeReserva();
        pintar('mio', texto);
        historial.push({ role: 'user', content: q }, { role: 'assistant', content: texto });
      }).catch(function () {
        pintar('mio', respuestaDeReserva());
      }).then(function () {
        ocupado = false;
        boton.disabled = false;
        estado.textContent = 'en línea';
      });
    });
  }

  function audioDeLlamada() {
    var boton = $('#escuchar'), audio = $('#audio-voz'), tiempo = $('#escuchar-tiempo');
    if (!boton || !audio) return;
    function cuenta(s) { return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
    boton.addEventListener('click', function () {
      if (audio.paused) audio.play().catch(function () { boton.setAttribute('aria-pressed', 'false'); });
      else audio.pause();
    });
    audio.addEventListener('play', function () { boton.setAttribute('aria-pressed', 'true'); });
    audio.addEventListener('pause', function () { boton.setAttribute('aria-pressed', 'false'); });
    audio.addEventListener('timeupdate', function () {
      if (audio.duration) tiempo.textContent = cuenta(Math.max(0, audio.duration - audio.currentTime));
    });
    audio.addEventListener('ended', function () {
      audio.currentTime = 0;
      if (audio.duration) tiempo.textContent = cuenta(audio.duration);
    });
  }

  /* ------------------------------------------------------------ reservas */
  function escenaPortal() {
    var pin = $('[data-escena="portal"]');
    if (!pin) return;
    var esc = $('.portal-escenario', pin);
    var preguntas = $$('.portal-preguntas li', pin), pasos = $$('.pt-paso', pin);
    var ultimo = -1;
    function pintar(p) {
      var n = Math.min(preguntas.length - 1, Math.floor(p / 0.19));
      if (n !== ultimo) {
        ultimo = n;
        preguntas.forEach(function (li, i) { li.classList.toggle('activa', i === n); li.classList.toggle('pasada', i < n); });
        pasos.forEach(function (d, i) { d.classList.toggle('activo', i === n); d.classList.toggle('pasado', i < n); });
      }
      pin.classList.toggle('fin', p >= 0.8);
    }
    escenas.push({ pin: pin, escenario: esc, medir: function () {}, pintar: pintar, actual: 0 });
  }

  /* ------------------------------------------------------------ señal */
  function escenaSenal() {
    var pin = $('[data-escena="senal"]');
    if (!pin) return;
    var esc = $('.senal-escenario', pin);
    function pintar(p) {
      var n = p < 0.32 ? '1' : p < 0.64 ? '2' : '3';
      if (pin.getAttribute('data-paso') !== n) pin.setAttribute('data-paso', n);
    }
    escenas.push({ pin: pin, escenario: esc, medir: function () {}, pintar: pintar, actual: 0 });
  }

  /* ------------------------------------------------------------ cambiarse: los numeros suben al entrar */
  function escenaCambio() {
    var pin = $('[data-escena="cambio"]');
    if (!pin) return;
    var cifras = $$('[data-cuenta]', pin);
    escenas.push({
      pin: pin, escenario: pin, medir: function () {},
      avance: function (r) { return tramo(window.innerHeight * 0.92, window.innerHeight * 0.42, r.top); },
      pintar: function (p) {
        var e = 1 - Math.pow(1 - p, 3);
        cifras.forEach(function (c) { c.textContent = Math.round(parseInt(c.getAttribute('data-cuenta'), 10) * e); });
      },
      actual: 0
    });
  }

  /* ------------------------------------------------------------ todo lo demas: la palabra manda */
  function todoLoDemas() {
    var rejilla = $('[data-todo]');
    if (!rejilla || !('IntersectionObserver' in window)) return;
    var items = $$('.todo-item', rejilla), objetos = $$('.objeto', rejilla);
    function activar(nombre) {
      items.forEach(function (i) { i.classList.toggle('activo', i.getAttribute('data-objeto') === nombre); });
      objetos.forEach(function (o) { o.classList.toggle('activo', o.getAttribute('data-objeto') === nombre); });
    }
    var vigia = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) { if (en.isIntersecting) activar(en.target.getAttribute('data-objeto')); });
      // En el movil el objeto va fijo arriba: la linea que manda baja para que la palabra activa se vea.
    }, { rootMargin: window.innerWidth < 735 ? '-62% 0px -30% 0px' : '-46% 0px -46% 0px' });
    items.forEach(function (i) { vigia.observe(i); });
  }

  /* ------------------------------------------------------------ arranque */
  function medirTodo() {
    escenas.forEach(function (e) { e.medir(); e.pintado = -1; });
    pedir();
  }
  chatEnVivo();
  audioDeLlamada();
  todoLoDemas();
  if (W.movimiento()) {
    escenaAgenda();
    escenaNoche();
    escenaPortal();
    escenaSenal();
    escenaCambio();
    medirTodo();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', medirTodo);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(medirTodo);
  }
})();

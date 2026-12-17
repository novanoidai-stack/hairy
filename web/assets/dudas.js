/* Mecha · "¿Dudas?": la conversacion con la asistente de la web (edge chispa-dudas-demo, modo
   landing, con cupo por IP). Conoce el producto y los precios. Se presenta como lo que es: una IA.
   Sale cuando el visitante ya ha pasado el heroe: en la primera pantalla solo manda el boton. */
(function () {
  'use strict';
  var URL_BASE = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
  var CLAVE = 'sb_publishable_7cHF-908rCrGKTaFoYZ4Wg__Znc3kLR';
  if (document.getElementById('dudas-boton')) return;

  var boton = document.createElement('button');
  boton.id = 'dudas-boton';
  boton.className = 'dudas-boton';
  boton.type = 'button';
  boton.textContent = '¿Dudas?';

  var panel = document.createElement('section');
  panel.className = 'dudas-panel';
  panel.setAttribute('aria-label', 'Dudas sobre Mecha');
  panel.innerHTML =
    '<div class="dudas-cabecera"><div><b>¿Dudas?</b><small>Te contesta al momento la IA de Mecha. Si prefieres una persona, <a href="https://wa.me/34690792975" target="_blank" rel="noopener">escríbenos por WhatsApp</a>.</small></div>' +
    '<button class="dudas-cerrar" type="button" aria-label="Cerrar"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2 2 12"/></svg></button></div>' +
    '<div class="dudas-cuerpo" role="log"></div>' +
    '<div class="dudas-sugerencias"><button type="button">¿Cuánto cuesta?</button><button type="button">¿En qué se diferencia de Booksy?</button><button type="button">¿Migráis mis clientes?</button></div>' +
    '<p class="dudas-error" hidden></p>' +
    '<form class="dudas-entrada"><label class="solo-lector" for="dudas-pregunta">Escribe tu duda</label><input id="dudas-pregunta" type="text" autocomplete="off" maxlength="500" placeholder="Escribe tu duda"><button type="submit">Enviar</button></form>';
  document.body.appendChild(boton);
  document.body.appendChild(panel);

  var cuerpo = panel.querySelector('.dudas-cuerpo'), form = panel.querySelector('form'), input = panel.querySelector('input');
  var enviar = panel.querySelector('form button'), error = panel.querySelector('.dudas-error'), sugerencias = panel.querySelector('.dudas-sugerencias');
  var historial = [], saludado = false, ocupado = false;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  // El texto del modelo nunca entra sin escapar, y los enlaces solo pueden ir a sitios de confianza.
  function formato(s) {
    return esc(s)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, texto, url) {
        return /^(https:\/\/(www\.)?mechaa\.es|https:\/\/wa\.me\/|\/|[a-z0-9-]+\.html)/i.test(url) ? '<a href="' + url + '">' + texto + '</a>' : texto;
      })
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\n/g, '<br>');
  }
  function mensaje(clase, html) {
    var d = document.createElement('div');
    d.className = 'dudas-msg' + (clase ? ' ' + clase : '');
    d.innerHTML = html;
    cuerpo.appendChild(d);
    cuerpo.scrollTop = cuerpo.scrollHeight;
    return d;
  }
  function abrir() {
    panel.classList.add('abierto');
    boton.classList.remove('visible');
    if (!saludado) { saludado = true; mensaje('', 'Hola. Soy Chispa, la IA de Mecha. Pregúntame lo que quieras sobre el programa, los precios o cómo cambiarte.'); }
    setTimeout(function () { input.focus(); }, 60);
  }
  function cerrar() { panel.classList.remove('abierto'); medir(); }
  boton.addEventListener('click', abrir);
  panel.querySelector('.dudas-cerrar').addEventListener('click', cerrar);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel.classList.contains('abierto')) { cerrar(); boton.focus(); } });
  sugerencias.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b && !ocupado) preguntar(b.textContent);
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = input.value.trim();
    if (q && !ocupado) preguntar(q);
  });
  function preguntar(q) {
    input.value = '';
    error.hidden = true;
    ocupado = true;
    enviar.disabled = true;
    sugerencias.hidden = true;
    mensaje('yo', esc(q));
    var espera = mensaje('', '…');
    fetch(URL_BASE + '/functions/v1/chispa-dudas-demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CLAVE, Authorization: 'Bearer ' + CLAVE },
      body: JSON.stringify({ duda: q, modo: 'landing', history: historial.slice(-8) })
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (res) {
      espera.remove();
      if (!res.ok || !res.j || !res.j.reply) {
        error.textContent = (res.j && res.j.message) || 'Ahora mismo no puedo contestar. Escríbenos por WhatsApp al +34 690 79 29 75.';
        error.hidden = false;
        return;
      }
      historial.push({ role: 'user', content: q }, { role: 'assistant', content: res.j.reply });
      mensaje('', formato(res.j.reply));
    }).catch(function () {
      espera.remove();
      error.textContent = 'Sin conexión. Prueba otra vez o escríbenos por WhatsApp.';
      error.hidden = false;
    }).then(function () {
      ocupado = false;
      enviar.disabled = false;
    });
  }
  var pendiente = false;
  function medir() {
    pendiente = false;
    if (panel.classList.contains('abierto')) return;
    // En el movil las escenas llenan la pantalla: el boton espera a que acaben para no tapar nada.
    var precios = document.getElementById('precios');
    var desde = window.innerWidth < 735 && precios ? precios.offsetTop - window.innerHeight : window.innerHeight * 0.7;
    boton.classList.toggle('visible', window.scrollY > desde);
  }
  window.addEventListener('scroll', function () {
    if (!pendiente) { pendiente = true; window.requestAnimationFrame(medir); }
  }, { passive: true });
  medir();
})();

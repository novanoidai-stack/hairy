/* Mecha · elegir la contrasena. Aqui llega quien abre un correo nuestro:
     #invitacion=<codigo>             le han invitado a un equipo (edge abrir-invitacion)
     #recuperar=<codigo>.<caduca>     ha olvidado la suya (edge send-reset)
     #access_token=...                lo mismo, por el correo de reserva de Supabase
   Sin uno de los tres no hay formulario, aunque haya una sesion abierta en este navegador: guardaria la
   contrasena en la cuenta de quien la dejo puesta. */
(function () {
  var api = window.MechaAPI;
  var $ = function (id) { return document.getElementById(id); };
  var hash = window.__mechaHashInicial || window.location.hash || '';
  var parte = function (clave) { return (new RegExp('[#&]' + clave + '=([^&]+)').exec(hash) || [])[1] || ''; };
  var invitacion = parte('invitacion');
  var recuperar = parte('recuperar').split('.');

  var negocio = window.MechaMarca ? window.MechaMarca.slug(new URLSearchParams(window.location.search).get('negocio')) : null;
  var entrada = 'acceso.html' + (negocio ? '?negocio=' + negocio : '');
  document.querySelectorAll('[data-entrada]').forEach(function (a) { a.href = entrada; });
  if (negocio) window.MechaMarca.poner(negocio);

  function textos(estado, titulo, texto) {
    document.querySelector('#' + estado + ' .auth-h').textContent = titulo;
    document.querySelector('#' + estado + ' .auth-p').textContent = texto;
  }
  function show(estado) {
    ['stateLoading', 'stateInvalid', 'stateForm'].forEach(function (e) { $(e).hidden = e !== estado; });
  }

  var CERRADO = {
    caducada: ['La invitación ha caducado', 'Duran una semana. Pide a quien te invitó que te la envíe otra vez, desde Equipo.'],
    usada: ['Tu cuenta ya está lista', 'Ya elegiste tu contraseña: entra con ella y con tu correo.'],
    no_valida: invitacion
      ? ['Esta invitación no vale', 'Ábrela otra vez desde el correo. Si sigue igual, pide a quien te invitó que te la envíe de nuevo, desde Equipo.']
      : ['Este enlace ya no vale', 'Dura una hora y sirve una sola vez. Pide otro en la pantalla de entrar, en «¿Olvidaste tu contraseña?».'],
    network: ['No hay conexión', 'Compruébala y vuelve a abrir el enlace del correo.']
  };
  function cerrar(motivo) {
    var t = CERRADO[motivo] || CERRADO.network;
    textos('stateInvalid', t[0], t[1]);
    show('stateInvalid');
  }

  var AVISO = {
    leaked_password: 'Esa contraseña ha aparecido en filtraciones de otras webs. Elige otra.',
    weak_password: 'Esa contraseña es demasiado fácil. Prueba con una más larga.',
    network: 'No hay conexión. Inténtalo otra vez.',
    no_guardada: 'No se ha podido guardar. Inténtalo otra vez.'
  };

  var guardar;
  function preguntar(comoSeGuarda) { guardar = comoSeGuarda; show('stateForm'); }

  if (!api) {
    cerrar('network');
  } else if (invitacion) {
    api.invitacion(invitacion).then(function (r) {
      if (!r.ok) { cerrar(r.error); return; }
      textos('stateForm', 'Elige tu contraseña', 'Con ella y con tu correo entrarás en ' + (r.negocio || 'Mecha') + '. Mínimo 8 caracteres.');
      $('correo').value = r.correo;
      $('campoCorreo').hidden = false;
      $('saveBtn').textContent = 'Entrar';
      preguntar(function (contrasena) { return api.aceptarInvitacion(invitacion, r.correo, contrasena); });
    });
  } else if (recuperar[0]) {
    // La hora de caducar va en el enlace para decirlo antes de que nadie escriba nada.
    if (Number(recuperar[1]) * 1000 < Date.now()) cerrar('no_valida');
    else preguntar(function (contrasena) { return api.cambiarContrasena(contrasena, recuperar[0]); });
  } else if (parte('access_token')) {
    // La sesion tiene que ser la del enlace, y no la que hubiera antes.
    api.getSession().then(function (s) {
      if (s && s.access_token === parte('access_token')) preguntar(function (contrasena) { return api.cambiarContrasena(contrasena); });
      else cerrar('no_valida');
    });
  } else {
    cerrar('no_valida');
  }

  function msg(texto) { var el = $('formMsg'); el.className = 'auth-msg' + (texto ? ' show err' : ''); el.textContent = texto || ''; }
  document.querySelector('.pw-toggle').addEventListener('click', function () {
    var ver = $('pw1').type === 'password';
    $('pw1').type = $('pw2').type = ver ? 'text' : 'password';
    this.textContent = ver ? 'Ocultar' : 'Ver';
  });

  document.querySelector('#stateForm form').addEventListener('submit', function (e) {
    e.preventDefault();
    var boton = $('saveBtn');
    if (boton.disabled) return;
    msg();
    var contrasena = $('pw1').value;
    if (contrasena.length < 8) { msg('La contraseña necesita al menos 8 caracteres.'); return; }
    if (contrasena.length > 72) { msg('La contraseña puede tener como mucho 72 caracteres.'); return; }
    if (contrasena !== $('pw2').value) { msg('Las dos contraseñas no coinciden.'); return; }
    var antes = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Guardando…';
    guardar(contrasena).then(function (fallo) {
      if (!fallo) {
        // Acaba de entrar: la pagina de acceso le lleva a su sitio sin volver a preguntarle.
        try { sessionStorage.setItem('mecha_recien', '1'); } catch (err) {}
        window.location.replace(entrada);
        return;
      }
      boton.disabled = false;
      boton.textContent = antes;
      if (AVISO[fallo]) msg(AVISO[fallo]);
      else cerrar(fallo);
    });
  });
})();

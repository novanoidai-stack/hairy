/* Mecha · restablecer la contraseña y activar la cuenta de un trabajador invitado.
   Fuera del HTML para que la CSP no necesite unsafe-inline. */
(function () {
  var api = window.MechaAPI;
  var $ = function (id) { return document.getElementById(id); };

  function msg(el, type, text) { if (!el) return; el.className = 'auth-msg show ' + type; el.textContent = text; }
  function clearMsg(el) { if (el) { el.className = 'auth-msg'; el.textContent = ''; } }

  function show(state) {
    $('stateLoading').hidden = state !== 'loading';
    $('stateInvalid').hidden = state !== 'invalid';
    $('stateForm').hidden = state !== 'form';
  }

  if (!api) { show('invalid'); return; }

  // Esta misma pantalla sirve para dos cosas: recuperar una contraseña olvidada
  // y ACTIVAR la cuenta de un trabajador recién invitado (?bienvenida=1). El
  // enlace de invitación aterriza aquí a propósito: antes iba a acceso.html, que
  // lo trataba como un login normal y nunca pedía contraseña, así que el
  // trabajador entraba una vez y ya no podía volver a entrar jamás.
  // Supabase deja `type=invite` en el hash cuando el enlace es una invitación.
  var hashInicial = window.__mechaHashInicial || window.location.hash || '';
  var esBienvenida = hashInicial.indexOf('type=invite') !== -1
    || window.location.search.indexOf('bienvenida=1') !== -1;
  if (esBienvenida) {
    document.title = 'Mecha | Activa tu cuenta';
    var hLoad = document.querySelector('#stateLoading .auth-h');
    if (hLoad) hLoad.textContent = 'Activa tu cuenta';
    var hForm = document.querySelector('#stateForm .auth-h');
    if (hForm) hForm.textContent = 'Elige tu contraseña';
    var pForm = document.querySelector('#stateForm .auth-p');
    if (pForm) pForm.textContent = 'Con este correo y esta contraseña entrarás en Mecha a partir de ahora. Mínimo 8 caracteres.';
    var hInv = document.querySelector('#stateInvalid .auth-h');
    if (hInv) hInv.textContent = 'Este enlace ya no vale';
    var pInv = document.querySelector('#stateInvalid .auth-p');
    if (pInv) pInv.textContent = 'La invitación caducó o ya se usó. Pide a tu salón que te la reenvíe desde Ajustes → Accesos y roles.';
  }

  // La sesion de recuperacion llega en el hash del enlace del correo. El cliente
  // (detectSessionInUrl) la procesa y dispara PASSWORD_RECOVERY. Mostramos el
  // formulario en cuanto haya sesion; si en unos segundos no hay nada, el enlace
  // no es valido o ya caduco.
  var revealed = false;
  function reveal() { if (revealed) return; revealed = true; show('form'); }

  if (api.onAuth) {
    api.onAuth(function (event) {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || event === 'USER_UPDATED') reveal();
    });
  }
  if (api.getSession) {
    api.getSession().then(function (s) { if (s) reveal(); });
  }
  setTimeout(function () { if (!revealed) show('invalid'); }, 3500);

  // Guardar nueva contrasena.
  var saveBtn = $('saveBtn'), formMsg = $('formMsg');
  if (saveBtn) {
    saveBtn.addEventListener('click', function () {
      clearMsg(formMsg);
      var pw1 = ($('pw1').value || '');
      var pw2 = ($('pw2').value || '');
      if (pw1.length < 8) { msg(formMsg, 'err', 'La contraseña necesita al menos 8 caracteres.'); return; }
      if (pw1 !== pw2) { msg(formMsg, 'err', 'Las dos contraseñas no coinciden.'); return; }
      saveBtn.disabled = true;
      var prev = saveBtn.textContent; saveBtn.textContent = 'Guardando...';
      api.updatePassword(pw1).then(function (r) {
        if (r.error) {
          msg(formMsg, 'err', 'No se pudo guardar. Pide un enlace nuevo e inténtalo otra vez.');
          saveBtn.disabled = false; saveBtn.textContent = prev;
          return;
        }
        msg(formMsg, 'ok', esBienvenida
          ? 'Cuenta activada. Ya puedes entrar con tu correo y esta contraseña...'
          : 'Contraseña actualizada. Te llevamos a iniciar sesión...');
        if (api.signOut) api.signOut();
        setTimeout(function () { window.location.href = 'acceso.html'; }, 1800);
      });
    });
  }
})();

document.querySelectorAll('form').forEach(function (f) {
  f.addEventListener('submit', function (e) { e.preventDefault(); });
});

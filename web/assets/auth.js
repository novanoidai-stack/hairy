/* Mecha - capa de datos del sitio publico.
   Requiere cargar antes el UMD de supabase-js:
   <script src="/assets/vendor/supabase-2.45.4.js"></script>
   Usa la publishable key (`sb_publishable_...`, publica por diseno, sustituye a la
   anon heredada). El destino de la app ("el software") se puede sobreescribir
   con window.MECHA_APP_URL antes de cargar este script. */
(function () {
  var SUPABASE_URL = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_7cHF-908rCrGKTaFoYZ4Wg__Znc3kLR';
  var APP_URL = window.MECHA_APP_URL || '/app';

  if (!window.supabase || !window.supabase.createClient) {
    console.error('[Mecha] supabase-js no esta cargado. Anade el script UMD antes de auth.js');
    return;
  }

  var client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  // negocio_id derivado igual que en la app (login.tsx): nombre_negocio + sufijo
  function slugNegocio(nombreNegocio) {
    var base = (nombreNegocio || 'salon').toLowerCase().trim().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
    var rnd = Math.random().toString(36).slice(2, 7);
    return (base || 'salon') + '_' + rnd;
  }

  // Inserta una solicitud (lead) via RPC para seguridad y rate limiting. Devuelve { error }.
  async function insertSolicitud(payload) {
    try {
      var res = await client.rpc('crear_solicitud_publica', {
        p_tipo: payload.tipo,
        p_nombre: payload.nombre,
        p_salon: payload.salon,
        p_email: payload.email,
        p_telefono: payload.telefono,
        p_num_profesionales: payload.num_profesionales ? String(payload.num_profesionales) : null,
        p_herramienta_actual: payload.herramienta_actual,
        p_nota: payload.nota,
        p_fecha_preferida: payload.fecha_preferida,
        p_hora_preferida: payload.hora_preferida,
        p_meta: payload.meta || {}
      });
      if (res.error) {
        client.rpc('registrar_error_cliente', {
          p_mensaje: String(res.error.message || res.error),
          p_ruta: (location.pathname + location.search).slice(0, 200),
          p_pila: 'crear_solicitud_publica error',
          p_origen: 'landing',
          p_navegador: navigator.userAgent.slice(0, 200),
          p_tipo: 'operativo'
        }).then(function(){}, function(){});
      }
      return { error: res.error || null };
    } catch (e) {
      client.rpc('registrar_error_cliente', {
        p_mensaje: String(e && e.message || e || 'Excepcion insertSolicitud landing'),
        p_ruta: (location.pathname + location.search).slice(0, 200),
        p_pila: String(e && e.stack || '').slice(0, 2000),
        p_origen: 'landing',
        p_navegador: navigator.userAgent.slice(0, 200),
        p_tipo: 'excepcion'
      }).then(function(){}, function(){});
      return { error: e };
    }
  }

  function signupErrorMessage(code) {
    switch (code) {
      case 'email_exists': return 'Ese correo ya tiene una cuenta. Inicia sesion.';
      case 'invalid_email': return 'El correo no parece valido. Revisalo.';
      case 'invalid_email_domain': return 'El dominio de este correo electrónico no es válido o no existe.';
      case 'phone_limit_reached': return 'Este número de teléfono ya ha superado el límite de 2 cuentas permitidas.';
      case 'weak_password': return 'La contrasena necesita al menos 8 caracteres.';
      case 'leaked_password': return 'Esa contrasena aparece en filtraciones publicas de otros sitios. Elige otra distinta para proteger tu salon.';
      case 'missing_fields': return 'Completa el nombre del salon y tu nombre.';
      case 'demasiados_intentos': return 'Se han creado varias cuentas desde aqui hace muy poco. Espera un rato e intentalo de nuevo, o escribenos a contacto@mechaa.es.';
      case 'network': return 'No se pudo conectar. Revisa tu conexion e intentalo de nuevo.';
      default: return 'No se pudo crear la cuenta. Intentalo de nuevo en un momento.';
    }
  }

  // Crea cuenta gratis (plan free) ya CONFIRMADA via Edge Function signup-free.
  // No envia correo de confirmacion (evita el rate limit del mailer) y deja la
  // sesion lista en el navegador para entrar directo a la demo / al software.
  // Devuelve { error, needsConfirmation, needsManualLogin?, session? }.
  async function signUpFree(d) {
    try {
      var res = await fetch(SUPABASE_URL + '/functions/v1/signup-free', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + SUPABASE_ANON_KEY
        },
        body: JSON.stringify({
          email: d.email, password: d.password,
          nombre: d.nombre || '', salon: d.salon || '', telefono: d.telefono || ''
        })
      });
      var body = {};
      try { body = await res.json(); } catch (e) {}
      if (!res.ok || !body.ok) {
        var code = (body && body.error) || 'error';
        client.rpc('registrar_error_cliente', {
          p_mensaje: 'signup-free falló: ' + code,
          p_ruta: (location.pathname + location.search).slice(0, 200),
          p_pila: 'signup-free HTTP ' + res.status,
          p_origen: 'landing',
          p_navegador: navigator.userAgent.slice(0, 200),
          p_tipo: 'operativo'
        }).then(function(){}, function(){});
        return { error: { code: code, message: signupErrorMessage(code) } };
      }
      // Cuenta creada y confirmada: iniciar sesion para tener sesion en el navegador.
      var si = await client.auth.signInWithPassword({ email: d.email, password: d.password });
      if (si.error) {
        // La cuenta existe pero el auto-login fallo: que inicie sesion a mano.
        return { error: null, needsConfirmation: false, needsManualLogin: true };
      }
      return { error: null, needsConfirmation: false, session: si.data && si.data.session };
    } catch (e) {
      client.rpc('registrar_error_cliente', {
        p_mensaje: String(e && e.message || e || 'Excepcion signUpFree landing'),
        p_ruta: (location.pathname + location.search).slice(0, 200),
        p_pila: String(e && e.stack || '').slice(0, 2000),
        p_origen: 'landing',
        p_navegador: navigator.userAgent.slice(0, 200),
        p_tipo: 'excepcion'
      }).then(function(){}, function(){});
      return { error: { code: 'network', message: signupErrorMessage('network') } };
    }
  }

  async function signIn(d) {
    var res = await client.auth.signInWithPassword({ email: d.email, password: d.password });
    return { error: res.error || null, session: res.data && res.data.session };
  }

  var DEMO_VIEWER = { email: 'demo.publico@mecha.app', password: 'MechaDemoView_2026' };
  async function signInDemo() {
    try {
      var res = await client.auth.signInWithPassword(DEMO_VIEWER);
      if (res.error) {
        client.rpc('registrar_error_cliente', {
          p_mensaje: String(res.error.message || res.error),
          p_ruta: (location.pathname + location.search).slice(0, 200),
          p_pila: 'signInDemo error landing',
          p_origen: 'landing',
          p_navegador: navigator.userAgent.slice(0, 200),
          p_tipo: 'operativo'
        }).then(function(){}, function(){});
      }
      return { error: res.error || null, session: res.data && res.data.session };
    } catch (e) {
      client.rpc('registrar_error_cliente', {
        p_mensaje: String(e && e.message || e || 'Excepcion signInDemo landing'),
        p_ruta: (location.pathname + location.search).slice(0, 200),
        p_pila: String(e && e.stack || '').slice(0, 2000),
        p_origen: 'landing',
        p_navegador: navigator.userAgent.slice(0, 200),
        p_tipo: 'excepcion'
      }).then(function(){}, function(){});
      return { error: e };
    }
  }

  // Comprueba si un proveedor externo (p. ej. 'google') esta activado en el
  // proyecto, leyendo /auth/v1/settings. Asi evitamos redirigir a una pagina
  // de error cuando el proveedor todavia no esta configurado.
  async function providerEnabled(name) {
    try {
      var res = await fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_ANON_KEY } });
      if (!res.ok) return false;
      var j = await res.json();
      return !!(j && j.external && j.external[name]);
    } catch (e) { return false; }
  }

  // SSO con Google. Redirige el navegador a Google y vuelve a redirectTo.
  // El proveedor Google debe estar activado en Supabase Auth y la URL de retorno
  // incluida en la allowlist de redirecciones del proyecto. Si aun no esta
  // activado, devuelve { error, disabled:true } sin redirigir.
  async function signInWithGoogle(opts) {
    opts = opts || {};
    var enabled = await providerEnabled('google');
    if (!enabled) {
      return { error: { message: 'provider_disabled' }, disabled: true };
    }
    var redirectTo = opts.redirectTo || (window.location.origin + window.location.pathname);
    var res = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectTo }
    });
    return { error: res.error || null, data: res.data };
  }

  // Suscribe a cambios de sesion (login/logout). Devuelve la subscripcion.
  function onAuth(cb) {
    try {
      var sub = client.auth.onAuthStateChange(function (event, session) { cb(event, session); });
      return sub;
    } catch (e) { return null; }
  }

  async function getSession() {
    var res = await client.auth.getSession();
    return res.data ? res.data.session : null;
  }

  async function signOut() { return client.auth.signOut(); }

  // Envia el correo para restablecer la contrasena. redirectTo es la pagina a la
  // que vuelve el usuario desde el enlace del correo (debe estar en la allowlist
  // de URLs de redireccion del proyecto Supabase). Devuelve { error }.
  async function resetPassword(email, redirectTo) {
    try {
      var opts = redirectTo ? { redirectTo: redirectTo } : undefined;
      var res = await client.auth.resetPasswordForEmail(email, opts);
      return { error: res.error || null };
    } catch (e) {
      return { error: e };
    }
  }

  function llamar(funcion, cuerpo) {
    return fetch(SUPABASE_URL + '/functions/v1/' + funcion, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify(cuerpo)
    });
  }

  // Envia el correo para poner una contrasena nueva (edge send-reset). Ademas -decision de producto-
  // indica si el correo NO tiene cuenta. Devuelve { ok, status, exists, sent, error }.
  async function sendReset(email) {
    try {
      var res = await llamar('send-reset', { email: email });
      var body = {};
      try { body = await res.json(); } catch (e) {}
      return {
        ok: res.ok,
        status: res.status,
        exists: body.exists,
        sent: body.sent,
        error: body.error || null,
      };
    } catch (e) {
      return { ok: false, status: 0, exists: undefined, sent: false, error: e };
    }
  }

  // Misma proteccion que en el alta, tambien al CAMBIAR la contrasena (el alta
  // la comprueba en el servidor; aqui no hay servidor de por medio, asi que se
  // hace en el navegador). K-anonimato: solo salen 5 caracteres del hash SHA-1,
  // nunca la contrasena. Si el servicio falla, no se bloquea el cambio.
  async function contrasenaFiltrada(password) {
    try {
      if (!window.crypto || !window.crypto.subtle) return false;
      var datos = new TextEncoder().encode(password);
      var hash = await window.crypto.subtle.digest('SHA-1', datos);
      var hex = Array.prototype.map
        .call(new Uint8Array(hash), function (b) { return ('0' + b.toString(16)).slice(-2); })
        .join('').toUpperCase();
      var res = await fetch('https://api.pwnedpasswords.com/range/' + hex.slice(0, 5), {
        headers: { 'Add-Padding': 'true' }
      });
      if (!res.ok) return false;
      var cuerpo = await res.text();
      var sufijo = hex.slice(5);
      return cuerpo.split('\n').some(function (linea) {
        var partes = linea.trim().split(':');
        return partes[0] === sufijo && Number(partes[1]) > 0;
      });
    } catch (e) {
      return false;
    }
  }

  // Lo que hay detras del enlace de una invitacion: { ok, correo, negocio } o { error }. Mirar no lo gasta.
  async function invitacion(codigo) {
    try { return await (await llamar('abrir-invitacion', { codigo: codigo })).json(); } catch (e) { return { error: 'network' }; }
  }

  // Estas dos devuelven null si ha ido bien, y si no, el codigo de lo que ha pasado.
  async function aceptarInvitacion(codigo, correo, contrasena) {
    try {
      if (await contrasenaFiltrada(contrasena)) return 'leaked_password';
      var r = await (await llamar('abrir-invitacion', { codigo: codigo, contrasena: contrasena })).json();
      if (!r.ok) return r.error || 'no_guardada';
      // Si esto falla, la contrasena ya esta puesta: la pagina de entrar se la pide y listo.
      await signIn({ email: correo, password: contrasena });
      return null;
    } catch (e) { return 'network'; }
  }

  // Con el codigo del correo, o con la sesion que ya haya abierto el enlace. El codigo se gasta al canjearlo:
  // si luego falla algo, el siguiente intento sigue con esa sesion.
  var canjeado = null;
  async function cambiarContrasena(contrasena, codigo) {
    try {
      if (await contrasenaFiltrada(contrasena)) return 'leaked_password';
      if (codigo && codigo !== canjeado) {
        var v = await client.auth.verifyOtp({ token_hash: codigo, type: 'recovery' });
        if (v.error) return v.error.status >= 400 && v.error.status < 500 && v.error.status !== 429 ? 'no_valida' : 'network';
        canjeado = codigo;
      }
      var r = await client.auth.updateUser({ password: contrasena });
      // Poner la misma de antes no es un fallo.
      if (r.error && r.error.code !== 'same_password') return r.error.code === 'weak_password' ? 'weak_password' : 'no_guardada';
      // La contrasena ya esta puesta: cerrar las demas sesiones no es motivo para tener a nadie esperando.
      await Promise.race([client.auth.signOut({ scope: 'others' }), new Promise(function (r) { setTimeout(r, 3000); })]);
      return null;
    } catch (e) { return 'network'; }
  }

  async function isStaff() {
    try {
      // is_team_member (lista de equipo). OJO: client.rpc NO lanza excepcion en
      // error de Postgres (devuelve {error}); por eso el fallback se decide por
      // res.error, no por catch (el catch solo cubre fallos de red/JS).
      var res = await client.rpc('is_team_member');
      if (!res.error) return res.data === true;
      // is_team_member fallo (p.ej. no existe en la BD): fallback a is_staff.
      var res2 = await client.rpc('is_staff');
      return !res2.error && res2.data === true;
    } catch (e) { return false; }
  }

  // Lee el perfil de la cuenta autenticada (su propia fila en profiles).
  // Devuelve el objeto profile o null si no hay sesion / no existe fila.
  // Campos utiles: plan, negocio_id, nombre, nombre_negocio, telefono, codigo_postal.
  var perfilLeido = null;
  // null puede ser «no tiene ficha» o «no se ha podido leer»: quien pregunta tiene que poder distinguirlo.
  var perfilSinLeer = false;
  async function getProfile() {
    perfilLeido = null;
    perfilSinLeer = false;
    try {
      var s = await client.auth.getUser();
      var uid = s && s.data && s.data.user && s.data.user.id;
      if (!uid) { perfilSinLeer = !!(s && s.error && s.error.name !== 'AuthSessionMissingError'); return null; }
      var res = await client
        .from('profiles')
        .select('id, plan, role, negocio_id, nombre, nombre_negocio, phone, codigo_postal, email, codigo_referido, referido_por, descuento_pct, descuento_referido_aplicado, suscripcion_estado, trial_ends_at')
        .eq('id', uid)
        .maybeSingle();
      if (res.error) { perfilSinLeer = true; return null; }
      perfilLeido = res.data || null;
      return perfilLeido;
    } catch (e) { perfilSinLeer = true; return null; }
  }

  // Actualiza campos del perfil propio (RLS: "Users can update own profile").
  // fields p.ej. { nombre_negocio, telefono, codigo_postal }. Devuelve { error, data }.
  async function updateProfile(fields) {
    try {
      var s = await client.auth.getUser();
      var uid = s && s.data && s.data.user && s.data.user.id;
      if (!uid) return { error: { message: 'no_session' }, data: null };
      var res = await client
        .from('profiles')
        .update(fields)
        .eq('id', uid)
        .select()
        .maybeSingle();
      return { error: res.error || null, data: res.data || null };
    } catch (e) {
      return { error: e, data: null };
    }
  }

  // La cuenta tiene el perfil minimo para entrar al software?
  // Pedimos nombre del negocio + telefono (lo que falta tras Google).
  // Si el usuario es empleado o rol no-propietario, se considera siempre completo.
  function profileComplete(p) {
    if (!p) return false;
    if (p.role && p.role !== 'owner') return true;
    // Una cuenta montada por nosotros no esta a medias: lo que falte (el telefono, los datos de la
    // empresa) lo recuerda la lista del programa, sin cortar el paso.
    if (p.suscripcion_estado === 'exenta') return true;
    var hasNeg = !!(p.nombre_negocio && String(p.nombre_negocio).trim());
    var hasTel = !!(p.phone && String(p.phone).trim());
    return hasNeg && hasTel;
  }

  // Consume una visita de demo (cuenta free: 3 maximo). Devuelve el estado:
  // { allowed, remaining, limit, used, plan, reason } o { allowed:false, reason:'error' }.
  async function useDemoVisit() {
    try {
      var res = await client.rpc('use_demo_visit');
      if (res.error || !res.data) return { allowed: false, remaining: 0, reason: 'error' };
      return res.data;
    } catch (e) { return { allowed: false, remaining: 0, reason: 'error' }; }
  }

  // Consulta cuantas visitas de demo quedan, sin consumir ninguna.
  async function demoVisitsStatus() {
    try {
      var res = await client.rpc('demo_visits_status');
      if (res.error || !res.data) return { allowed: false, remaining: 0, reason: 'error' };
      return res.data;
    } catch (e) { return { allowed: false, remaining: 0, reason: 'error' }; }
  }

  // Estado de acceso de la cuenta, para decidir que ofrece el boton "Acceder".
  // Devuelve: acceso 'completo' (nos lo configuro el staff / suscripcion activa),
  // 'prueba' (trial en curso, con dias restantes) o 'agotado' (prueba terminada).
  async function estadoAcceso() {
    var perfil = await getProfile();
    if (!perfil) return null;
    var estado = perfil.suscripcion_estado || null;
    var finTrial = perfil.trial_ends_at ? new Date(perfil.trial_ends_at) : null;
    var dias = null;
    if (finTrial && !isNaN(finTrial)) {
      // Se redondea hacia arriba: si quedan 28,4 dias, al usuario le quedan 29.
      dias = Math.ceil((finTrial.getTime() - Date.now()) / 86400000);
      if (dias < 0) dias = 0;
    }
    var tipo;
    if (estado === 'activa' || estado === 'activo') tipo = 'completo';
    else if (perfil.plan === 'free') tipo = 'agotado';
    else if (estado === 'prueba') tipo = (dias !== null && dias <= 0) ? 'agotado' : 'prueba';
    else tipo = 'completo';
    return { tipo: tipo, dias: dias, plan: perfil.plan, role: perfil.role, perfil: perfil };
  }

  // El programa arranca con lo que recuerda ese navegador y se recarga si la cuenta dice otra cosa. En uno
  // nuevo se veia un momento como el de una peluqueria con la marca de Mecha; en uno que ya entro en otro
  // negocio, con la del otro. Aqui se deja lo de esta cuenta antes de ir. Las claves son las de
  // lib/negocio/perfil.ts y marca.ts (las ata lib/negocio/entrada.test.ts). Si falla, se apana solo.
  async function prepararPrograma() {
    try {
      var perfil = perfilLeido || await getProfile();
      if (!perfil || !perfil.negocio_id) return;
      var leido = await client.from('negocio_config').select('config').eq('negocio_id', perfil.negocio_id).maybeSingle();
      if (leido.error) return;
      var cfg = (leido.data && leido.data.config) || {};
      localStorage.setItem('mecha:negocio-perfil', JSON.stringify({ tipo: cfg.tipoSalon, tratamiento: cfg.tratamiento, modulos: cfg.modulos }));
      if (cfg.marcaEnPrograma !== true) { localStorage.removeItem('mecha:marca'); return; }
      var m = (await client.rpc('mi_marca')).data;
      if (m && m.slug) localStorage.setItem('mecha:marca', JSON.stringify({ color: m.color, logo: m.logo, nombre: m.nombre, slug: m.slug, icono: m.icono, tema: m.tema }));
    } catch (e) {}
  }

  // Entrar no espera a eso mas de segundo y medio.
  async function goToApp() {
    await Promise.race([prepararPrograma(), new Promise(function (ok) { setTimeout(ok, 1500); })]);
    var qs = new URLSearchParams(window.location.search);
    if (qs.get('next') === 'migrar' || qs.get('migrar') === 'true') {
      window.location.href = APP_URL + '/configuracion?tab=migracion_magica';
    } else if (qs.get('next') === 'red') {
      window.location.href = APP_URL + '/red';
    } else {
      window.location.href = APP_URL + window.location.search;
    }
  }

  window.MechaAPI = {
    client: client,
    APP_URL: APP_URL,
    insertSolicitud: insertSolicitud,
    signUpFree: signUpFree,
    signIn: signIn,
    signInDemo: signInDemo,
    signInWithGoogle: signInWithGoogle,
    providerEnabled: providerEnabled,
    onAuth: onAuth,
    getSession: getSession,
    signOut: signOut,
    resetPassword: resetPassword,
    sendReset: sendReset,
    invitacion: invitacion,
    aceptarInvitacion: aceptarInvitacion,
    cambiarContrasena: cambiarContrasena,
    isStaff: isStaff,
    getProfile: getProfile,
    perfilSinLeer: function () { return perfilSinLeer; },
    updateProfile: updateProfile,
    profileComplete: profileComplete,
    useDemoVisit: useDemoVisit,
    demoVisitsStatus: demoVisitsStatus,
    goToApp: goToApp,
    estadoAcceso: estadoAcceso
  };
})();

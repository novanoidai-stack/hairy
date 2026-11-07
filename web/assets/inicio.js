/* Mecha · lo primero que corre, antes de pintar. Va en un fichero y no en linea para que la CSP
   no necesite unsafe-inline. Hace dos cosas, y las dos tienen que pasar antes del primer fotograma:
   - La vuelta de Google: el SSO aterriza en la Site URL (esta landing) con el access_token en el
     hash. Sin esperar a nada, se pasa a acceso.html (o a la demo) con el hash intacto: alli hay un
     cliente de Supabase que lo recoge. Si esperasemos a cargar el cliente aqui, se veria la landing.
   - Las escenas: html.con-movimiento monta los escenarios fijos del scroll. Sin JS, o con
     prefers-reduced-motion, la pagina se lee entera y en orden. */
(function (d) {
  try {
    if (location.hash.indexOf('access_token') >= 0) {
      var aDemo = false;
      try {
        aDemo = sessionStorage.getItem('mecha_intent_demo') === '1';
        sessionStorage.removeItem('mecha_intent_demo');
      } catch (e) { /* sin sessionStorage: va a acceso */ }
      location.replace((aDemo ? '/demo.html' : '/acceso.html') + location.hash);
      return;
    }
  } catch (e) { /* sigue como una visita normal */ }

  d.classList.add('js');
  if (window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    d.classList.add('con-movimiento');
    // Si el JS de la pagina no llega, se quita el montaje: mejor estatica que congelada a medias.
    setTimeout(function () { if (!window.MechaWeb) d.classList.remove('con-movimiento'); }, 4000);
  }
})(document.documentElement);

/* Mecha · la pagina de entrar y la de la contrasena, con la marca de un negocio (?negocio=<slug>): su logo
   arriba, su icono en la pestana y su tema. Depende de auth.js. */
(function () {
  var raiz = document.documentElement;
  var esWeb = function (u) { return /^https?:/.test(u || ''); };

  function vestir(m) {
    var portada = m.dominio ? 'https://' + m.dominio + '/' : '/app/' + (m.paginas && m.paginas.inicio ? 'inicio' : 'r') + '/' + m.slug;
    var enlace = document.querySelector('.barra-marca');
    enlace.href = portada;
    enlace.setAttribute('aria-label', m.nombre);
    enlace.textContent = '';
    if (esWeb(m.logo)) {
      var logo = new Image();
      logo.alt = '';
      logo.className = 'barra-logo';
      logo.src = m.logo;
      logo.onerror = function () { enlace.textContent = m.nombre; };
      enlace.appendChild(logo);
    } else {
      enlace.textContent = m.nombre;
    }
    document.title = document.title.replace(/^Mecha(?= \|)/, function () { return m.nombre; });
    // El de la pestana y el que queda si alguien guarda esta pagina en la pantalla de inicio.
    if (esWeb(m.icono)) {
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
    return portada;
  }

  window.MechaMarca = {
    // Lo que venga en la direccion, solo si puede ser el de un negocio.
    slug: function (s) { return /^[a-z0-9][a-z0-9-]{1,60}$/.test(s || '') ? s : null; },
    // Hasta saber de quien es no se ensena ninguna marca: ver la de Mecha y que cambie parece un error.
    // `despues(marca, portada)` es para lo que cambia en cada pagina.
    poner: function (slug, despues) {
      var listo = function () { raiz.classList.remove('marca-pendiente'); };
      var cliente = window.MechaAPI && window.MechaAPI.client;
      if (!slug || !cliente) return;
      raiz.classList.add('marca-pendiente');
      setTimeout(listo, 2500);
      cliente.rpc('negocio_contacto_publico', { p_slug: slug }).then(function (r) {
        var m = r && r.data && r.data.marca;
        if (m && m.nombre) {
          var portada = vestir(m);
          if (despues) despues(m, portada);
        }
        listo();
      }, listo);
    }
  };
})();

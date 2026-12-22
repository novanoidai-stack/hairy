// Las reglas de vercel.json (redirecciones y reescrituras, tambien las que dependen del dominio),
// interpretadas como lo hace Vercel. Lo usan el espejo local (scripts/serve-web.mjs) y las pruebas de
// la web propia de los negocios (scripts/vigilantes/web-propia.test.mjs), para que las dos digan lo mismo.
//
// Orden de Vercel: redirecciones, ficheros, reescrituras. Una reescritura que no acaba en un fichero
// vuelve a pasar por las reescrituras.

function cierre(texto, desde) {
  let nivel = 0;
  for (let i = desde; i < texto.length; i++) {
    if (texto[i] === '\\') i++;
    else if (texto[i] === '(') nivel++;
    else if (texto[i] === ')' && --nivel === 0) return i;
  }
  throw new Error(`Parentesis sin cerrar en «${texto}»`);
}

/** De `/app/:pagina(r|club)/:slug` a una expresion con sus nombres. */
export function patron(fuente) {
  let re = '';
  for (let i = 0; i < fuente.length; ) {
    if (fuente[i] === ':') {
      const nombre = /^[a-zA-Z]+/.exec(fuente.slice(i + 1))[0];
      i += nombre.length + 1;
      let grupo = '[^/]+?';
      if (fuente[i] === '(') {
        const fin = cierre(fuente, i);
        grupo = fuente.slice(i + 1, fin);
        i = fin + 1;
      }
      if (fuente[i] === '*') {
        i++;
        re = `${re.replace(/\/$/, '')}(?:/(?<${nombre}>${grupo}(?:/${grupo})*))?`;
      } else re += `(?<${nombre}>${grupo})`;
    } else if (fuente[i] === '(') {
      const fin = cierre(fuente, i);
      re += fuente.slice(i, fin + 1);
      i = fin + 1;
    } else if (fuente[i] === '\\') {
      re += fuente.slice(i, i + 2);
      i += 2;
    } else {
      re += fuente[i].replace(/[\\.+?^${}|[\]]/g, '\\$&');
      i++;
    }
  }
  return new RegExp(`^${re}/?$`);
}

function condiciones(regla, host) {
  const valores = {};
  for (const c of regla.has ?? []) {
    const m = c.type === 'host' ? new RegExp(`^${c.value}$`).exec(host) : null;
    if (!m) return null;
    Object.assign(valores, m.groups);
  }
  for (const c of regla.missing ?? []) if (c.type === 'host' && new RegExp(`^${c.value}$`).test(host)) return null;
  return valores;
}

function aplicar(reglas, host, ruta) {
  for (const regla of reglas) {
    const valores = condiciones(regla, host);
    const m = valores && patron(regla.source).exec(ruta);
    if (m) return { regla, destino: regla.destination.replace(/:([a-zA-Z]+)\*?/g, (todo, n) => ({ ...valores, ...m.groups })[n] ?? (/\*$/.test(todo) ? '' : todo)) };
  }
  return null;
}

/** `hayFichero(ruta)` dice si eso existe en web/. Devuelve { redirige } o { fichero } o null. */
export function resolver(vercel, { host, ruta }, hayFichero) {
  const r = aplicar(vercel.redirects ?? [], host, ruta);
  if (r) return { redirige: r.destino, fijo: !!r.regla.permanent };
  let actual = ruta;
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    if (hayFichero(actual)) return { fichero: actual };
    const s = aplicar(vercel.rewrites ?? [], host, actual);
    if (!s || s.destino === actual) return null;
    actual = s.destino;
  }
  return null;
}

/** Las cabeceras que caen sobre una ruta. En Vercel miran lo que se pidio, no a donde se reescribe. */
export function cabeceras(vercel, { host, ruta }, nombre) {
  return (vercel.headers ?? [])
    .filter((h) => condiciones(h, host) && patron(h.source).test(ruta))
    .flatMap((h) => h.headers.filter((c) => c.key === nombre).map((c) => c.value));
}

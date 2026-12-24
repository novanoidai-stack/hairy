// El HTML de las paginas publicas: el de todos y el que se deja hecho para cada negocio con web propia
// (su titulo, su imagen al compartir, su ficha para los buscadores y la pagina ya pintada).
//
// Aqui no se nombra a Mecha: es la web del negocio.

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Dentro de <script type="application/json"> no se escapa HTML, pero un `</script>` si lo cerraria.
const enJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

const CORTAS = { inicio: '/', reserva: '/reservar', club: '/club', domicilio: '/domicilio' };
const RUTAS_TIENDA = ['tienda', 'cartas', 'productos'];

export function rutaCorta(web, pagina) {
  if (pagina !== 'tienda') return CORTAS[pagina] ?? null;
  const nombre = String(web.paginas?.tienda ?? '').trim().toLowerCase();
  return `/${RUTAS_TIENDA.includes(nombre) ? nombre : 'tienda'}`;
}

const TITULOS = {
  reserva: ['Reserva tu cita', 'Elige servicio, día y hora. Tu cita en un momento.'],
  inicio: ['Inicio', 'Servicios, precios, horario y cómo llegar.'],
  club: ['Club', 'Tus fichas, tus premios y lo que puedes canjear.'],
  tienda: ['Tienda', 'Mira lo que hay y apártalo para recogerlo.'],
  domicilio: ['Barberos a domicilio', 'Pon tu código postal y elige quién va a tu casa.'],
  recorrido: ['Lo nuevo', 'Un paseo de cinco minutos por todo lo nuevo.'],
};

const DE_NEGOCIO = {
  inicio: (w) => [
    [w.nombre, w.ciudad].filter(Boolean).join(' en '),
    w.descripcion || ['Servicios, precios y horario.', w.direccion, 'Reserva online.'].filter(Boolean).join(' '),
  ],
  reserva: (w) => [`Reserva en ${w.nombre}`, 'Elige servicio, día y hora. Tu cita en un momento.'],
  club: (w) => [`Club de ${w.nombre}`, 'Gana fichas en cada visita y cámbialas por premios.'],
  tienda: (w) => [`${w.paginas?.tienda || 'Tienda'} en ${w.nombre}`, 'Mira lo que hay, apártalo y recógelo en el local.'],
  domicilio: (w) => [`Barberos a domicilio de ${w.nombre}`, 'Pon tu código postal y elige quién va a tu casa.'],
  recorrido: (w) => [`Lo nuevo de ${w.nombre}`, 'Un paseo de cinco minutos por todo lo nuevo. Las pantallas se tocan.'],
  cita: (w) => [`Tu cita en ${w.nombre}`, 'Mira, cambia o cancela tu cita.'],
  pago: (w) => [`Pago en ${w.nombre}`, 'Pago de tu cita.'],
  pagar: (w) => [`Pago en ${w.nombre}`, 'Pago de tu cita.'],
  presupuesto: (w) => [`Presupuesto de ${w.nombre}`, 'Mira tu presupuesto y acéptalo.'],
  contacto: (w) => [`Escribe a ${w.nombre}`, 'Llama o deja un mensaje.'],
  resena: (w) => [`Tu opinión de ${w.nombre}`, 'Cuenta cómo te ha ido.'],
};

const recortar = (s, n = 155) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);

const DIAS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** La ficha del local para los buscadores. Solo dice lo que el negocio tiene puesto. */
export function fichaLocal(w) {
  const url = `https://${w.dominio}/`;
  const tramos = (w.horario ?? []).filter((h) => h.abierto && h.apertura && h.cierre).flatMap((h) => {
    const t = (abre, cierra) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DIAS[h.dia], opens: String(abre).slice(0, 5), closes: String(cierra).slice(0, 5) });
    return h.pausa_inicio && h.pausa_fin ? [t(h.apertura, h.pausa_inicio), t(h.pausa_fin, h.cierre)] : [t(h.apertura, h.cierre)];
  });
  const ficha = {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    '@id': `${url}#local`,
    name: w.nombre,
    url,
    description: w.descripcion || undefined,
    telephone: w.telefono || undefined,
    image: w.compartir || w.logo || undefined,
    logo: w.logo || undefined,
    address: w.direccion ? { '@type': 'PostalAddress', streetAddress: w.direccion, postalCode: w.codigo_postal || undefined, addressLocality: w.ciudad || undefined, addressRegion: w.provincia || undefined, addressCountry: 'ES' } : undefined,
    geo: w.lat != null && w.lng != null ? { '@type': 'GeoCoordinates', latitude: Number(w.lat), longitude: Number(w.lng) } : undefined,
    openingHoursSpecification: tramos.length ? tramos : undefined,
    sameAs: Object.values(w.redes ?? {}).filter(Boolean).length ? Object.values(w.redes).filter(Boolean) : undefined,
    potentialAction: w.paginas?.reservar ? { '@type': 'ReserveAction', target: `https://${w.dominio}/reservar` } : undefined,
    aggregateRating: Number(w.resenas_total) > 0 && Number(w.valoracion) > 0
      ? { '@type': 'AggregateRating', ratingValue: Number(w.valoracion), reviewCount: Number(w.resenas_total) } : undefined,
    makesOffer: (w.servicios ?? []).filter((s) => Number(s.precio) > 0).map((s) => ({
      '@type': 'Offer', price: Number(s.precio), priceCurrency: 'EUR', itemOffered: { '@type': 'Service', name: s.nombre, description: s.descripcion || undefined },
    })),
  };
  if (!ficha.makesOffer.length) delete ficha.makesOffer;
  return ficha;
}

function cabecera({ titulo, descripcion, indexar, canonica, imagen, icono, oscuro, nombre, ficha, idioma }) {
  return [
    `<title>${esc(titulo)}</title>`,
    `<meta name="description" content="${esc(recortar(descripcion))}">`,
    `<meta name="robots" content="${indexar ? 'index, follow, max-image-preview:large' : 'noindex, nofollow'}">`,
    `<meta name="theme-color" content="${oscuro ? '#0B0B0C' : '#FFFFFF'}">`,
    `<meta property="og:title" content="${esc(titulo)}">`,
    `<meta property="og:description" content="${esc(recortar(descripcion))}">`,
    '<meta property="og:type" content="website">',
    nombre && `<meta property="og:site_name" content="${esc(nombre)}">`,
    idioma && `<meta property="og:locale" content="${idioma === 'en' ? 'en_GB' : 'es_ES'}">`,
    canonica && `<link rel="canonical" href="${esc(canonica)}">`,
    canonica && `<meta property="og:url" content="${esc(canonica)}">`,
    imagen && `<meta property="og:image" content="${esc(imagen)}">`,
    imagen && '<meta name="twitter:card" content="summary_large_image">',
    icono ? `<link rel="icon" href="${esc(icono)}">` : '<link rel="icon" href="data:,">',
    icono && `<link rel="apple-touch-icon" href="${esc(icono)}">`,
    nombre && `<meta name="apple-mobile-web-app-title" content="${esc(nombre)}">`,
    ficha && `<script type="application/ld+json">${enJson(ficha)}</script>`,
  ].filter(Boolean).join('\n');
}

const ESQUELETO = '<div class="esqueleto"><i class="esq esq-titulo"></i><i class="esq"></i><i class="esq"></i><i class="esq"></i></div>';

function rellenar(plantilla, valores) {
  const html = plantilla.replace(/\{\{([A-Z_]+)\}\}/g, (todo, clave) => {
    if (!(clave in valores)) throw new Error(`La plantilla pide ${todo} y nadie lo da`);
    return valores[clave];
  });
  return html.replace(/\n{2,}/g, '\n');
}

/** `piezas`: { supabase, css, precargas, js } de esa pagina, que salen del compilador. */
export function paginaDeTodos(plantilla, piezas, pagina) {
  const [titulo, descripcion] = TITULOS[pagina] ?? TITULOS.reserva;
  return rellenar(plantilla, {
    ...piezas, IDIOMA: 'es', RAIZ: '', CUERPO: ESQUELETO, DATOS: '',
    CABECERA: cabecera({ titulo, descripcion, indexar: false }),
    SIN_JS: 'Para reservar necesitas activar JavaScript. También puedes llamar al salón.',
  });
}

/** `web` es lo que devuelve web_negocio() en la base de datos; `cuerpo`, la pagina ya pintada. */
export function paginaDeNegocio(plantilla, piezas, pagina, web, cuerpo) {
  // El nombre publico es opcional: sin el, el titulo es el de todos y no «Reserva en null», y no hay ficha para Google.
  const [titulo, descripcion] = web.nombre ? DE_NEGOCIO[pagina](web) : TITULOS[pagina] ?? TITULOS.reserva;
  const corta = rutaCorta(web, pagina);
  const abierta = pagina === 'inicio' || (pagina === 'reserva' ? web.paginas?.reservar : web.paginas?.[pagina]);
  const oscuro = web.tema === 'oscuro';
  // Solo la portada lleva todos los datos; a las demas les basta saber de quien son.
  const { slug, nombre, logo, color, direccion, telefono, idioma, tema, dominio, icono, paginas } = web;
  const datos = pagina === 'inicio' ? web : { slug, nombre, logo, color, direccion, telefono, idioma, tema, dominio, icono, paginas };
  return rellenar(plantilla, {
    ...piezas,
    IDIOMA: idioma === 'en' ? 'en' : 'es',
    RAIZ: ` data-negocio="${esc(slug)}"${oscuro ? ' data-tema="oscuro"' : ''}`,
    CABECERA: cabecera({
      titulo, descripcion, oscuro, nombre, idioma, icono: icono || logo, imagen: web.compartir || web.fondo || logo,
      // La cita o el pago de alguien no son paginas para un buscador, y una seccion cerrada tampoco. Y hasta
      // que el negocio la estrena (negocio_web.buscadores), ninguna.
      indexar: !!web.buscadores && !!corta && !!abierta, canonica: corta ? `https://${dominio}${corta}` : null,
      ficha: pagina === 'inicio' && web.nombre ? fichaLocal(web) : null,
    }),
    CUERPO: cuerpo || ESQUELETO,
    DATOS: `<script type="application/json" id="datos">${enJson(datos)}</script>`,
    SIN_JS: esc(`Para usar esta página necesitas activar JavaScript.${telefono ? ` También puedes llamar al ${telefono}.` : ''}`),
  });
}

// Debajo del icono caben unas doce letras.
function nombreCorto(nombre) {
  const n = String(nombre ?? '').trim();
  const [una, dos] = n.split(/\s+/);
  return n.length <= 12 ? n : una.length >= 4 ? una : `${una} ${dos ?? ''}`.trim();
}

/** Con esto el club se puede poner en la pantalla del movil con el nombre y el icono del negocio. */
export function manifiesto(web) {
  const oscuro = web.tema === 'oscuro';
  const color = oscuro ? '#0B0B0C' : '#FFFFFF';
  const icono = web.icono || web.logo;
  return {
    name: web.nombre, short_name: nombreCorto(web.nombre), lang: web.idioma === 'en' ? 'en' : 'es',
    start_url: web.paginas?.club ? '/club' : '/inicio', scope: '/', display: 'standalone', background_color: color, theme_color: color,
    icons: icono ? [{ src: icono, sizes: 'any', purpose: 'any' }, { src: icono, sizes: '512x512', purpose: 'maskable' }] : [],
  };
}

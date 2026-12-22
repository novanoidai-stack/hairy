// Las redes del negocio: se escribe el usuario o se pega el enlace, y se guarda el enlace entero del
// perfil (negocio_portal.redes, que solo admite https). Un enlace de otra red o de una publicacion
// suelta se dice en el momento: en su web seria un icono que lleva a otro sitio.

export type Red = 'instagram' | 'tiktok' | 'youtube' | 'twitch' | 'facebook';
export type Redes = Partial<Record<Red, string>>;

interface DatosRed {
  nombre: string;
  ejemplo: string;
  // Donde vive, y los dominios cortos o antiguos que tambien son suyos.
  sitio: string;
  alias?: string[];
  // La direccion de un perfil a partir de su usuario.
  perfil: (usuario: string) => string;
  usuario: RegExp;
  // Primer trozo de la ruta que NO es un usuario: publicaciones, buscador, ayuda.
  suelto: RegExp;
}

const DATOS: Record<Red, DatosRed> = {
  instagram: {
    nombre: 'Instagram', ejemplo: 'tu_usuario', sitio: 'instagram.com',
    perfil: (u) => `https://www.instagram.com/${u}`,
    usuario: /^[a-z0-9._]{1,30}$/i, suelto: /^(p|reel|reels|stories|explore|tv|s|share|accounts|direct)$/i,
  },
  tiktok: {
    nombre: 'TikTok', ejemplo: 'tu_usuario', sitio: 'tiktok.com',
    perfil: (u) => `https://www.tiktok.com/@${u}`,
    usuario: /^[a-z0-9._]{2,24}$/i, suelto: /^(t|v|video|tag|music|discover|foryou|explore|embed)$/i,
  },
  youtube: {
    nombre: 'YouTube', ejemplo: 'tu_canal', sitio: 'youtube.com', alias: ['youtu.be'],
    perfil: (u) => `https://www.youtube.com/@${u}`,
    usuario: /^[\p{L}\p{N}_.\-·]{3,30}$/u, suelto: /^(watch|shorts|playlist|results|feed|embed|live|hashtag|post)$/i,
  },
  twitch: {
    nombre: 'Twitch', ejemplo: 'tu_canal', sitio: 'twitch.tv',
    perfil: (u) => `https://www.twitch.tv/${u}`,
    usuario: /^[a-z0-9_]{3,25}$/i, suelto: /^(videos|directory|clips?|p|settings|downloads|search)$/i,
  },
  facebook: {
    nombre: 'Facebook', ejemplo: 'tu.pagina', sitio: 'facebook.com', alias: ['fb.com', 'fb.me'],
    perfil: (u) => `https://www.facebook.com/${u}`,
    usuario: /^[\p{L}\p{N}.\-]{3,75}$/u, suelto: /^(photo|photo\.php|photos|watch|story\.php|permalink\.php|events|marketplace|sharer|sharer\.php|reel|hashtag|login)$/i,
  },
};

export const REDES = Object.keys(DATOS) as Red[];
export const nombreRed = (r: Red) => DATOS[r].nombre;
export const ejemploRed = (r: Red) => DATOS[r].ejemplo;

const deEsaRed = (host: string, d: DatosRed) => [d.sitio, ...(d.alias ?? [])].some((s) => host === s || host.endsWith(`.${s}`));

/** Lo escrito, a enlace. `null`: vacio, se quita. `error`: que hacer, para ensenarlo tal cual. */
export function enlaceDeRed(red: Red, escrito: string): { enlace: string | null } | { error: string } {
  const d = DATOS[red];
  const texto = escrito.trim();
  if (!texto) return { enlace: null };

  // Con barra o con un dominio detras de un punto es un enlace; un usuario puede llevar puntos (el.local),
  // asi que sin barra solo cuenta como enlace si es el dominio de una red.
  const conSitio = REDES.some((r) => deEsaRed(texto.toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0], DATOS[r]));
  if (!/^https?:\/\//i.test(texto) && !texto.includes('/') && !conSitio) {
    const usuario = texto.replace(/^@+/, '');
    if (!d.usuario.test(usuario)) return { error: `Ese usuario no puede ser de ${d.nombre}. Cópialo de tu perfil o pega el enlace.` };
    return { enlace: encodeURI(d.perfil(usuario)) };
  }

  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto.replace(/^\/+/, '')}`); } catch {
    return { error: `Ese enlace no se entiende. Cópialo desde tu perfil de ${d.nombre}.` };
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile|es-es)\./, '');
  if (!deEsaRed(host, d)) {
    const otra = REDES.find((r) => deEsaRed(host, DATOS[r]));
    return { error: otra ? `Ese enlace es de ${DATOS[otra].nombre}. Ponlo en su casilla.` : `Ese enlace no es de ${d.nombre}.` };
  }
  const trozos = url.pathname.split('/').filter(Boolean).map((t) => { try { return decodeURIComponent(t); } catch { return t; } });
  const primero = trozos[0] ?? '';
  const publicacion = { error: `Ese enlace no es el de tu perfil de ${d.nombre}. Abre tu perfil y copia el de ahí.` };
  if (!primero) return publicacion;

  // Un canal o una pagina sin nombre propio: el identificador es la direccion.
  if (red === 'youtube' && /^(channel|c|user)$/i.test(primero) && trozos[1]) {
    return { enlace: encodeURI(`https://www.youtube.com/${primero.toLowerCase()}/${trozos[1]}`) };
  }
  if (red === 'facebook') {
    const id = url.searchParams.get('id');
    if (/^profile\.php$/i.test(primero) && id && /^\d+$/.test(id)) return { enlace: `https://www.facebook.com/profile.php?id=${id}` };
    if (/^(people|share|groups|p)$/i.test(primero) && trozos[1]) return { enlace: encodeURI(`https://www.facebook.com/${trozos.slice(0, 3).join('/')}`) };
  }
  // youtu.be y los cortos de TikTok solo llevan a videos.
  const usuario = primero.replace(/^@/, '');
  if (host === 'youtu.be' || /^(vm|vt)\.tiktok\.com$/.test(host) || d.suelto.test(primero)) return publicacion;
  // El video de un perfil (tiktok.com/@alguien/video/1) si dice de quien es: vale el perfil.
  if (!d.usuario.test(usuario)) return publicacion;
  return { enlace: encodeURI(d.perfil(usuario)) };
}

/** Como se ensena lo guardado: el usuario si lo hay, o el enlace corto. */
export function usuarioDeRed(red: Red, enlace: string | null | undefined): string {
  if (!enlace) return '';
  try {
    const url = new URL(enlace);
    const ruta = decodeURI(url.pathname).replace(/^\/+|\/+$/g, '');
    const usuario = ruta.replace(/^@/, '');
    if (!ruta.includes('/') && !url.search && DATOS[red].usuario.test(usuario) && !DATOS[red].suelto.test(ruta)) return `@${usuario}`;
    return `${url.hostname.replace(/^www\./, '')}/${ruta}${url.search}`;
  } catch { return enlace; }
}

/** Solo salen en la portada de su web: a quien no la tiene no se le piden. Las que ya haya se pueden quitar. */
export const tieneRedes = (marca: { paginas: { inicio: boolean } } | null | undefined, redes: Redes | null | undefined): boolean =>
  !!marca?.paginas.inicio || Object.keys(redes ?? {}).length > 0;

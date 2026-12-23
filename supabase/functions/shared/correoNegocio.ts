// Los correos que el programa manda a un negocio y a su equipo: invitacion, contrasena, avisos e informe.
// Con la marca del negocio puesta en el programa (la casilla de lib/negocio/marca.ts) van a su nombre; sin
// ella, al de Mecha. El buzon es siempre el nuestro y el pie lo dice: un correo de mechaa.es firmado por
// otro sin explicarlo parece una estafa.
import { coloresDeAcento } from '../../../lib/portal/acento.ts';

export interface MarcaCorreo {
  propia: boolean;
  nombre: string;
  color: string;
  sobreColor: string;
  icono: string | null;
  slug: string | null;
  dominio: string | null;
}

export const MECHA: MarcaCorreo = {
  propia: false, nombre: 'Mecha', color: '#D83A00', sobreColor: '#FFFFFF', icono: null, slug: null, dominio: null,
};
const WEB = 'https://www.mechaa.es';

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
export const esc = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Un SVG no se ve en casi ningun programa de correo: ahi va el icono, o el nombre escrito.
const imagen = (v: unknown): string | null => {
  const u = texto(v);
  return u && /^https:\/\/[^\s'"<>]+\.(png|jpe?g|gif|webp)$/i.test(u) ? u : null;
};

/** La marca con la que se escribe, a partir de los ajustes del negocio y de marca_negocio(). */
export function marcaDeCuenta(config: unknown, m: unknown): MarcaCorreo {
  const d = (m ?? {}) as Record<string, unknown>;
  const nombre = texto(d.nombre);
  if ((config as { marcaEnPrograma?: unknown } | null)?.marcaEnPrograma !== true || !nombre) return MECHA;
  const { acento, sobreAcento } = coloresDeAcento(texto(d.color));
  const dominio = texto(d.dominio);
  return {
    propia: true,
    nombre,
    color: acento,
    sobreColor: sobreAcento,
    icono: imagen(d.icono),
    slug: texto(d.slug),
    dominio: dominio && /^[a-z0-9-]+\.mechaa\.es$/.test(dominio) ? dominio : null,
  };
}

/** Si algo falla, la de Mecha: por la marca no se deja de mandar un correo. */
// deno-lint-ignore no-explicit-any
export async function marcaDelNegocio(admin: any, negocioId: string | null | undefined): Promise<MarcaCorreo> {
  if (!negocioId) return MECHA;
  const [ajustes, marca] = await Promise.all([
    admin.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle(),
    admin.rpc('marca_negocio', { p_negocio_id: negocioId }),
  ]);
  if (ajustes.error || marca.error) {
    console.error('marca_del_correo', ajustes.error?.message ?? marca.error?.message);
    return MECHA;
  }
  return marcaDeCuenta(ajustes.data?.config, marca.data);
}

const conIcono = (icono: string, nombre: string) =>
  `<img src='${esc(icono)}' width='40' height='40' alt='' style='vertical-align:middle;border-radius:10px;margin-right:12px'><span style='vertical-align:middle'>${esc(nombre)}</span>`;

/** Lo de arriba en un correo a un cliente del negocio: su logo, o su icono y su nombre. */
export function cabeceraCliente(nombre: string, logo: unknown, icono: unknown): string {
  const [l, i] = [imagen(logo), imagen(icono)];
  if (l) return `<img src='${esc(l)}' alt='${esc(nombre)}' style='max-height:56px;max-width:220px;display:inline-block'/>`;
  return `<span style='font:bold 23px Arial;color:#1D1D1F'>${i ? conIcono(i, nombre) : esc(nombre)}</span>`;
}

/** «Barberia Sol <contacto@…>». `buzon` puede venir ya con un nombre delante: se cambia. */
export function remitente(marca: Pick<MarcaCorreo, 'nombre'>, buzon: string): string {
  const direccion = /<([^>]+)>/.exec(buzon)?.[1] ?? buzon;
  const nombre = marca.nombre.replace(/[\r\n"<>()[\],;:\\@]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
  return `${nombre || MECHA.nombre} <${direccion.trim()}>`;
}

/** Un asunto con acentos no puede pasar de 74 caracteres ya codificado: denomailer lo parte por la mitad,
 *  y lo que va detras (remitente, fecha, formato) sale escrito dentro del correo. */
export function asunto(t: string): string {
  const limpio = t.replace(/\s+/g, ' ').trim();
  if (!/[^\x20-\x7e]/.test(limpio)) return limpio;
  const largo = (c: string) => (/[\x20-\x3c\x3e-\x7e]/.test(c) ? 1 : new TextEncoder().encode(c).length * 3);
  const letras = [...limpio];
  let total = 0;
  for (let i = 0; i < letras.length; i++) {
    total += largo(letras[i]);
    if (total > 74) {
      let corte = i;
      for (total -= largo(letras[i]); total > 74 - largo('…'); ) total -= largo(letras[--corte]);
      return `${letras.slice(0, corte).join('').trimEnd()}…`;
    }
  }
  return limpio;
}

/** La pagina donde se elige la contrasena, en la direccion del negocio si la tiene. Lo secreto va tras
 *  la almohadilla: no llega a los registros de ningun servidor. */
export function paginaContrasena(marca: MarcaCorreo, origen: string | null, secreto: string): string {
  const local = /^http:\/\/localhost(:\d+)?$/.test(origen ?? '') ? origen : null;
  if (!local && marca.dominio) return `https://${marca.dominio}/restablecer.html#${secreto}`;
  const negocio = marca.slug ? `?negocio=${encodeURIComponent(marca.slug)}` : '';
  return `${local ?? WEB}/restablecer.html${negocio}#${secreto}`;
}

/** El de cambiar la contrasena: lo pide la propia persona (send-reset) o se lo manda quien lleva el equipo
 *  (crear-acceso-empleado). El enlace no pasa por Supabase, donde lo gastaria el antivirus del correo antes
 *  que nadie, y lleva la hora en que caduca para que la pagina lo diga sin tener que gastarlo. */
export function correoContrasena(o: { marca: MarcaCorreo; origen: string | null; testigo: string; texto: string; aviso: string }, ahora = Date.now()): string {
  const caduca = Math.floor(ahora / 1000) + 3600;
  return correo({
    marca: o.marca,
    titulo: 'Cambia tu contraseña',
    texto: o.texto,
    boton: 'Poner una contraseña nueva',
    enlace: paginaContrasena(o.marca, o.origen, `recuperar=${o.testigo}.${caduca}`),
    aviso: `El enlace vale una hora. ${o.aviso}`,
  });
}

// denomailer pierde un «=» cuando cae justo en el ultimo corte de linea: con una cola que no tiene
// ninguno, el ultimo corte nunca toca nada.
export const COLA = `<!--${' '.repeat(90)}-->`;

export function correo(o: { marca: MarcaCorreo; titulo: string; texto: string; boton: string; enlace: string; aviso?: string; verEnlace?: boolean }): string {
  const { marca } = o;
  const enlace = esc(o.enlace);
  const pie = `margin:0;font:12px Arial;line-height:1.5;color:#6E6E73`;
  const cabecera = marca.icono
    ? conIcono(marca.icono, marca.nombre)
    : esc(marca.nombre);
  return `<div style='background:#F5F5F7;padding:28px 14px'><div style='max-width:480px;margin:0 auto;background:#FFFFFF;border:1px solid rgba(0,0,0,.08);border-radius:14px;overflow:hidden'><div style='padding:28px'>`
    + `<p style='margin:0 0 22px;font:bold 18px Arial;color:#1D1D1F'>${cabecera}</p>`
    + `<h1 style='margin:0 0 12px;font:bold 21px Arial;line-height:1.25;color:#1D1D1F'>${esc(o.titulo)}</h1>`
    + (o.texto ? `<p style='margin:0 0 22px;font:15px Arial;line-height:1.6;color:#6E6E73'>${esc(o.texto).replace(/\r?\n/g, '<br>')}</p>` : '')
    + `<a href='${enlace}' style='display:inline-block;padding:13px 28px;background:${marca.color};color:${marca.sobreColor};font:bold 15px Arial;text-decoration:none;border-radius:11px'>${esc(o.boton)}</a>`
    + (o.verEnlace === false ? '' : `<p style='${pie};padding-top:22px'>Si el botón no funciona, copia este enlace en el navegador:</p><p style='${pie};word-break:break-all'><a href='${enlace}' style='color:#6E6E73'>${enlace}</a></p>`)
    + (o.aviso ? `<p style='${pie};padding-top:18px'>${esc(o.aviso)}</p>` : '')
    + (marca.propia ? `<p style='${pie};padding-top:18px'>Enviado con Mecha, el programa que usa ${esc(marca.nombre)}.</p>` : '')
    + `</div></div></div>${COLA}`;
}

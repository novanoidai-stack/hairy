// Datos del salon: buscarlo, limpiar lo que trae el directorio y normalizar lo que se
// escribe. Todo puro: sin red y sin React.

import { normalizarTexto } from './reposo';
import type { SalonBorrador, SugerenciaSalon } from './tipos';

export function salonVacio(): SalonBorrador {
  return {
    nombre: '', direccion: '', telefono: '', ciudad: '', provincia: '', codigoPostal: '',
    web: '', lat: null, lng: null, tipo: null,
  };
}

// salones_externos_publico busca con ILIKE, que distingue tildes: «Peluqueria Ana» no
// encuentra «Peluquería Ana». Hasta tener una busqueda mejor en el servidor, las vocales
// y la ñ viajan como `_`, el comodin de un caracter de ILIKE. Los textos cortos van
// tal cual: con tres letras el comodin encontraria cualquier cosa.
export function patronBusqueda(texto: string): string {
  const limpio = texto.trim().replace(/\s+/g, ' ').replace(/[%_\\]/g, ' ').trim();
  if (limpio.length < 4) return limpio;
  return limpio.replace(/[aeiouáéíóúüñAEIOUÁÉÍÓÚÜÑ]/g, '_');
}

const GENERICAS = new Set([
  'peluqueria', 'peluqueros', 'peluquero', 'peluquera', 'peluqueras', 'barberia', 'barber', 'barbershop',
  'salon', 'estetica', 'centro', 'belleza', 'beauty', 'hair', 'studio', 'estudio', 'nails', 'unas',
  'para', 'los', 'las', 'del', 'de', 'la', 'el', 'y',
]);

// Si el nombre completo no da nada, se prueba con su palabra mas propia: «Pelu Ana
// Martín» no esta, pero «Martín» puede que si.
export function palabraPropia(texto: string): string | null {
  const palabras = texto.trim().split(/\s+/).filter((p) => {
    const n = normalizarTexto(p);
    return n.length >= 4 && !GENERICAS.has(n);
  });
  if (palabras.length === 0) return null;
  return palabras.sort((a, b) => b.length - a.length)[0];
}

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function sugerenciaDesde(fila: Record<string, unknown>): SugerenciaSalon | null {
  const nombre = texto(fila.nombre);
  if (!nombre) return null;
  return {
    nombre,
    direccion: texto(fila.direccion),
    ciudad: texto(fila.ciudad),
    provincia: texto(fila.provincia),
    telefono: telefonoEnFormato(texto(fila.telefono)),
    web: texto(fila.web),
    lat: numero(fila.lat),
    lng: numero(fila.lng),
  };
}

export function direccionCompleta(s: Pick<SugerenciaSalon, 'direccion' | 'ciudad'>): string {
  if (!s.direccion) return s.ciudad;
  const yaLaDice = s.ciudad && normalizarTexto(s.direccion).includes(normalizarTexto(s.ciudad));
  return !s.ciudad || yaLaDice ? s.direccion : `${s.direccion}, ${s.ciudad}`;
}

// El directorio manda sobre lo escrito solo en lo que trae: de 2.388 salones, solo 410
// tienen telefono, y el del alta no se puede perder por elegir una sugerencia sin el.
export function aplicarSugerencia(s: SalonBorrador, g: SugerenciaSalon): SalonBorrador {
  return {
    ...s,
    nombre: g.nombre,
    direccion: direccionCompleta(g) || s.direccion,
    telefono: g.telefono || s.telefono,
    ciudad: g.ciudad,
    provincia: g.provincia,
    web: g.web,
    lat: g.lat,
    lng: g.lng,
  };
}

// Mismas reglas que la edge migracion-magica: es la forma en que estan guardados 863 de
// los 945 telefonos reales, y clientes_negocio_telefono_uq compara el texto tal cual.
export function telefonoEnFormato(v: string): string {
  const bruto = v.replace(/[^\d+]/g, '');
  if (!bruto) return '';
  const digitos = bruto.replace(/\D/g, '');
  if (bruto.startsWith('+')) return digitos.length >= 8 ? `+${digitos}` : '';
  if (bruto.startsWith('00') && digitos.length >= 10) return `+${digitos.slice(2)}`;
  if (digitos.length === 9 && /^[6789]/.test(digitos)) return `+34${digitos}`;
  return digitos.length >= 8 ? digitos : '';
}

export const telefonoValido = (v: string) => v.trim() === '' || telefonoEnFormato(v) !== '';

// Como lo lee una persona: +34 600 111 222.
export function telefonoLegible(v: string): string {
  const t = telefonoEnFormato(v);
  const es = /^\+34(\d{3})(\d{3})(\d{3})$/.exec(t);
  if (es) return `${es[1]} ${es[2]} ${es[3]}`;
  return t || v;
}

// Canarias va una hora por detras, y de la zona salen citas y recordatorios. El codigo
// postal manda porque es del salon; el navegador es de quien esta dando de alta.
export function zonaHoraria(codigoPostal: string, provincia: string, navegador: string | null): string {
  if (/^(35|38)/.test(codigoPostal.trim())) return 'Atlantic/Canary';
  if (/palmas|tenerife/i.test(provincia)) return 'Atlantic/Canary';
  if (codigoPostal.trim().length === 5 || provincia.trim()) return 'Europe/Madrid';
  return navegador === 'Atlantic/Canary' ? 'Atlantic/Canary' : 'Europe/Madrid';
}

// Una fecha y una hora de pared, en el salon. El navegador puede estar en otra zona: quien
// monta desde Madrid un salon de Canarias veria sus citas corridas una hora. La zona se mira
// en ese mismo instante, asi que el cambio de hora sale bien sin tablas.
export function instanteDeSalon(fecha: string, hora: string, zona: string): Date {
  const [y, m, d] = fecha.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  const comoUtc = Date.UTC(y, m - 1, d, h, min);
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(new Date(comoUtc));
  const n = (t: string) => Number(partes.find((p) => p.type === t)?.value);
  const enZona = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'));
  return new Date(comoUtc - (enZona - comoUtc));
}

export function slugDeNombre(nombre: string): string {
  const base = normalizarTexto(nombre)
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return base || 'salon';
}

// negocio_portal.slug es unico en toda la plataforma y la RLS no deja ver los de otros
// salones, asi que un choque solo se sabe al escribir. Esta es la lista de intentos.
export function slugsCandidatos(nombre: string, ciudad: string, azar: string): string[] {
  const base = slugDeNombre(nombre);
  const conCiudad = ciudad ? `${base}-${slugDeNombre(ciudad)}`.slice(0, 40).replace(/-+$/, '') : null;
  const conSufijo = (s: string) => `${base.slice(0, 40 - s.length - 1).replace(/-+$/, '')}-${s}`;
  const lista = [base, conCiudad, conSufijo('2'), conSufijo('3'), conSufijo(azar)];
  return lista.filter((s, i): s is string => !!s && lista.indexOf(s) === i);
}

export function enlaceDeReservas(origen: string, slug: string): string {
  return `${origen.replace(/\/$/, '')}/app/r/${slug}`;
}

export function textoParaCompartir(nombre: string, enlace: string): string {
  const salon = nombre.trim();
  return `Ya puedes pedir cita${salon ? ` en ${salon}` : ''} desde aquí: ${enlace}`;
}

export function enlaceLegible(enlace: string): string {
  return enlace.replace(/^https?:\/\/(www\.)?/, '');
}

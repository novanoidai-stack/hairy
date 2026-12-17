// De lo que devuelve la edge migracion-magica a filas que se pueden revisar. La edge ya
// normaliza telefonos y precios; aqui se decide que significa cada cosa para Inicio.

import { normalizarTexto, proponerTramos, conTramos } from './reposo';
import { telefonoEnFormato } from './salon';
import type { CitaBorrador, ClientaBorrador, LecturaDocumento, PersonaBorrador, ServicioBorrador } from './tipos';

type Fila = Record<string, unknown>;

const lista = (v: unknown): Fila[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Fila[]) : [];
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const numero = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number.parseFloat(texto(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

let contador = 0;
const idNuevo = (prefijo: string) => `${prefijo}-${Date.now().toString(36)}-${(contador++).toString(36)}`;

export function servicioNuevo(parcial: Partial<ServicioBorrador> = {}): ServicioBorrador {
  return {
    id: idNuevo('srv'), nombre: '', minutos: 30, precio: null, categoria: 'General',
    antes: null, reposo: null, despues: null, reposoOrigen: null, ...parcial,
  };
}

export function clientaNueva(parcial: Partial<ClientaBorrador> = {}): ClientaBorrador {
  return { id: idNuevo('cli'), nombre: '', telefono: '', email: '', notas: '', ...parcial };
}

export function personaNueva(nombre: string, esTitular = false): PersonaBorrador {
  return { id: idNuevo('per'), nombre: nombre.trim(), esTitular };
}

// «Sin precio -> 0.00» es la regla de la edge para no inventar: aqui un 0 se lee como
// «no lo se», porque un servicio a 0 € publicado en el portal es un error, no un regalo.
function servicioDesde(f: Fila): ServicioBorrador | null {
  const nombre = texto(f.nombre);
  if (nombre.length < 2) return null;
  const precio = numero(f.precio);
  const minutos = Math.round(numero(f.duracion_min) ?? 30);
  const base = servicioNuevo({
    nombre,
    minutos: minutos > 0 && minutos <= 600 ? minutos : 30,
    precio: precio && precio > 0 ? Math.round(precio * 100) / 100 : null,
    categoria: texto(f.categoria) || 'General',
  });
  return conTramos(base, proponerTramos(nombre, base.minutos), 'heuristica');
}

function clientaDesde(f: Fila): ClientaBorrador | null {
  const nombre = texto(f.nombre);
  if (nombre.length < 2) return null;
  return clientaNueva({
    nombre,
    telefono: telefonoEnFormato(texto(f.telefono)),
    email: texto(f.email).toLowerCase(),
    notas: texto(f.notas),
  });
}

function citaDesde(f: Fila, hoy: string): CitaBorrador | null {
  const fecha = texto(f.fecha);
  const hora = texto(f.hora_inicio);
  const clienta = texto(f.cliente_nombre);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora) || !clienta) return null;
  // Lo pasado es historia, no agenda: traerlo llenaria la rejilla de citas ya hechas y
  // dispararia cobros pendientes que no lo estan.
  if (fecha < hoy) return null;
  return {
    id: idNuevo('cit'),
    clienta,
    telefono: telefonoEnFormato(texto(f.cliente_telefono)),
    servicio: texto(f.servicio_nombre),
    profesional: texto(f.profesional_nombre),
    fecha,
    hora,
    elegida: true,
  };
}

function sinRepetir<T>(items: T[], clave: (t: T) => string): T[] {
  const vistos = new Set<string>();
  return items.filter((t) => {
    const k = normalizarTexto(clave(t));
    if (!k) return true;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

export function interpretarLectura(datos: Fila | null | undefined, hoy: string): LecturaDocumento {
  const d = datos ?? {};
  const servicios = sinRepetir(
    lista(d.servicios).map(servicioDesde).filter((s): s is ServicioBorrador => !!s),
    (s) => s.nombre,
  );
  const clientas = sinRepetir(
    lista(d.clientes).map(clientaDesde).filter((c): c is ClientaBorrador => !!c),
    (c) => c.telefono || c.email || c.nombre,
  );
  const personas = sinRepetir(
    lista(d.profesionales).map((p) => texto(p.nombre)).filter((n) => n.length > 1),
    (n) => n,
  );
  const citasBrutas = lista(d.citas);
  const citas = citasBrutas.map((c) => citaDesde(c, hoy)).filter((c): c is CitaBorrador => !!c);

  // Una agenda con clientas y sin ficha de clientes: las clientas salen de sus citas.
  for (const c of citas) {
    const existe = clientas.some((x) =>
      (c.telefono && x.telefono === c.telefono) || normalizarTexto(x.nombre) === normalizarTexto(c.clienta));
    if (!existe) clientas.push(clientaNueva({ nombre: c.clienta, telefono: c.telefono }));
  }

  const avisos = (Array.isArray(d.avisos) ? d.avisos : []).map(texto).filter(Boolean);
  const pasadas = citasBrutas.length - citas.length;
  if (pasadas > 0) avisos.push(`${pasadas === 1 ? 'Una cita pasada o incompleta se queda' : `${pasadas} citas pasadas o incompletas se quedan`} fuera.`);

  const nada = servicios.length + clientas.length + personas.length + citas.length === 0;
  return {
    estado: nada ? 'ilegible' : 'bien',
    resumen: texto(d.resumen),
    avisos,
    servicios,
    personas,
    clientas,
    citas,
  };
}

// Una foto puede traer mas cosas de las que se le pedian. Se aprovecha todo, pero no se
// repite lo que ya estaba. Lo nuevo pierde frente a lo escrito a mano.
export function fusionarServicios(actuales: ServicioBorrador[], nuevos: ServicioBorrador[]): ServicioBorrador[] {
  const vistos = new Set(actuales.map((s) => normalizarTexto(s.nombre)));
  return [...actuales, ...nuevos.filter((s) => !vistos.has(normalizarTexto(s.nombre)))];
}

export function fusionarClientas(actuales: ClientaBorrador[], nuevas: ClientaBorrador[]): ClientaBorrador[] {
  const claves = new Set(actuales.flatMap((c) => [c.telefono, normalizarTexto(c.nombre)].filter(Boolean)));
  return [...actuales, ...nuevas.filter((c) => !(c.telefono && claves.has(c.telefono)) && !claves.has(normalizarTexto(c.nombre)))];
}

export function fusionarCitas(actuales: CitaBorrador[], nuevas: CitaBorrador[]): CitaBorrador[] {
  const clave = (c: CitaBorrador) => `${c.fecha} ${c.hora} ${normalizarTexto(c.clienta)}`;
  const vistas = new Set(actuales.map(clave));
  return [...actuales, ...nuevas.filter((c) => !vistas.has(clave(c)))];
}

export const LIMITE_EQUIPO = 15;

export function fusionarPersonas(actuales: PersonaBorrador[], nombres: string[]): PersonaBorrador[] {
  const claves = new Set(actuales.map((p) => normalizarTexto(p.nombre)));
  const nuevas: PersonaBorrador[] = [];
  for (const n of nombres) {
    const k = normalizarTexto(n);
    if (!k || claves.has(k) || actuales.length + nuevas.length >= LIMITE_EQUIPO) continue;
    claves.add(k);
    nuevas.push(personaNueva(n));
  }
  return [...actuales, ...nuevas];
}

// Quince nombres uno a uno son quince intros. Asi se pegan de golpe: por comas, por
// lineas o con «y» entre medias, como salen de un grupo de WhatsApp.
export function nombresDeTexto(textoLibre: string): string[] {
  return textoLibre
    .split(/[,;\n\r\t]+|\s+y\s+/i)
    .map((n) => n.replace(/^[\s\-•*·\d.)]+/, '').trim())
    .filter((n) => n.length > 0);
}

const sinPrecio = (s: ServicioBorrador) => s.precio === null || !(s.precio > 0);

export const serviciosSinPrecio = (lista2: ServicioBorrador[]) => lista2.filter(sinPrecio).length;

// Los servicios agrupados tal cual se leen en una carta. La categoria General va la
// ultima: es la de lo que no se ha sabido clasificar.
export function porCategoria(lista2: ServicioBorrador[]): { categoria: string; servicios: ServicioBorrador[] }[] {
  const grupos = new Map<string, ServicioBorrador[]>();
  for (const s of lista2) {
    const c = s.categoria.trim() || 'General';
    grupos.set(c, [...(grupos.get(c) ?? []), s]);
  }
  return [...grupos.entries()]
    .map(([categoria, servicios]) => ({ categoria, servicios }))
    .sort((a, b) => Number(a.categoria === 'General') - Number(b.categoria === 'General'));
}

// A que servicio y persona de los ya confirmados corresponde una cita leida. Primero
// igualdad y luego contenido: «Tinte» tiene que encontrar «Tinte de raíz». Si no hay
// nada, null, y esa fila se pide a mano en vez de inventarlo.
export function encontrarPorNombre<T extends { nombre: string }>(items: T[], nombre: string): T | null {
  const n = normalizarTexto(nombre);
  if (!n) return null;
  return items.find((i) => normalizarTexto(i.nombre) === n)
    ?? items.find((i) => {
      const x = normalizarTexto(i.nombre);
      return x.includes(n) || n.includes(x);
    })
    ?? null;
}

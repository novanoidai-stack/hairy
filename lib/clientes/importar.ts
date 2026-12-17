// Traer clientas de otro programa (Booksy, Excel, CSV).
//
// Antes una segunda importacion del mismo fichero duplicaba la cartera si los telefonos venian
// escritos distinto, y los numeros se guardaban tal cual: un "600 66 67 77" no casaba luego con la
// reserva del portal ni con WhatsApp, que reconocen a la clienta por el E.164.
// Modulo puro: `deno test lib/clientes/`. El fichero lo lee xlsx en la pantalla.
import { normalizarTexto } from './busqueda.ts';
import { mismoTelefono, telefonoParaGuardar } from './telefono.ts';

export interface ClientaImportada {
  nombre: string;
  telefono: string | null;
  email: string | null;
  notas: string | null;
  alergias: string | null;
  etiquetas: string[];
  fecha_nacimiento: string | null;
}

export interface LecturaImportacion {
  clientas: ClientaImportada[];
  /** Filas que eran la misma clienta dentro del propio fichero. */
  repetidas: number;
}

type Celda = string | number | boolean | Date | null | undefined;

const norm = (c: Celda) => normalizarTexto(String(c ?? ''));

function esCabecera(fila: Celda[]): boolean {
  return fila.some((c) => {
    if (typeof c !== 'string') return false;
    const t = norm(c);
    return t.includes('nombre') || t.includes('apellido') || t === 'name' || t.includes('telefono')
      || t.includes('email') || t.includes('correo') || t.includes('reservas') || t.includes('visitas');
  });
}

/** Excel guarda las fechas como dias desde 1900. */
function fechaNacimiento(v: Celda): { fecha: string | null; crudo: string | null } {
  if (v === null || v === undefined || String(v).trim() === '') return { fecha: null, crudo: null };
  const d = typeof v === 'number' ? new Date((v - 25569) * 86400 * 1000) : new Date(v as string);
  if (Number.isNaN(d.getTime())) return { fecha: null, crudo: String(v) };
  return { fecha: d.toISOString().split('T')[0], crudo: null };
}

export function leerFilas(filas: Celda[][]): LecturaImportacion {
  if (filas.length === 0) return { clientas: [], repetidas: 0 };

  let filaCabecera = 0;
  let hayCabecera = false;
  for (let i = 0; i < Math.min(filas.length, 15); i++) {
    if (filas[i] && esCabecera(filas[i])) { filaCabecera = i; hayCabecera = true; break; }
  }
  const cabeceras = hayCabecera ? filas[filaCabecera] : filas[0];
  const inicio = hayCabecera ? filaCabecera + 1 : 0;

  const col = { nombre: -1, telefono: -1, email: -1, notas: -1, alergias: -1, grupos: -1, nacimiento: -1 };
  cabeceras.forEach((c, i) => {
    if (c === null || c === undefined) return;
    const t = norm(c);
    const una = (k: keyof typeof col) => { if (col[k] === -1) col[k] = i; };
    if (t.includes('nombre') || t.includes('cliente') || t === 'name' || t.includes('completo')) una('nombre');
    else if (t.includes('telefono') || t.includes('movil') || t === 'tel' || t.includes('phone') || t.includes('contacto')) una('telefono');
    else if (t.includes('email') || t.includes('correo') || t === 'mail') una('email');
    else if (t.includes('nota') || t.includes('comentario') || t.includes('observaci') || t.includes('descrip')) una('notas');
    else if (t.includes('alergia') || t.includes('sensibil')) una('alergias');
    else if (t.includes('grupo') || t.includes('etiqueta') || t.includes('tag')) una('grupos');
    else if (t.includes('nacimiento') || t.includes('cumple') || t.includes('fecha')) una('nacimiento');
  });
  if (col.nombre === -1) {
    const i = cabeceras.findIndex((c) => c !== null && c !== undefined && String(c).trim() !== '');
    col.nombre = i === -1 ? 0 : i;
  }

  const usadas = new Set(Object.values(col));
  const texto = (fila: Celda[], i: number) => (i !== -1 && fila[i] !== null && fila[i] !== undefined ? String(fila[i]).trim() || null : null);

  const clientas: ClientaImportada[] = [];
  let repetidas = 0;
  for (let i = inicio; i < filas.length; i++) {
    const fila = filas[i];
    if (!fila || fila.length === 0) continue;
    const nombre = texto(fila, col.nombre) ?? '';
    const n = nombre.toLowerCase();
    // Las exportaciones cierran con filas de totales que no son personas.
    if (!nombre || n.includes('total') || n.includes('periodo')) continue;

    const extras: string[] = [];
    const nac = col.nacimiento === -1 ? { fecha: null, crudo: null } : fechaNacimiento(fila[col.nacimiento]);
    if (nac.crudo) extras.push(`- Fecha de nacimiento (sin leer): ${nac.crudo}`);

    // Lo que no tiene sitio en la ficha no se tira: va a las notas.
    cabeceras.forEach((cab, j) => {
      if (usadas.has(j)) return;
      const v = fila[j];
      if (v !== null && v !== undefined && String(v).trim() !== '') extras.push(`- ${cab}: ${v}`);
    });

    let notas = texto(fila, col.notas);
    if (extras.length > 0) {
      const bloque = `Datos importados de la fila:\n${extras.join('\n')}`;
      notas = notas ? `${notas}\n\n${bloque}` : bloque;
    }

    const telefono = telefonoParaGuardar(texto(fila, col.telefono));
    const email = texto(fila, col.email)?.toLowerCase() ?? null;

    const yaEsta = clientas.some((c) => (telefono && mismoTelefono(c.telefono, telefono))
      || (!telefono && !c.telefono && norm(c.nombre) === norm(nombre) && (c.email ?? '') === (email ?? '')));
    if (yaEsta) { repetidas++; continue; }

    clientas.push({
      nombre,
      telefono,
      email,
      notas,
      alergias: texto(fila, col.alergias),
      etiquetas: (texto(fila, col.grupos) ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      fecha_nacimiento: nac.fecha,
    });
  }
  return { clientas, repetidas };
}

export interface Existente { nombre: string | null; telefono: string | null; email: string | null }

/** Separa lo nuevo de lo que ya esta en la cartera: importar dos veces no duplica. */
export function separarNuevas(clientas: ClientaImportada[], existentes: Existente[]): { nuevas: ClientaImportada[]; yaEstan: ClientaImportada[] } {
  const correos = new Set(existentes.map((e) => (e.email ?? '').trim().toLowerCase()).filter(Boolean));
  const nuevas: ClientaImportada[] = [];
  const yaEstan: ClientaImportada[] = [];
  for (const c of clientas) {
    const repetida = (c.telefono && existentes.some((e) => mismoTelefono(e.telefono, c.telefono)))
      || (!c.telefono && !!c.email && correos.has(c.email));
    (repetida ? yaEstan : nuevas).push(c);
  }
  return { nuevas, yaEstan };
}

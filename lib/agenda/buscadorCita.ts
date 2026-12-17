// Autocompletar del compositor: encontrar a alguien mientras se escribe.
//
// El alta anterior filtraba por `nombre.includes(texto)`, asi que «garcia ana» no
// encontraba a Ana Garcia y un telefono no encontraba a nadie. Aqui el orden de
// las palabras no importa, las tildes tampoco, y un telefono se compara por sus
// digitos, escrito como este escrito (H-2.6).

export function normalizar(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export const soloDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

/** Ordena por lo bien que casa. 0 = no casa. */
function puntuarNombre(nombre: string, q: string): number {
  const n = normalizar(nombre);
  if (!q) return 1;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  const palabras = n.split(/\s+/);
  const trozos = q.split(/\s+/).filter(Boolean);
  const todos = trozos.every((t) => palabras.some((p) => p.startsWith(t)));
  if (todos) return 60;
  if (trozos.every((t) => n.includes(t))) return 40;
  return 0;
}

function casaTelefono(telefono: string | null | undefined, digitos: string): boolean {
  if (digitos.length < 3) return false;
  const propio = soloDigitos(telefono);
  if (!propio) return false;
  if (propio.includes(digitos)) return true;
  // Se escribe sin prefijo y se guarda con el (+34...), o al reves.
  return digitos.startsWith('34') && propio.includes(digitos.slice(2));
}

export interface Buscable {
  nombre?: string | null;
  telefono?: string | null;
}

export function buscarClientas<T extends Buscable>(lista: T[], texto: string, limite = 8): T[] {
  const q = normalizar(texto);
  if (!q) return lista.slice(0, limite);
  const digitos = soloDigitos(texto);
  // Con solo cifras, es un telefono: el nombre no pinta nada.
  const esTelefono = digitos.length >= 3 && digitos.length === texto.replace(/[\s+().-]/g, '').length;
  const puntuadas: Array<{ c: T; p: number }> = [];
  for (const c of lista) {
    const p = esTelefono
      ? (casaTelefono(c.telefono, digitos) ? 70 : 0)
      : Math.max(puntuarNombre(c.nombre ?? '', q), casaTelefono(c.telefono, digitos) ? 50 : 0);
    if (p > 0) puntuadas.push({ c, p });
  }
  return puntuadas
    .sort((a, b) => b.p - a.p || String(a.c.nombre).localeCompare(String(b.c.nombre), 'es'))
    .slice(0, limite)
    .map((x) => x.c);
}

export function buscarServicios<T extends { nombre?: string | null }>(
  lista: T[],
  texto: string,
  limite = 40,
): T[] {
  const q = normalizar(texto);
  if (!q) return lista.slice(0, limite);
  return lista
    .map((s) => ({ s, p: puntuarNombre(s.nombre ?? '', q) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || String(a.s.nombre).localeCompare(String(b.s.nombre), 'es'))
    .slice(0, limite)
    .map((x) => x.s);
}

/** ¿Lo escrito ya es esa persona? Si no, se ofrece crearla. */
export function coincideExacto(lista: Buscable[], texto: string): boolean {
  const q = normalizar(texto);
  return !!q && lista.some((c) => normalizar(c.nombre) === q);
}

/** Lo escrito se reparte entre nombre y telefono al crear en el sitio. */
export function datosDeNuevaClienta(texto: string): { nombre: string; telefono: string } {
  const limpio = texto.trim();
  const digitos = soloDigitos(limpio);
  if (digitos.length >= 6 && digitos.length === limpio.replace(/[\s+().-]/g, '').length) {
    return { nombre: '', telefono: limpio };
  }
  return { nombre: limpio, telefono: '' };
}

export interface FilaServicioHistorial {
  servicio_id?: string | null;
}

/**
 * Lo que suele hacerse esta clienta: los mas repetidos primero y, a igualdad, lo
 * ultimo que se hizo. Una sola lista: antes eran dos filas casi iguales.
 */
export function serviciosHabituales(historial: FilaServicioHistorial[], limite = 4): string[] {
  const veces = new Map<string, number>();
  const primeraVez = new Map<string, number>();
  historial.forEach((h, i) => {
    if (!h.servicio_id) return;
    veces.set(h.servicio_id, (veces.get(h.servicio_id) ?? 0) + 1);
    if (!primeraVez.has(h.servicio_id)) primeraVez.set(h.servicio_id, i);
  });
  return [...veces.keys()]
    .sort(
      (a, b) =>
        (veces.get(b) ?? 0) - (veces.get(a) ?? 0) || (primeraVez.get(a) ?? 0) - (primeraVez.get(b) ?? 0),
    )
    .slice(0, limite);
}

/** Clientas de las ultimas citas, sin repetir y en orden. */
export function clientasRecientes(ids: Array<string | null | undefined>, limite = 6): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    out.push(id);
    if (out.length === limite) break;
  }
  return out;
}

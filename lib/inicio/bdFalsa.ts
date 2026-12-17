// Una base de datos de mentira para probar la escritura de Inicio sin tocar produccion.
// Reproduce lo que aqui importa de la de verdad, sacado de sus restricciones reales: los
// indices unicos, los CHECK, el tope de profesionales y la forma de contestar de
// PostgREST. Si una escritura no pasaria en produccion, tampoco tiene que pasar aqui.

type Fila = Record<string, any>;

const UNICOS: Record<string, string[][]> = {
  servicios: [['negocio_id', 'nombre']],
  clientes: [['negocio_id', 'telefono']],
  categorias_servicio: [['negocio_id', 'nombre']],
  negocio_portal: [['slug'], ['negocio_id']],
  negocio_config: [['negocio_id']],
  negocio_horarios: [['negocio_id', 'dia_semana']],
  horarios_profesional: [['profesional_id', 'dia_semana', 'turno']],
};

const COLORES = ['primary', 'success', 'warning', 'danger', 'cyan', 'rose', 'indigo', 'purple', 'teal', 'slate'];

function comprobar(tabla: string, f: Fila): string | null {
  if (tabla === 'categorias_servicio' && !COLORES.includes(f.color)) return 'categorias_servicio_color_check';
  if (tabla === 'negocio_portal' && !['catalogo', 'tras_seleccion', 'nunca'].includes(f.mostrar_precios)) return 'negocio_portal_mostrar_precios_check';
  if (tabla === 'profesionales' && f.categoria && !['auxiliar', 'oficial', 'oficial_mayor', 'estilista_senior', 'direccion'].includes(f.categoria)) return 'profesionales_categoria_check';
  if (tabla === 'citas' && !['manual', 'web', 'whatsapp', 'instagram', 'agente_voz', 'asistente_ia'].includes(f.canal)) return 'citas_canal_check';
  if (tabla === 'horarios_profesional' && (f.dia_semana < 0 || f.dia_semana > 6 || ![1, 2].includes(f.turno))) return 'horarios_profesional_check';
  return null;
}

export interface Peticion {
  tabla: string;
  op: string;
  cuerpo?: unknown;
}

export function crearBdFalsa(opciones: { maxProfesionales?: number; rpc?: Record<string, (a: any) => unknown>; funciones?: Record<string, (b: any) => unknown> } = {}) {
  const tablas: Record<string, Fila[]> = {};
  const peticiones: Peticion[] = [];
  let id = 0;
  const filas = (t: string) => (tablas[t] ??= []);
  const violaUnico = (tabla: string, f: Fila, ignorar?: Fila) => (UNICOS[tabla] ?? []).some((cols) =>
    cols.every((k) => f[k] !== null && f[k] !== undefined) &&
    filas(tabla).some((o) => o !== ignorar && cols.every((k) => o[k] === f[k])));

  function consulta(tabla: string) {
    let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let cuerpo: any = null;
    let opciones2: any = {};
    let devolver = false;
    let unico: 'single' | 'maybe' | null = null;
    let cabeza = false;
    const filtros: ((f: Fila) => boolean)[] = [];

    const ejecutar = () => {
      peticiones.push({ tabla, op, cuerpo });
      const coinciden = () => filas(tabla).filter((f) => filtros.every((x) => x(f)));
      if (op === 'select') {
        const lista = coinciden();
        if (cabeza) return { data: null, count: lista.length, error: null };
        if (unico) return { data: lista[0] ?? null, error: null };
        return { data: lista, error: null };
      }
      if (op === 'delete') {
        const quedan = filas(tabla).filter((f) => !filtros.every((x) => x(f)));
        tablas[tabla] = quedan;
        return { data: null, error: null };
      }
      if (op === 'update') {
        for (const f of coinciden()) {
          const nueva = { ...f, ...cuerpo };
          if (violaUnico(tabla, nueva, f)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          Object.assign(f, cuerpo);
        }
        return { data: null, error: null };
      }
      const entrada: Fila[] = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
      const conflicto: string[] | null = op === 'upsert' ? String(opciones2.onConflict).split(',') : null;
      const creadas: Fila[] = [];
      if (conflicto) {
        const vistos = new Set<string>();
        for (const f of entrada) {
          const k = conflicto.map((c) => f[c]).join('|');
          if (conflicto.every((c) => f[c] != null) && vistos.has(k)) {
            return { data: null, error: { code: '21000', message: 'ON CONFLICT DO UPDATE command cannot affect row a second time' } };
          }
          vistos.add(k);
        }
      }
      for (const f of entrada) {
        const malo = comprobar(tabla, f);
        if (malo) return { data: null, error: { code: '23514', message: malo } };
        if (tabla === 'profesionales') {
          // Las filas anteriores de este mismo insert ya cuentan: el trigger es VOLATILE y las ve.
          const activos = filas('profesionales').filter((p) => p.negocio_id === f.negocio_id && p.activo).length;
          if (f.activo && activos >= (opciones.maxProfesionales ?? 15)) {
            return { data: null, error: { code: 'P0001', message: 'limite_profesionales' } };
          }
        }
        const previa = conflicto
          ? filas(tabla).find((o) => conflicto.every((c) => f[c] != null && o[c] === f[c]))
          : null;
        if (previa) {
          if (opciones2.ignoreDuplicates) continue;
          Object.assign(previa, f);
          creadas.push(previa);
          continue;
        }
        if (violaUnico(tabla, f)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        const nueva = { id: `id-${tabla}-${++id}`, activo: true, ...f };
        filas(tabla).push(nueva);
        creadas.push(nueva);
      }
      if (!devolver) return { data: null, error: null };
      if (unico) return { data: creadas[0] ?? null, error: null };
      return { data: creadas, error: null };
    };

    const q: any = {
      select(_cols?: string, o?: { head?: boolean }) { if (op === 'select') cabeza = !!o?.head; else devolver = true; return q; },
      insert(c: any) { op = 'insert'; cuerpo = c; return q; },
      upsert(c: any, o: any) { op = 'upsert'; cuerpo = c; opciones2 = o; return q; },
      update(c: any) { op = 'update'; cuerpo = c; return q; },
      delete() { op = 'delete'; return q; },
      eq(k: string, v: unknown) { filtros.push((f) => f[k] === v); return q; },
      neq(k: string, v: unknown) { filtros.push((f) => f[k] !== v); return q; },
      in(k: string, v: unknown[]) { filtros.push((f) => v.includes(f[k])); return q; },
      limit() { return q; },
      maybeSingle() { unico = 'maybe'; return q; },
      single() { unico = 'single'; return q; },
      then(ok: (r: any) => unknown, ko?: (e: unknown) => unknown) { return Promise.resolve().then(ejecutar).then(ok, ko); },
    };
    return q;
  }

  const cliente: any = {
    from: consulta,
    rpc: async (nombre: string, args: any) => {
      peticiones.push({ tabla: `rpc:${nombre}`, op: 'rpc', cuerpo: args });
      return { data: opciones.rpc?.[nombre]?.(args) ?? null, error: null };
    },
    functions: {
      invoke: async (nombre: string, o: { body: unknown }) => {
        peticiones.push({ tabla: `fn:${nombre}`, op: 'invoke', cuerpo: o.body });
        const r = opciones.funciones?.[nombre]?.(o.body);
        return r instanceof Error ? { data: null, error: r } : { data: r ?? null, error: null };
      },
    },
  };

  return { cliente, tablas, filas, peticiones, sembrar: (t: string, f: Fila) => { filas(t).push({ id: `id-${t}-${++id}`, ...f }); } };
}

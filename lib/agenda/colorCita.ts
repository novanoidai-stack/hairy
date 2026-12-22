// De que color va cada cita en la agenda.
//
// El estado se sigue viendo por la forma (formaCita.ts): el color contesta a otra pregunta, que
// es lo que se busca desde tres metros: que hay hoy, y donde estan los colores largos. Por eso
// sale de la categoria del servicio, que el salon ya ha elegido en Ajustes, y nunca lleva el
// significado el solo: el nombre del servicio esta escrito en la tarjeta.

export type ColorAgenda = 'servicio' | 'profesional' | 'ninguno';

export const COLORES_AGENDA: { id: ColorAgenda; texto: string }[] = [
  { id: 'servicio', texto: 'Servicio' },
  { id: 'profesional', texto: 'Persona' },
  { id: 'ninguno', texto: 'Ninguno' },
];

export function leerColorAgenda(v: string | null | undefined): ColorAgenda {
  return v === 'profesional' || v === 'ninguno' ? v : 'servicio';
}

export interface TonoCita {
  /** Token de lib/categoryColors.ts, o un hex si el color es el de una persona. */
  color: string;
  /** Lo que significa, para la leyenda. */
  nombre: string;
}

// Un salon que no ha creado categorias tambien ve su agenda en color desde el primer dia. El orden
// importa: «Corte y color» es un color largo, y «corte de barba» es barba.
const POR_NOMBRE: { re: RegExp; color: string; nombre: string }[] = [
  { re: /mech|balayage|babylight|tinte|color|decolor|matiz|raiz|reflejo|ton(o|alizac)/, color: 'rose', nombre: 'Color y mechas' },
  { re: /barba|afeitad|bigote|navaja/, color: 'slate', nombre: 'Barba' },
  { re: /unas|manicur|pedicur|semiperm|esmalt|acrilic/, color: 'purple', nombre: 'Uñas' },
  { re: /keratin|alisad|botox|tratamient|hidrat|olaplex|masaje|permanent|facial|laser/, color: 'teal', nombre: 'Tratamientos' },
  { re: /depil|cera|ceja|pestan|maquill/, color: 'warning', nombre: 'Depilación y maquillaje' },
  { re: /cort|flequillo|degradad|rapad/, color: 'indigo', nombre: 'Corte' },
  { re: /lavad|peinad|recogid|plancha|ondas|secad|novia/, color: 'cyan', nombre: 'Peinado' },
];

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface ServicioColor { id: string; nombre?: string | null; categoria_id?: string | null }
interface CategoriaColor { id: string; nombre?: string | null; color?: string | null }

export function tonosPorServicio(servicios: ServicioColor[], categorias: CategoriaColor[]): Map<string, TonoCita> {
  const deCategoria = new Map(categorias.map((c) => [c.id, c]));
  const res = new Map<string, TonoCita>();
  for (const s of servicios) {
    const c = s.categoria_id ? deCategoria.get(s.categoria_id) : undefined;
    if (c?.color) {
      res.set(s.id, { color: c.color, nombre: (c.nombre ?? '').trim() || 'Sin nombre' });
      continue;
    }
    const nombre = sinTildes(s.nombre ?? '');
    const g = POR_NOMBRE.find((x) => x.re.test(nombre));
    if (g) res.set(s.id, { color: g.color, nombre: g.nombre });
  }
  return res;
}

/** Los colores que salen en un dia, sin repetir y en el orden en que aparecen. */
export function tonosEnUso(citas: { servicio_id?: string | null }[], tonos: Map<string, TonoCita>): TonoCita[] {
  const vistos = new Map<string, TonoCita>();
  for (const c of citas) {
    const t = c.servicio_id ? tonos.get(c.servicio_id) : undefined;
    if (t) vistos.set(`${t.color}|${t.nombre}`, t);
  }
  return [...vistos.values()];
}

// El color de cada cita, para todas las vistas de la agenda (lib/agenda/colorCita.ts). Va por
// contexto y no por props: entre la agenda y la tarjeta hay cuatro componentes a los que no les
// importa.
import { createContext, useContext, type CSSProperties } from 'react';
import { leerColorAgenda, type ColorAgenda } from '@/lib/agenda/colorCita';
import { categoryColorHex, CATEGORY_COLOR_TOKENS } from '@/lib/categoryColors';

// Por dispositivo, como la densidad: la tableta del mostrador y el movil no piden lo mismo.
const CLAVE = 'agenda:color';
export function colorGuardado(): ColorAgenda {
  try { return leerColorAgenda(localStorage.getItem(CLAVE)); } catch { return leerColorAgenda(null); }
}
export function guardarColor(c: ColorAgenda) {
  try { localStorage.setItem(CLAVE, c); } catch { /* sin almacenamiento, vale para esta visita */ }
}

export type TonoDe = (cita: { servicio_id?: string | null; profesional_id?: string | null }) => string | null;

const Contexto = createContext<TonoDe>(() => null);
export const TonoCitas = Contexto.Provider;

/** Un token de categoria pasa a su variable del tema; un hex de una persona se queda como esta. */
export function colorDeTono(color: string): string {
  return (CATEGORY_COLOR_TOKENS as readonly string[]).includes(color) ? categoryColorHex(color) : color;
}

export function useTono(cita: { servicio_id?: string | null; profesional_id?: string | null }) {
  const color = useContext(Contexto)(cita);
  return color
    ? { 'data-tono': 'si' as const, style: { '--ag-tono': colorDeTono(color) } as CSSProperties }
    : { 'data-tono': 'no' as const, style: {} as CSSProperties };
}

/** La marca vertical de las listas. */
export function MarcaLista({ cita, forma, pendienteCobro }: {
  cita: { servicio_id?: string | null; profesional_id?: string | null }; forma: string; pendienteCobro: boolean;
}) {
  return <span className="ag-lista-marca" data-forma={forma} data-cobro={pendienteCobro ? 'pendiente' : undefined} {...useTono(cita)} />;
}

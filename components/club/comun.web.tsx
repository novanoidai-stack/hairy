// Lo que comparten las partes de la pantalla Club: hacer algo y contarlo, y la hoja de los ajustes con numeros.
import './club.css';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fraseDeError, LIMITES, type CosaDelClub } from '@/lib/club/textos';
import type { AjustesClub, PanelClub } from '@/lib/club/tipos';
import { cambiar, claveClub, FalloClub, olvidarClub } from '@/lib/club/useClub';
import { formatNumero } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { Boton, Campo, Entrada, Hoja, useBreve } from '@/components/numeros/kit.web';

export interface Acciones {
  /**
   * Hace algo y dice como ha ido. No lanza: devuelve si ha salido bien. Mientras dura no se hace nada mas, asi que
   * dos toques seguidos son uno.
   */
  hacer: (que: () => Promise<unknown>, hecho?: string) => Promise<boolean>;
  copiar: (texto: string) => void;
  mostrar: ReturnType<typeof useBreve>['mostrar'];
  ocupado: boolean;
}

export const fraseDe = (cosa: CosaDelClub) => (codigo: string) => fraseDeError(cosa, codigo);

export const guardarAjustes = (cambios: Partial<AjustesClub>) =>
  cambiar('club_guardar_ajustes', { p_cambios: cambios }, fraseDe('ajustes'));

const esPanel = (x: unknown): x is PanelClub => typeof x === 'object' && x !== null && 'ajustes' in x;

export function useAcciones(negocioId: string): { acciones: Acciones; nodo: ReactNode } {
  const qc = useQueryClient();
  const { mostrar, nodo } = useBreve();
  const [ocupado, setOcupado] = useState(false);
  const enMarcha = useRef(false);

  const hacer = useCallback(async (que: () => Promise<unknown>, hecho?: string) => {
    if (enMarcha.current) return false;
    enMarcha.current = true;
    setOcupado(true);
    try {
      const r = await que();
      // Casi todas las que guardan devuelven el panel entero: se pinta sin esperar a pedirlo otra vez.
      if (esPanel(r)) qc.setQueryData(claveClub(negocioId, 'panel'), r);
      if (hecho) mostrar(hecho);
      return true;
    } catch (e) {
      mostrar(e instanceof FalloClub ? e.message : mensajeDeError(e, 'No se ha podido guardar. Prueba otra vez.'), { error: true });
      return false;
    } finally {
      enMarcha.current = false;
      setOcupado(false);
      // Tambien si ha fallado: lo normal es que alguien lo haya cambiado desde otro sitio.
      void olvidarClub(qc);
    }
  }, [mostrar, negocioId, qc]);

  const copiar = useCallback((texto: string) => {
    navigator.clipboard.writeText(texto).then(
      () => mostrar('Enlace copiado'),
      () => mostrar('No se ha podido copiar. Selecciónalo y cópialo a mano.', { error: true }),
    );
  }, [mostrar]);

  return { acciones: useMemo(() => ({ hacer, copiar, mostrar, ocupado }), [hacer, copiar, mostrar, ocupado]), nodo };
}

/** Un entero escrito a mano, entre dos topes. Null si no lo es. */
export function leerEntero(texto: string, min: number, max: number): number | null {
  const limpio = texto.replace(/[.\s]/g, '');
  if (!/^\d{1,7}$/.test(limpio)) return null;
  const n = Number(limpio);
  return n >= min && n <= max ? n : null;
}

export const entre = (min: number, max: number) => `Entre ${formatNumero(min)} y ${formatNumero(max)}.`;

/** Al guardar con algo mal, a la primera casilla que falla: en un movil puede haber quedado fuera de la vista. */
export const irAlFallo = () => requestAnimationFrame(() => {
  document.querySelector('.n-hoja .n-error-texto')?.closest('.n-campo')?.querySelector<HTMLElement>('input, select')?.focus();
});

export type ClaveNumero = Exclude<keyof AjustesClub, 'abierto' | 'mesa' | 'juegos' | 'sobres' | 'coleccion_premio_id'>;
/** `hasta`: no puede pasar de lo que se ponga en ese otro. */
export interface CampoNumero { clave: ClaveNumero; etiqueta: string; ayuda?: string; hasta?: ClaveNumero }

/** Varios ajustes que son numeros y se entienden juntos. */
export function HojaNumeros({ titulo, detalle, campos, ajustes, acciones, onCerrar }: {
  titulo: string; detalle?: string; campos: CampoNumero[]; ajustes: AjustesClub; acciones: Acciones; onCerrar: () => void;
}) {
  const [textos, setTextos] = useState(() => Object.fromEntries(campos.map((c) => [c.clave, String(ajustes[c.clave])])));
  const [mal, setMal] = useState<Record<string, string>>({});

  const guardar = () => {
    const leidos = campos.map((c) => [c.clave, leerEntero(textos[c.clave], ...(LIMITES[c.clave] ?? [0, 100_000]))] as const);
    const valores = Object.fromEntries(leidos);
    const fallan: Record<string, string> = {};
    for (const c of campos) {
      const v = valores[c.clave];
      const tope = c.hasta ? valores[c.hasta] : null;
      if (v === null) fallan[c.clave] = entre(...(LIMITES[c.clave] ?? [0, 100_000]));
      else if (tope !== null && v > tope) fallan[c.clave] = `Como mucho ${formatNumero(tope)}: no puede pasar de «${campos.find((x) => x.clave === c.hasta)?.etiqueta}».`;
    }
    setMal(fallan);
    if (Object.keys(fallan).length > 0) { irAlFallo(); return; }
    // Solo lo que se ha tocado: lo demas puede haberlo cambiado otra persona mientras.
    const cambios = Object.fromEntries(leidos.filter(([c, v]) => v !== ajustes[c]));
    if (Object.keys(cambios).length === 0) { onCerrar(); return; }
    void acciones.hacer(() => guardarAjustes(cambios), 'Guardado').then((bien) => { if (bien) onCerrar(); });
  };

  return (
    <Hoja
      titulo={titulo} detalle={detalle} onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho disabled={acciones.ocupado} onClick={guardar}>Guardar</Boton>}
    >
      {campos.map((c) => (
        <Campo
          key={c.clave} etiqueta={c.etiqueta} ayuda={c.ayuda}
          error={mal[c.clave]}
        >
          <Entrada
            inputMode="numeric" value={textos[c.clave]} aria-invalid={!!mal[c.clave]}
            onChange={(e) => { setTextos((t) => ({ ...t, [c.clave]: e.target.value })); setMal(({ [c.clave]: _, ...m }) => m); }}
          />
        </Campo>
      ))}
    </Hoja>
  );
}

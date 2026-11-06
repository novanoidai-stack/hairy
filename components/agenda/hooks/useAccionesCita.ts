// Las acciones de un toque sobre una cita desde la agenda: confirmar, ha llegado y no
// vino. El no-show siempre lo decide una persona y siempre va por `marcar_cita_no_show`,
// que es lo que sabe si hay una fianza que capturar. La agenda solo pregunta.
import { useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { CITA_STATUS } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { eslabonesParaOperar } from '@/lib/agenda/cadena';
import { primeraFase } from '@/lib/agenda/estadoCita';

interface Opciones {
  citas: any[];
  negocioId: string;
  setCitas: (fn: (prev: any[]) => any[]) => void;
  registrarHistorial: (citaId: string, negocioId: string, cambios: { campo: string; anterior: string; nuevo: string }[], motivo?: string) => Promise<void>;
  avisar: (texto: string, opciones?: { error?: boolean }) => void;
  refrescar: () => void;
}

const ERRORES_NO_SHOW: Record<string, string> = {
  no_autorizado: 'No tienes permiso para marcar ausencias.',
  cita_futura: 'La cita aún no ha empezado.',
  estado_no_valido: 'Solo se puede marcar en citas confirmadas. Confírmala primero o cancélala.',
};

export function useAccionesCita(op: Opciones) {
  const ref = useRef(op);
  ref.current = op;

  // Los estados de una cadena se operan desde su primer eslabon, y en cadena.
  const idsDe = (cita: any): string[] => {
    const cadena = cita.grupo_id ? eslabonesParaOperar(cita, ref.current.citas) : [];
    return cadena.length > 0 && cadena[0].id === cita.id ? cadena.map((c) => c.id) : [cita.id];
  };

  const confirmar = useCallback(async (cita: { id: string; grupo_id?: string | null; cliente_id?: string | null; inicio: string }) => {
    const o = ref.current;
    const ids = idsDe(cita);
    o.setCitas((prev) => prev.map((c) => (ids.includes(c.id) ? { ...c, estado: CITA_STATUS.CONFIRMADA } : c)));
    const { error } = await supabase.from('citas').update({ estado: CITA_STATUS.CONFIRMADA }).in('id', ids);
    if (error) {
      o.avisar(mensajeDeError(error), { error: true });
      o.refrescar();
      return false;
    }
    for (const id of ids) {
      void o
        .registrarHistorial(id, o.negocioId, [{ campo: 'estado', anterior: CITA_STATUS.PENDIENTE, nuevo: CITA_STATUS.CONFIRMADA }], 'Confirmada desde la cola del día')
        .catch(() => {});
    }
    o.avisar('Cita confirmada');
    return true;
  }, []);

  // El check-in es la hora de inicio de la primera fase: ver estadoCita.ts.
  const haLlegado = useCallback(async (cita: any) => {
    const o = ref.current;
    const fase = primeraFase<any>(cita.cita_fases);
    if (!fase?.id) {
      o.avisar('Abre la cita para marcar la llegada.', { error: true });
      return false;
    }
    const ahora = new Date().toISOString();
    const marcar = (valor: string | null) =>
      o.setCitas((prev) =>
        prev.map((c) =>
          c.id === cita.id
            ? { ...c, cita_fases: (c.cita_fases ?? []).map((f: any) => (f.id === fase.id ? { ...f, iniciada_at: valor } : f)) }
            : c,
        ),
      );
    marcar(ahora);
    const { error } = await supabase.from('cita_fases').update({ iniciada_at: ahora }).eq('id', fase.id);
    if (error) {
      marcar(null);
      o.avisar(mensajeDeError(error), { error: true });
      return false;
    }
    return true;
  }, []);

  const noVino = useCallback(async (cita: any) => {
    const o = ref.current;
    const ids = idsDe(cita);
    for (const id of ids) {
      const { data, error } = await supabase.rpc('marcar_cita_no_show', { p_cita_id: id });
      const res = (data ?? {}) as { ok?: boolean; error?: string; hold_pago_id?: string | null; capturar_auto?: boolean };
      if (error || !res.ok) {
        if (id === cita.id) {
          o.avisar(ERRORES_NO_SHOW[res.error ?? ''] || mensajeDeError(error, 'No se ha podido marcar.'), { error: true });
          return false;
        }
        continue;
      }
      if (res.capturar_auto && res.hold_pago_id) {
        try {
          await supabase.functions.invoke('capturar-hold', { body: { pago_id: res.hold_pago_id } });
        } catch {
          /* la fianza no bloquea el no-show: queda para capturar a mano */
        }
      }
    }
    o.setCitas((prev) => prev.map((c) => (ids.includes(c.id) ? { ...c, estado: CITA_STATUS.NO_PRESENTADA } : c)));
    o.refrescar();
    return true;
  }, []);

  return { confirmar, haLlegado, noVino };
}

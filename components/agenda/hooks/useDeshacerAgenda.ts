// Deshacer y rehacer movimientos. La pila vive en memoria de esta sesion, pero la cita es
// compartida: otra persona ha podido moverla o cerrarla, asi que antes de escribir se
// comprueba el lote entero. Aplicarlo a medias dejaria la agenda peor que antes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { CITA_STATUS } from '@/lib/constants';
import {
  PILA_VACIA,
  deshacer as deshacerPaso,
  descartar as descartarPaso,
  mismoSitioInstante,
  registrar as registrarPaso,
  rehacer as rehacerPaso,
  snapshotDe,
  type PasoAgenda,
  type PilaAgenda,
} from '@/lib/agendaUndo';

interface Opciones {
  negocioId: string;
  setCitas: (fn: (prev: any[]) => any[]) => void;
  registrarHistorial: (citaId: string, negocioId: string, cambios: { campo: string; anterior: string; nuevo: string }[], motivo?: string) => Promise<void>;
  avisar: (texto: string, opciones?: { error?: boolean }) => void;
  bloqueado: boolean;
}

export function useDeshacerAgenda(op: Opciones) {
  const [pila, setPila] = useState<PilaAgenda>(PILA_VACIA);
  const ocupado = useRef(false);
  const ref = useRef(op);
  ref.current = op;
  const pilaRef = useRef(pila);
  pilaRef.current = pila;

  const registrar = useCallback((paso: PasoAgenda) => setPila((p) => registrarPaso(p, paso)), []);

  const aplicar = async (paso: PasoAgenda, sentido: 'antes' | 'despues'): Promise<'aplicado' | 'obsoleto' | 'fallo'> => {
    const o = ref.current;
    const verbo = sentido === 'antes' ? 'deshacer' : 'rehacer';
    ocupado.current = true;
    try {
      const { data: actuales, error } = await supabase
        .from('citas')
        .select('id, estado, inicio, fin, fin_activa, fin_espera, profesional_id')
        .in('id', paso.map((c) => c.citaId));
      if (error) {
        o.avisar(`No se ha podido comprobar la cita. Inténtalo otra vez.`, { error: true });
        return 'fallo';
      }
      for (const cambio of paso) {
        const actual = actuales?.find((c: any) => c.id === cambio.citaId);
        if (!actual) {
          o.avisar(`No se puede ${verbo}: la cita ya no existe.`, { error: true });
          return 'obsoleto';
        }
        // Misma regla que el arrastre: deshacer alcanza a todo lo que se puede mover.
        if (actual.estado === CITA_STATUS.CANCELADA) {
          o.avisar(`No se puede ${verbo}: la cita está cancelada.`, { error: true });
          return 'obsoleto';
        }
        const origen = sentido === 'antes' ? cambio.despues : cambio.antes;
        if (!mismoSitioInstante(snapshotDe(actual as any), origen)) {
          o.avisar(`No se puede ${verbo}: la cita se ha movido por otro lado.`, { error: true });
          return 'obsoleto';
        }
      }
      for (const cambio of paso) {
        const destino = cambio[sentido];
        const origen = sentido === 'antes' ? cambio.despues : cambio.antes;
        const payload = {
          inicio: destino.inicio,
          fin: destino.fin,
          fin_activa: destino.fin_activa,
          fin_espera: destino.fin_espera,
          profesional_id: destino.profesional_id,
        };
        const { error: e2 } = await supabase.from('citas').update(payload).eq('id', cambio.citaId);
        if (e2) {
          o.avisar(`No se ha podido ${verbo}. Inténtalo otra vez.`, { error: true });
          return 'fallo';
        }
        o.setCitas((prev) =>
          prev.map((c) => {
            if (c.id !== cambio.citaId) return c;
            const delta = new Date(destino.inicio).getTime() - new Date(c.inicio).getTime();
            const fases = (c.cita_fases ?? []).map((f: any) => ({
              ...f,
              inicio: new Date(new Date(f.inicio).getTime() + delta).toISOString(),
              fin: new Date(new Date(f.fin).getTime() + delta).toISOString(),
            }));
            return { ...c, ...payload, cita_fases: fases };
          }),
        );
        const cambios = [
          { campo: 'inicio', anterior: origen.inicio, nuevo: destino.inicio },
          { campo: 'fin', anterior: origen.fin, nuevo: destino.fin },
        ];
        if (origen.profesional_id !== destino.profesional_id) {
          cambios.push({ campo: 'profesional_id', anterior: origen.profesional_id, nuevo: destino.profesional_id });
        }
        await o.registrarHistorial(cambio.citaId, o.negocioId, cambios, sentido === 'antes' ? 'Deshacer movimiento' : 'Rehacer movimiento');
      }
      return 'aplicado';
    } finally {
      ocupado.current = false;
    }
  };

  const deshacer = useCallback(async () => {
    const r = deshacerPaso(pilaRef.current);
    if (!r || ocupado.current) return;
    const res = await aplicar(r.aplicar, 'antes');
    if (res === 'aplicado') {
      setPila(r.pila);
      ref.current.avisar('Deshecho');
    } else if (res === 'obsoleto') setPila((p) => descartarPaso(p, 'deshacer'));
  }, []);

  const rehacer = useCallback(async () => {
    const r = rehacerPaso(pilaRef.current);
    if (!r || ocupado.current) return;
    const res = await aplicar(r.aplicar, 'despues');
    if (res === 'aplicado') setPila(r.pila);
    else if (res === 'obsoleto') setPila((p) => descartarPaso(p, 'rehacer'));
  }, []);

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tecla = e.key.toLowerCase();
      if (tecla !== 'z' && tecla !== 'y') return;
      const el = e.target as HTMLElement | null;
      const escribiendo = !!el && (['input', 'textarea'].includes(el.tagName?.toLowerCase()) || el.isContentEditable);
      if (ref.current.bloqueado || ocupado.current || escribiendo) return;
      const esRehacer = tecla === 'y' || e.shiftKey;
      const pendientes = esRehacer ? pilaRef.current.rehacer : pilaRef.current.deshacer;
      if (pendientes.length === 0) return;
      e.preventDefault();
      void (esRehacer ? rehacer() : deshacer());
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [deshacer, rehacer]);

  return { registrar, deshacer, rehacer };
}

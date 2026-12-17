// Mover y estirar citas: de la decision pura (lib/agenda/soltar) a la base de datos.
//
// La tarjeta se mueve en cuanto se suelta y, si algo falla, vuelve a su sitio y se dice
// por que. Antes se esperaba a la BD y un error se tragaba en silencio. Todos los caminos
// dejan paso de deshacer: antes "mover a otra hora" y "colocar igualmente" no lo dejaban.
import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { CITA_STATUS_BLOQUEAN_SOLAPE } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { snapshotDe, type PasoAgenda } from '@/lib/agendaUndo';
import { pisaOtraCitaAlSoltar } from '@/lib/agenda/solapeAlSoltar';
import { TRASLADO_MAX_MIN } from '@/lib/agenda/operacionesCita';
import { esReservaGrupo, eslabonesParaOperar } from '@/lib/agenda/cadena';
import { desplazarFases } from '@/lib/agenda/citaFases';
import {
  candidataDe,
  choqueDeCadena,
  decidirSuelta,
  moverCadena,
  rompeOrdenDeCadena,
  type Colocacion,
  type DecisionSuelta,
  type PayloadMover,
} from '@/lib/agenda/soltar';
import { decidirEstirado, type DecisionEstirar, type PayloadEstirar } from '@/lib/agenda/estirar';
import { horaDe, mismoDia } from '@/lib/agenda/tiempo';
import type { ContextoDia } from '@/lib/agenda/contextoDia';
import type { Solapamiento } from '@/lib/agenda/ajustes';
import { voz } from '@/lib/negocio/voz';

export type DialogoMover =
  | { tipo: 'alternativa'; cita: any; horaTxt: string; payload: PayloadMover; col: Colocacion; overflowMin: number | null }
  | { tipo: 'aviso_franja'; cita: any; motivo: string; horaTxt: string; payload: PayloadMover; col: Colocacion }
  | { tipo: 'aviso_reposo'; cita: any; overflowMin: number; hostNombre: string; horaTxt: string; payload: PayloadMover; col: Colocacion }
  | { tipo: 'aviso_solape'; cita: any; conNombre: string; horaTxt: string; payload: PayloadMover; col: Colocacion; alternativa: { horaTxt: string; payload: PayloadMover; col: Colocacion } | null }
  | { tipo: 'cadena'; cita: any; eslabones: any[]; payload: PayloadMover; col: Colocacion; deltaMs: number; choca: boolean }
  | { tipo: 'estirar'; cita: any; motivo: string; payload: PayloadEstirar; forzar: boolean };

interface Opciones {
  /** El dia en el que cae una cita: la semana suelta en cualquiera de los siete. */
  contextoDe: (dia: Date) => ContextoDia<any>;
  /** Todas las cargadas: una cadena puede tener eslabones en otro dia. */
  citas: any[];
  solapamiento: Solapamiento;
  clienteMap: Map<string, any>;
  negocioId: string;
  setCitas: (fn: (prev: any[]) => any[]) => void;
  registrarHistorial: (citaId: string, negocioId: string, cambios: { campo: string; anterior: string; nuevo: string }[], motivo?: string) => Promise<void>;
  onPaso: (paso: PasoAgenda) => void;
  avisar: (texto: string, opciones?: { error?: boolean; deshacer?: boolean }) => void;
  refrescar: () => void;
}

const nombreDe = (id: string | null | undefined, mapa: Map<string, any>) =>
  (id && mapa.get(id)?.nombre) || voz('esa clienta', 'ese cliente');

const diaDe = (instante: number | string) => {
  const d = new Date(instante);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

export function useMoverCita(op: Opciones) {
  const [dialogo, setDialogo] = useState<DialogoMover | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const ref = useRef(op);
  ref.current = op;

  const previsualizar = useCallback((cita: any, profId: string, inicioMs: number): DecisionSuelta => {
    const o = ref.current;
    const x = o.contextoDe(diaDe(inicioMs));
    return decidirSuelta({
      cita,
      profesionalId: profId,
      inicioMs,
      dia: x.dia,
      citas: x.citasDia,
      franjas: x.franjasDe(profId),
      aperturaMs: x.aperturaMs,
      cierreMs: x.cierreMs,
      solapamiento: o.solapamiento,
    });
  }, []);

  const previsualizarEstirado = useCallback((cita: any, finMs: number): DecisionEstirar => {
    const o = ref.current;
    const x = o.contextoDe(diaDe(cita.inicio));
    return decidirEstirado({
      cita,
      finMs,
      dia: x.dia,
      citas: x.citasDia,
      franjas: x.franjasDe(cita.profesional_id),
      cierreMs: x.cierreMs,
      solapamiento: o.solapamiento,
    });
  }, []);

  // Lo que cambia en pantalla al instante. Las fases se mueven con la cita: llegan
  // despues por Realtime, y en la demo no llegan nunca.
  const parcheLocal = (cita: any, payload: Record<string, unknown>) => {
    const delta = payload.inicio ? new Date(payload.inicio as string).getTime() - new Date(cita.inicio).getTime() : 0;
    const fases = Array.isArray(cita.cita_fases) && cita.cita_fases.length > 0 && delta !== 0
      ? desplazarFases(cita.cita_fases, delta)
      : cita.cita_fases;
    return { ...payload, cita_fases: fases };
  };

  const volverAtras = (ids: Map<string, any>) => {
    ref.current.setCitas((prev) => prev.map((c) => ids.get(c.id) ?? c));
  };

  const escribir = useCallback(
    async (
      cambios: { cita: any; payload: PayloadMover; col: Colocacion }[],
      o2: { motivo: string; forzar?: boolean; aviso: string },
    ) => {
      const o = ref.current;
      const originales = new Map(cambios.map(({ cita }) => [cita.id, cita]));
      const marca = o2.forzar ? { solape_forzado: true } : {};
      o.setCitas((prev) =>
        prev.map((c) => {
          const m = cambios.find((x) => x.cita.id === c.id);
          return m ? { ...c, ...parcheLocal(c, { ...m.payload, ...marca }) } : c;
        }),
      );

      // Ultimo control contra la BD: todo lo anterior se ha decidido con la foto local y
      // mientras se arrastraba ha podido entrar una cita por el portal o por WhatsApp.
      if (!o2.forzar) {
        for (const { cita, payload, col } of cambios) {
          // Con margen: el trayecto de una cita a domicilio cae fuera de su [inicio, fin].
          const margen = TRASLADO_MAX_MIN * 60_000;
          const { data: choque, error: errChoque } = await supabase
            .from('citas')
            .select('id, inicio, fin_activa, fin_espera, fin, traslado_antes_min, traslado_despues_min')
            .eq('profesional_id', payload.profesional_id)
            .in('estado', CITA_STATUS_BLOQUEAN_SOLAPE)
            .neq('id', cita.id)
            .lt('inicio', new Date(Date.parse(payload.fin) + margen).toISOString())
            .gt('fin', new Date(Date.parse(payload.inicio) - margen).toISOString());
          if (errChoque) {
            volverAtras(originales);
            o.avisar(mensajeDeError(errChoque), { error: true });
            return false;
          }
          const otras = (choque ?? []).filter((c: any) => !originales.has(c.id));
          if (pisaOtraCitaAlSoltar(candidataDe(cita, col), otras, payload.profesional_id, cita.id)) {
            volverAtras(originales);
            o.avisar('Ahí acaba de entrar otra cita. La tuya sigue donde estaba.', { error: true });
            o.refrescar();
            return false;
          }
        }
      }

      const paso: PasoAgenda = [];
      for (const { cita, payload } of cambios) {
        const { error } = await supabase.from('citas').update({ ...payload, ...marca }).eq('id', cita.id);
        if (error) {
          // El candado de BD es la ultima linea de defensa: esto es la educacion de la UI.
          volverAtras(originales);
          o.avisar(mensajeDeError(error), { error: true });
          o.refrescar();
          return false;
        }
        paso.push({ citaId: cita.id, antes: snapshotDe(cita), despues: snapshotDe({ ...cita, ...payload }) });
        const hist = [
          { campo: 'inicio', anterior: cita.inicio, nuevo: payload.inicio },
          { campo: 'fin', anterior: cita.fin, nuevo: payload.fin },
        ];
        if (payload.profesional_id !== cita.profesional_id) {
          hist.push({ campo: 'profesional_id', anterior: cita.profesional_id, nuevo: payload.profesional_id });
        }
        void o.registrarHistorial(cita.id, o.negocioId, hist, o2.motivo).catch(() => {});
      }
      o.onPaso(paso);
      o.avisar(o2.aviso, { deshacer: true });
      return true;
    },
    [],
  );

  const aplicarUna = useCallback(
    (cita: any, payload: PayloadMover, col: Colocacion, motivo: string, forzar = false) =>
      escribir([{ cita, payload, col }], {
        motivo,
        forzar,
        aviso: mismoDia(new Date(cita.inicio), new Date(col.inicioMs))
          ? `Movida a las ${horaDe(col.inicioMs)}`
          : `Movida al ${new Date(col.inicioMs).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' })} a las ${horaDe(col.inicioMs)}`,
      }),
    [escribir],
  );

  // Una cadena se comprueba antes de escribir: la clienta no puede estar en dos sillas.
  const conCadena = useCallback(
    (cita: any, payload: PayloadMover, col: Colocacion, seguir: () => void) => {
      const o = ref.current;
      if (cita.grupo_id && !esReservaGrupo(cita.grupo_id, o.citas)) {
        const eslabones = eslabonesParaOperar(cita, o.citas).filter((c: any) => c.estado !== 'cancelada');
        if (eslabones.length > 1 && rompeOrdenDeCadena(cita, col, eslabones as any)) {
          const deltaMs = col.inicioMs - new Date(cita.inicio).getTime();
          setDialogo({
            tipo: 'cadena',
            cita,
            eslabones,
            payload,
            col,
            deltaMs,
            choca: !!choqueDeCadena(eslabones as any, deltaMs, o.citas, o.solapamiento),
          });
          return;
        }
      }
      seguir();
    },
    [],
  );

  const soltar = useCallback(
    (cita: any, profId: string, inicioMs: number) => {
      const o = ref.current;
      const d = previsualizar(cita, profId, inicioMs);
      switch (d.tipo) {
        case 'sin_cambio':
          return;
        case 'ok':
          conCadena(cita, d.payload, d.col, () => void aplicarUna(cita, d.payload, d.col, 'Reagendado (arrastre)'));
          return;
        case 'rechazo':
          o.avisar(d.mensaje, { error: true });
          return;
        case 'aviso_franja':
          setDialogo({ tipo: 'aviso_franja', cita, motivo: d.motivo, horaTxt: d.horaTxt, payload: d.payload, col: d.col });
          return;
        case 'aviso_reposo': {
          const host = o.citas.find((c) => c.id === d.hostId);
          setDialogo({
            tipo: 'aviso_reposo',
            cita,
            overflowMin: d.overflowMin,
            hostNombre: nombreDe(host?.cliente_id, o.clienteMap),
            horaTxt: d.horaTxt,
            payload: d.payload,
            col: d.col,
          });
          return;
        }
        case 'aviso_solape': {
          const con = o.citas.find((c) => c.id === d.conId);
          setDialogo({
            tipo: 'aviso_solape',
            cita,
            conNombre: nombreDe(con?.cliente_id, o.clienteMap),
            horaTxt: d.horaTxt,
            payload: d.payload,
            col: d.col,
            alternativa: d.alternativa,
          });
          return;
        }
        case 'alternativa':
          setDialogo({ tipo: 'alternativa', cita, horaTxt: d.horaTxt, payload: d.payload, col: d.col, overflowMin: d.overflowMin });
          return;
      }
    },
    [aplicarUna, conCadena, previsualizar],
  );

  const escribirEstirado = useCallback(async (cita: any, payload: PayloadEstirar, forzar: boolean, motivo: string) => {
    const o = ref.current;
    const original = new Map([[cita.id, cita]]);
    const marca = forzar ? { solape_forzado: true } : {};
    o.setCitas((prev) => prev.map((c) => (c.id === cita.id ? { ...c, ...payload, ...marca } : c)));
    const { error } = await supabase.from('citas').update({ ...payload, ...marca }).eq('id', cita.id);
    if (error) {
      volverAtras(original);
      o.avisar(mensajeDeError(error), { error: true });
      o.refrescar();
      return;
    }
    void o.registrarHistorial(cita.id, o.negocioId, [{ campo: 'fin', anterior: cita.fin, nuevo: payload.fin }], motivo).catch(() => {});
    o.onPaso([{ citaId: cita.id, antes: snapshotDe(cita), despues: snapshotDe({ ...cita, ...payload }) }]);
    o.avisar(`Ahora termina a las ${horaDe(payload.fin)}`, { deshacer: true });
  }, []);

  const estirar = useCallback(
    (cita: any, finMs: number) => {
      const o = ref.current;
      const d = previsualizarEstirado(cita, finMs);
      if (d.tipo === 'sin_cambio') return;
      if (d.tipo === 'rechazo') {
        o.avisar(d.mensaje, { error: true });
        return;
      }
      if (d.tipo === 'ok') {
        void escribirEstirado(cita, d.payload, false, 'Duracion cambiada (estirar)');
        return;
      }
      setDialogo({ tipo: 'estirar', cita, motivo: d.motivo, payload: d.payload, forzar: d.tipo === 'aviso_solape' });
    },
    [escribirEstirado, previsualizarEstirado],
  );

  const aceptarDialogo = useCallback(
    async (opcion: 'principal' | 'alternativa' | 'solo_esta' = 'principal') => {
      const d = dialogo;
      if (!d) return;
      setAplicando(true);
      try {
        switch (d.tipo) {
          case 'alternativa':
            await aplicarUna(d.cita, d.payload, d.col, 'Reagendado (hueco sugerido)');
            break;
          case 'aviso_franja':
            await aplicarUna(d.cita, d.payload, d.col, `Reagendado con aviso aceptado: ${d.motivo}`);
            break;
          case 'aviso_reposo':
            // Pisa el trabajo de otra cita a sabiendas: sin marcarla, el candado de la BD
            // la rechaza. Es lo que hacia que "colocar igualmente" no hiciera nada.
            await aplicarUna(d.cita, d.payload, d.col, `Encajada en reposo (se pasa ${d.overflowMin} min, riesgo asumido)`, true);
            break;
          case 'aviso_solape':
            if (opcion === 'alternativa' && d.alternativa) {
              await aplicarUna(d.cita, d.alternativa.payload, d.alternativa.col, 'Reagendado (hueco sugerido)');
            } else {
              await aplicarUna(d.cita, d.payload, d.col, 'Solape forzado con aviso', true);
            }
            break;
          case 'cadena':
            if (opcion === 'solo_esta') {
              await aplicarUna(d.cita, d.payload, d.col, 'Reagendado (eslabon suelto)');
            } else {
              await escribir(moverCadena(d.eslabones as any, d.deltaMs), {
                motivo: 'Cadena movida entera',
                aviso: `Cadena movida a las ${horaDe(new Date(d.eslabones[0].inicio).getTime() + d.deltaMs)}`,
              });
            }
            break;
          case 'estirar':
            await escribirEstirado(d.cita, d.payload, d.forzar, `Duracion cambiada con aviso: ${d.motivo}`);
            break;
        }
        setDialogo(null);
      } finally {
        setAplicando(false);
      }
    },
    [aplicarUna, dialogo, escribir, escribirEstirado],
  );

  return {
    previsualizar,
    previsualizarEstirado,
    soltar,
    estirar,
    dialogo,
    aplicando,
    cerrarDialogo: useCallback(() => setDialogo(null), []),
    aceptarDialogo,
  };
}

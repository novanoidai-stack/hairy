// Los numeros del mes de una persona y su comision. Se piden al abrir este pliegue, filtrados por ella.
import { useEffect, useState } from 'react';
import { Aviso, Boton, Cargando, Cifra, Cifras, Dialogo, Enlace } from '@/components/numeros/kit.web';
import { BloqueRenderer } from '@/components/chispa/BloqueRenderer.web';
import { supabase } from '@/lib/supabase';
import { formatEUR, formatNumero, formatPct } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { registrarEventoIA } from '@/lib/registroUniversal';
import { aFecha, deFecha, finDeMes, inicioDeMes, soloMes, sumarDias } from '@/lib/equipo/fechas';
import { numerosDelMes, ocupacion, traerTodo, type CitaMes, type NumerosMes, type Ocupacion } from '@/lib/equipo/numeros';
import type { FilaCierre, FilaHorario } from '@/lib/equipo/turnos';
import type { Cobro } from '@/lib/metricasNegocio';
import { leerBloqueos, type Persona } from './datosEquipo';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

type Resenas = { media: number; total: number } | null;

export function NumerosPersona({ persona, negocioId, horarios, cierres, usuarioId }: {
  persona: Persona;
  negocioId: string;
  horarios: FilaHorario[];
  cierres: FilaCierre[];
  usuarioId: string;
}) {
  const [n, setN] = useState<NumerosMes | null>(null);
  const [o, setO] = useState<Ocupacion | null>(null);
  const [resenas, setResenas] = useState<Resenas>(null);
  const [error, setError] = useState('');
  const ayuda = useAyudaIA();
  const hoy = aFecha(new Date());

  useEffect(() => {
    let vivo = true;
    const ahora = new Date();
    const desde = deFecha(inicioDeMes(hoy));
    const hasta = deFecha(sumarDias(finDeMes(hoy), 1));
    (async () => {
      try {
        const [citas, cobros, bloqueos, servicios, opiniones] = await Promise.all([
          traerTodo<CitaMes>((a, z) => supabase.from('citas')
            .select('id, cliente_id, servicio_id, inicio, fin, fin_activa, fin_espera, ventanas_ocupadas, estado, cobrada')
            .eq('negocio_id', negocioId).eq('profesional_id', persona.id)
            .gte('inicio', desde.toISOString()).lt('inicio', hasta.toISOString()).order('inicio').order('id').range(a, z)),
          traerTodo<Cobro>((a, z) => supabase.from('cobros').select('total_cents, propina_cents, estado, cobrado_at')
            .eq('negocio_id', negocioId).eq('profesional_id', persona.id).eq('estado', 'completado')
            .gte('cobrado_at', desde.toISOString()).lt('cobrado_at', hasta.toISOString()).order('cobrado_at').order('id').range(a, z)),
          leerBloqueos(negocioId, inicioDeMes(hoy), hoy, persona.id),
          supabase.from('servicios').select('id, precio').eq('negocio_id', negocioId),
          supabase.from('resenas').select('puntuacion, profesional_puntuacion').eq('negocio_id', negocioId).eq('profesional_id', persona.id).eq('visible', true).limit(1000),
        ]);
        if (!vivo) return;
        const precios = new Map<string, number>(((servicios.data ?? []) as Array<{ id: string; precio: number | null }>).map((s) => [s.id, Math.round((s.precio ?? 0) * 100)]));
        setN(numerosDelMes({ citas, cobros, ahora, precioCents: (id) => precios.get(id ?? '') ?? 0 }));
        setO(ocupacion({ profesionalId: persona.id, desde, hasta: ahora, horarios, bloqueos, cierres, citas }));
        const notas = ((opiniones.data ?? []) as Array<{ puntuacion: number | null; profesional_puntuacion: number | null }>)
          .map((r) => r.profesional_puntuacion ?? r.puntuacion).filter((v): v is number => v != null);
        setResenas(notas.length ? { media: notas.reduce((s, v) => s + v, 0) / notas.length, total: notas.length } : null);
      } catch (e) {
        if (vivo) setError(mensajeDeError(e, 'No se pudieron cargar sus números.'));
      }
    })();
    return () => { vivo = false; };
    // horarios y cierres vienen de la carga general: si cambian, se recalcula con lo nuevo.
  }, [persona.id, negocioId, horarios, cierres, hoy]);

  if (error) return <Aviso tono="error" texto={error} />;
  if (!n) return <Cargando lineas={3} />;

  const analizar = () => {
    const ingresos = formatEUR(n.cobradoCents);
    const entrada = { nombre: persona.nombre, citas: n.citasHechas, ocupacion: o?.pct ?? null, ingresos: n.cobradoCents / 100, ticketMedio: n.ticketMedioCents / 100 };
    const desc = `Analiza el rendimiento del mes de ${persona.nombre}:
    - ${n.citasHechas} citas hechas y ${n.citasPorVenir} por venir
    - Ocupación: ${o?.pct != null ? `${o.pct} % de sus horas de trabajo` : 'sin datos, no tiene horario'}
    - Cobrado: ${ingresos}, en ${n.numCobros} cobros
    - Ticket medio: ${formatEUR(n.ticketMedioCents)}
    - No vinieron: ${n.noVinieron}

    Identifica si hay sobrecarga (>85% ocupación) o demasiados huecos (<40% ocupación).
    FORMATO OBLIGATORIO (nada de párrafos de prosa corridos):
    - Titular corto en **negrita** (máximo 8 palabras) con el veredicto general.
    - 2 a 4 viñetas, una por línea empezando por "- ", cada una con la métrica clave en **negrita** y, si aplica, una
      acción sugerida concreta para solucionar la sobrecarga o los huecos.
    - Si hay sobrecarga o huecos relevantes, esa viñeta empieza con "ATENCION"; si el rendimiento está sano, con "OK".`;
    ayuda.analizar(desc, entrada).then(() => {
      registrarEventoIA({
        negocio_id: negocioId, usuario_id: usuarioId, funcion_ia: 'analizar_rendimiento_equipo', entrada,
        resultado: 'Completado', por_que: 'Solicitud manual de análisis de rendimiento',
      });
    });
  };

  return (
    <>
      <Cifras>
        <Cifra
          grande etiqueta="Cobrado" valor={formatEUR(n.cobradoCents, { decimales: 'auto' })}
          nota={n.previstoCents > 0 ? `Previsto: ${formatEUR(n.previstoCents, { decimales: 'auto' })}` : undefined}
        />
        <Cifra grande etiqueta="Ocupación" valor={o?.pct != null ? formatPct(o.pct) : '—'} nota={o?.pct != null ? 'De sus horas, sin reposos ni ausencias' : 'No tiene horario'} />
      </Cifras>
      <div className="eq-separado">
        <Cifras>
          <Cifra etiqueta="Citas" valor={formatNumero(n.citasHechas)} nota={n.citasPorVenir > 0 ? `${formatNumero(n.citasPorVenir)} por venir` : undefined} />
          <Cifra etiqueta="Ticket medio" valor={n.numCobros ? formatEUR(n.ticketMedioCents, { decimales: 'auto' }) : '—'} />
          <Cifra etiqueta={voz('Clientas', 'Clientes')} valor={formatNumero(n.clientas)} />
          {n.propinasCents > 0 ? <Cifra etiqueta="Propinas" valor={formatEUR(n.propinasCents, { decimales: 'auto' })} /> : null}
          {n.noVinieron > 0 ? <Cifra etiqueta="No vinieron" valor={formatNumero(n.noVinieron)} /> : null}
          {resenas ? <Cifra etiqueta="Reseñas" valor={`${formatNumero(Math.round(resenas.media * 10) / 10, 1)} de 5`} nota={resenas.total === 1 ? 'Una opinión' : `${formatNumero(resenas.total)} opiniones`} /> : null}
        </Cifras>
      </div>
      <div className="eq-separado">
        {ayuda.estado.tipo === 'idle' ? <Enlace onClick={analizar}>Analizar su mes</Enlace> : null}
        {ayuda.estado.tipo === 'cargando' ? <Cargando lineas={2} /> : null}
        {ayuda.estado.tipo === 'vacio' ? <p className="n-t13 n-suave">No hay nada que destacar este mes.</p> : null}
        {ayuda.estado.tipo === 'error' ? <Aviso tono="error" texto={ayuda.estado.mensaje} acciones={<Boton compacto onClick={ayuda.reintentar}>Reintentar</Boton>} /> : null}
        {ayuda.estado.tipo === 'listo' ? ayuda.estado.bloques.map((b, i) => <BloqueRenderer key={i} bloque={b} />) : null}
      </div>
    </>
  );
}

// Una sola formula, la de la BD: el navegador no calcula comisiones. Si la RPC no contesta se ensena
// una raya, nunca un numero aproximado.
export function ComisionPersona({ persona, pctSalon, gestiona, onVerComisiones, onHecho }: {
  persona: Persona;
  pctSalon: number | null;
  gestiona: boolean;
  onVerComisiones: () => void;
  onHecho: (texto: string, error?: boolean) => void;
}) {
  const [cents, setCents] = useState<number | null | undefined>(undefined);
  const [pct, setPct] = useState<number | null>(persona.comision_pct ?? pctSalon);
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const hoy = aFecha(new Date());
  const desde = inicioDeMes(hoy);
  const hasta = finDeMes(hoy);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.rpc('calcular_comisiones_periodo', {
        p_profesional_id: persona.id,
        p_desde: deFecha(desde).toISOString(),
        p_hasta: deFecha(sumarDias(hasta, 1)).toISOString(),
      });
      if (!vivo) return;
      if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
      const res = data as { ok?: boolean; resultado?: { comision_cents?: number; porcentaje_aplicado?: number } } | null;
      if (!res?.ok) { setCents(null); return; }
      setCents(res.resultado?.comision_cents ?? null);
      if (res.resultado?.porcentaje_aplicado != null) setPct(res.resultado.porcentaje_aplicado);
    })();
    return () => { vivo = false; };
  }, [persona.id, desde, hasta]);

  const liquidar = async () => {
    setOcupado(true);
    const { data, error } = await supabase.rpc('liquidar_comision_periodo', {
      p_profesional_id: persona.id, p_periodo_inicio: desde, p_periodo_fin: hasta, p_marcar_pagada: false,
    });
    setOcupado(false);
    setConfirmar(false);
    if (error) { onHecho(mensajeDeError(error, 'No se pudo liquidar la comisión.'), true); return; }
    const res = data as { ok?: boolean; error?: string; importe_comision_cents?: number; porcentaje_aplicado?: number } | null;
    // La RPC contesta ok:false con un motivo hablado (periodo que pisa otro, ya pagada): se relata tal cual.
    if (!res?.ok) { onHecho(res?.error ?? 'No se pudo liquidar la comisión.', true); return; }
    onHecho(`Liquidación guardada: ${formatEUR(res.importe_comision_cents ?? 0)} (${formatPct(res.porcentaje_aplicado ?? 0, 1)}).`);
  };

  return (
    <>
      <Cifras>
        <Cifra etiqueta="Porcentaje" valor={pct != null ? formatPct(pct, 1) : '—'} nota={persona.comision_pct == null ? local('El del salón') : undefined} />
        <Cifra etiqueta={`Devengado en ${soloMes(hoy)}`} valor={cents === undefined ? '…' : formatEUR(cents)} />
      </Cifras>
      {gestiona ? (
        <div className="eq-acciones">
          <Boton tipo="secundario" onClick={() => setConfirmar(true)}>Liquidar el mes</Boton>
          <Boton tipo="quieto" onClick={onVerComisiones}>Ver comisiones</Boton>
        </div>
      ) : null}
      {confirmar ? (
        <Dialogo
          titulo={`Liquidar a ${persona.nombre}`} texto={`Se congela lo devengado en ${soloMes(hoy)}${cents != null ? `: ${formatEUR(cents)}` : ''}.`}
          confirmar="Liquidar el mes" ocupado={ocupado} onConfirmar={liquidar} onCancelar={() => setConfirmar(false)}
        />
      ) : null}
    </>
  );
}

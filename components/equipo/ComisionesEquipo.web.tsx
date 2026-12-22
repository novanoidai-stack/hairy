// Comisiones del equipo en una sola vista: arriba lo que se debe a cada persona y lo pagado; a un
// gesto, el "que pasa si"; debajo, las liquidaciones. Viene de Informes: quien paga esta en Equipo.
//
// La cifra sale siempre de la RPC calcular_comisiones_periodo, la misma que congela la liquidacion.
// Si no llega para alguien se dice "no disponible": nunca se calcula aqui. El "que pasa si" es una
// simulacion y por eso puede usar motor.js, partiendo de la base que da la RPC.
import './comisiones.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { can, getUserProfile } from '@/lib/auth';
import { mensajeDeError } from '@/lib/errores';
import { contar, formatEUR, formatEuros, formatNumero, formatPct } from '@/lib/dinero';
import { traerTodo } from '@/lib/equipo/numeros';
import { AVISO_LEGAL, AVISO_SUELO_SALARIAL, CUOTA_PATRONAL_PCT, DESGLOSE_CUOTA_PATRONAL } from '@/lib/comisiones/parametrosLegales';
import {
  compararEscenarios, dentroDelPeriodo, deLaPersona, etiquetaPeriodo, finExclusivo, importeCsv, leerAjustes, ordenarLineas,
  origenPct, periodoDe, periodoEnCurso, periodoVecino, simularEscenario, situacionDe, textoCsv,
  type AjustesComision, type CalculoComision, type Escenario, type FichaComision, type LineaEquipo, type Liquidacion,
  type PeriodoComision, type SituacionPersona, type Tramo,
} from '@/lib/comisiones/equipo';
import {
  Aviso, Avatar, Boton, Campo, Cargando, Cifra, Cifras, Dialogo, Enlace, Entrada, Fila, Hoja, Lista, Marca, Pliegue,
  Seccion, Segmento, Vacio, useBreve,
} from '@/components/numeros/kit.web';
import { local } from '@/lib/negocio/local';

const PCT_RAPIDOS = [20, 25, 30, 35, 40];
const TRAMOS_INICIALES: Tramo[] = [{ desde: 0, hasta: 2000, porcentaje: 25 }, { desde: 2000, hasta: null, porcentaje: 35 }];
/** La formula cae a este % si ni la ficha ni Ajustes dicen nada. */
const PCT_DEFECTO_FORMULA = 15;

type Respuesta = { ok?: boolean; error?: string };

function descargar(nombre: string, texto: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

const fechaCorta = (iso: string) => format(new Date(iso), 'd MMM yyyy', { locale: es });
const periodoDeLiquidacion = (l: Liquidacion) => `${format(new Date(l.periodo_inicio), 'd MMM', { locale: es })} – ${fechaCorta(new Date(new Date(l.periodo_fin).getTime() - 1).toISOString())}`;

function etiquetaEstado(s: SituacionPersona['estado']): { texto: string; tono?: 'aviso' | 'bien' } {
  if (s === 'pagada') return { texto: 'Pagada', tono: 'bien' };
  if (s === 'cerrada') return { texto: 'Por pagar', tono: 'aviso' };
  if (s === 'sin_cerrar') return { texto: 'Sin cerrar' };
  return { texto: 'Sin comisión' };
}

export function ComisionesEquipo({ isMobile, negocioId }: { isMobile: boolean; negocioId: string }) {
  const breve = useBreve();
  const [permitido, setPermitido] = useState<boolean | null>(null);
  const [ajustes, setAjustes] = useState<AjustesComision | null>(null);
  const [fichas, setFichas] = useState<FichaComision[]>([]);
  const [periodo, setPeriodo] = useState<PeriodoComision | null>(null);
  const [lineas, setLineas] = useState<LineaEquipo[]>([]);
  const [liquidaciones, setLiquidaciones] = useState<Liquidacion[]>([]);
  const [errorLiquidaciones, setErrorLiquidaciones] = useState<string | null>(null);
  const [gastosCents, setGastosCents] = useState(0);
  const [sinAsignarCents, setSinAsignarCents] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [persona, setPersona] = useState<string | null>(null);
  const [liquidacion, setLiquidacion] = useState<Liquidacion | null>(null);
  const [cerrarTodo, setCerrarTodo] = useState(false);
  const [confirmar, setConfirmar] = useState<null | { tipo: 'pagar' | 'anular'; l: Liquidacion }>(null);
  const [verFechas, setVerFechas] = useState(false);
  const [alcance, setAlcance] = useState<'periodo' | 'todas'>('periodo');

  // Lo primero: quien mira y como cierra el salon sus comisiones.
  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    (async () => {
      try {
        const perfil = await getUserProfile();
        if (!vivo) return;
        // Dinero de todo el equipo: lo mismo que Informes, no lo que abre la pantalla de Equipo.
        if (!can(perfil, 'informes.ver')) { setPermitido(false); setCargando(false); return; }
        setPermitido(true);
        const [cfg, personas] = await Promise.all([
          supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle(),
          supabase.from('profesionales').select('id, nombre, activo, comision_pct, tipo_relacion, foto_perfil').eq('negocio_id', negocioId).order('nombre'),
        ]);
        if (personas.error) throw personas.error;
        if (!vivo) return;
        const leidos = leerAjustes(cfg.data?.config as Record<string, unknown> | null);
        setAjustes(leidos);
        setFichas((personas.data as FichaComision[]) ?? []);
        setPeriodo(periodoDe(new Date(), leidos.periodo));
      } catch (err) {
        if (vivo) { setError(mensajeDeError(err)); setCargando(false); }
      }
    })();
    return () => { vivo = false; };
  }, [negocioId]);

  const cargarLiquidaciones = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('obtener_liquidaciones', { p_profesional_id: null, p_estado: null });
    if (err) { setErrorLiquidaciones(mensajeDeError(err)); return; }
    const r = data as Respuesta & { liquidaciones?: Liquidacion[] };
    if (r?.ok === false) { setErrorLiquidaciones(r.error ?? 'No se han podido cargar las liquidaciones.'); return; }
    setErrorLiquidaciones(null);
    setLiquidaciones(r?.liquidaciones ?? []);
  }, []);

  const cargarCalculos = useCallback(async (p: PeriodoComision, a: AjustesComision, personas: FichaComision[]) => {
    const desde = p.desde.toISOString();
    const hasta = finExclusivo(p).toISOString();
    return Promise.all(personas.map(async (f): Promise<LineaEquipo> => {
      const base = {
        fichaId: f.id, nombre: f.nombre, foto: f.foto_perfil ?? null, activo: f.activo,
        autonomo: f.tipo_relacion === 'autonomo', origenPct: origenPct(f, a),
      };
      try {
        const { data, error: err } = await supabase.rpc('calcular_comisiones_periodo', { p_profesional_id: f.id, p_desde: desde, p_hasta: hasta });
        if (err) return { ...base, calculo: null, error: mensajeDeError(err) };
        const r = data as Respuesta & { resultado?: CalculoComision };
        if (r?.ok === false || !r?.resultado) return { ...base, calculo: null, error: r?.error ?? 'Dato no disponible.' };
        return { ...base, calculo: r.resultado, error: null };
      } catch (err) {
        return { ...base, calculo: null, error: mensajeDeError(err) };
      }
    }));
  }, []);

  const cargar = useCallback(async () => {
    if (!periodo || !ajustes) return;
    setCargando(true);
    setError(null);
    try {
      const desde = periodo.desde.toISOString();
      const hasta = finExclusivo(periodo).toISOString();
      // PostgREST corta en 1.000 filas: sin paginar, un salon con mucho movimiento veria gastos a medias.
      const [nuevas, gastos, sueltos] = await Promise.all([
        cargarCalculos(periodo, ajustes, fichas),
        traerTodo<{ importe_cents: number }>((a, b) => supabase.from('gastos').select('importe_cents')
          .eq('negocio_id', negocioId).gte('fecha', desde).lt('fecha', hasta).order('id').range(a, b)),
        traerTodo<{ total_cents: number; propina_cents: number | null }>((a, b) => supabase.from('cobros').select('total_cents, propina_cents')
          .eq('negocio_id', negocioId).eq('estado', 'completado').is('profesional_id', null)
          .gte('cobrado_at', desde).lt('cobrado_at', hasta).order('id').range(a, b)),
        cargarLiquidaciones(),
      ]);
      setLineas(ordenarLineas(nuevas));
      setGastosCents(gastos.reduce((s, g) => s + (g.importe_cents ?? 0), 0));
      setSinAsignarCents(sueltos.reduce((s, c) => s + c.total_cents - (c.propina_cents ?? 0), 0));
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setCargando(false);
    }
  }, [periodo, ajustes, fichas, negocioId, cargarCalculos, cargarLiquidaciones]);

  useEffect(() => { void cargar(); }, [cargar]);

  const situaciones = useMemo(() => {
    const mapa = new Map<string, SituacionPersona>();
    if (!periodo) return mapa;
    for (const l of lineas) {
      const suyas = liquidaciones.filter((x) => deLaPersona(x, l.fichaId) && dentroDelPeriodo(x, periodo));
      mapa.set(l.fichaId, situacionDe(l.calculo?.comision_cents ?? 0, suyas));
    }
    return mapa;
  }, [lineas, liquidaciones, periodo]);

  const conDato = lineas.filter((l) => l.calculo);
  const sinDato = lineas.filter((l) => !l.calculo);
  const total = (f: (s: SituacionPersona) => number) => conDato.reduce((s, l) => s + f(situaciones.get(l.fichaId) as SituacionPersona), 0);
  const seDebe = total((s) => s.pendienteCents);
  const pagado = total((s) => s.pagadoCents);
  const porCerrar = conDato.filter((l) => situaciones.get(l.fichaId)?.estado === 'sin_cerrar');
  const enCurso = periodo ? periodoEnCurso(periodo) : false;
  const nadieConPct = lineas.length > 0 && lineas.every((l) => l.origenPct !== 'ficha');

  const textoPct = (l: LineaEquipo) => {
    const pct = formatPct(l.calculo?.porcentaje_aplicado ?? 0, 1);
    if (l.origenPct === 'salon') return `${pct} de Ajustes`;
    if (l.origenPct === 'defecto') return `${pct} por defecto`;
    return pct;
  };

  // --- Acciones. Los errores llegan como ok:false con un texto: se enseñan tal cual. ---
  const accion = async (rpc: string, args: Record<string, unknown>, hecho: string) => {
    setOcupado(true);
    try {
      const { data, error: err } = await supabase.rpc(rpc, args);
      if (err) throw err;
      const r = data as Respuesta;
      if (r?.ok === false) { breve.mostrar(r.error ?? 'No se ha podido hacer.', { error: true }); return false; }
      if (hecho) breve.mostrar(hecho);
      return true;
    } catch (err) {
      breve.mostrar(mensajeDeError(err), { error: true });
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const argsGenerar = (fichaId: string) => ({
    p_profesional_id: fichaId,
    p_periodo_inicio: (periodo as PeriodoComision).desde.toISOString(),
    p_periodo_fin: finExclusivo(periodo as PeriodoComision).toISOString(),
  });

  const generar = async (l: LineaEquipo) => {
    if (await accion('generar_liquidacion', argsGenerar(l.fichaId), `Liquidación de ${l.nombre} cerrada.`)) await cargar();
  };

  const generarTodas = async () => {
    setCerrarTodo(false);
    setOcupado(true);
    const fallos: string[] = [];
    for (const l of porCerrar) {
      try {
        const { data, error: err } = await supabase.rpc('generar_liquidacion', argsGenerar(l.fichaId));
        if (err) throw err;
        const r = data as Respuesta;
        if (r?.ok === false) fallos.push(`${l.nombre}: ${r.error}`);
      } catch (err) {
        fallos.push(`${l.nombre}: ${mensajeDeError(err)}`);
      }
    }
    setOcupado(false);
    // Antes esto no miraba la respuesta: si fallaba, parecia que todo habia ido bien.
    if (fallos.length) breve.mostrar(fallos.join(' · '), { error: true });
    else breve.mostrar(`${contar(porCerrar.length, 'liquidación', 'liquidaciones')} cerradas.`);
    await cargar();
  };

  const rehacer = async (l: LineaEquipo, s: SituacionPersona) => {
    const anterior = s.liquidaciones[0];
    if (!anterior) return;
    if (!await accion('anular_liquidacion', { p_liquidacion_id: anterior.id }, '')) return;
    await generar(l);
  };

  const aplicarConfirmacion = async () => {
    if (!confirmar) return;
    const { tipo, l } = confirmar;
    setConfirmar(null);
    const ok = tipo === 'pagar'
      ? await accion('marcar_liquidacion_pagada', { p_liquidacion_id: l.id }, 'Marcada como pagada.')
      : await accion('anular_liquidacion', { p_liquidacion_id: l.id }, 'Liquidación anulada.');
    if (ok) { setLiquidacion(null); await cargar(); }
  };

  // --- Exportar ---
  const exportarComisiones = () => {
    if (!periodo) return;
    const hoy = simularEscenario(lineas, { modelo: 'configurado' });
    const filas = conDato.map((l, i) => {
      const c = l.calculo as CalculoComision;
      const s = situaciones.get(l.fichaId) as SituacionPersona;
      return [
        l.nombre, c.num_cobros, importeCsv(c.ventas_cents), importeCsv(c.propinas_cents), importeCsv(c.base_cents),
        formatNumero(c.porcentaje_aplicado, 1), importeCsv(c.comision_cents), importeCsv(Math.round((hoy.lineas[i]?.costeEmpresa ?? 0) * 100)),
        etiquetaEstado(s.estado).texto, importeCsv(s.pagadoCents), importeCsv(s.pendienteCents),
      ];
    });
    descargar(`comisiones_${format(periodo.desde, 'yyyy-MM-dd')}.csv`, textoCsv(
      ['Profesional', 'Cobros', 'Ventas sin propina (EUR)', 'Propinas (EUR)', 'Base (EUR)', '% aplicado', 'Comisión (EUR)', 'Coste de empresa (EUR)', 'Estado', 'Pagado (EUR)', 'Pendiente (EUR)'],
      filas,
    ));
  };

  const listaLiquidaciones = useMemo(() => {
    const vivas = alcance === 'todas' ? liquidaciones : liquidaciones.filter((l) => periodo && dentroDelPeriodo(l, periodo));
    return [...vivas].sort((a, b) => new Date(b.periodo_fin).getTime() - new Date(a.periodo_fin).getTime());
  }, [liquidaciones, alcance, periodo]);

  const exportarLiquidaciones = () => {
    descargar(`liquidaciones_${periodo ? format(periodo.desde, 'yyyy-MM-dd') : 'todas'}.csv`, textoCsv(
      ['Profesional', 'Periodo', 'Base (EUR)', '% aplicado', 'Comisión (EUR)', 'Estado', 'Creada', 'Pagada'],
      listaLiquidaciones.map((l) => [
        l.profesional_nombre ?? '', periodoDeLiquidacion(l), importeCsv(l.base_calculo_cents), formatNumero(l.porcentaje_aplicado, 1),
        importeCsv(l.importe_comision_cents), l.estado, format(new Date(l.created_at), 'dd/MM/yyyy HH:mm'),
        l.pagada_en ? format(new Date(l.pagada_en), 'dd/MM/yyyy HH:mm') : '',
      ]),
    ));
  };

  if (permitido === false) {
    return <Vacio titulo="Las comisiones las ve la dirección">Cada profesional ve lo suyo en Mi jornada.</Vacio>;
  }
  if (!periodo || !ajustes || (cargando && lineas.length === 0)) {
    return error ? <Aviso tono="error" titulo="No se han podido cargar las comisiones" texto={error} /> : <Cargando lineas={6} />;
  }

  const abierta = persona ? lineas.find((l) => l.fichaId === persona) ?? null : null;

  return (
    <>
      <div className="c-periodo">
        <span className="c-pasos">
          <Boton tipo="quieto" compacto aria-label="Periodo anterior" onClick={() => setPeriodo(periodoVecino(periodo, -1))}>
            <Ionicons color="currentColor" name="chevron-back" size={18} />
          </Boton>
          <span className="c-pasos-texto">{etiquetaPeriodo(periodo)}</span>
          <Boton tipo="quieto" compacto aria-label="Periodo siguiente" onClick={() => setPeriodo(periodoVecino(periodo, 1))}>
            <Ionicons color="currentColor" name="chevron-forward" size={18} />
          </Boton>
        </span>
        <Enlace neutro onClick={() => setVerFechas((v) => !v)}>{verFechas ? 'Volver a los periodos' : 'Otras fechas'}</Enlace>
      </div>

      {verFechas ? (
        <div className="c-fechas">
          <Campo etiqueta="Desde">
            <Entrada
              type="date" value={format(periodo.desde, 'yyyy-MM-dd')}
              onChange={(e) => { if (e.target.value) setPeriodo({ ...periodo, tipo: 'libre', desde: new Date(`${e.target.value}T00:00:00`) }); }}
            />
          </Campo>
          <Campo etiqueta="Hasta">
            <Entrada
              type="date" value={format(periodo.hasta, 'yyyy-MM-dd')}
              onChange={(e) => { if (e.target.value) setPeriodo({ ...periodo, tipo: 'libre', hasta: new Date(`${e.target.value}T23:59:59.999`) }); }}
            />
          </Campo>
        </div>
      ) : null}

      {error ? <div className="c-aviso"><Aviso tono="error" titulo="Faltan datos" texto={error} acciones={<Enlace onClick={() => { void cargar(); }}>Reintentar</Enlace>} /></div> : null}

      {sinDato.length > 0 ? (
        <div className="c-aviso">
          <Aviso
            tono="aviso" titulo={`Sin dato de ${contar(sinDato.length, 'persona')}`}
            texto="El total de abajo no las incluye. No se ha calculado nada por nuestra cuenta."
          />
        </div>
      ) : null}

      {nadieConPct ? (
        <div className="c-aviso">
          <Aviso
            tono="aviso" titulo="Nadie tiene porcentaje en su ficha"
            texto={ajustes.pctSalon !== null
              ? `Se aplica a todos el ${formatPct(ajustes.pctSalon, 1)} de Ajustes. Ponlo en cada ficha para que sea el vuestro.`
              : local`Se aplica a todos un ${formatPct(PCT_DEFECTO_FORMULA)} por defecto. No es un dato de tu salón: ponlo en Ajustes o en cada ficha.`}
          />
        </div>
      ) : null}

      <Cifras>
        <Cifra
          grande etiqueta={enCurso ? 'Generado hasta hoy, por pagar' : 'Se debe'} valor={formatEUR(seDebe)}
          nota={sinDato.length ? 'Sin contar a quien no tiene dato' : undefined}
        />
        <Cifra grande etiqueta="Pagado" valor={formatEUR(pagado)} />
      </Cifras>

      <Seccion titulo="Por persona" accion={<Enlace neutro onClick={exportarComisiones}>Exportar CSV</Enlace>}>
        {lineas.length === 0 ? <Vacio titulo="Aún no hay equipo">Da de alta a tu equipo para ver sus comisiones.</Vacio> : (
          <Lista>
            {lineas.map((l) => {
              const s = situaciones.get(l.fichaId);
              const e = etiquetaEstado(s?.estado ?? 'nada');
              return (
                <Fila
                  key={l.fichaId}
                  inicio={<Avatar nombre={l.nombre} foto={l.foto} />}
                  titulo={l.activo ? l.nombre : `${l.nombre} · ya no está en el equipo`}
                  detalle={l.calculo
                    ? `${textoPct(l)} de ${formatEUR(l.calculo.base_cents)} · ${contar(l.calculo.num_cobros, 'cobro')}`
                    : (l.error ?? 'Dato no disponible.')}
                  valor={l.calculo
                    ? <>{formatEUR(l.calculo.comision_cents)}<small><Marca tono={e.tono}>{e.texto}</Marca></small></>
                    : <small>No disponible</small>}
                  flecha
                  onPress={() => setPersona(l.fichaId)}
                />
              );
            })}
          </Lista>
        )}
        {porCerrar.length > 0 ? (
          <div style={{ marginTop: 16 }}>
            <Boton tipo="principal" disabled={ocupado} onClick={() => setCerrarTodo(true)}>
              {`Cerrar ${etiquetaPeriodo(periodo).toLowerCase()} para ${contar(porCerrar.length, 'persona')}`}
            </Boton>
          </div>
        ) : null}
        {sinAsignarCents > 0 ? (
          <p className="c-legal" style={{ marginTop: 14 }}>
            {formatEUR(sinAsignarCents)} {local('cobrados sin profesional no comisionan: son del salón.')}
          </p>
        ) : null}
      </Seccion>

      <Seccion>
        <QuePasaSi lineas={lineas} gastosCents={gastosCents} sinAsignarCents={sinAsignarCents} isMobile={isMobile} />
      </Seccion>

      <Seccion
        titulo="Liquidaciones"
        accion={listaLiquidaciones.length > 0 ? <Enlace neutro onClick={exportarLiquidaciones}>Exportar CSV</Enlace> : undefined}
      >
        <div style={{ marginBottom: 12 }}>
          <Segmento
            etiqueta="Qué liquidaciones ver" valor={alcance} onCambio={setAlcance}
            opciones={[{ valor: 'periodo', etiqueta: 'De este periodo' }, { valor: 'todas', etiqueta: 'Todas' }]}
          />
        </div>
        {errorLiquidaciones ? <Aviso tono="error" texto={errorLiquidaciones} /> : null}
        {listaLiquidaciones.length === 0 ? (
          <Vacio>{alcance === 'periodo' ? 'Aún no has cerrado este periodo.' : 'Aún no hay liquidaciones.'}</Vacio>
        ) : (
          <Lista>
            {listaLiquidaciones.map((l) => (
              <Fila
                key={l.id}
                titulo={l.profesional_nombre ?? 'Profesional'}
                detalle={periodoDeLiquidacion(l)}
                valor={<>{formatEUR(l.importe_comision_cents)}<small><MarcaLiquidacion l={l} /></small></>}
                flecha
                onPress={() => setLiquidacion(l)}
              />
            ))}
          </Lista>
        )}
      </Seccion>

      <Seccion>
        <Pliegue titulo="Cómo se calcula">
          <p className="c-legal">
            La comisión la calcula una sola fórmula sobre lo cobrado, sin propinas y sin IVA, con el porcentaje de la ficha de cada
            persona o, si no tiene, el de Ajustes. Lo que ves aquí es lo que se congela al cerrar y lo que ve cada profesional.
          </p>
          <p className="c-legal">
            «Te cuesta» suma a la comisión la cuota patronal, un {formatPct(CUOTA_PATRONAL_PCT, 1)} para un indefinido. A un autónomo no se
            le aplica. No incluye sueldos fijos, porque la aplicación no los guarda.
          </p>
          <div className="c-cuota">
            {DESGLOSE_CUOTA_PATRONAL.map((d) => <span key={d.concepto}>{d.concepto} {formatPct(d.pct, 1)}</span>)}
          </div>
          <p className="c-legal">{AVISO_SUELO_SALARIAL}</p>
          <p className="c-legal">{AVISO_LEGAL}</p>
        </Pliegue>
      </Seccion>

      {abierta ? (
        <HojaPersona
          l={abierta} s={situaciones.get(abierta.fichaId) as SituacionPersona} periodo={periodo} ocupado={ocupado} textoPct={textoPct}
          onCerrar={() => setPersona(null)}
          onGenerar={() => { void generar(abierta); }}
          onRehacer={(s) => { void rehacer(abierta, s); }}
          onPagar={(x) => setConfirmar({ tipo: 'pagar', l: x })}
          onAnular={(x) => setConfirmar({ tipo: 'anular', l: x })}
        />
      ) : null}

      {liquidacion ? (
        <HojaLiquidacion
          l={liquidacion} ocupado={ocupado} onCerrar={() => setLiquidacion(null)}
          onPagar={() => setConfirmar({ tipo: 'pagar', l: liquidacion })}
          onAnular={() => setConfirmar({ tipo: 'anular', l: liquidacion })}
        />
      ) : null}

      {cerrarTodo ? (
        <Dialogo
          titulo={`Cerrar ${etiquetaPeriodo(periodo).toLowerCase()}`}
          texto={`Se congelan ${formatEUR(porCerrar.reduce((s, l) => s + (l.calculo?.comision_cents ?? 0), 0))} para ${contar(porCerrar.length, 'persona')}.${enCurso ? ' El periodo aún no ha terminado: lo que se cobre después no entrará.' : ''}`}
          confirmar="Cerrar" ocupado={ocupado} onCancelar={() => setCerrarTodo(false)} onConfirmar={() => { void generarTodas(); }}
        />
      ) : null}

      {confirmar ? (
        <Dialogo
          titulo={confirmar.tipo === 'pagar' ? 'Marcar como pagada' : 'Anular esta liquidación'}
          texto={confirmar.tipo === 'pagar'
            ? `${confirmar.l.profesional_nombre ?? 'Esta persona'} cobra ${formatEUR(confirmar.l.importe_comision_cents)}. Solo se apunta: no mueve dinero.`
            : 'Deja de contar y podrás volver a cerrar el periodo.'}
          confirmar={confirmar.tipo === 'pagar' ? 'Marcar pagada' : 'Anular'}
          peligro={confirmar.tipo === 'anular'} ocupado={ocupado}
          onCancelar={() => setConfirmar(null)} onConfirmar={() => { void aplicarConfirmacion(); }}
        />
      ) : null}

      {breve.nodo}
    </>
  );
}

function MarcaLiquidacion({ l }: { l: Liquidacion }) {
  if (l.estado === 'pagada') return <Marca tono="bien">Pagada{l.pagada_en ? ` el ${format(new Date(l.pagada_en), 'd MMM', { locale: es })}` : ''}</Marca>;
  if (l.estado === 'anulada') return <Marca>Anulada</Marca>;
  return <Marca tono="aviso">Por pagar</Marca>;
}

function HojaPersona({ l, s, periodo, ocupado, textoPct, onCerrar, onGenerar, onRehacer, onPagar, onAnular }: {
  l: LineaEquipo;
  s: SituacionPersona;
  periodo: PeriodoComision;
  ocupado: boolean;
  textoPct: (l: LineaEquipo) => string;
  onCerrar: () => void;
  onGenerar: () => void;
  onRehacer: (s: SituacionPersona) => void;
  onPagar: (x: Liquidacion) => void;
  onAnular: (x: Liquidacion) => void;
}) {
  const c = l.calculo;
  const porPagar = s.liquidaciones.find((x) => x.estado === 'pendiente');
  return (
    <Hoja
      titulo={l.nombre} detalle={etiquetaPeriodo(periodo)} onCerrar={onCerrar}
      pie={c ? (
        <div className="c-pie">
          {s.estado === 'sin_cerrar' ? <Boton ancho tipo="principal" disabled={ocupado} onClick={onGenerar}>Cerrar {formatEUR(c.comision_cents)}</Boton> : null}
          {porPagar ? <Boton ancho tipo="principal" disabled={ocupado} onClick={() => onPagar(porPagar)}>Marcar pagada {formatEUR(porPagar.importe_comision_cents)}</Boton> : null}
        </div>
      ) : undefined}
    >
      {!c ? <Aviso tono="aviso" titulo="Dato no disponible" texto={l.error ?? 'El servidor no ha dado la cifra de esta persona.'} /> : (
        <>
          <Cifras><Cifra grande etiqueta="Comisión" valor={formatEUR(c.comision_cents)} nota={`${textoPct(l)} de ${formatEUR(c.base_cents)}`} /></Cifras>
          <div style={{ marginTop: 18 }}>
            <Lista>
              <Fila titulo="Ventas" detalle={`${contar(c.num_cobros, 'cobro')}, sin propinas`} valor={formatEUR(c.ventas_cents)} />
              {c.suplementos_cents > 0 ? <Fila titulo="Extras que no comisionan" valor={formatEUR(-c.suplementos_cents)} /> : null}
              <Fila
                titulo={c.comision_base === 'neto' ? 'Base sin IVA' : 'Base con IVA'}
                detalle={c.comision_base === 'neto' ? `IVA del ${formatPct(c.iva_pct, 1)} fuera` : 'Así lo tienes en Ajustes'}
                valor={formatEUR(c.base_cents)}
              />
              <Fila titulo="Propinas" detalle={c.incluir_propinas ? 'Suman a la base, como tienes en Ajustes' : 'Íntegras para quien las recibe'} valor={formatEUR(c.propinas_cents)} />
            </Lista>
          </div>
          {s.diferenciaCents !== 0 ? (
            <div style={{ marginTop: 16 }}>
              <Aviso
                tono="aviso" titulo="Ha cambiado desde que se cerró"
                texto={`Se cerró con ${formatEUR(s.liquidadoCents)} y hoy da ${formatEUR(s.devengadoCents)}.`}
                acciones={s.estado === 'cerrada' ? <Enlace disabled={ocupado} onClick={() => onRehacer(s)}>Rehacer</Enlace> : undefined}
              />
            </div>
          ) : null}
          {s.liquidaciones.length > 0 ? (
            <Seccion titulo="Liquidación">
              <Lista>
                {s.liquidaciones.map((x) => (
                  <Fila
                    key={x.id} titulo={formatEUR(x.importe_comision_cents)} detalle={periodoDeLiquidacion(x)} valor={<MarcaLiquidacion l={x} />}
                    accion={<Boton compacto tipo="quieto" disabled={ocupado} onClick={() => onAnular(x)}>Anular</Boton>}
                  />
                ))}
              </Lista>
            </Seccion>
          ) : null}
        </>
      )}
    </Hoja>
  );
}

function HojaLiquidacion({ l, ocupado, onCerrar, onPagar, onAnular }: {
  l: Liquidacion; ocupado: boolean; onCerrar: () => void; onPagar: () => void; onAnular: () => void;
}) {
  return (
    <Hoja
      titulo={l.profesional_nombre ?? 'Liquidación'} detalle={periodoDeLiquidacion(l)} onCerrar={onCerrar}
      pie={l.estado === 'anulada' ? undefined : (
        <div className="c-pie">
          {l.estado === 'pendiente' ? <Boton ancho tipo="principal" disabled={ocupado} onClick={onPagar}>Marcar pagada</Boton> : null}
          <Boton ancho tipo="peligro" disabled={ocupado} onClick={onAnular}>Anular</Boton>
        </div>
      )}
    >
      <Cifras><Cifra grande etiqueta="Comisión" valor={formatEUR(l.importe_comision_cents)} nota={`${formatPct(l.porcentaje_aplicado, 1)} de ${formatEUR(l.base_calculo_cents)}`} /></Cifras>
      <div style={{ marginTop: 18 }}>
        <Lista>
          <Fila titulo="Estado" valor={<MarcaLiquidacion l={l} />} />
          <Fila titulo="Cerrada el" valor={fechaCorta(l.created_at)} />
          {l.pagada_en ? <Fila titulo="Pagada el" valor={fechaCorta(l.pagada_en)} /> : null}
        </Lista>
      </div>
    </Hoja>
  );
}

function QuePasaSi({ lineas, gastosCents, sinAsignarCents, isMobile }: {
  lineas: LineaEquipo[]; gastosCents: number; sinAsignarCents: number; isMobile: boolean;
}) {
  const [modelo, setModelo] = useState<'plano' | 'tramos'>('plano');
  const [pct, setPct] = useState(30);
  const [otro, setOtro] = useState('');
  const [tramos, setTramos] = useState<Tramo[]>(TRAMOS_INICIALES);

  const conDato = lineas.filter((l) => l.calculo);
  // Los extras que no comisionan siguen siendo del salon: cuentan para el margen, sin el IVA.
  const noComisionableCents = sinAsignarCents + conDato.reduce((s, l) => {
    const c = l.calculo as CalculoComision;
    return s + c.suplementos_cents / (1 + c.iva_pct / 100);
  }, 0);
  const contexto = { gastosCents, noComisionableCents: Math.round(noComisionableCents) };
  const hoy = useMemo(() => simularEscenario(lineas, { modelo: 'configurado' }, contexto), [lineas, contexto.gastosCents, contexto.noComisionableCents]);
  const escenario: Escenario = modelo === 'plano' ? { modelo: 'plano', pct } : { modelo: 'tramos', tramos };
  const sim = useMemo(() => simularEscenario(lineas, escenario, contexto), [lineas, modelo, pct, tramos, contexto.gastosCents, contexto.noComisionableCents]);
  const d = compararEscenarios(hoy, sim);
  const avisos = [...new Set(sim.avisos.map((a: { texto: string }) => a.texto))] as string[];
  const cambiarTramo = (i: number, cambio: Partial<Tramo>) => setTramos((prev) => prev.map((t, j) => (j === i ? { ...t, ...cambio } : t)));

  return (
    <Pliegue titulo="Qué pasa si cambias las comisiones" nota="Simulación: no cambia nada">
      <div style={{ marginBottom: 14 }}>
        <Segmento
          etiqueta="Cómo simular" valor={modelo} onCambio={setModelo}
          opciones={[{ valor: 'plano', etiqueta: 'Un % igual para todos' }, { valor: 'tramos', etiqueta: 'Por tramos' }]}
        />
      </div>

      {modelo === 'plano' ? (
        <div className="c-fechas">
          <Segmento
            etiqueta="Porcentaje a simular" valor={otro ? 'otro' : String(pct)}
            onCambio={(v) => { if (v !== 'otro') { setPct(Number(v)); setOtro(''); } }}
            opciones={PCT_RAPIDOS.map((p) => ({ valor: String(p), etiqueta: formatPct(p) }))}
          />
          <Campo etiqueta="Otro %">
            <Entrada
              importe value={otro} placeholder="—" style={{ width: 88 }} aria-label="Otro porcentaje"
              onChange={(e) => {
                setOtro(e.target.value);
                const n = Number(e.target.value.replace(',', '.'));
                if (Number.isFinite(n) && n >= 0 && n <= 100) setPct(n);
              }}
            />
          </Campo>
        </div>
      ) : (
        <>
          <p className="c-legal">
            Cada porción de la base del periodo se paga a su tipo, como el IRPF. Deja vacío el último «hasta» para decir «de aquí en adelante».
          </p>
          {tramos.map((t, i) => (
            <div className="c-tramo" key={i}>
              <Campo etiqueta="Desde (€)">
                <Entrada importe value={String(t.desde)} onChange={(e) => cambiarTramo(i, { desde: Number(e.target.value.replace(',', '.')) || 0 })} />
              </Campo>
              <Campo etiqueta="Hasta (€)">
                <Entrada
                  importe value={t.hasta === null ? '' : String(t.hasta)} placeholder="en adelante"
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    cambiarTramo(i, { hasta: v === '' ? null : Number(v.replace(',', '.')) || 0 });
                  }}
                />
              </Campo>
              <Campo etiqueta="Al %">
                <Entrada importe value={String(t.porcentaje)} onChange={(e) => cambiarTramo(i, { porcentaje: Number(e.target.value.replace(',', '.')) || 0 })} />
              </Campo>
              <Boton
                tipo="quieto" compacto aria-label={`Quitar el tramo ${i + 1}`} disabled={tramos.length === 1}
                onClick={() => setTramos((prev) => prev.filter((_, j) => j !== i))}
              >
                <Ionicons color="currentColor" name="close" size={18} />
              </Boton>
            </div>
          ))}
          <Enlace
            onClick={() => setTramos((prev) => {
              const ultimo = prev[prev.length - 1];
              return [...prev, { desde: ultimo ? (ultimo.hasta ?? ultimo.desde + 2000) : 0, hasta: null, porcentaje: 40 }];
            })}
          >
            Añadir tramo
          </Enlace>
        </>
      )}

      <p className="c-frase">
        {d.igual ? 'Te saldría prácticamente igual que lo que tienes hoy.' : d.coste > 0
          ? `Te costaría ${formatEuros(d.coste)} más en este periodo, y el margen pasaría del ${formatPct(d.margenActualPct, 1)} al ${formatPct(d.margenSimuladoPct, 1)}.`
          : `Te ahorrarías ${formatEuros(Math.abs(d.coste))} en este periodo, y el margen pasaría del ${formatPct(d.margenActualPct, 1)} al ${formatPct(d.margenSimuladoPct, 1)}.`}
      </p>

      <Cifras>
        <Cifra etiqueta="Comisiones" valor={formatEuros(sim.totales.comisiones)} nota={`Hoy ${formatEuros(hoy.totales.comisiones)}`} />
        <Cifra etiqueta="Te cuesta" valor={formatEuros(sim.totales.costeEmpresa)} nota="Con cuota patronal" />
        <Cifra etiqueta="Cada punto de %" valor={formatEuros(sim.totales.costePorPuntoDeComision)} />
        <Cifra etiqueta={local('Margen del salón')} valor={formatEuros(sim.totales.margenSalon)} nota={gastosCents > 0 ? `Con ${formatEUR(gastosCents)} de gastos` : 'Sin gastos apuntados'} />
      </Cifras>

      {conDato.length > 0 ? (
        <div className="n-tabla-marco" style={{ marginTop: 16 }}>
          <table className="n-tabla">
            <thead>
              <tr>
                <th>Profesional</th>
                {isMobile ? null : <th className="n-derecha">Base</th>}
                <th className="n-derecha">Hoy</th>
                <th className="n-derecha">Simulado</th>
                {isMobile ? null : <th className="n-derecha">Te cuesta</th>}
              </tr>
            </thead>
            <tbody>
              {conDato.map((l, i) => (
                <tr key={l.fichaId}>
                  <td>{l.nombre}</td>
                  {isMobile ? null : <td className="n-derecha">{formatEUR((l.calculo as CalculoComision).base_cents)}</td>}
                  <td className="n-derecha">{formatEuros(hoy.lineas[i]?.comision)}</td>
                  <td className="n-derecha">{formatEuros(sim.lineas[i]?.comision)}</td>
                  {isMobile ? null : <td className="n-derecha">{formatEuros(sim.lineas[i]?.costeEmpresa)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {avisos.map((texto) => <div key={texto} style={{ marginTop: 12 }}><Aviso tono="aviso" texto={texto} /></div>)}
      {sim.lineas.flatMap((l: { avisos: string[] }) => l.avisos).length > 0 ? (
        <div style={{ marginTop: 12 }}><Aviso tono="aviso" texto={[...new Set(sim.lineas.flatMap((l: { avisos: string[] }) => l.avisos))][0] as string} /></div>
      ) : null}
    </Pliegue>
  );
}

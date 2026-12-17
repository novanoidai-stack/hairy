/**
 * Rendimiento del equipo: quien rinde, por que y como va contra el periodo anterior, mas los
 * objetivos. Vive en Equipo, que es donde se gestiona a las personas, y aqui solo entra quien puede
 * gestionarlas: la RPC lo vuelve a comprobar.
 *
 * Las comisiones no estan aqui. Tienen su pestana, y sale de la base de datos: lo que este ranking
 * trae como comision no se ensena para que no haya dos cifras de lo mismo.
 */
import './rendimiento.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { aCentimos, formatEUR, formatEuros, formatNumero, formatPct } from '@/lib/dinero';
import {
  cruzarPeriodos, detalleFila, fmtHoras, fmtMetrica, leerEquipo, leerObjetivo, METRICA_NOMBRE, METRICA_UNIDAD,
  NOMBRE_PERIODO, notaComparacion, ordenar, progresoObjetivo, rangosComparables, serieAcumulada, sinActividadTexto, textoOrden, valorOrden,
  variacionPct, type CobroSerie, type FilaRanking, type Metrica, type Orden, type Periodo, type Persona, type Rango, type Rangos,
} from '@/lib/equipo/rendimiento';
import { BarrasLista, GraficaLinea } from '@/components/charts/Graficas.web';
import {
  Aviso, Avatar, Barra, Boton, Campo, Cargando, Cifra, Cifras, Delta, Dialogo, Entrada, Fila, Hoja, Lista, Marca, Seccion,
  Segmento, Selector, Vacio, useBreve,
} from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

interface ObjetivoEquipo {
  id: string;
  profesional_id: string;
  profesional_nombre: string;
  metrica: Metrica;
  objetivo_valor: number;
  actual: number;
  bonus_cents: number | null;
}

type Formulario = { profesional_id: string; metrica: Metrica; valor: string; bonus: string };

const PERIODOS: Array<{ valor: Periodo; etiqueta: string }> = [
  { valor: 'hoy', etiqueta: 'Hoy' },
  { valor: 'semana', etiqueta: 'Semana' },
  { valor: 'mes', etiqueta: 'Mes' },
];

const ORDENES: Array<{ valor: Orden; etiqueta: string }> = [
  { valor: 'ingresos', etiqueta: 'Dinero' },
  { valor: 'servicios', etiqueta: 'Servicios' },
  { valor: 'horas', etiqueta: 'Horas' },
  { valor: 'productivo', etiqueta: 'Reposo' },
];

const EJEMPLO: Record<Metrica, string> = { ingresos: '3000', servicios: '80', horas: '160', productivo: '70' };

const TOPE_FILAS = 1000;

async function ranking(rango: Rango): Promise<FilaRanking[]> {
  const { data, error } = await supabase.rpc('equipo_jornada_ranking', {
    p_desde: rango.desde.toISOString(),
    p_hasta: rango.hasta.toISOString(),
  });
  if (error) throw error;
  return (data as { profesionales?: FilaRanking[] } | null)?.profesionales ?? [];
}

/** PostgREST corta en 1.000 filas: un mes de un salon con movimiento las pasa. */
async function cobrosEntre(negocioId: string, rango: Rango): Promise<CobroSerie[]> {
  const filas: CobroSerie[] = [];
  for (let desde = 0; ; desde += TOPE_FILAS) {
    const { data, error } = await supabase
      .from('cobros')
      .select('cobrado_at, total_cents, propina_cents')
      .eq('negocio_id', negocioId)
      .eq('estado', 'completado')
      .gte('cobrado_at', rango.desde.toISOString())
      .lt('cobrado_at', rango.hasta.toISOString())
      .order('cobrado_at')
      .order('id')
      .range(desde, desde + TOPE_FILAS - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as CobroSerie[]));
    if ((data ?? []).length < TOPE_FILAS) return filas;
  }
}

/** Sube o baja contra el mismo trozo del periodo anterior. Sin referencia no se dice nada. */
function DeltaOrden({ persona, orden }: { persona: Persona; orden: Orden }) {
  if (!persona.anterior) return null;
  const actual = valorOrden(persona, orden);
  const anterior = valorOrden(persona.anterior, orden);
  if (actual === null || anterior === null) return null;
  return orden === 'productivo' ? <Delta puntos={actual - anterior} /> : <Delta pct={variacionPct(actual, anterior)} />;
}

function DetallePersona({ persona, periodo, onCerrar }: { persona: Persona; periodo: Periodo; onCerrar: () => void }) {
  return (
    <Hoja titulo={persona.nombre} detalle={NOMBRE_PERIODO[periodo]} onCerrar={onCerrar}>
      <Cifras>
        <Cifra
          grande
          etiqueta="Generado"
          valor={formatEUR(persona.ingresosCents, { decimales: 'auto' })}
          nota={<DeltaOrden persona={persona} orden="ingresos" />}
        />
      </Cifras>
      {persona.motivo ? <p className="r-motivo">{persona.motivo}</p> : null}

      <h3 className="r-apartado">Lo que hay detrás</h3>
      <Lista>
        <Fila titulo="Citas completadas" valor={formatNumero(persona.citas)} />
        {persona.ticketCents !== null ? <Fila titulo="Ticket medio" valor={formatEUR(persona.ticketCents, { decimales: 'auto' })} /> : null}
        {persona.horas > 0 ? <Fila titulo="Horas fichadas" valor={fmtHoras(persona.horas)} /> : null}
        {persona.euroHoraCents !== null ? <Fila titulo="Por hora fichada" valor={formatEUR(persona.euroHoraCents, { decimales: 'auto' })} /> : null}
        {persona.propinasCents > 0 ? (
          <Fila titulo="Propinas" detalle="Aparte de lo generado" valor={formatEUR(persona.propinasCents, { decimales: 'auto' })} />
        ) : null}
      </Lista>

      {persona.servicios.length > 0 ? (
        <>
          <h3 className="r-apartado">Servicios más hechos</h3>
          <BarrasLista
            filas={persona.servicios.map((s) => ({ id: s.nombre, etiqueta: s.nombre, valor: s.count }))}
            formato={(v) => formatNumero(v)}
          />
        </>
      ) : null}

      {persona.reposoPct !== null ? (
        <>
          <h3 className="r-apartado">Reposo aprovechado</h3>
          <div className="r-reposo">
            <Barra pct={persona.reposoPct} />
            <span>
              {formatPct(persona.reposoPct)} · {formatNumero(persona.reposoUsadoMin)} de {formatNumero(persona.reposoTotalMin)} {voz('min con otra clienta', 'min con otro cliente')}
            </span>
          </div>
        </>
      ) : null}
    </Hoja>
  );
}

export function RendimientoEquipo({ isMobile = false }: { isMobile?: boolean }) {
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [orden, setOrden] = useState<Orden>('ingresos');
  // Lo cargado recuerda de que periodo es: al cambiar el selector, lo de antes sigue en pantalla
  // hasta que llega lo nuevo, y no puede leerse con el nombre del periodo nuevo.
  const [datos, setDatos] = useState<{ periodo: Periodo; rangos: Rangos; actual: FilaRanking[]; anterior: FilaRanking[] } | null>(null);
  const [cobros, setCobros] = useState<{ periodo: Periodo; lista: CobroSerie[] } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);

  const [objetivos, setObjetivos] = useState<ObjetivoEquipo[]>([]);
  const [errorObjetivos, setErrorObjetivos] = useState<string | null>(null);
  const [activos, setActivos] = useState<Array<{ id: string; nombre: string }>>([]);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [errorValor, setErrorValor] = useState<string | null>(null);
  const [errorBonus, setErrorBonus] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aEliminar, setAEliminar] = useState<ObjetivoEquipo | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const breve = useBreve();
  // Cambiar de periodo deprisa lanza varias cargas: solo vale la ultima.
  const ultimaCarga = useRef(0);

  const cargar = useCallback(async () => {
    const carga = ++ultimaCarga.current;
    const rangos = rangosComparables(periodo);
    setCargando(true);
    setError(null);
    try {
      const [actual, anterior] = await Promise.all([ranking(rangos.actual), ranking(rangos.anterior)]);
      if (carga !== ultimaCarga.current) return;
      setDatos({ periodo, rangos, actual, anterior });
    } catch (err) {
      if (carga === ultimaCarga.current) setError(mensajeDeError(err));
    } finally {
      if (carga === ultimaCarga.current) setCargando(false);
    }

    if (periodo === 'hoy') { setCobros(null); return; }
    // La grafica es un extra: si falla se queda sin grafica, no sin ranking.
    try {
      const perfil = await getUserProfile();
      if (!perfil?.negocio_id) return;
      const lista = await cobrosEntre(perfil.negocio_id, { desde: rangos.anteriorCompleto.desde, hasta: rangos.actual.hasta });
      if (carga === ultimaCarga.current) setCobros({ periodo, lista });
    } catch (err) {
      reportarError(err, { origen: 'app', tipo: 'operativo' });
      if (carga === ultimaCarga.current) setCobros(null);
    }
  }, [periodo]);

  const cargarObjetivos = useCallback(async () => {
    setErrorObjetivos(null);
    try {
      const perfil = await getUserProfile();
      if (!perfil?.negocio_id) return;
      const [resultado, equipo] = await Promise.all([
        supabase.rpc('objetivos_negocio_progreso'),
        supabase.from('profesionales').select('id, nombre')
          .eq('negocio_id', perfil.negocio_id).eq('activo', true).order('nombre'),
      ]);
      if (resultado.error) throw resultado.error;
      if (equipo.error) throw equipo.error;
      setObjetivos((resultado.data as { objetivos?: ObjetivoEquipo[] } | null)?.objetivos ?? []);
      setActivos((equipo.data as Array<{ id: string; nombre: string }>) ?? []);
    } catch (err) {
      setErrorObjetivos(mensajeDeError(err));
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { cargarObjetivos(); }, [cargarObjetivos]);

  const vista = datos?.periodo ?? periodo;
  const { personas, sinActividad } = useMemo(
    () => (datos ? cruzarPeriodos(datos.actual, datos.anterior) : { personas: [] as Persona[], sinActividad: 0 }),
    [datos],
  );
  const lista = useMemo(() => ordenar(personas, orden), [personas, orden]);
  const lectura = useMemo(() => leerEquipo(personas, vista), [personas, vista]);
  const serie = useMemo(
    () => (datos && cobros?.periodo === datos.periodo && cobros.lista.length
      ? serieAcumulada(cobros.lista, datos.rangos, datos.periodo)
      : []),
    [cobros, datos],
  );
  const persona = lista.find((p) => p.id === abierta) ?? null;

  const abrirFormulario = () => {
    setErrorValor(null);
    setErrorBonus(null);
    setFormulario({ profesional_id: activos[0]?.id ?? '', metrica: 'ingresos', valor: '', bonus: '' });
  };

  const guardarObjetivo = async () => {
    if (!formulario) return;
    const valor = leerObjetivo(formulario.valor);
    const bonusCents = formulario.bonus.trim() ? aCentimos(formulario.bonus) : null;
    const bonusMal = !!formulario.bonus.trim() && (bonusCents === null || bonusCents < 0);
    setErrorValor(valor === null ? 'Escribe un número mayor que cero.' : null);
    setErrorBonus(bonusMal ? 'Escribe un importe, por ejemplo 100.' : null);
    if (valor === null || bonusMal) return;
    setGuardando(true);
    try {
      const { error: errorRpc } = await supabase.rpc('guardar_objetivo_profesional', {
        p_profesional_id: formulario.profesional_id,
        p_metrica: formulario.metrica,
        p_objetivo_valor: valor,
        p_bonus_cents: bonusCents && bonusCents > 0 ? bonusCents : null,
      });
      if (errorRpc) throw errorRpc;
      setFormulario(null);
      breve.mostrar('Objetivo guardado');
      await cargarObjetivos();
    } catch (err) {
      breve.mostrar(mensajeDeError(err), { error: true });
    } finally {
      setGuardando(false);
    }
  };

  const eliminarObjetivo = async () => {
    if (!aEliminar) return;
    setEliminando(true);
    try {
      const { error: errorRpc } = await supabase.rpc('eliminar_objetivo_profesional', { p_id: aEliminar.id });
      if (errorRpc) throw errorRpc;
      setAEliminar(null);
      breve.mostrar('Objetivo eliminado');
      await cargarObjetivos();
    } catch (err) {
      breve.mostrar(mensajeDeError(err), { error: true });
    } finally {
      setEliminando(false);
    }
  };

  const yaTieneObjetivo = !!formulario
    && objetivos.some((o) => o.profesional_id === formulario.profesional_id && o.metrica === formulario.metrica);

  return (
    <div className="r-raiz">
      <div className="r-mandos">
        <Segmento opciones={PERIODOS} valor={periodo} onCambio={setPeriodo} ancho={isMobile} etiqueta="Periodo" />
        <Segmento opciones={ORDENES} valor={orden} onCambio={setOrden} ancho={isMobile} etiqueta="Ordenar por" />
      </div>

      {error ? (
        <Aviso tono="error" texto={error} acciones={<Boton compacto onClick={cargar}>Reintentar</Boton>} />
      ) : null}

      {cargando && !datos ? <Cargando lineas={6} /> : null}

      {datos && personas.length === 0 ? (
        <Vacio titulo={`Sin actividad ${NOMBRE_PERIODO[vista].toLowerCase()}`}>
          Cuando haya citas, cobros o fichajes, verás aquí quién rinde y por qué.
        </Vacio>
      ) : null}

      {personas.length > 0 ? (
        <>
          <div className="r-lectura" aria-live="polite">
            {lectura ? (
              <>
                <p className="n-t21">{lectura.titular}</p>
                {lectura.detalle ? <p>{lectura.detalle}</p> : null}
              </>
            ) : (
              <p className="n-t21">{NOMBRE_PERIODO[vista]} aún no hay cobros.</p>
            )}
          </div>

          <Seccion titulo="Quién rinde" nota={notaComparacion(vista)}>
            <Lista>
              {lista.map((p) => (
                <Fila
                  key={p.id}
                  inicio={<Avatar nombre={p.nombre} tamano={36} />}
                  titulo={p.nombre}
                  detalle={detalleFila(p)}
                  valor={(
                    <>
                      {textoOrden(p, orden)}
                      <small><DeltaOrden persona={p} orden={orden} /></small>
                    </>
                  )}
                  onPress={() => setAbierta(p.id)}
                  flecha
                />
              ))}
            </Lista>
            {sinActividad > 0 ? <p className="r-sin-actividad">{sinActividadTexto(sinActividad, vista)}</p> : null}
          </Seccion>

          {serie.length > 0 ? (
            <Seccion titulo="Lo que llevas" nota="Acumulado, sin propinas">
              <GraficaLinea
                puntos={serie}
                formato={(v) => formatEuros(v, { decimales: 'nunca' })}
                alto={isMobile ? 180 : 220}
                etiquetaValor={vista === 'semana' ? 'Esta semana' : 'Este mes'}
                etiquetaReferencia={vista === 'semana' ? 'La pasada' : 'El pasado'}
                resumen={lectura?.titular}
              />
            </Seccion>
          ) : null}
        </>
      ) : null}

      <Seccion
        titulo="Objetivos del mes"
        accion={<Boton compacto icono="add" onClick={abrirFormulario} disabled={activos.length === 0}>Nuevo objetivo</Boton>}
      >
        {errorObjetivos ? (
          <Aviso tono="error" texto={errorObjetivos} acciones={<Boton compacto onClick={cargarObjetivos}>Reintentar</Boton>} />
        ) : objetivos.length === 0 ? (
          <Vacio>Fija uno por persona: dinero, servicios, horas o reposo aprovechado. Verá su progreso en Mi jornada.</Vacio>
        ) : (
          <Lista>
            {objetivos.map((o) => {
              const pct = progresoObjetivo(o.actual, o.objetivo_valor);
              const hecho = pct >= 100;
              const bonus = o.bonus_cents ? `Bonus de ${formatEUR(o.bonus_cents, { decimales: 'auto' })}` : null;
              return (
                <div key={o.id} className="r-objetivo">
                  <Fila
                    titulo={`${o.profesional_nombre} · ${METRICA_NOMBRE[o.metrica]}`}
                    detalle={hecho ? <Marca tono="bien">{bonus ? `Conseguido. ${bonus}` : 'Conseguido'}</Marca> : bonus}
                    valor={`${fmtMetrica(o.metrica, o.actual)} de ${fmtMetrica(o.metrica, o.objetivo_valor)}`}
                    accion={(
                      <Boton
                        tipo="quieto" compacto icono="trash-outline"
                        aria-label={`Eliminar el objetivo de ${o.profesional_nombre}`}
                        onClick={() => setAEliminar(o)}
                      />
                    )}
                  />
                  <Barra pct={pct} />
                </div>
              );
            })}
          </Lista>
        )}
      </Seccion>

      {persona ? <DetallePersona persona={persona} periodo={vista} onCerrar={() => setAbierta(null)} /> : null}

      {formulario ? (
        <Hoja
          titulo="Nuevo objetivo"
          detalle="Lo verá en su Mi jornada"
          onCerrar={() => setFormulario(null)}
          pie={<Boton tipo="principal" ancho disabled={guardando} onClick={guardarObjetivo}>{guardando ? 'Guardando' : 'Guardar objetivo'}</Boton>}
        >
          <Campo etiqueta="Persona" ayuda={yaTieneObjetivo ? 'Ya tiene uno de esto: se sustituye.' : undefined}>
            <Selector value={formulario.profesional_id} onChange={(e) => setFormulario({ ...formulario, profesional_id: e.target.value })}>
              {activos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Selector>
          </Campo>
          <Campo etiqueta="Qué se mide">
            <Selector value={formulario.metrica} onChange={(e) => setFormulario({ ...formulario, metrica: e.target.value as Metrica })}>
              {(Object.keys(METRICA_NOMBRE) as Metrica[]).map((m) => <option key={m} value={m}>{METRICA_NOMBRE[m]}</option>)}
            </Selector>
          </Campo>
          <Campo etiqueta={`Objetivo del mes (${METRICA_UNIDAD[formulario.metrica]})`} error={errorValor}>
            <Entrada
              inputMode="decimal" value={formulario.valor} placeholder={EJEMPLO[formulario.metrica]}
              onChange={(e) => setFormulario({ ...formulario, valor: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Bonus al alcanzarlo (€, opcional)" error={errorBonus}>
            <Entrada
              inputMode="decimal" value={formulario.bonus} placeholder="100"
              onChange={(e) => setFormulario({ ...formulario, bonus: e.target.value })}
            />
          </Campo>
        </Hoja>
      ) : null}

      {aEliminar ? (
        <Dialogo
          titulo="¿Eliminar este objetivo?"
          texto={`${aEliminar.profesional_nombre} dejará de verlo en su Mi jornada.`}
          confirmar="Eliminar objetivo"
          peligro
          ocupado={eliminando}
          onConfirmar={eliminarObjetivo}
          onCancelar={() => setAEliminar(null)}
        />
      ) : null}

      {breve.nodo}
    </div>
  );
}

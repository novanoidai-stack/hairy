// Crear y editar una ausencia. Una sola forma de elegir los dias: de uno a otro, sueltos o repetidos.
import { useState } from 'react';
import { Boton, Campo, Entrada, Fila, Interruptor, Lista, Segmento, Selector } from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { CITA_STATUS_ACTIVOS } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import {
  chocaConAlguno, diasDelTramo, diasDeRepeticion, errorDeHoras, esPendiente, etiquetaAusencia, motivoLimpio, pareceDiaCompleto,
  rangoDeDia, rangosDeAusencia, TIPOS_AUSENCIA, type FilaBloqueo, type Frecuencia, type Rango,
} from '@/lib/equipo/ausencias';
import { aFecha, DIAS_LUNES_PRIMERO, deFecha, INICIALES_DIA, inicioDeMes, mayuscula, NOMBRES_DIA, sumarDias, textoLargo, type Fecha } from '@/lib/equipo/fechas';
import { traerTodo } from '@/lib/equipo/numeros';
import { horaDeIso, Mes } from './AusenciasPersona.web';
import type { Persona } from './datosEquipo';
import { voz } from '@/lib/negocio/voz';

type Modo = 'tramo' | 'dias' | 'repetir';
type Conflicto = { id: string; profesional_id: string; inicio: string; fin: string; cliente?: { nombre?: string } | null; servicio?: { nombre?: string } | null };

export function NuevaAusencia({ persona, personas, negocioId, multiple, fechaInicial, onHecho }: {
  persona: Persona;
  personas: Persona[];
  negocioId: string;
  multiple: boolean;
  fechaInicial?: Fecha;
  onHecho: (texto: string) => void;
}) {
  const hoy = aFecha(new Date());
  const primero = fechaInicial ?? hoy;
  const [tipo, setTipo] = useState('vacaciones');
  const [modo, setModo] = useState<Modo>('tramo');
  const [desde, setDesde] = useState(primero);
  const [hasta, setHasta] = useState(primero);
  const [dias, setDias] = useState<Set<Fecha>>(new Set([primero]));
  const [mes, setMes] = useState(inicioDeMes(primero));
  const [todoElDia, setTodoElDia] = useState(true);
  const [horaInicio, setHoraInicio] = useState('09:00');
  const [horaFin, setHoraFin] = useState('18:00');
  const [motivo, setMotivo] = useState('');
  const [frecuencia, setFrecuencia] = useState<Frecuencia>('semanal');
  const [diasSemana, setDiasSemana] = useState<number[]>([]);
  const [diaMes, setDiaMes] = useState(1);
  const [fin, setFin] = useState(sumarDias(primero, 90));
  const [elegidas, setElegidas] = useState<string[]>([persona.id]);
  const [conflictos, setConflictos] = useState<Conflicto[] | null>(null);
  const [cancelar, setCancelar] = useState<Record<string, boolean>>({});
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const horas = { todoElDia, horaInicio, horaFin };
  const diasElegidos = (): Fecha[] => {
    if (modo === 'tramo') return desde <= hasta ? diasDelTramo(desde, hasta) : [];
    if (modo === 'dias') return [...dias].sort();
    return diasDeRepeticion({ frecuencia, diasSemana, diaMes, desde, hasta: fin });
  };
  const rangos = (): Rango[] => rangosDeAusencia(diasElegidos(), horas, modo === 'tramo');

  const crearBloqueos = async () => {
    const grupoId = elegidas.length > 1 ? crypto.randomUUID() : null;
    const base = { negocio_id: negocioId, tipo, motivo: motivo.trim() || null, grupo_bloqueo_id: grupoId };
    for (const profesionalId of elegidas) {
      if (modo !== 'repetir') {
        const { error: e } = await supabase.from('bloqueos_profesional').insert(rangos().map((r) => ({ ...base, ...r, profesional_id: profesionalId })));
        if (e) throw e;
        continue;
      }
      // La madre es la primera vez que cae. Antes era la fecha de inicio aunque ese dia no tocara: se
      // bloqueaba un dia que nadie habia pedido y se perdia el primero de verdad.
      const fechas = diasElegidos();
      const recurrencia = JSON.stringify({
        frecuencia,
        dias_semana: frecuencia === 'semanal' || frecuencia === 'bisemanal' ? diasSemana : undefined,
        dia_mes: frecuencia === 'mensual' ? diaMes : undefined,
        fecha_fin: fin,
      });
      const { data: madre, error: e1 } = await supabase.from('bloqueos_profesional')
        .insert({ ...base, ...rangoDeDia(fechas[0], horas), profesional_id: profesionalId, recurrencia }).select('id').single();
      if (e1) throw e1;
      const hijas = fechas.slice(1).map((f) => ({ ...base, ...rangoDeDia(f, horas), profesional_id: profesionalId, recurrencia_padre_id: madre.id }));
      if (hijas.length) {
        const { error: e2 } = await supabase.from('bloqueos_profesional').insert(hijas);
        if (e2) throw e2;
      }
    }
  };

  const terminar = async (lista: Conflicto[]) => {
    setOcupado(true);
    setError('');
    try {
      // Primero la ausencia y despues las citas: si algo falla, que no quede una clienta cancelada sin motivo.
      await crearBloqueos();
      const ids = lista.filter((c) => cancelar[c.id]).map((c) => c.id);
      if (ids.length) {
        const { error: e } = await supabase.from('citas')
          .update({ estado: 'cancelada', cancelado_por: 'negocio', motivo_cancelacion: `Ausencia del profesional: ${etiquetaAusencia(tipo)}` })
          .eq('negocio_id', negocioId).in('id', ids);
        if (e) {
          onHecho('La ausencia está creada, pero no se pudieron cancelar las citas. Cancélalas desde la agenda.');
          return;
        }
      }
      onHecho(ids.length ? `Ausencia creada y ${ids.length === 1 ? 'una cita cancelada' : `${ids.length} citas canceladas`}.` : 'Ausencia creada.');
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo crear la ausencia. Revisa los datos e inténtalo de nuevo.'));
    } finally {
      setOcupado(false);
    }
  };

  const continuar = async () => {
    setError('');
    if (elegidas.length === 0) { setError('Elige a quién afecta.'); return; }
    const fallo = errorDeHoras(horas);
    if (fallo) { setError(fallo); return; }
    if (modo === 'tramo' && hasta < desde) { setError('La fecha final no puede ser anterior a la inicial.'); return; }
    const lista = rangos();
    if (lista.length === 0) {
      setError(modo === 'repetir' ? 'La repetición no cae en ningún día de esas fechas. Revisa los días o la fecha final.' : 'Elige al menos un día.');
      return;
    }
    setOcupado(true);
    try {
      const minimo = lista.reduce((a, r) => (a < r.inicio ? a : r.inicio), lista[0].inicio);
      const maximo = lista.reduce((a, r) => (a > r.fin ? a : r.fin), lista[0].fin);
      const citas = await traerTodo<Conflicto>((a, z) => supabase.from('citas')
        .select('id, profesional_id, inicio, fin, cliente:clientes(nombre), servicio:servicios(nombre)')
        .eq('negocio_id', negocioId).in('estado', CITA_STATUS_ACTIVOS).in('profesional_id', elegidas)
        .gt('fin', minimo).lt('inicio', maximo).order('inicio').order('id').range(a, z) as unknown as PromiseLike<{ data: Conflicto[] | null; error: unknown }>);
      const conflicto = citas.filter((c) => chocaConAlguno(c, lista));
      setOcupado(false);
      if (conflicto.length === 0) { await terminar([]); return; }
      setConflictos(conflicto);
      setCancelar({});
    } catch (e) {
      setOcupado(false);
      setError(mensajeDeError(e, 'No se pudieron comprobar las citas.'));
    }
  };

  if (conflictos) {
    const marcadas = conflictos.filter((c) => cancelar[c.id]).length;
    return (
      <>
        <p className="n-parrafo" style={{ marginBottom: 12 }}>
          {conflictos.length === 1 ? 'Hay una cita' : `Hay ${conflictos.length} citas`} {voz('en esas horas. Marca las que quieras cancelar; las demás se quedan y tendrás que moverlas. A la clienta no se le avisa desde aquí.', 'en esas horas. Marca las que quieras cancelar; las demás se quedan y tendrás que moverlas. Al cliente no se le avisa desde aquí.')}
        </p>
        <Lista>
          {conflictos.map((c) => {
            const quien = personas.find((p) => p.id === c.profesional_id)?.nombre;
            const ini = new Date(c.inicio);
            return (
              <Fila
                key={c.id} titulo={c.cliente?.nombre ?? voz('Clienta', 'Cliente')}
                detalle={`${mayuscula(textoLargo(aFecha(ini)))} · ${horaDeIso(c.inicio)}${c.servicio?.nombre ? ` · ${c.servicio.nombre}` : ''}${elegidas.length > 1 && quien ? ` · ${quien}` : ''}`}
                accion={<Interruptor etiqueta={`Cancelar la cita de ${c.cliente?.nombre ?? voz('esta clienta', 'este cliente')}`} activo={!!cancelar[c.id]} onCambio={(v) => setCancelar((s) => ({ ...s, [c.id]: v }))} />}
              />
            );
          })}
        </Lista>
        {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
        <div className="eq-acciones">
          <Boton tipo="principal" disabled={ocupado} onClick={() => terminar(conflictos)}>
            {ocupado ? 'Aplicando…' : marcadas ? `Crear y cancelar ${marcadas === 1 ? 'una cita' : `${marcadas} citas`}` : 'Crear sin cancelar citas'}
          </Boton>
          <Boton tipo="quieto" onClick={() => setConflictos(null)}>Volver</Boton>
        </div>
      </>
    );
  }

  return (
    <>
      <Campo etiqueta="Tipo">
        <Selector value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {TIPOS_AUSENCIA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
        </Selector>
      </Campo>
      <div className="eq-bloque">
        <Segmento
          ancho etiqueta="Cómo se eligen los días" valor={modo} onCambio={setModo}
          opciones={[{ valor: 'tramo', etiqueta: 'De un día a otro' }, { valor: 'dias', etiqueta: 'Días sueltos' }, { valor: 'repetir', etiqueta: 'Se repite' }]}
        />
      </div>
      {modo === 'tramo' ? (
        <div className="n-rejilla-2">
          <Campo etiqueta="Desde"><Entrada type="date" value={desde} onChange={(e) => { setDesde(e.target.value); if (e.target.value > hasta) setHasta(e.target.value); }} /></Campo>
          <Campo etiqueta="Hasta"><Entrada type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} /></Campo>
        </div>
      ) : null}
      {modo === 'dias' ? (
        <>
          <Mes
            mes={mes} onMes={setMes} celda={() => ''} seleccion={(f) => dias.has(f)}
            onDia={(f) => setDias((s) => { const n = new Set(s); if (n.has(f)) n.delete(f); else n.add(f); return n; })}
          />
          <p className="n-t13 n-suave" style={{ margin: '-6px 0 14px' }}>{dias.size === 0 ? 'Ningún día elegido.' : dias.size === 1 ? 'Un día elegido.' : `${dias.size} días elegidos.`}</p>
        </>
      ) : null}
      {modo === 'repetir' ? (
        <>
          <Campo etiqueta="Frecuencia">
            <Selector value={frecuencia} onChange={(e) => setFrecuencia(e.target.value as Frecuencia)}>
              <option value="diaria">Cada día</option>
              <option value="semanal">Cada semana</option>
              <option value="bisemanal">Cada dos semanas</option>
              <option value="mensual">Cada mes</option>
            </Selector>
          </Campo>
          {frecuencia === 'semanal' || frecuencia === 'bisemanal' ? (
            <div className="eq-bloque">
              <span className="eq-etiqueta">Días de la semana</span>
              <div className="eq-chips">
                {DIAS_LUNES_PRIMERO.map((d) => (
                  <button
                    key={d} type="button" className="eq-chip redondo" aria-pressed={diasSemana.includes(d)} aria-label={mayuscula(NOMBRES_DIA[d])}
                    onClick={() => setDiasSemana((v) => (v.includes(d) ? v.filter((x) => x !== d) : [...v, d]))}
                  >
                    {INICIALES_DIA[d]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {frecuencia === 'mensual' ? (
            <Campo etiqueta="Día del mes"><Entrada type="number" min={1} max={31} value={diaMes} onChange={(e) => setDiaMes(Math.max(1, Math.min(31, parseInt(e.target.value, 10) || 1)))} /></Campo>
          ) : null}
          <div className="n-rejilla-2">
            <Campo etiqueta="Empieza"><Entrada type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
            <Campo etiqueta="Termina"><Entrada type="date" value={fin} min={desde} onChange={(e) => setFin(e.target.value)} /></Campo>
          </div>
        </>
      ) : null}
      <div className="eq-linea eq-bloque">
        <span>Todo el día</span>
        <Interruptor etiqueta="Todo el día" activo={todoElDia} onCambio={setTodoElDia} />
      </div>
      {!todoElDia ? (
        <div className="n-rejilla-2">
          <Campo etiqueta="De"><Entrada type="time" step={300} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} /></Campo>
          <Campo etiqueta="A"><Entrada type="time" step={300} value={horaFin} onChange={(e) => setHoraFin(e.target.value)} /></Campo>
        </div>
      ) : null}
      <Campo etiqueta="Motivo (opcional)"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por ejemplo, cita médica" /></Campo>
      {multiple && personas.filter((p) => p.activo).length > 1 ? (
        <div className="eq-bloque">
          <span className="eq-etiqueta">A quién afecta</span>
          <div className="eq-chips">
            {personas.filter((p) => p.activo).map((p) => (
              <button
                key={p.id} type="button" className="eq-chip" aria-pressed={elegidas.includes(p.id)}
                onClick={() => setElegidas((v) => (v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]))}
              >
                {p.nombre}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
      <div className="eq-acciones"><Boton tipo="principal" ancho disabled={ocupado} onClick={continuar}>{ocupado ? 'Comprobando…' : 'Crear ausencia'}</Boton></div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Editar una fila
// ---------------------------------------------------------------------------
export function EditarAusencia({ bloqueo, negocioId, onHecho }: { bloqueo: FilaBloqueo; negocioId: string; onHecho: (texto: string) => void }) {
  const completo = pareceDiaCompleto(bloqueo);
  const pendiente = esPendiente(bloqueo);
  const [tipo, setTipo] = useState(bloqueo.tipo);
  const [motivo, setMotivo] = useState(motivoLimpio(bloqueo) ?? '');
  const [todoElDia, setTodoElDia] = useState(completo);
  const [desde, setDesde] = useState(aFecha(new Date(bloqueo.inicio)));
  const [hasta, setHasta] = useState(aFecha(new Date(bloqueo.fin)));
  const [horaInicio, setHoraInicio] = useState(completo ? '09:00' : horaDeIso(bloqueo.inicio));
  const [horaFin, setHoraFin] = useState(completo ? '18:00' : horaDeIso(bloqueo.fin));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const guardar = async () => {
    setError('');
    if (hasta < desde || (!todoElDia && hasta === desde && horaFin <= horaInicio)) { setError('El fin tiene que ser posterior al inicio.'); return; }
    setGuardando(true);
    try {
      const { data, error: e } = await supabase.from('bloqueos_profesional').update({
        tipo,
        // La marca de pendiente es la que usa Bandeja: se conserva hasta que alguien decida.
        motivo: pendiente ? `[PENDIENTE] ${motivo.trim()}` : motivo.trim() || null,
        inicio: deFecha(desde, todoElDia ? '00:00' : horaInicio).toISOString(),
        fin: deFecha(hasta, todoElDia ? '23:59' : horaFin).toISOString(),
      }).eq('negocio_id', negocioId).eq('id', bloqueo.id).select('id');
      if (e) throw e;
      if (!data?.length) throw new Error('sin_cambios');
      onHecho('Ausencia guardada.');
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo guardar la ausencia.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Campo etiqueta="Tipo">
        <Selector value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {TIPOS_AUSENCIA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
        </Selector>
      </Campo>
      <div className="n-rejilla-2">
        <Campo etiqueta="Desde"><Entrada type="date" value={desde} onChange={(e) => { setDesde(e.target.value); if (e.target.value > hasta) setHasta(e.target.value); }} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} /></Campo>
      </div>
      <div className="eq-linea eq-bloque">
        <span>Todo el día</span>
        <Interruptor etiqueta="Todo el día" activo={todoElDia} onCambio={setTodoElDia} />
      </div>
      {!todoElDia ? (
        <div className="n-rejilla-2">
          <Campo etiqueta="De"><Entrada type="time" step={300} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} /></Campo>
          <Campo etiqueta="A"><Entrada type="time" step={300} value={horaFin} onChange={(e) => setHoraFin(e.target.value)} /></Campo>
        </div>
      ) : null}
      <Campo etiqueta="Motivo (opcional)"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
      {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
      <div className="eq-acciones"><Boton tipo="principal" ancho disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar cambios'}</Boton></div>
    </>
  );
}


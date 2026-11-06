// Bloqueos y ausencias de una persona: el mes, la lista, crear, editar y borrar.
// Los que se crean desde la agenda salen aqui porque usan la misma tabla. Las peticiones de Mi jornada
// se aprueban en Bandeja.
import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Aviso, Boton, Campo, Cargando, Dialogo, Entrada, Enlace, Fila, Interruptor, Lista, Marca, Segmento, Selector, Vacio } from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { CITA_STATUS_ACTIVOS } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import {
  agruparAusencias, chocaConAlguno, diasDelTramo, diasDeRepeticion, errorDeHoras, esPendiente, etiquetaAusencia, motivoLimpio, pareceDiaCompleto,
  planBorrarUna, rangoDeDia, rangosDeAusencia, TIPOS_AUSENCIA, type FilaBloqueo, type Frecuencia, type GrupoAusencia, type Rango,
} from '@/lib/equipo/ausencias';
import {
  aFecha, celdasDeMes, DIAS_LUNES_PRIMERO, deFecha, finDeMes, INICIALES_DIA, inicioDeMes, mayuscula, NOMBRES_DIA, numeroDia, sumarDias, sumarMeses, textoLargo, textoMes, textoRango, type Fecha,
} from '@/lib/equipo/fechas';
import { estadoDelDia, tramoCorto, tramoDelBloqueo, type DatosDia } from '@/lib/equipo/turnos';
import { traerTodo } from '@/lib/equipo/numeros';
import { leerBloqueos, type Persona } from './datosEquipo';

const horaDeIso = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function textoGrupo(g: GrupoAusencia): string {
  const fechas = textoRango(g.desde, g.hasta);
  if (g.serie) return g.repeticion ? `${g.repeticion} · ${fechas.toLowerCase()}` : fechas;
  if (g.diaCompleto) return fechas;
  const b = g.filas[0];
  return `${fechas} · de ${horaDeIso(b.inicio)} a ${horaDeIso(b.fin)}`;
}

function Mes({ mes, onMes, celda, onDia, seleccion }: {
  mes: Fecha;
  onMes: (f: Fecha) => void;
  celda: (f: Fecha) => string;
  onDia: (f: Fecha) => void;
  seleccion: (f: Fecha) => boolean;
}) {
  const hoy = aFecha(new Date());
  return (
    <div className="eq-bloque">
      <div className="eq-cal-cabeza">
        <button type="button" className="eq-flecha" aria-label="Mes anterior" onClick={() => onMes(sumarMeses(mes, -1))}><Ionicons name="chevron-back" size={18} /></button>
        <span className="eq-cal-titulo">{mayuscula(textoMes(mes))}</span>
        <button type="button" className="eq-flecha" aria-label="Mes siguiente" onClick={() => onMes(sumarMeses(mes, 1))}><Ionicons name="chevron-forward" size={18} /></button>
      </div>
      <div className="eq-cal">
        {DIAS_LUNES_PRIMERO.map((d) => <span key={d} className="eq-cal-dia">{INICIALES_DIA[d]}</span>)}
        {celdasDeMes(mes).map((f, i) => (f ? (
          <button
            key={f} type="button" className={`eq-cal-celda ${celda(f)} ${f === hoy ? 'hoy' : ''}`} aria-pressed={seleccion(f)}
            aria-label={textoLargo(f)} onClick={() => onDia(f)}
          >
            {numeroDia(f)}
          </button>
        ) : <span key={`h${i}`} />))}
      </div>
    </div>
  );
}

export function AusenciasPersona({ persona, negocioId, dia, version, onNueva, onAbrir }: {
  persona: Persona;
  negocioId: string;
  dia: Omit<DatosDia, 'bloqueos'>;
  version: number;
  onNueva: (fecha?: Fecha) => void;
  onAbrir: (g: GrupoAusencia) => void;
}) {
  const [mes, setMes] = useState(() => inicioDeMes(aFecha(new Date())));
  const [bloqueos, setBloqueos] = useState<FilaBloqueo[] | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<Fecha | null>(null);

  useEffect(() => {
    let vivo = true;
    setBloqueos(null);
    leerBloqueos(negocioId, inicioDeMes(mes), finDeMes(mes), persona.id)
      .then((b) => { if (vivo) { setBloqueos(b); setError(''); } })
      .catch((e) => { if (vivo) { setBloqueos([]); setError(mensajeDeError(e, 'No se pudieron cargar las ausencias.')); } });
    return () => { vivo = false; };
  }, [negocioId, persona.id, mes, version]);

  const datosDia = useMemo(() => ({ ...dia, bloqueos: bloqueos ?? [] }), [dia, bloqueos]);
  const clase = (f: Fecha) => {
    const e = estadoDelDia(persona, f, datosDia);
    if (e.clase === 'ausente') return 'ausente';
    if ((e.clase === 'trabaja' || e.clase === 'libra') && e.parciales.some((p) => p.pendiente)) return 'pendiente';
    return e.clase === 'trabaja' ? 'trabaja' : '';
  };
  const grupos = useMemo(() => agruparAusencias(bloqueos ?? []), [bloqueos]);

  const detalleDia = (f: Fecha) => {
    const e = estadoDelDia(persona, f, datosDia);
    const turnos = e.clase === 'trabaja' ? e.turnos.map(tramoCorto).join(' · ') : '';
    const suyos = (bloqueos ?? []).filter((b) => tramoDelBloqueo(b, f));
    return (
      <div className="eq-bloque">
        <div className="n-t15 n-fuerte">{mayuscula(textoLargo(f))}</div>
        <div className="n-t13 n-suave">
          {turnos ? `Turno ${turnos}` : suyos.length ? '' : 'Sin turno ni ausencias ese día.'}
          {suyos.map((b) => ` ${etiquetaAusencia(b.tipo)}${motivoLimpio(b) ? `: ${motivoLimpio(b)}` : ''}.`).join('')}
        </div>
        <div style={{ marginTop: 6 }}><Enlace onClick={() => onNueva(f)}>Añadir una ausencia este día</Enlace></div>
      </div>
    );
  };

  return (
    <>
      {error ? <div className="eq-bloque"><Aviso tono="error" texto={error} /></div> : null}
      <Mes mes={mes} onMes={(m) => { setMes(m); setSel(null); }} celda={clase} seleccion={(f) => f === sel} onDia={(f) => setSel((v) => (v === f ? null : f))} />
      {sel ? detalleDia(sel) : null}
      {bloqueos === null ? <Cargando lineas={2} /> : grupos.length === 0 ? (
        <p className="n-t13 n-suave">Sin ausencias este mes.</p>
      ) : (
        <Lista>
          {grupos.map((g) => (
            <Fila
              key={g.clave} titulo={etiquetaAusencia(g.tipo)} detalle={g.motivo ? `${textoGrupo(g)} · ${g.motivo}` : textoGrupo(g)}
              valor={g.pendiente ? <Marca tono="aviso">Sin aprobar</Marca> : undefined} onPress={() => onAbrir(g)} flecha
            />
          ))}
        </Lista>
      )}
      <div className="eq-acciones"><Boton tipo="secundario" icono="add" onClick={() => onNueva()}>Añadir ausencia</Boton></div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Detalle: lo que se puede hacer con una ausencia
// ---------------------------------------------------------------------------
export function DetalleAusencia({ grupo, negocioId, onEditar, onHecho, onBandeja }: {
  grupo: GrupoAusencia;
  negocioId: string;
  onEditar: (b: FilaBloqueo) => void;
  onHecho: (texto: string) => void;
  onBandeja: () => void;
}) {
  const [pregunta, setPregunta] = useState<null | { titulo: string; texto: string; hacer: () => Promise<void> }>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const dias = grupo.filas.length;

  const borrarFila = async (b: FilaBloqueo) => {
    const { data: hijas, error: e0 } = await supabase.from('bloqueos_profesional')
      .select('id, profesional_id, tipo, inicio, fin').eq('negocio_id', negocioId).eq('recurrencia_padre_id', b.id);
    if (e0) throw e0;
    const plan = planBorrarUna(b, (hijas ?? []) as FilaBloqueo[]);
    if (plan.promover) {
      const { error: e1 } = await supabase.from('bloqueos_profesional')
        .update({ recurrencia: plan.promover.recurrencia, recurrencia_padre_id: null }).eq('negocio_id', negocioId).eq('id', plan.promover.id);
      if (e1) throw e1;
      if (plan.reapuntar.length) {
        const { error: e2 } = await supabase.from('bloqueos_profesional')
          .update({ recurrencia_padre_id: plan.promover.id }).eq('negocio_id', negocioId).in('id', plan.reapuntar);
        if (e2) throw e2;
      }
    }
    const { error: e3 } = await supabase.from('bloqueos_profesional').delete().eq('negocio_id', negocioId).in('id', plan.borrar);
    if (e3) throw e3;
  };

  const borrarGrupo = async () => {
    const b = grupo.filas[0];
    if (grupo.serie) {
      const cabeza = b.recurrencia_padre_id ?? b.id;
      const { error: e } = await supabase.from('bloqueos_profesional').delete()
        .eq('negocio_id', negocioId).or(`id.eq.${cabeza},recurrencia_padre_id.eq.${cabeza}`);
      if (e) throw e;
      return;
    }
    const { error: e } = await supabase.from('bloqueos_profesional').delete().eq('negocio_id', negocioId).in('id', grupo.filas.map((f) => f.id));
    if (e) throw e;
  };

  const confirmar = async () => {
    if (!pregunta) return;
    setOcupado(true);
    setError('');
    try {
      await pregunta.hacer();
      setPregunta(null);
      onHecho('Ausencia eliminada.');
    } catch (e) {
      setPregunta(null);
      setError(mensajeDeError(e, 'No se pudo eliminar la ausencia.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <p className="n-t15" style={{ margin: '0 0 4px' }}>{textoGrupo(grupo)}</p>
      {grupo.motivo ? <p className="n-t13 n-suave" style={{ margin: '0 0 12px' }}>{grupo.motivo}</p> : null}
      {grupo.pendiente ? (
        <div className="eq-bloque">
          <Aviso tono="aviso" titulo="Petición sin aprobar" texto="Se decide en Bandeja." acciones={<Boton compacto onClick={onBandeja}>Revisar</Boton>} />
        </div>
      ) : null}
      {error ? <div className="eq-bloque"><Aviso tono="error" texto={error} /></div> : null}
      {dias > 1 ? (
        <div className="eq-bloque">
          <Lista>
            {grupo.filas.map((b) => (
              <Fila
                key={b.id} titulo={textoRango(aFecha(new Date(b.inicio)), aFecha(new Date(b.fin)))}
                detalle={pareceDiaCompleto(b) ? undefined : `De ${horaDeIso(b.inicio)} a ${horaDeIso(b.fin)}`}
                accion={<span className="eq-chips"><Boton tipo="quieto" compacto onClick={() => onEditar(b)}>Editar</Boton>
                  <Boton tipo="peligro" compacto onClick={() => setPregunta({ titulo: 'Eliminar este día', texto: 'Solo se quita este día. El resto se queda como está.', hacer: () => borrarFila(b) })}>Quitar</Boton></span>}
              />
            ))}
          </Lista>
        </div>
      ) : null}
      <div className="eq-acciones">
        {dias === 1 ? <Boton tipo="secundario" onClick={() => onEditar(grupo.filas[0])}>Editar</Boton> : null}
        {grupo.serie && dias === 1 ? (
          <Boton tipo="peligro" onClick={() => setPregunta({ titulo: 'Eliminar este día', texto: 'Solo se quita este día. La repetición sigue.', hacer: () => borrarFila(grupo.filas[0]) })}>Eliminar este día</Boton>
        ) : null}
        <Boton
          tipo="peligro"
          onClick={() => setPregunta({
            titulo: grupo.serie ? 'Eliminar toda la serie' : 'Eliminar ausencia',
            texto: grupo.serie ? 'Se quitan todos los días de esta repetición, también los que ya han pasado.' : 'La agenda vuelve a dejar reservar en estas horas.',
            hacer: borrarGrupo,
          })}
        >
          {grupo.serie ? 'Eliminar toda la serie' : dias > 1 ? `Eliminar los ${dias} días` : 'Eliminar'}
        </Boton>
      </div>
      {pregunta ? (
        <Dialogo titulo={pregunta.titulo} texto={pregunta.texto} confirmar="Eliminar" peligro ocupado={ocupado} onConfirmar={confirmar} onCancelar={() => setPregunta(null)} />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Crear
// ---------------------------------------------------------------------------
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
          {conflictos.length === 1 ? 'Hay una cita' : `Hay ${conflictos.length} citas`} en esas horas. Marca las que quieras cancelar; las demás se quedan y tendrás que moverlas. A la clienta no se le avisa desde aquí.
        </p>
        <Lista>
          {conflictos.map((c) => {
            const quien = personas.find((p) => p.id === c.profesional_id)?.nombre;
            const ini = new Date(c.inicio);
            return (
              <Fila
                key={c.id} titulo={c.cliente?.nombre ?? 'Clienta'}
                detalle={`${mayuscula(textoLargo(aFecha(ini)))} · ${horaDeIso(c.inicio)}${c.servicio?.nombre ? ` · ${c.servicio.nombre}` : ''}${elegidas.length > 1 && quien ? ` · ${quien}` : ''}`}
                accion={<Interruptor etiqueta={`Cancelar la cita de ${c.cliente?.nombre ?? 'esta clienta'}`} activo={!!cancelar[c.id]} onCambio={(v) => setCancelar((s) => ({ ...s, [c.id]: v }))} />}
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

export function SinFicha() {
  return <Vacio titulo="No tienes ficha en este salón">Pide a quien gestiona el equipo que te la vincule.</Vacio>;
}

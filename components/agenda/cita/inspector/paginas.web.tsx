// Lo que pide una decision: se abre dentro del propio inspector, con «volver», en
// vez de apilar modales encima como hacia el detalle (hasta tres a la vez).
import { useEffect, useMemo, useState } from 'react';
import { CobroSheet } from '@/components/pos/CobroSheet';
import { getUserProfile } from '@/lib/auth';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { franjasDelDia } from '@/lib/horarios';
import { calcularEstrategiasRetraso, type CitaRetraso, type EstrategiaRetraso } from '@/lib/retrasos';
import { HORARIO_APERTURA, HORARIO_CIERRE, INTERVALO_MINUTOS, LOCALE, sigueViva } from '@/lib/constants';
import { buscarServicios } from '@/lib/agenda/buscadorCita';
import { fmtEuros } from '@/lib/agenda/estadoCita';
import { lineaDesplazamiento } from '@/lib/agenda/dineroCita';
import { horasDisponibles, type HoraOfrecida } from '@/lib/agenda/disponibilidad';
import { idsParaCancelar, inicioTrasCadena, siguienteOrden } from '@/lib/agenda/cadenaOperaciones';
import { claveDia, fechaConHora, hhmm, marcasDesde, textoDuracion, totalMin, type Tiempos } from '@/lib/agenda/reglasCita';
import {
  aplicarEstrategiaRetraso,
  asignarCandidata,
  avisarCandidata,
  buscarQuienOcupaElHueco,
  cancelarCitas,
  cargarDia,
  cargarTiemposEfectivos,
  comprobarColocacion,
  crearEslabon,
  type HuecoLiberado,
} from '@/lib/agenda/operacionesCita';
import { AvisosAgendaPanel } from '../../AvisosAgendaPanel.web';
import { Aviso, Boton, IconoCheck, Interruptor } from '../controles.web';
import type { CitaViva, PropsInspector } from './useCitaViva';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

const dosCifras = (n: number) => String(n).padStart(2, '0');
const VENTANA_SALON = {
  hora_inicio: `${dosCifras(HORARIO_APERTURA.horas)}:${dosCifras(HORARIO_APERTURA.minutos)}`,
  hora_fin: `${dosCifras(HORARIO_CIERRE.horas)}:${dosCifras(HORARIO_CIERRE.minutos)}`,
};

interface Base {
  v: CitaViva;
  props: PropsInspector;
  onVolver: () => void;
  onHecho: () => void;
}

// --- Mover ---------------------------------------------------------------------

export function PaginaMover({
  v,
  props,
  tiempos,
  profesionalId,
  ocupado,
  puerta,
  onMover,
}: {
  v: CitaViva;
  props: PropsInspector;
  tiempos: Tiempos;
  profesionalId: string;
  ocupado: boolean;
  puerta: React.ReactNode;
  onMover: (inicio: Date, profesionalId: string) => void;
}) {
  const [fecha, setFecha] = useState(() => claveDia(new Date(v.cita.inicio)));
  const [hora, setHora] = useState(() => hhmm(v.cita.inicio));
  const [prof, setProf] = useState(profesionalId);
  const [horas, setHoras] = useState<HoraOfrecida[]>([]);
  const dia = useMemo(() => new Date(`${fecha}T12:00:00`), [fecha]);

  useEffect(() => {
    if (!v.negocioId || !prof) return;
    let vivo = true;
    (async () => {
      try {
        const [franjas, ocupacion] = await Promise.all([
          franjasDelDia(prof, dia.getDay()),
          cargarDia(v.negocioId, dia, prof),
        ]);
        if (!vivo) return;
        const r = horasDisponibles({
          dia,
          profesionalId: prof,
          franjas,
          ventanaSalon: VENTANA_SALON,
          tiempos,
          citas: ocupacion.citas,
          bloqueos: ocupacion.bloqueos,
          intervaloMin: INTERVALO_MINUTOS,
          excluirId: v.cita.id,
          modo: v.modo,
        });
        setHoras(r.horas.filter((h) => !h.terminada));
      } catch (e) {
        reportarError(e, { origen: 'app', tipo: 'operativo' });
        if (vivo) setHoras([]);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [v.negocioId, prof, dia, tiempos, v.cita.id, v.modo]);

  return (
    <>
      <div className="ci-rejilla-2">
        <label>
          <span className="ci-et">Día</span>
          <input className="ci-campo" type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </label>
        <label>
          <span className="ci-et">Hora</span>
          <input className="ci-campo" type="time" step={300} value={hora} onChange={(e) => e.target.value && setHora(e.target.value)} />
        </label>
      </div>
      <span className="ci-et">Con</span>
      <div className="ci-chips">
        {props.profesionales.map((p: any) => (
          <button key={p.id} type="button" className={`ci-chip${p.id === prof ? ' ci-chip--activo' : ''}`} onClick={() => setProf(p.id)}>
            {p.nombre.split(' ')[0]}
          </button>
        ))}
      </div>
      {horas.length > 0 && (
        <>
          <span className="ci-et">Horas libres</span>
          <div className="ci-chips">
            {horas.slice(0, 24).map((h) => (
              <button key={h.hora} type="button" className={`ci-chip${h.hora === hora ? ' ci-chip--activo' : ''}`} onClick={() => setHora(h.hora)}>
                {h.hora}{h.reposo ? ' · reposo' : ''}
              </button>
            ))}
          </div>
        </>
      )}
      {puerta}
      <div style={{ marginTop: 16 }}>
        <Boton variante="principal" cargando={ocupado} onClick={() => onMover(fechaConHora(dia, hora), prof)}>
          Mover a las {hora}
        </Boton>
      </div>
    </>
  );
}

// --- Cancelar o rechazar ---------------------------------------------------------

export function PaginaCancelar({
  v,
  props,
  rechazar,
  onVolver,
  onHecho,
  onHueco,
}: Base & { rechazar: boolean; onHueco: (h: HuecoLiberado) => void }) {
  const [quien, setQuien] = useState<'clienta' | 'negocio'>('negocio');
  const [motivo, setMotivo] = useState('');
  const [serie, setSerie] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const ids = useMemo(() => idsParaCancelar(v.cita, props.allCitas), [v.cita, props.allCitas]);

  const confirmar = async () => {
    setOcupado(true);
    setError('');
    try {
      await cancelarCitas({
        citaId: v.cita.id,
        ids,
        quien: rechazar ? 'negocio' : quien,
        motivo: motivo || (rechazar ? local('Reserva rechazada por el salón') : ''),
        serie: v.cita.serie_id && serie ? { serieId: v.cita.serie_id, desde: v.cita.inicio } : null,
      });
      v.parchear({ estado: 'cancelada', oculta_en_calendario: true });
      const hueco = await buscarQuienOcupaElHueco(v.cita.id);
      if (hueco.propuesta || hueco.candidatas.length > 0) onHueco(hueco);
      else onHecho();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cancelar la cita.'));
      setOcupado(false);
    }
  };

  return (
    <>
      <p className="ci-pagina-texto">
        {rechazar
          ? 'La reserva deja de ocupar su hueco. Queda guardada y se puede restaurar.'
          : 'Sale de la agenda, pero no se borra. Se puede volver a ver con «Canceladas» y restaurar.'}
        {ids.length > 1 ? ` Se cancelan los ${ids.length} servicios de esta visita.` : ''}
      </p>
      {!rechazar && (
        <>
          <span className="ci-et">Quién cancela</span>
          <div className="ci-segmento" role="tablist">
            {(['clienta', 'negocio'] as const).map((op) => (
              <button key={op} type="button" role="tab" aria-selected={quien === op} onClick={() => setQuien(op)}>
                {op === 'clienta' ? voz('La clienta', 'El cliente') : local('El salón')}
              </button>
            ))}
          </div>
        </>
      )}
      {v.cita.serie_id && (
        <Interruptor etiqueta="También las siguientes de la serie" activo={serie} onChange={setSerie} />
      )}
      <label>
        <span className="ci-et">Motivo (opcional)</span>
        <textarea className="ci-campo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {error && <Aviso tono="error">{error}</Aviso>}
      <div className="ci-puerta-botones" style={{ marginTop: 16 }}>
        <Boton onClick={onVolver} disabled={ocupado}>Volver</Boton>
        <Boton variante="peligro" cargando={ocupado} onClick={confirmar}>
          {rechazar ? 'Rechazar reserva' : 'Cancelar cita'}
        </Boton>
      </div>
    </>
  );
}

export function PaginaHueco({ v, props, hueco, onHecho }: { v: CitaViva; props: PropsInspector; hueco: HuecoLiberado; onHecho: () => void }) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState('');
  const nombreServicio = v.servicio?.nombre ?? 'Servicio';
  const nombreProf = v.profesional?.nombre ?? 'Profesional';
  const cuando = `${new Date(v.cita.inicio).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })} a las ${hhmm(v.cita.inicio)}`;

  const asignar = async (id: string) => {
    setOcupado(id);
    setError('');
    try {
      await asignarCandidata(v.cita.id, id);
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo asignar el hueco.'));
      setOcupado(null);
    }
  };

  const avisar = async () => {
    const c = hueco.propuesta?.candidata;
    if (!c) return;
    setOcupado('aviso');
    setError('');
    try {
      const perfil = await getUserProfile();
      if (!perfil?.id) throw new Error('No se pudo leer tu perfil.');
      await avisarCandidata(
        {
          tipo: 'avisar_lista_espera_match',
          negocio_id: v.negocioId,
          lista_espera_id: c.lista_espera_id,
          cita_origen_id: hueco.propuesta?.citaOrigen?.id ?? v.cita.id,
          cliente_nombre: c.nombre || voz('Clienta', 'Cliente'),
          servicio_nombre: nombreServicio,
          profesional_nombre: nombreProf,
          inicio: hueco.propuesta?.citaOrigen?.inicio ?? v.cita.inicio,
          fidelidad_citas: c.fidelidad_citas ?? 0,
          resumen: `Avisar a ${c.nombre || voz('clienta', 'cliente')} por el hueco liberado`,
        },
        perfil.id,
      );
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e, voz('No se pudo avisar a la clienta.', 'No se pudo avisar al cliente.')));
      setOcupado(null);
    }
  };

  const c = hueco.propuesta?.candidata;
  return (
    <>
      <p className="ci-pagina-texto">Hueco libre el {cuando}: {nombreServicio} con {nombreProf}.</p>
      {c ? (
        <>
          <p className="ci-sub">{c.nombre || voz('Clienta', 'Cliente')}</p>
          <p className="ci-meta">{c.fidelidad_citas ? `${c.fidelidad_citas} citas anteriores` : voz('Nueva clienta', 'Nuevo cliente')}</p>
          {c.nota && <p className="ci-nota">{c.nota}</p>}
          <p className="ci-pagina-texto">Se crea una cita tentativa y se le avisa por WhatsApp.</p>
          <div className="ci-puerta-botones">
            <Boton onClick={onHecho}>No avisar</Boton>
            <Boton variante="peligro" cargando={ocupado === 'aviso'} disabled={!c.telefono} onClick={avisar}>
              {c.telefono ? 'Avisar por WhatsApp' : 'Sin teléfono'}
            </Boton>
          </div>
        </>
      ) : (
        <>
          {hueco.candidatas.map((x) => {
            const tel = (x.telefono ?? '').replace(/\D/g, '');
            return (
              <div className="ci-tramo" key={x.id}>
                <span>
                  {x.nombre || 'Sin nombre'}
                  <span className="ci-opcion-detalle">
                    {x.franja === 'manana' ? 'Mañanas' : x.franja === 'tarde' ? 'Tardes' : 'Cualquier hora'}
                    {x.nota ? ` · ${x.nota}` : ''}
                  </span>
                </span>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {tel && <a className="ci-enlace" href={`https://wa.me/${tel}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                  <button type="button" className="ci-chip" disabled={ocupado !== null} onClick={() => asignar(x.id)}>Asignar</button>
                </span>
              </div>
            );
          })}
          <div style={{ marginTop: 16 }}><Boton onClick={onHecho}>Dejar el hueco libre</Boton></div>
        </>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
    </>
  );
}

// --- Retraso ---------------------------------------------------------------------

export function PaginaRetraso({ v, props, onHecho }: Omit<Base, 'onVolver'>) {
  const [minutos, setMinutos] = useState<number | null>(null);
  const [elegida, setElegida] = useState(0);
  const [avisar, setAvisar] = useState(!!props.avisarRetrasoActivo);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const estrategias = useMemo<EstrategiaRetraso[]>(() => {
    if (!minutos) return [];
    const cierre = new Date(v.cita.inicio);
    cierre.setHours(HORARIO_CIERRE.horas, HORARIO_CIERRE.minutos, 0, 0);
    const delProf = v.delDia
      .filter((c: any) => c.profesional_id === v.cita.profesional_id && sigueViva(c.estado))
      .map((c: any) => {
        const cli = props.clientes.find((x: any) => x.id === c.cliente_id);
        return {
          id: c.id,
          inicio: c.inicio,
          fin: c.fin,
          fin_activa: c.fin_activa,
          fin_espera: c.fin_espera,
          cliente: cli?.nombre ?? null,
          telefono: cli?.telefono ?? null,
          servicio: props.servicios.find((s: any) => s.id === c.servicio_id)?.nombre ?? null,
        };
      });
    return calcularEstrategiasRetraso(delProf as CitaRetraso[], v.cita.id, minutos, { cierreMs: cierre.getTime() });
  }, [minutos, v.cita, v.delDia, props.clientes, props.servicios]);

  useEffect(() => {
    const i = estrategias.findIndex((e) => e.recomendada);
    setElegida(i >= 0 ? i : 0);
  }, [estrategias]);

  const estrategia = estrategias[elegida];
  const aplicar = async () => {
    if (!estrategia) return;
    setOcupado(true);
    setError('');
    try {
      const fallos = await aplicarEstrategiaRetraso(estrategia, avisar && !!props.avisarRetrasoActivo);
      if (fallos > 0) {
        setError(`${fallos} citas no se pudieron mover. Revisa la agenda.`);
        setOcupado(false);
        return;
      }
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo aplicar el retraso.'));
      setOcupado(false);
    }
  };

  return (
    <>
      <span className="ci-et">Cuánto se retrasa</span>
      <div className="ci-chips">
        {[10, 15, 30].map((m) => (
          <button key={m} type="button" className={`ci-chip${minutos === m ? ' ci-chip--activo' : ''}`} onClick={() => setMinutos(m)}>
            {m} min
          </button>
        ))}
      </div>
      {minutos !== null && estrategias.length === 0 && (
        <p className="ci-pagina-texto">El resto del día no se ve afectado: los huecos absorben el retraso.</p>
      )}
      {estrategias.length > 0 && (
        <>
          <span className="ci-et">Cómo resolverlo</span>
          <div className="ci-lista" role="listbox">
            {estrategias.map((e, i) => (
              <button key={e.tipo} type="button" role="option" aria-selected={i === elegida} className="ci-opcion" onClick={() => setElegida(i)}>
                <span className="ci-opcion-txt">
                  <span className="ci-opcion-nombre ci-opcion-nombre--entera">{e.titulo}</span>
                  <span className="ci-opcion-detalle" style={{ whiteSpace: 'normal' }}>{e.recomendada ? `Recomendada. ${e.resumen}` : e.resumen}</span>
                </span>
                {i === elegida && <IconoCheck />}
              </button>
            ))}
          </div>
          {props.avisarRetrasoActivo && (estrategia?.avisos.length ?? 0) > 0 && (
            <Interruptor
              etiqueta={estrategia?.avisos.length === 1 ? voz('Avisar por WhatsApp a la clienta', 'Avisar por WhatsApp al cliente') : voz(`Avisar por WhatsApp a ${estrategia?.avisos.length} clientas`, `Avisar por WhatsApp a ${estrategia?.avisos.length} clientes`)}
              activo={avisar}
              onChange={setAvisar}
            />
          )}
        </>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
      {estrategia && (
        <div className="ci-puerta-botones" style={{ marginTop: 16 }}>
          <Boton variante="principal" cargando={ocupado} onClick={aplicar}>Aplicar</Boton>
        </div>
      )}
    </>
  );
}

// --- Encadenar -------------------------------------------------------------------

export function PaginaEncadenar({ v, props, onHecho }: Omit<Base, 'onVolver'>) {
  const [q, setQ] = useState('');
  const [servicio, setServicio] = useState<any>(null);
  const [prof, setProf] = useState<string>(v.cita.profesional_id);
  const [tiempos, setTiempos] = useState<Tiempos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [puerta, setPuerta] = useState<{ rechazos: string[]; avisos: string[] } | null>(null);
  const inicio = useMemo(() => inicioTrasCadena(v.cita, props.allCitas), [v.cita, props.allCitas]);

  useEffect(() => {
    if (!servicio || !prof) {
      setTiempos(null);
      return;
    }
    let vivo = true;
    cargarTiemposEfectivos(prof, servicio.id, servicio)
      .then((t) => vivo && setTiempos(t))
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vivo = false;
    };
  }, [servicio, prof]);

  const crear = async (forzar: boolean) => {
    if (!servicio || !tiempos) return;
    setOcupado(true);
    setError('');
    setPuerta(null);
    try {
      const marcas = marcasDesde(inicio, tiempos);
      const nombreProf = props.profesionales.find((p: any) => p.id === prof)?.nombre ?? 'El profesional';
      const r = await comprobarColocacion({ negocioId: v.negocioId, marcas, profesionalId: prof, nombreProf, modo: v.modo, horario: true });
      if (r.rechazos.length > 0 || (r.avisos.length > 0 && !forzar)) {
        setPuerta({ rechazos: r.rechazos, avisos: r.avisos });
        setOcupado(false);
        return;
      }
      await crearEslabon({
        cita: v.cita,
        negocioId: v.negocioId,
        servicioId: servicio.id,
        profesionalId: prof,
        marcas,
        orden: siguienteOrden(v.cita, props.allCitas),
        forzada: r.solapa,
      });
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo añadir el servicio.'));
      setOcupado(false);
    }
  };

  return (
    <>
      <p className="ci-pagina-texto">Empieza cuando acaba lo anterior, a las {hhmm(inicio)}.</p>
      {servicio ? (
        <div className="ci-elegido">
          <span className="ci-elegido-txt">
            <span className="ci-elegido-nombre">{servicio.nombre}</span>
            {tiempos && <span className="ci-elegido-detalle">{textoDuracion(totalMin(tiempos))} · {fmtEuros(Math.round(Number(servicio.precio ?? 0) * 100))}</span>}
          </span>
          <button type="button" className="ci-quitar" aria-label="Elegir otro servicio" onClick={() => setServicio(null)}>×</button>
        </div>
      ) : (
        <>
          <input className="ci-campo" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar servicio" aria-label="Buscar servicio" />
          <div className="ci-resultados">
            {buscarServicios(props.servicios, q, 30).map((s: any) => (
              <button key={s.id} type="button" className="ci-opcion" onClick={() => setServicio(s)}>
                <span className="ci-opcion-txt"><span className="ci-opcion-nombre">{s.nombre}</span></span>
                <span className="ci-opcion-dato">{fmtEuros(Math.round(Number(s.precio ?? 0) * 100))}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <span className="ci-et">Con</span>
      <div className="ci-chips">
        {props.profesionales.map((p: any) => (
          <button key={p.id} type="button" className={`ci-chip${p.id === prof ? ' ci-chip--activo' : ''}`} onClick={() => setProf(p.id)}>
            {p.nombre.split(' ')[0]}
          </button>
        ))}
      </div>
      {puerta && (
        <AvisosAgendaPanel rechazos={puerta.rechazos} avisos={puerta.avisos} etiquetaForzar="Añadir igualmente" onCancelar={() => setPuerta(null)} onForzar={() => crear(true)} />
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
      <div className="ci-puerta-botones" style={{ marginTop: 16 }}>
        <Boton variante="principal" cargando={ocupado} disabled={!servicio || !tiempos} onClick={() => crear(false)}>Añadir servicio</Boton>
      </div>
    </>
  );
}

// --- Cobro -----------------------------------------------------------------------

export function PaginaCobro({ v, onCobrada, onVolver }: {
  v: CitaViva;
  /** Las citas que han quedado cobradas: si se corta la red, pueden no ser todas. */
  onCobrada: (ids: string[]) => void;
  onVolver: () => void;
}) {
  const { resumen, citasCobro, tramos, esGrupo, modoCobro, setModoCobro, cliente, servicio } = v;
  const ids = citasCobro.map((c: any) => c.id);
  const juntas = citasCobro.length > 1;
  const pendientesCadena = tramos.filter((c: any) => !c.cobrada && c.estado !== 'cancelada' && c.estado !== 'no_presentada').length;
  if (!resumen) return <p className="ci-pagina-texto">Calculando el importe…</p>;
  const lineas = [
    ...(v.extras?.cita_productos ?? []).map((p) => ({
      nombre: p.nombre,
      precio: String(p.precio_cents / 100),
      cantidad: String(p.cantidad),
      ref_id: p.producto_id,
    })),
    // Ir a domicilio se cobra aparte del servicio, una vez por visita: va en la primera cita.
    ...lineaDesplazamiento(resumen.desplazamientoCents),
  ];
  return (
    <div data-zona="cobrar" className="ci-externo">
      {pendientesCadena > 1 && (
        <Interruptor
          etiqueta={esGrupo ? `Cobrar todo el grupo (${pendientesCadena})` : `Cobrar los ${pendientesCadena} servicios juntos`}
          activo={juntas}
          onChange={(x) => setModoCobro(x ? 'todas' : 'solo_esta')}
        />
      )}
      <CobroSheet
        key={`${modoCobro}-${ids.join(',')}`}
        mode="cita"
        inline
        citaIds={ids}
        lineasIniciales={lineas}
        pendienteCents={resumen.pendienteCents}
        senalCents={resumen.senalCents}
        subtitulo={juntas ? `${cliente?.nombre ?? voz('Clienta', 'Cliente')} · ${ids.length} servicios` : `${cliente?.nombre ?? voz('Sin clienta', 'Sin cliente')} · ${servicio?.nombre ?? 'Servicio'}`}
        onClose={onVolver}
        onSuccess={(_cobros, citas) => onCobrada(citas)}
      />
    </div>
  );
}

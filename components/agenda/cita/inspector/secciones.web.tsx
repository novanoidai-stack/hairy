// Lo plegado del inspector: cada seccion carga lo suyo al abrirse.
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { cargarAddonsAplicables } from '@/lib/datos/addons';
import { LOCALE, TAG_RESENO_MECHA, TAG_RESENO_SALON } from '@/lib/constants';
import { buscarClientas, buscarServicios } from '@/lib/agenda/buscadorCita';
import { fmtEuros } from '@/lib/agenda/estadoCita';
import { fianzaRetenida } from '@/lib/agenda/dineroCita';
import { fraseHistorial, type FilaHistorial } from '@/lib/agenda/presentacionCita';
import { comoSePago, regaloDe } from '@/lib/caja/resumenDia';
import {
  citasEnReposo,
  conflictoEnCadena,
  hhmm,
  lineasConsumoFormula,
  textoDuracion,
  totalMin,
  type Tiempos,
} from '@/lib/agenda/reglasCita';
import { TRASLADO_MAX_MIN } from '@/lib/agenda/operacionesCita';
import {
  alternarConfirmacionClienta,
  alternarEtiqueta,
  anadirProducto,
  cargarCobro,
  cargarFicha,
  cargarHistorial,
  cargarInventario,
  cargarTiemposEfectivos,
  cargarVisitas,
  descontarFormula,
  gestionarFianza,
  guardarAlergias,
  ponerExtra,
  quitarExtra,
  quitarProducto,
  ultimaFormula,
  ultimoDomicilio,
  type CobroCita,
  type FichaClienta,
  type FormulaCita,
  type ProductoInventario,
  type VisitaClienta,
} from '@/lib/agenda/operacionesCita';
import { FasesCitaPanel } from '../../FasesCitaPanel.web';
import { Aviso, Boton, CampoEuros, Fila, FilaBoton, Interruptor, Pasos, Seccion } from '../controles.web';
import type { CitaViva, PropsInspector } from './useCitaViva';
import { voz } from '@/lib/negocio/voz';
import { useModulo } from '@/lib/negocio/usePerfil';
import { local } from '@/lib/negocio/local';

export interface Domicilio {
  activo: boolean;
  direccion: string;
  /** Minutos de trayecto de ida y de vuelta. Ocupan la agenda del profesional. */
  antes: number;
  despues: number;
  /** Lo que se cobra por ir. Sale solo al cobrar. 0: nada. */
  tarifa: number;
}

export interface Borrador {
  clienteId: string | null;
  servicioId: string | null;
  profesionalId: string;
  tiempos: Tiempos;
  notas: string;
  formula: FormulaCita;
  domicilio: Domicilio;
}

interface Comun {
  v: CitaViva;
  props: PropsInspector;
  borrador: Borrador;
  cambiar: (p: Partial<Borrador>) => void;
  editable: boolean;
  onRefrescar: () => void;
  abierta?: boolean;
}

const EURO = (n: unknown) => fmtEuros(Math.round(Number(n ?? 0) * 100));

function nombreDe(lista: any[], id?: string | null, si = '—') {
  return lista.find((x: any) => x.id === id)?.nombre ?? si;
}

// --- Servicios y fases ---------------------------------------------------------

export function SeccionServicios({ v, props, borrador, cambiar, editable, onRefrescar, abierta }: Comun) {
  const { cita, extras, negocioId, tramos, esGrupo, delDia } = v;
  const servicio = props.servicios.find((s: any) => s.id === borrador.servicioId);
  const [eligiendo, setEligiendo] = useState<'servicio' | 'profesional' | null>(null);
  const [q, setQ] = useState('');
  const [disponibles, setDisponibles] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const puestos = (extras?.cita_addons ?? []).map((a) => a.addon_id);

  useEffect(() => {
    if (!negocioId || !borrador.servicioId) return;
    let vivo = true;
    cargarAddonsAplicables(negocioId, borrador.servicioId)
      .then((filas) => vivo && setDisponibles(filas))
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vivo = false;
    };
  }, [negocioId, borrador.servicioId]);

  const alternarExtra = async (id: string) => {
    setOcupado(id);
    setError('');
    try {
      if (puestos.includes(id)) await quitarExtra(cita.id, id);
      else await ponerExtra(cita.id, id);
      await v.recargarExtras();
      onRefrescar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cambiar el extra.'));
    } finally {
      setOcupado(null);
    }
  };

  const elegirServicio = async (s: any) => {
    setEligiendo(null);
    setQ('');
    setError('');
    try {
      const tiempos = await cargarTiemposEfectivos(borrador.profesionalId, s.id, s);
      cambiar({ servicioId: s.id, tiempos });
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cambiar el servicio.'));
    }
  };

  const elegirProfesional = async (id: string) => {
    setEligiendo(null);
    setError('');
    try {
      const tiempos = borrador.servicioId
        ? await cargarTiemposEfectivos(id, borrador.servicioId, servicio)
        : borrador.tiempos;
      cambiar({ profesionalId: id, tiempos });
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cambiar el profesional.'));
    }
  };

  const encajadas = useMemo(() => citasEnReposo(cita, delDia), [cita, delDia]);
  const conflicto = useMemo(
    () => (tramos.length > 1 && !esGrupo ? conflictoEnCadena(cita, tramos) : null),
    [cita, tramos, esGrupo],
  );
  const t = borrador.tiempos;
  const total = totalMin(t);
  // Sin reposos en el negocio la cita es un solo tramo. Si esta cita ya tiene reposo se ensena
  // igual: ocupa agenda y esconderlo seria esconder por que dura lo que dura.
  const moduloFases = useModulo('fases');
  const conFases = moduloFases || t.espera > 0 || t.activo2 > 0;

  return (
    <Seccion
      id="servicios"
      titulo={conFases ? 'Servicio y tiempos' : 'Servicio y duración'}
      abiertaAlInicio={abierta}
      resumen={`${textoDuracion(total)}${t.espera ? ` · reposo ${textoDuracion(t.espera)}` : ''}`}
    >
      <div data-zona="servicio">
        <FilaBoton
          etiqueta="Servicio"
          valor={servicio?.nombre ?? 'Sin servicio'}
          disabled={!editable}
          onClick={() => setEligiendo(eligiendo === 'servicio' ? null : 'servicio')}
        />
        {eligiendo === 'servicio' && (
          <div>
            <input className="ci-campo" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar servicio" aria-label="Buscar servicio" />
            <div className="ci-resultados">
              {buscarServicios(props.servicios, q, 30).map((s: any) => (
                <button key={s.id} type="button" className="ci-opcion" onClick={() => elegirServicio(s)}>
                  <span className="ci-opcion-txt"><span className="ci-opcion-nombre">{s.nombre}</span></span>
                  <span className="ci-opcion-dato">{EURO(s.precio)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <FilaBoton
          etiqueta="Profesional"
          valor={nombreDe(props.profesionales, borrador.profesionalId, 'Sin asignar')}
          disabled={!editable}
          onClick={() => setEligiendo(eligiendo === 'profesional' ? null : 'profesional')}
        />
        {eligiendo === 'profesional' && (
          <div className="ci-chips" style={{ padding: '8px 0' }}>
            {props.profesionales.map((p: any) => (
              <button key={p.id} type="button" className={`ci-chip${p.id === borrador.profesionalId ? ' ci-chip--activo' : ''}`} onClick={() => elegirProfesional(p.id)}>
                {p.nombre}
              </button>
            ))}
          </div>
        )}
      </div>

      {disponibles.length > 0 && (
        <>
          <span className="ci-et">Extras</span>
          <div className="ci-chips">
            {disponibles.map((a: any) => (
              <button
                key={a.id}
                type="button"
                disabled={ocupado === a.id || !editable}
                aria-pressed={puestos.includes(a.id)}
                className={`ci-chip${puestos.includes(a.id) ? ' ci-chip--activo' : ''}`}
                onClick={() => alternarExtra(a.id)}
              >
                {a.nombre} · {EURO(a.precio)}
              </button>
            ))}
          </div>
        </>
      )}

      {editable && (
        <>
          <span className="ci-et">{conFases ? 'Tiempos' : 'Duración'}</span>
          {conFases ? (
          <div className="ci-barra-fases" aria-hidden="true">
            <span style={{ flex: Math.max(1, t.activo) }} />
            {t.espera > 0 && <span className="ci-reposo" style={{ flex: t.espera }} />}
            {t.activo2 > 0 && <span style={{ flex: t.activo2 }} />}
          </div>
          ) : null}
          <Fila etiqueta={conFases ? 'Trabajo' : 'Dura'}><Pasos etiqueta="el trabajo" valor={t.activo} min={5} texto={textoDuracion(t.activo)} onCambio={(n) => cambiar({ tiempos: { ...t, activo: n } })} /></Fila>
          {conFases ? (
            <>
              <Fila etiqueta="Reposo"><Pasos etiqueta="el reposo" valor={t.espera} texto={textoDuracion(t.espera)} onCambio={(n) => cambiar({ tiempos: { ...t, espera: n } })} /></Fila>
              <Fila etiqueta="Acabado"><Pasos etiqueta="el acabado" valor={t.activo2} texto={textoDuracion(t.activo2)} onCambio={(n) => cambiar({ tiempos: { ...t, activo2: n } })} /></Fila>
            </>
          ) : null}
        </>
      )}

      {conFases ? (
        <>
          <span className="ci-et">Fases</span>
          <FasesCitaPanel cita={cita} servicios={props.servicios} onFasesUpdated={() => { v.recargarExtras(); onRefrescar(); }} />
        </>
      ) : null}

      {encajadas.length > 0 && (
        <div data-zona="hueco-reposo">
          <span className="ci-et">En el reposo de esta cita</span>
          {encajadas.map((c: any) => (
            <button key={c.id} type="button" className="ci-tramo" onClick={() => props.onAbrirCita?.(c)}>
              <span>{nombreDe(props.clientes, c.cliente_id, voz('Sin clienta', 'Sin cliente'))}</span>
              <span className="ci-fase-hora">{hhmm(c.inicio)}–{hhmm(c.fin)}</span>
            </button>
          ))}
        </div>
      )}

      {tramos.length > 1 && (
        <>
          <span className="ci-et">{esGrupo ? `Reserva de grupo · ${tramos.length} personas` : `Cadena · ${tramos.length} servicios`}</span>
          {tramos.map((c: any) => (
            <button key={c.id} type="button" className={`ci-tramo${c.id === cita.id ? ' ci-tramo--actual' : ''}`} onClick={() => c.id !== cita.id && props.onAbrirCita?.(c)}>
              <span>{esGrupo ? nombreDe(props.clientes, c.cliente_id, 'Sin ficha') : nombreDe(props.servicios, c.servicio_id, 'Servicio')}</span>
              <span className="ci-fase-hora">{nombreDe(props.profesionales, c.profesional_id, '').split(' ')[0]} · {hhmm(c.inicio)}–{hhmm(c.fin)}</span>
            </button>
          ))}
        </>
      )}
      {conflicto?.anterior && (
        <Aviso tono="error">El servicio anterior acaba {conflicto.anterior.minutos} min después de que empiece este.</Aviso>
      )}
      {conflicto?.siguiente && (
        <Aviso tono="error">El servicio siguiente empieza {conflicto.siguiente.minutos} min antes de que acabe este.</Aviso>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
    </Seccion>
  );
}

// --- Notas ---------------------------------------------------------------------

export function SeccionNotas({ borrador, cambiar, editable }: Comun) {
  return (
    <Seccion id="notas" titulo="Notas" resumen={borrador.notas.split('\n')[0]}>
      <textarea
        className="ci-campo"
        rows={3}
        value={borrador.notas}
        disabled={!editable}
        aria-label="Notas de la cita"
        placeholder="Algo que tener en cuenta en esta cita"
        onChange={(e) => cambiar({ notas: e.target.value })}
      />
    </Seccion>
  );
}

// --- A domicilio ------------------------------------------------------------------

export function SeccionDomicilio({ v, props, borrador, cambiar, editable }: Comun) {
  const d = borrador.domicilio;
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const poner = (p: Partial<Domicilio>) => cambiar({ domicilio: { ...d, ...p } });

  // Al marcarla, si esa persona ya tuvo una cita a domicilio, se trae la direccion y sus
  // trayectos: es casi siempre la misma casa. Si no, un trayecto razonable que se ve y se cambia.
  const marcar = async (activo: boolean) => {
    setMensaje('');
    if (!activo) {
      poner({ activo: false, antes: 0, despues: 0, tarifa: 0 });
      return;
    }
    // Lo que el salon puso en Ajustes: su trayecto habitual y su tarifa.
    const def = v.domicilioDefecto;
    const base: Domicilio = { ...d, activo: true, antes: d.antes || def.ida, despues: d.despues || def.vuelta, tarifa: d.tarifa || def.tarifa };
    cambiar({ domicilio: base });
    if (d.direccion.trim() || !borrador.clienteId) return;
    setOcupado(true);
    try {
      const previo = await ultimoDomicilio(borrador.clienteId, v.cita.id);
      if (previo) {
        cambiar({ domicilio: { ...base, direccion: previo.direccion, antes: previo.antesMin || base.antes, despues: previo.despuesMin || base.despues } });
        setMensaje('Dirección y trayecto de su última cita a domicilio.');
      }
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
    } finally {
      setOcupado(false);
    }
  };

  const resumen = d.activo ? d.direccion.trim().split('\n')[0] || 'Falta la dirección' : local('En el salón');
  // Lo que dijo el salon en Ajustes: aqui solo se avisa, la cita la decide quien la pone.
  const reglas = v.domicilioReglas;
  const donde = reglas.donde(borrador.profesionalId);
  const quien = (props.profesionales.find((x: any) => x.id === borrador.profesionalId)?.nombre ?? 'Esta persona').split(' ')[0];
  const servicio = props.servicios.find((x: any) => x.id === borrador.servicioId)?.nombre ?? 'Este servicio';
  const aviso = d.activo && donde === 'salon' ? `${quien} no va a domicilio.`
    : !d.activo && donde === 'domicilio' ? `${quien} solo va a domicilio.`
    : d.activo && borrador.servicioId && reglas.sinDomicilio.includes(borrador.servicioId) ? `${servicio} no se hace a domicilio.`
    : null;
  const mapa = d.direccion.trim()
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.direccion.trim())}`
    : null;
  return (
    <Seccion id="domicilio" titulo="A domicilio" resumen={resumen}>
      <Interruptor etiqueta={local('Fuera del salón')} activo={d.activo} disabled={!editable || ocupado} onChange={marcar} />
      {aviso ? <Aviso tono="aviso">{aviso}</Aviso> : null}
      {d.activo ? (
        <>
          <span className="ci-et">Dirección</span>
          <textarea
            className="ci-campo"
            rows={2}
            maxLength={300}
            value={d.direccion}
            disabled={!editable}
            aria-label="Dirección de la cita a domicilio"
            placeholder="Calle, número, piso y población"
            onChange={(e) => poner({ direccion: e.target.value })}
          />
          <Fila etiqueta="Trayecto de ida">
            {editable ? (
              <Pasos valor={d.antes} texto={textoDuracion(d.antes)} onCambio={(antes) => poner({ antes })} max={TRASLADO_MAX_MIN} etiqueta="el trayecto de ida" />
            ) : textoDuracion(d.antes)}
          </Fila>
          <Fila etiqueta="Trayecto de vuelta">
            {editable ? (
              <Pasos valor={d.despues} texto={textoDuracion(d.despues)} onCambio={(despues) => poner({ despues })} max={TRASLADO_MAX_MIN} etiqueta="el trayecto de vuelta" />
            ) : textoDuracion(d.despues)}
          </Fila>
          <Fila etiqueta="Desplazamiento">
            {editable ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CampoEuros valor={d.tarifa} onCambio={(tarifa) => poner({ tarifa })} etiqueta="Precio del desplazamiento en euros" />
                <span>€</span>
              </span>
            ) : d.tarifa ? fmtEuros(Math.round(d.tarifa * 100)) : 'Sin coste'}
          </Fila>
          <p className="ci-nota" style={{ marginTop: 8 }}>
            El trayecto también ocupa la agenda: a esas horas no se puede dar otra cita con este profesional, tampoco desde el portal.
          </p>
          {mapa ? (
            <div className="ci-chips" style={{ marginTop: 10 }}>
              <a className="ci-chip" href={mapa} target="_blank" rel="noopener noreferrer">Abrir en el mapa</a>
            </div>
          ) : null}
        </>
      ) : null}
      {mensaje ? <p className="ci-nota" style={{ marginTop: 8 }}>{mensaje}</p> : null}
    </Seccion>
  );
}

// --- Ficha -----------------------------------------------------------------------

const PASO_VISITAS = 3;

export function SeccionFicha({ v, props, borrador, cambiar, editable, onRefrescar }: Comun) {
  const router = useRouter();
  const clienteId = borrador.clienteId;
  const [ficha, setFicha] = useState<FichaClienta | null>(null);
  const [visitas, setVisitas] = useState<VisitaClienta[]>([]);
  const [verVisitas, setVerVisitas] = useState(PASO_VISITAS);
  const [eligiendo, setEligiendo] = useState(false);
  const [q, setQ] = useState('');
  const [alergias, setAlergias] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [confirmo, setConfirmo] = useState(!!v.cita.confirmada_cliente);

  useEffect(() => {
    setFicha(null);
    setVisitas([]);
    if (!clienteId) return;
    let vivo = true;
    Promise.all([cargarFicha(clienteId), cargarVisitas(clienteId, v.cita.id)])
      .then(([f, h]) => {
        if (!vivo) return;
        setFicha(f);
        setVisitas(h);
      })
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vivo = false;
    };
  }, [clienteId, v.cita.id]);

  const tocar = async (fn: () => Promise<void>, mensaje: string) => {
    setError('');
    try {
      await fn();
      onRefrescar();
    } catch (e) {
      setError(mensajeDeError(e, mensaje));
    }
  };

  const nombre = props.clientes.find((c: any) => c.id === clienteId)?.nombre;
  const etiquetas = ficha?.etiquetas ?? [];
  const resenaDe = (tag: string, texto: string) => (
    <button
      key={tag}
      type="button"
      aria-pressed={etiquetas.includes(tag)}
      className={`ci-chip${etiquetas.includes(tag) ? ' ci-chip--activo' : ''}`}
      onClick={() =>
        clienteId &&
        tocar(async () => {
          const nuevas = await alternarEtiqueta(clienteId, tag);
          setFicha((f) => (f ? { ...f, etiquetas: nuevas } : f));
        }, 'No se pudo guardar la reseña.')
      }
    >
      {texto}
    </button>
  );

  return (
    <Seccion
      id="ficha"
      titulo="Ficha"
      resumen={ficha?.total_visitas ? `${ficha.total_visitas} visitas` : clienteId ? '' : voz('Sin clienta', 'Sin cliente')}
    >
      <div data-zona="cliente">
        <FilaBoton etiqueta={voz('Clienta', 'Cliente')} valor={nombre ?? voz('Sin clienta', 'Sin cliente')} disabled={!editable} onClick={() => setEligiendo((x) => !x)} />
        {eligiendo && (
          <div>
            <input className="ci-campo" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o teléfono" aria-label={voz('Buscar clienta', 'Buscar cliente')} />
            <div className="ci-resultados">
              {buscarClientas(props.clientes, q, 8).map((c: any) => (
                <button key={c.id} type="button" className="ci-opcion" onClick={() => { cambiar({ clienteId: c.id }); setEligiendo(false); setQ(''); }}>
                  <span className="ci-opcion-txt">
                    <span className="ci-opcion-nombre">{c.nombre}</span>
                    {c.telefono && <span className="ci-opcion-detalle">{c.telefono}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {ficha && (
        <>
          {ficha.telefono && (
            <Fila etiqueta="Teléfono"><a href={`tel:${ficha.telefono}`}>{ficha.telefono}</a></Fila>
          )}
          {ficha.ultima_visita && (
            <Fila etiqueta="Última visita">{new Date(ficha.ultima_visita).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })}</Fila>
          )}
          {Number(ficha.ticket_medio) > 0 && <Fila etiqueta="Gasto medio">{EURO(ficha.ticket_medio)}</Fila>}
          {Number(ficha.noshows_count) > 0 && <Fila etiqueta="Veces que no vino">{ficha.noshows_count}</Fila>}
          {ficha.bebida_preferida && <Fila etiqueta="Bebida">{ficha.bebida_preferida}</Fila>}
          {ficha.sensibilidades_cuero && <Fila etiqueta="Cuero cabelludo">{ficha.sensibilidades_cuero}</Fila>}
          {ficha.bloqueado && <Aviso tono="aviso">{voz('Clienta bloqueada', 'Cliente bloqueado')}{ficha.bloqueo_motivo ? `: ${ficha.bloqueo_motivo}` : '.'}</Aviso>}
          {ficha.notas && <p className="ci-nota" style={{ padding: '10px 0' }}>{ficha.notas}</p>}

          <span className="ci-et">Alergias</span>
          {alergias === null ? (
            <button type="button" className="ci-enlace" onClick={() => setAlergias(ficha.alergias ?? '')}>
              {ficha.alergias ? 'Cambiar alergias' : 'Añadir alergias'}
            </button>
          ) : (
            <>
              <textarea className="ci-campo" rows={2} autoFocus value={alergias} aria-label={voz('Alergias de la clienta', 'Alergias del cliente')} onChange={(e) => setAlergias(e.target.value)} />
              <div className="ci-chips" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="ci-chip ci-chip--activo"
                  onClick={() =>
                    clienteId &&
                    tocar(async () => {
                      await guardarAlergias(clienteId, alergias);
                      setFicha((f) => (f ? { ...f, alergias } : f));
                      setAlergias(null);
                    }, 'No se pudieron guardar las alergias.')
                  }
                >
                  Guardar alergias
                </button>
                <button type="button" className="ci-chip" onClick={() => setAlergias(null)}>Volver</button>
              </div>
            </>
          )}

          <span className="ci-et">¿Ha dejado reseña?</span>
          <div className="ci-chips">
            {resenaDe(TAG_RESENO_SALON, local('Del salón'))}
            {resenaDe(TAG_RESENO_MECHA, 'De Mecha')}
          </div>

          {visitas.length > 0 && (
            <>
              <span className="ci-et">Citas anteriores</span>
              {visitas.slice(0, verVisitas).map((h) => (
                <div className="ci-tramo" key={h.id}>
                  <span>{nombreDe(props.servicios, h.servicio_id, 'Servicio')}</span>
                  <span className="ci-fase-hora">{new Date(h.inicio).toLocaleDateString(LOCALE, { day: '2-digit', month: 'short', year: '2-digit' })}</span>
                </div>
              ))}
              <div className="ci-chips" style={{ marginTop: 6 }}>
                {visitas.length > verVisitas && (
                  <button type="button" className="ci-enlace" onClick={() => setVerVisitas((n) => n + PASO_VISITAS)}>
                    Ver más ({visitas.length - verVisitas})
                  </button>
                )}
                {verVisitas > PASO_VISITAS && (
                  <button type="button" className="ci-enlace" onClick={() => setVerVisitas(PASO_VISITAS)}>Ver menos</button>
                )}
              </div>
            </>
          )}
        </>
      )}
      <Interruptor
        etiqueta={voz('La clienta ha confirmado que viene', 'El cliente ha confirmado que viene')}
        activo={confirmo}
        onChange={(valor) =>
          tocar(async () => {
            await alternarConfirmacionClienta(v.cita.id, valor);
            setConfirmo(valor);
          }, 'No se pudo cambiar la confirmación.')
        }
      />
      {clienteId && (
        <Boton
          onClick={() => {
            props.onClose();
            router.push({ pathname: '/(tabs)/clientes', params: { clienteId } } as never);
          }}
        >
          Abrir ficha completa
        </Boton>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
    </Seccion>
  );
}

// --- Formula ---------------------------------------------------------------------

export function SeccionFormula({ v, borrador, cambiar, editable }: Comun) {
  const f = borrador.formula;
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [descontada, setDescontada] = useState(false);
  const campo = (k: keyof FormulaCita, valor: string) => cambiar({ formula: { ...f, [k]: valor } });
  const consumo = useMemo(() => lineasConsumoFormula(f.tono, f.producto), [f.tono, f.producto]);

  const repetir = async () => {
    if (!borrador.clienteId) return;
    setOcupado(true);
    setMensaje('');
    try {
      const r = await ultimaFormula(borrador.clienteId, v.cita.id);
      if (!r) setMensaje(voz('Esta clienta no tiene fórmulas anteriores.', 'Este cliente no tiene fórmulas anteriores.'));
      else {
        cambiar({ formula: { ...f, ...r.formula } });
        setMensaje(r.origen === 'ficha' ? 'Cargada de su ficha técnica.' : 'Cargada de su última cita.');
      }
    } catch (e) {
      setMensaje(mensajeDeError(e, 'No se pudo buscar la fórmula.'));
    } finally {
      setOcupado(false);
    }
  };

  const descontar = async () => {
    setOcupado(true);
    setMensaje('');
    try {
      const n = await descontarFormula(v.cita.id, consumo.lineas);
      if (n > 0) {
        setDescontada(true);
        setMensaje('Stock descontado.');
      } else {
        // La RPC responde ok aunque ningun producto case: antes se decia «descontado».
        setMensaje('Ningún producto del inventario coincide con esa fórmula. No se ha descontado nada.');
      }
    } catch (e) {
      setMensaje(mensajeDeError(e, 'No se pudo descontar el stock.'));
    } finally {
      setOcupado(false);
    }
  };

  const gramos = consumo.lineas.reduce((s, l) => s + l.gramos, 0);
  return (
    <Seccion id="formula" titulo="Fórmula de color" resumen={f.producto || f.tono || ''}>
      <div data-zona="formula">
        <span className="ci-et">Producto</span>
        <input className="ci-campo" disabled={!editable} value={f.producto} placeholder="Wella Koleston 7/0" aria-label="Producto" onChange={(e) => campo('producto', e.target.value)} />
        <span className="ci-et">Tono y mezcla</span>
        <input className="ci-campo" disabled={!editable} value={f.tono} placeholder="30g 7/0 + 30g 8/1" aria-label="Tono y mezcla" onChange={(e) => campo('tono', e.target.value)} />
        <span className="ci-et">Minutos de aplicación</span>
        <input className="ci-campo" disabled={!editable} inputMode="numeric" value={f.tiempo} placeholder="35" aria-label="Minutos de aplicación" onChange={(e) => campo('tiempo', e.target.value.replace(/\D/g, ''))} />
        <span className="ci-et">Resultado</span>
        <textarea className="ci-campo" rows={2} disabled={!editable} value={f.resultado} placeholder="Cómo quedó" aria-label="Resultado" onChange={(e) => campo('resultado', e.target.value)} />
        <span className="ci-et">Notas</span>
        <textarea className="ci-campo" rows={2} disabled={!editable} value={f.notas} aria-label="Notas de la fórmula" onChange={(e) => campo('notas', e.target.value)} />
        <div className="ci-chips" style={{ marginTop: 10 }}>
          {editable && borrador.clienteId && (
            <button type="button" className="ci-chip" disabled={ocupado} onClick={repetir}>Repetir la última</button>
          )}
          {(f.tono || f.producto) && !descontada && (
            <button type="button" className="ci-chip" disabled={ocupado} onClick={descontar}>
              Descontar {gramos} g{consumo.estimado ? ' (estimado)' : ''}
            </button>
          )}
        </div>
        {mensaje && <Aviso tono="info">{mensaje}</Aviso>}
      </div>
    </Seccion>
  );
}

// --- Productos --------------------------------------------------------------------

export function SeccionProductos({ v, onRefrescar }: Comun) {
  const { extras, negocioId } = v;
  const usados = extras?.cita_productos ?? [];
  const [inventario, setInventario] = useState<ProductoInventario[]>([]);
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('todas');
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (!abierto || !negocioId) return;
    cargarInventario(negocioId)
      .then(setInventario)
      .catch((e) => setError(mensajeDeError(e, 'No se pudo cargar el inventario.')));
  }, [abierto, negocioId]);

  const categorias = useMemo(
    () => Array.from(new Set(inventario.map((p) => p.categoria || 'general'))).sort((a, b) => a.localeCompare(b)),
    [inventario],
  );
  const filtrados = useMemo(
    () =>
      buscarServicios(inventario, q, 200).filter(
        (p) => categoria === 'todas' || (p.categoria || 'general') === categoria,
      ),
    [inventario, q, categoria],
  );
  const suma = usados.reduce((s, p) => s + p.precio_cents * p.cantidad, 0);

  const tocar = async (fn: () => Promise<void>) => {
    setError('');
    try {
      await fn();
      await v.recargarExtras();
      if (abierto) setInventario(await cargarInventario(negocioId));
      onRefrescar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cambiar el producto.'));
    }
  };

  return (
    <Seccion id="productos" titulo="Productos" resumen={usados.length ? `${usados.length} · ${fmtEuros(suma)}` : ''}>
      <div data-zona="productos">
        {usados.map((p) => (
          <div className="ci-tramo" key={p.producto_id}>
            <span>{p.nombre}{p.cantidad > 1 ? ` × ${p.cantidad}` : ''}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="ci-fase-hora">{fmtEuros(p.precio_cents * p.cantidad)}</span>
              <button type="button" className="ci-quitar" aria-label={`Quitar uno de ${p.nombre}`} onClick={() => tocar(() => quitarProducto(v.cita.id, p.producto_id))}>−</button>
            </span>
          </div>
        ))}
        {!abierto ? (
          <Boton onClick={() => setAbierto(true)}>Añadir producto</Boton>
        ) : (
          <>
            {inventario.length > 4 && (
              <input className="ci-campo" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto" aria-label="Buscar producto" />
            )}
            {categorias.length > 1 && (
              <div className="ci-chips" style={{ marginTop: 8 }}>
                {['todas', ...categorias].map((c) => (
                  <button key={c} type="button" className={`ci-chip${categoria === c ? ' ci-chip--activo' : ''}`} onClick={() => setCategoria(c)}>
                    {c === 'todas' ? 'Todas' : c}
                  </button>
                ))}
              </div>
            )}
            <div className="ci-resultados">
              {filtrados.map((p) => {
                const stock = p.inventario?.[0]?.unidades ?? 0;
                const bajo = stock <= (p.stock_minimo ?? 0);
                return (
                  <button key={p.id} type="button" className="ci-opcion" onClick={() => tocar(() => anadirProducto(v.cita.id, p.id))}>
                    <span className="ci-opcion-txt">
                      <span className="ci-opcion-nombre">{p.nombre}</span>
                      <span className={`ci-opcion-detalle${bajo ? ' ci-aviso--aviso' : ''}`}>Stock {stock}{bajo ? ', bajo' : ''}</span>
                    </span>
                    <span className="ci-opcion-dato">{fmtEuros(p.precio_cents ?? 0)}</span>
                  </button>
                );
              })}
              {inventario.length === 0 && <p className="ci-nota">No hay productos en el inventario.</p>}
            </div>
          </>
        )}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Seccion>
  );
}

// --- Señal y pagos -----------------------------------------------------------------

const METODOS: Record<string, string> = { efectivo: 'Efectivo', datafono: 'Datáfono', bizum: 'Bizum', online: 'Online', mixto: 'Mixto' };

export function SeccionPagos({ v, onRefrescar, onAnular }: Comun & { onAnular: () => void }) {
  const { senal, cita, extras, fase, resumen } = v;
  const [cobro, setCobro] = useState<CobroCita | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const hold = fianzaRetenida(extras?.pagos);

  useEffect(() => {
    if (!cita.cobrada) {
      setCobro(null);
      return;
    }
    cargarCobro(cita.id)
      .then(setCobro)
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
  }, [cita.id, cita.cobrada]);

  const fianza = async (accion: 'capturar' | 'liberar') => {
    if (!hold?.id) return;
    setOcupado(true);
    setError('');
    try {
      await gestionarFianza(hold.id, accion);
      await v.recargarExtras();
      onRefrescar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo gestionar la fianza.'));
    } finally {
      setOcupado(false);
    }
  };

  const textoSenal =
    senal.tipo === 'pendiente'
      ? `Pendiente ${fmtEuros(senal.cents)}`
      : senal.tipo === 'pagada'
        ? `Pagada ${fmtEuros(senal.cents)}`
        : senal.tipo === 'retenida'
          ? `Retenida ${fmtEuros(senal.cents)}`
          : '';
  const resumenFila = cita.cobrada
    ? cobro ? `Cobrada ${fmtEuros(cobro.total_cents)}` : 'Cobrada'
    : textoSenal ? `Señal ${textoSenal.toLowerCase()}`
    : resumen && fase !== 'cancelada' && fase !== 'no_vino' ? `${fmtEuros(resumen.totalCents)} por cobrar` : '';

  return (
    <Seccion id="pagos" titulo="Señal y pagos" resumen={resumenFila} abiertaAlInicio={senal.tipo === 'pendiente'}>
      <div data-zona="pagos">
        {textoSenal && <Fila etiqueta="Señal">{textoSenal}</Fila>}
        {senal.tipo === 'pendiente' && (
          <p className="ci-nota" style={{ padding: '8px 0' }}>
            {senal.enviada ? voz('Enlace de pago enviado a la clienta.', 'Enlace de pago enviado al cliente.') : voz('La clienta recibirá el enlace de pago por WhatsApp.', 'El cliente recibirá el enlace de pago por WhatsApp.')} Al pagar, la cita se confirma sola.
          </p>
        )}
        {hold && (
          <div className="ci-puerta-botones" style={{ margin: '8px 0' }}>
            <Boton variante="peligro" cargando={ocupado} onClick={() => fianza('capturar')}>Cobrar la fianza</Boton>
            <Boton cargando={ocupado} onClick={() => fianza('liberar')}>Liberar la fianza</Boton>
          </div>
        )}
        {resumen && !cita.cobrada && fase !== 'cancelada' && fase !== 'no_vino' && (
          <>
            {resumen.extrasCents > 0 && <Fila etiqueta="Extras">{fmtEuros(resumen.extrasCents)}</Fila>}
            {resumen.productosCents > 0 && <Fila etiqueta="Productos">{fmtEuros(resumen.productosCents)}</Fila>}
            {resumen.desplazamientoCents > 0 && <Fila etiqueta="Desplazamiento">{fmtEuros(resumen.desplazamientoCents)}</Fila>}
            {resumen.senalCents > 0 && <Fila etiqueta="Señal descontada">−{fmtEuros(resumen.senalCents)}</Fila>}
            <Fila etiqueta="Por cobrar">{fmtEuros(resumen.totalCents)}</Fila>
          </>
        )}
        {cita.cobrada && (
          <>
            {cobro && <Fila etiqueta="Cobrado">{fmtEuros(cobro.total_cents)}</Fila>}
            {cobro?.metodo && <Fila etiqueta="Método">{regaloDe(cobro) > 0 ? comoSePago(cobro) : METODOS[cobro.metodo] ?? cobro.metodo}</Fila>}
            {Number(cobro?.propina_cents) > 0 && <Fila etiqueta="Propina">{fmtEuros(cobro?.propina_cents ?? 0)}</Fila>}
            <Boton variante="peligro" onClick={onAnular}>Anular cobro</Boton>
          </>
        )}
        {!cita.cobrada && (fase === 'cancelada' || fase === 'no_vino') && (
          <p className="ci-nota">
            No se puede cobrar: {fase === 'cancelada' ? 'la cita está cancelada' : voz('la clienta no vino', 'el cliente no vino')}.
          </p>
        )}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Seccion>
  );
}

// --- Historial ---------------------------------------------------------------------

export function SeccionHistorial({ v, props }: Comun) {
  const [filas, setFilas] = useState<FilaHistorial[] | null>(null);
  useEffect(() => {
    cargarHistorial(v.cita.id)
      .then(setFilas)
      .catch((e) => {
        reportarError(e, { origen: 'app', tipo: 'operativo' });
        setFilas([]);
      });
  }, [v.cita.id]);
  const e = v.extras;
  return (
    <Seccion id="historial" titulo="Historial" resumen={filas?.length ? `${filas.length} cambios` : ''}>
      <div data-zona="historial">
        {e?.confirmacion_enviada && <Fila etiqueta="Confirmación">Enviada</Fila>}
        {e?.recordatorio_enviado && <Fila etiqueta="Recordatorio">Enviado</Fila>}
        {e?.motivo_cancelacion && <Fila etiqueta="Motivo de cancelación">{e.motivo_cancelacion}</Fila>}
        {(filas ?? []).map((h, i) => {
          const f = fraseHistorial(h, props.profesionales);
          return (
            <div className="ci-fase" key={i}>
              <div className="ci-fase-cab"><span>{f.que}</span><span className="ci-fase-hora">{f.cuando}</span></div>
              {f.detalle && <p className="ci-nota">{f.detalle}</p>}
            </div>
          );
        })}
        {filas?.length === 0 && !e?.confirmacion_enviada && !e?.recordatorio_enviado && (
          <p className="ci-nota">Sin cambios registrados.</p>
        )}
      </div>
    </Seccion>
  );
}

// La rejilla del dia. Una sola caja con scroll en los dos ejes: por eso la cabecera de
// profesionales y la columna de horas se quedan fijas de verdad. Antes la cabecera vivia
// dentro de un contenedor con overflow propio y se iba con el scroll.
//
// Una columna no pinta 44 celdas por hora: las lineas son una capa comun y el hueco se
// calcula con la posicion del raton. La columna es casi solo sus tarjetas.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ALTO_MIN_PX, cssMedida, disenarColumna, MARGEN_COLUMNA_PX, pxMedida, SANGRIA_REPOSO_IZQ_PX, type BloqueCita } from '@/lib/agenda/disenoColumna';
import { lineasDeEscala, minutoDePx, pxDeMinuto, type EscalaDia } from '@/lib/agenda/escala';
import { formaDeCita, type ModoForma } from '@/lib/agenda/formaCita';
import { clientaDentroPorCadena, estadoLlegada, type CfgLlegada } from '@/lib/agenda/llegada';
import { esReservaGrupo, eslabonesParaPintar } from '@/lib/agenda/cadena';
import { trazarCadena, trazarCadenaEnUnaColumna, type RectEslabon } from '@/lib/agenda/trazoCadena';
import { COLUMNA_SIN_ASIGNAR, nombreCorto } from '@/lib/agenda/columnas';
import { enDia, horaDe, minutosAHora, minutosDelDia, minutosEnDia, mismoDia } from '@/lib/agenda/tiempo';
import { fueraDeHorario, type Franja } from '@/lib/agenda/franjas';
import type { PicoReposos } from '@/lib/agenda/resumen';
import type { DecisionSuelta } from '@/lib/agenda/soltar';
import type { Solapamiento } from '@/lib/agenda/ajustes';
import type { ProblemaAgenda } from '@/lib/organizarAgenda';
import { CITA_STATUS } from '@/lib/constants';
import { tramosDeTrayecto, type TramoTrayecto } from '@/lib/agenda/trayecto';
import { AvatarProfesional } from '../ui/AvatarProfesional.web';
import { Trazo } from '../ui/Trazo.web';
import { TarjetaCita, type AccionesTarjeta } from './TarjetaCita.web';
import { useArrastreCita, type DestinoArrastre } from './useArrastreCita';
import { voz } from '@/lib/negocio/voz';

const PAD_TOP = 10;

export interface RejillaProps {
  dia: Date;
  columnas: any[];
  citasDia: any[];
  citasTodas: any[];
  noCoinciden: Set<string>;
  franjasPorProf: Map<string, Franja[]>;
  escala: EscalaDia;
  pasoMin: number;
  colMinPx: number;
  /** Movil: una columna por pantalla. El salto de columna no se ve entero y tacharia otras citas. */
  unaColumnaPorPantalla?: boolean;
  gutterPx: number;
  solapamiento: Solapamiento;
  cfgLlegada: CfgLlegada;
  modoForma: ModoForma;
  clienteMap: Map<string, any>;
  servicioMap: Map<string, any>;
  seleccionadaId: string | null;
  zonas: ProblemaAgenda[];
  propuestaPorCitaId: Map<string, any>;
  alertasReposo: Map<string, PicoReposos>;
  diaCerrado: { titulo: string; detalle: string; accion?: { texto: string; hacer: () => void } } | null;
  arrancarArriba: boolean;
  raizRef: React.RefObject<HTMLDivElement | null>;
  previsualizar: (cita: any, profId: string, inicioMs: number) => DecisionSuelta;
  soltar: (cita: any, profId: string, inicioMs: number) => void;
  previsualizarEstirado: (cita: any, finMs: number) => { tipo: string };
  estirar: (cita: any, finMs: number) => void;
  onAbrir: (cita: any) => void;
  onMenuCita: (cita: any, punto: { x: number; y: number }) => void;
  onHueco: (d: { hora: string; profId: string; dia?: Date; reposoContext?: any }) => void;
  onPreguntaNoVino: (cita: any) => void;
  onFoco: (profId: string) => void;
  onMenuProf: (prof: any, boton: HTMLElement) => void;
  onSoltarEspera: (datos: any, profId: string, hora: string, dia?: Date) => void;
}

export function useAhoraMin() {
  const [ms, setMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  return ms;
}

export function LineaAhora({ dia, escala, ahoraMs }: { dia: Date; escala: EscalaDia; ahoraMs: number }) {
  const ahora = new Date(ahoraMs);
  if (!mismoDia(ahora, dia)) return null;
  const min = minutosDelDia(ahora);
  if (min < escala.rango.iniMin || min >= escala.rango.finMin) return null;
  return <div className="ag-ahora" data-mecha-ahora={horaDe(ahora)} style={{ top: pxDeMinuto(escala, min) }} />;
}

const Franjas = memo(function Franjas({ franjas, escala }: { franjas: Franja[]; escala: EscalaDia }) {
  return (
    <>
      {franjas.map((f) => {
        const top = pxDeMinuto(escala, f.iniMin);
        const alto = pxDeMinuto(escala, f.finMin) - top;
        if (alto <= 0) return null;
        return (
          <div
            key={f.id}
            className="ag-franja"
            data-clase={f.clase}
            title={f.motivo ?? f.etiqueta}
            style={{ top, height: alto }}
            onClick={f.clase === 'cerrado' || f.clase === 'fuera' ? undefined : (e) => e.stopPropagation()}
          >
            {alto >= 26 && f.clase !== 'cerrado' ? (
              <span className="ag-franja-texto" style={f.fila ? { marginTop: 5 + f.fila * 22 } : undefined}>
                {f.clase === 'fuera' ? f.motivo : f.motivo && f.tipo !== 'descanso' ? `${f.etiqueta} · ${f.motivo}` : f.motivo || f.etiqueta}
              </span>
            ) : null}
          </div>
        );
      })}
    </>
  );
});

export interface ColumnaProps {
  prof: any;
  bloques: BloqueCita<any>[];
  franjas: Franja[];
  escala: EscalaDia;
  dia: Date;
  pasoMin: number;
  ahoraMs: number;
  noCoinciden: Set<string>;
  seleccionadaId: string | null;
  permiteReposo: boolean;
  cfgLlegada: CfgLlegada;
  modoForma: ModoForma;
  citasDia: any[];
  citasTodas: any[];
  clienteMap: Map<string, any>;
  servicioMap: Map<string, any>;
  nombreProf: (id: string) => string;
  /** Columna estrecha: con el nombre de pila basta. */
  nombrePila?: boolean;
  propuestaPorCitaId: Map<string, any>;
  zonas: ProblemaAgenda[];
  acciones: AccionesTarjeta;
  onHueco: RejillaProps['onHueco'];
  onSoltarEspera: RejillaProps['onSoltarEspera'];
}

/**
 * El trayecto de las citas a domicilio, por encima y por debajo de su tarjeta. Ocupa al
 * profesional (la BD lo cuenta en el candado de solapes), asi que se pinta como tiempo tomado,
 * no como hueco: pulsar ahi abre la cita, no crea otra.
 */
function Trayectos({
  bloques,
  escala,
  dia,
  acciones,
}: {
  bloques: BloqueCita<any>[];
  escala: EscalaDia;
  dia: Date;
  acciones: AccionesTarjeta;
}) {
  const bandas = bloques.flatMap((b) => (b.muerta ? [] : tramosDeTrayecto(b.cita).map((t) => ({ b, t }))));
  return (
    <>
      {bandas.map(({ b, t }) => (
        <BandaTrayecto key={`tr-${b.id}-${t.lado}`} bloque={b} tramo={t} escala={escala} dia={dia} acciones={acciones} />
      ))}
    </>
  );
}

function BandaTrayecto({
  bloque,
  tramo,
  escala,
  dia,
  acciones,
}: {
  bloque: BloqueCita<any>;
  tramo: TramoTrayecto;
  escala: EscalaDia;
  dia: Date;
  acciones: AccionesTarjeta;
}) {
  const y = (ms: number) => pxDeMinuto(escala, minutosEnDia(new Date(ms).toISOString(), dia));
  const top = y(tramo.desdeMs);
  const alto = Math.max(4, y(tramo.hastaMs) - top);
  const abrir = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!acciones.ignorarClick()) acciones.onAbrir(bloque.cita);
  };
  return (
    <div
      className="ag-trayecto"
      data-lado={tramo.lado}
      role="button"
      tabIndex={-1}
      title={`Trayecto de la cita a domicilio: ${tramo.texto.toLowerCase()}`}
      style={{ top, height: alto, left: cssMedida(bloque.izq), width: cssMedida(bloque.ancho) }}
      onClick={abrir}
    >
      {alto >= 16 ? (
        <span className="ag-trayecto-texto">{tramo.texto}</span>
      ) : null}
    </div>
  );
}

export const Columna = memo(function Columna({
  prof,
  bloques,
  franjas,
  escala,
  dia,
  pasoMin,
  ahoraMs,
  noCoinciden,
  seleccionadaId,
  permiteReposo,
  cfgLlegada,
  modoForma,
  citasDia,
  citasTodas,
  clienteMap,
  servicioMap,
  nombreProf,
  nombrePila,
  propuestaPorCitaId,
  zonas,
  acciones,
  onHueco,
  onSoltarEspera,
}: ColumnaProps) {
  const sombra = useRef<HTMLDivElement>(null);
  const [recibe, setRecibe] = useState(false);
  const sinAsignar = prof.id === COLUMNA_SIN_ASIGNAR;
  const altoHueco = pxDeMinuto(escala, escala.rango.iniMin + pasoMin);

  const minutoDe = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = e.currentTarget.offsetWidth > 0 ? r.width / e.currentTarget.offsetWidth : 1;
    return Math.floor(minutoDePx(escala, (e.clientY - r.top) / k) / pasoMin) * pasoMin;
  };

  const ahoraMin = Math.floor(minutosDelDia(new Date(ahoraMs)));

  return (
    <div
      className="ag-col"
      data-prof={prof.id}
      data-suelta={recibe ? 'si' : 'no'}
      onMouseMove={(e) => {
        const s = sombra.current;
        if (!s || sinAsignar) return;
        const t = e.target as HTMLElement;
        if (t.closest('.ag-cita') || t.closest('.ag-trayecto') || t.closest('.ag-franja[data-clase="bloqueo"],.ag-franja[data-clase="pausa"],.ag-franja[data-clase="reserva"]')) {
          s.dataset.visible = 'no';
          return;
        }
        const min = minutoDe(e);
        s.style.top = `${pxDeMinuto(escala, min)}px`;
        s.textContent = minutosAHora(min);
        s.dataset.visible = 'si';
      }}
      onMouseLeave={() => {
        if (sombra.current) sombra.current.dataset.visible = 'no';
      }}
      onClick={(e) => {
        // Al soltar una cita el click cae en la columna, no en la tarjeta.
        if (acciones.ignorarClick() || sinAsignar) return;
        const t = e.target as HTMLElement;
        if (t.closest('.ag-cita') || t.closest('.ag-trayecto')) return;
        onHueco({ hora: minutosAHora(minutoDe(e)), profId: prof.id, dia });
      }}
      onDragOver={(e) => {
        if (sinAsignar || !Array.from(e.dataTransfer.types).includes('application/x-mecha-espera')) return;
        e.preventDefault();
        setRecibe(true);
        const s = sombra.current;
        if (s) {
          const min = minutoDe(e);
          s.style.top = `${pxDeMinuto(escala, min)}px`;
          s.textContent = minutosAHora(min);
          s.dataset.visible = 'si';
        }
      }}
      onDragLeave={() => setRecibe(false)}
      onDrop={(e) => {
        setRecibe(false);
        const crudo = e.dataTransfer.getData('application/x-mecha-espera');
        if (!crudo) return;
        e.preventDefault();
        try {
          onSoltarEspera(JSON.parse(crudo), prof.id, minutosAHora(minutoDe(e)), dia);
        } catch {
          /* un arrastre que no es nuestro */
        }
      }}
    >
      <Franjas franjas={franjas} escala={escala} />
      <div ref={sombra} className="ag-sombra-hueco" data-visible="no" style={{ height: altoHueco }} />
      <Trayectos bloques={bloques} escala={escala} dia={dia} acciones={acciones} />
      {bloques.map((b) => {
        const c = b.cita;
        const srv = servicioMap.get(c.servicio_id);
        const cli = clienteMap.get(c.cliente_id);
        const grupo = esReservaGrupo(c.grupo_id, citasTodas);
        const boda = grupo && typeof c.notas === 'string' && c.notas.toLowerCase().includes('boda');
        const eslabones = c.grupo_id && !grupo ? eslabonesParaPintar(c.grupo_id, citasDia, (e) => e === CITA_STATUS.CANCELADA) : [];
        const enCadena = eslabones.length > 1 && !b.anidada && !b.muerta;
        const pos = enCadena ? (eslabones as any[]).findIndex((e) => e.id === c.id) : -1;
        const siguiente: any = pos >= 0 ? eslabones[pos + 1] : null;
        const anterior: any = pos > 0 ? eslabones[pos - 1] : null;
        const cadenaTexto = siguiente && siguiente.profesional_id !== c.profesional_id
          ? `sigue con ${nombreProf(siguiente.profesional_id)}`
          : anterior && anterior.profesional_id !== c.profesional_id
            ? `viene de ${nombreProf(anterior.profesional_id)}`
            : null;
        const solapa = c.solape_forzado
          ? bloques.find((x) => x.id !== b.id && !x.muerta && +new Date(x.cita.inicio) < +new Date(c.fin) && +new Date(x.cita.fin) > +new Date(c.inicio))
          : null;
        const propuesta = propuestaPorCitaId.get(c.id);
        const dentro = bloques
          .filter((x) => x.hostId === b.id && !x.muerta)
          .map((x) => `${new Date(x.cita.inicio).getTime()}-${new Date(x.cita.fin).getTime()}`)
          .join(',');
        return (
          <TarjetaCita
            key={b.id}
            bloque={b}
            forma={formaDeCita(c, ahoraMs, modoForma)}
            llegada={estadoLlegada(c, ahoraMs, cfgLlegada, { clientaDentro: clientaDentroPorCadena(c, citasDia) })}
            nombre={nombrePila ? (cli?.nombre || voz('Clienta', 'Cliente')).split(' ')[0] : cli?.nombre || (c.cliente_id ? voz('Clienta', 'Cliente') : voz('Sin clienta', 'Sin cliente'))}
            servicio={srv?.nombre || ''}
            alergias={!!cli?.alergias}
            grupoTexto={grupo ? (boda ? 'Boda' : 'Grupo') : null}
            enCadena={enCadena}
            cadenaTexto={cadenaTexto}
            solapeCon={solapa ? (clienteMap.get(solapa.cita.cliente_id)?.nombre || 'otra').split(' ')[0] : null}
            fueraHorario={fueraDeHorario(minutosEnDia(c.inicio, dia), minutosEnDia(c.fin, dia), franjas)}
            propuestaHora={propuesta ? horaDe(propuesta.inicio_propuesto) : null}
            huecosOcupados={dentro}
            seleccionada={seleccionadaId === b.id}
            apagada={noCoinciden.has(b.id)}
            permiteReposo={permiteReposo}
            ahoraMin={ahoraMin}
            dia={dia}
            escala={escala}
            acciones={acciones}
          />
        );
      })}
      {zonas.filter((p) => p.zona.profesionalId === prof.id || p.zonaOrigen?.profesionalId === prof.id).map((p) => {
        const y = (iso: string) => pxDeMinuto(escala, minutosEnDia(iso, dia));
        const top = y(p.zona.desde);
        const alto = y(p.zona.hasta) - top;
        const origen = p.zonaOrigen?.profesionalId === prof.id ? p.zonaOrigen : null;
        const aqui = p.zona.profesionalId === prof.id;
        return (
          <div key={`z-${p.id}`}>
            {origen ? (
              <div className="ag-zona" data-origen="si" style={{ top: y(origen.desde), height: y(origen.hasta) - y(origen.desde) }} />
            ) : null}
            {aqui && alto > 0 ? (
              <div className="ag-zona" data-mecha-zona={p.id} title={p.descripcion} style={{ top, height: alto }}>
                <span className="ag-zona-texto">{p.accionCorta || p.titulo}</span>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
});

/** El hueco donde caeria la cita, con lo que pasaria si se suelta ahi. */
export function DestinoArrastrado({ destino }: { destino: DestinoArrastre | null }) {
  if (!destino) return null;
  const sangria = destino.enReposo && destino.anchoPx > 80 ? SANGRIA_REPOSO_IZQ_PX : 0;
  return (
    <div
      className="ag-destino"
      data-estado={destino.estado}
      style={{
        top: destino.topPx,
        left: destino.leftPx + MARGEN_COLUMNA_PX + sangria,
        width: destino.anchoPx - MARGEN_COLUMNA_PX * 2 - (sangria ? sangria + 6 : 0),
        height: Math.max(ALTO_MIN_PX, destino.altoPx),
      }}
    >
      <span>{destino.texto}</span>
    </div>
  );
}

// En dos capas: la linea pasa por detras de las tarjetas y los puntos van encima. En una sola, la
// linea cruzaba la columna de en medio y tachaba el nombre de otra persona.
export function Cadenas({ grupos, activa, soloMismaColumna, izquierda }: { grupos: { id: string; rects: RectEslabon[] }[]; activa: string | null; soloMismaColumna?: boolean; izquierda: number }) {
  if (grupos.length === 0) return null;
  const tramos = soloMismaColumna ? trazarCadenaEnUnaColumna : trazarCadena;
  const trazos = grupos.map((g) => ({ id: g.id, tramos: tramos(g.rects) }));
  return (
    <>
      <div className="ag-capa-cadenas" data-capa="linea" style={{ left: izquierda }}>
        <svg className="ag-cadenas" width="100%" height="100%" aria-hidden>
          {trazos.map((g) => (
            <g key={g.id} data-activa={activa === g.id ? 'si' : 'no'}>
              {g.tramos.map((t, i) => <path key={i} d={t.d} />)}
            </g>
          ))}
        </svg>
      </div>
      <div className="ag-capa-cadenas" style={{ left: izquierda }}>
        <svg className="ag-cadenas" width="100%" height="100%" aria-hidden>
          {trazos.map((g) => (
            <g key={g.id}>
              {g.tramos.map((t, i) => (
                <g key={i}>
                  <circle cx={t.desde.x} cy={t.desde.y} r="3" />
                  {t.cola ? null : <circle cx={t.hasta.x} cy={t.hasta.y} r="3" />}
                </g>
              ))}
            </g>
          ))}
        </svg>
      </div>
    </>
  );
}

/**
 * Eslabones de cada cadena, listos para trazar. Salen de la misma geometria que las
 * tarjetas: asi no pueden descuadrarse.
 */
export function gruposDeCadenas(columnas: BloqueCita<any>[][], anchoCol: number, citasTodas: any[]) {
  if (anchoCol <= 0) return [];
  const eslabones = new Map<string, RectEslabon[]>();
  const orden = new Map<string, { o: number; ms: number }[]>();
  columnas.forEach((bloques, i) => {
    for (const b of bloques) {
      const c = b.cita;
      if (!c.grupo_id || c.estado === CITA_STATUS.CANCELADA || esReservaGrupo(c.grupo_id, citasTodas)) continue;
      const r: RectEslabon = {
        columna: i,
        x: i * anchoCol + pxMedida(b.izq, anchoCol),
        y: b.topPx,
        ancho: pxMedida(b.ancho, anchoCol),
        alto: b.altoPx,
      };
      const lista = eslabones.get(c.grupo_id) ?? [];
      const claves = orden.get(c.grupo_id) ?? [];
      lista.push(r);
      claves.push({ o: c.orden_en_grupo ?? 0, ms: new Date(c.inicio).getTime() });
      eslabones.set(c.grupo_id, lista);
      orden.set(c.grupo_id, claves);
    }
  });
  const res: { id: string; rects: RectEslabon[] }[] = [];
  for (const [id, rects] of eslabones) {
    if (rects.length < 2) continue;
    const claves = orden.get(id) as { o: number; ms: number }[];
    const idx = rects.map((_, i) => i).sort((a, b) => claves[a].o - claves[b].o || claves[a].ms - claves[b].ms);
    res.push({ id, rects: idx.map((i) => rects[i]) });
  }
  return res;
}

/** Lo que una tarjeta puede pedirle a la rejilla. Igual en el dia y en la semana. */
export function useAccionesRejilla(
  arrastre: Pick<ReturnType<typeof useArrastreCita>, 'iniciarRaton' | 'iniciarToque' | 'ignorarClick'>,
  propsRef: React.RefObject<Pick<RejillaProps, 'onAbrir' | 'onMenuCita' | 'onHueco' | 'onPreguntaNoVino' | 'estirar' | 'previsualizarEstirado'>>,
  lienzoRef: React.RefObject<HTMLDivElement | null>,
  setCadenaActiva: (id: string | null) => void,
) {
  return useMemo<AccionesTarjeta>(
    () => ({
      iniciarRaton: arrastre.iniciarRaton,
      iniciarToque: arrastre.iniciarToque,
      ignorarClick: arrastre.ignorarClick,
      onAbrir: (c) => propsRef.current.onAbrir(c),
      onMenu: (c, punto) => propsRef.current.onMenuCita(c, punto),
      onHueco: (d) => propsRef.current.onHueco(d),
      onPreguntaNoVino: (c) => propsRef.current.onPreguntaNoVino(c),
      onEstirar: (c, ms) => propsRef.current.estirar(c, ms),
      previsualizarEstirado: (c, ms) => propsRef.current.previsualizarEstirado(c, ms),
      onEnlazar: (id) => {
        setCadenaActiva(id);
        const raiz = lienzoRef.current;
        raiz?.querySelectorAll('[data-enlazada="si"]').forEach((n) => n.removeAttribute('data-enlazada'));
        if (id) raiz?.querySelectorAll(`[data-cadena="${id}"]`).forEach((n) => n.setAttribute('data-enlazada', 'si'));
      },
    }),
    // Las refs y setCadenaActiva son estables: solo cambian los gestos del arrastre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arrastre.iniciarRaton, arrastre.iniciarToque, arrastre.ignorarClick],
  );
}

export const Rejilla = memo(function Rejilla(p: RejillaProps) {
  const {
    dia,
    columnas,
    citasDia,
    citasTodas,
    noCoinciden,
    franjasPorProf,
    escala,
    pasoMin,
    colMinPx,
    unaColumnaPorPantalla,
    gutterPx,
    solapamiento,
    cfgLlegada,
    modoForma,
    clienteMap,
    servicioMap,
    seleccionadaId,
    zonas,
    propuestaPorCitaId,
    alertasReposo,
    diaCerrado,
    arrancarArriba,
    raizRef,
  } = p;
  const lienzoRef = useRef<HTMLDivElement>(null);
  const cuerpoRef = useRef<HTMLDivElement>(null);
  const ahoraMs = useAhoraMin();
  const [anchoCol, setAnchoCol] = useState(0);
  const [cadenaActiva, setCadenaActiva] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = cuerpoRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const medir = () => setAnchoCol(Math.max(0, (el.clientWidth - gutterPx) / Math.max(1, columnas.length)));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [columnas.length, gutterPx]);

  const porColumna = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const c of citasDia) {
      const id = c.profesional_id ?? COLUMNA_SIN_ASIGNAR;
      const lista = m.get(id) ?? [];
      lista.push(c);
      m.set(id, lista);
    }
    return m;
  }, [citasDia]);

  const geo = useMemo(() => ({ dia, escala }), [dia, escala]);
  const bloquesPorCol = useMemo(() => {
    const m = new Map<string, BloqueCita<any>[]>();
    for (const col of columnas) m.set(col.id, disenarColumna(porColumna.get(col.id) ?? [], geo));
    return m;
  }, [columnas, porColumna, geo]);

  const grupos = useMemo(
    () => gruposDeCadenas(columnas.map((col) => bloquesPorCol.get(col.id) ?? []), anchoCol, citasTodas),
    [anchoCol, bloquesPorCol, citasTodas, columnas],
  );

  const arrastre = useArrastreCita({
    lienzoRef,
    cuerpoRef,
    raizRef,
    columnas,
    escala,
    pasoMin,
    dia,
    citasDeDia: () => citasDia,
    solapamiento,
    previsualizar: p.previsualizar,
    soltar: p.soltar,
  });

  const propsRef = useRef(p);
  propsRef.current = p;
  const acciones = useAccionesRejilla(arrastre, propsRef, lienzoRef, setCadenaActiva);
  const onHueco = useCallback((d: Parameters<RejillaProps['onHueco']>[0]) => propsRef.current.onHueco(d), []);
  const onSoltarEspera = useCallback<RejillaProps['onSoltarEspera']>((d, id, h, x) => propsRef.current.onSoltarEspera(d, id, h, x), []);

  // Al abrir el dia de hoy, la vista va a la hora actual: por la tarde, la mañana vacia
  // no le sirve a nadie. Con un tercio por encima se ve lo que acaba de pasar.
  const claveDia = dia.toDateString();
  useEffect(() => {
    const l = lienzoRef.current;
    if (!l) return;
    if (arrancarArriba) {
      l.scrollTop = 0;
      return;
    }
    const ahora = new Date();
    if (mismoDia(ahora, dia)) {
      const m = minutosDelDia(ahora);
      if (m >= escala.rango.iniMin && m < escala.rango.finMin) {
        l.scrollTop = Math.max(0, pxDeMinuto(escala, m) - l.clientHeight / 3);
        return;
      }
    }
    l.scrollTop = 0;
    // Con las 24 horas puestas, empezar a medianoche seria enseñar nada.
    if (escala.rango.iniMin === 0) l.scrollTop = pxDeMinuto(escala, 8 * 60);
  }, [claveDia, escala.rango.iniMin, escala.rango.finMin]);

  const nombreProf = useCallback(
    (id: string) => {
      const prof = columnas.find((c) => c.id === id);
      return prof ? nombreCorto(prof, columnas) : 'otra persona';
    },
    [columnas],
  );

  const lineas = useMemo(() => lineasDeEscala(escala), [escala]);
  const destino = arrastre.destino;
  const n = Math.max(1, columnas.length);

  return (
    <>
    {/* Fuera del scroll: en el movil la rejilla mide cinco columnas y se quedaba sin ver. */}
    {diaCerrado ? (
      <div className="ag-dia-cerrado" style={{ left: gutterPx }}>
        <strong>{diaCerrado.titulo}</strong>
        <span>{diaCerrado.detalle}</span>
        {diaCerrado.accion ? <button type="button" className="ag-accion" data-principal="si" onClick={diaCerrado.accion.hacer}>{diaCerrado.accion.texto}</button> : null}
      </div>
    ) : null}
    <div className="ag-lienzo" ref={lienzoRef}>
      <div className="ag-ancho" style={{ ['--ag-cols' as any]: n, ['--ag-col-min' as any]: `${colMinPx}px`, ['--ag-gutter' as any]: `${gutterPx}px` }}>
        <div className="ag-cabeza">
          <div className="ag-esquina" />
          {columnas.map((prof) => {
            const alerta = alertasReposo.get(prof.id);
            return (
              <div key={prof.id} className="ag-prof" data-inactivo={prof.activo === false ? 'si' : 'no'}>
                <button
                  type="button"
                  className="ag-prof-nombre"
                  title={`Ver solo a ${prof.nombre}`}
                  onClick={() => prof.id !== COLUMNA_SIN_ASIGNAR && p.onFoco(prof.id)}
                >
                  <AvatarProfesional nombre={prof.nombre} foto={prof.foto_perfil} />
                  <span>{prof.id === COLUMNA_SIN_ASIGNAR ? prof.nombre : nombreCorto(prof, columnas)}</span>
                </button>
                {alerta ? (
                  <span className="ag-alerta-reposo" title={voz(`${alerta.clientas} clientas en reposo a la vez a las ${horaDe(alerta.inicioMs)}`, `${alerta.clientas} clientes en reposo a la vez a las ${horaDe(alerta.inicioMs)}`)}>
                    {alerta.clientas} en reposo
                  </span>
                ) : null}
                {prof.id !== COLUMNA_SIN_ASIGNAR ? (
                  <button
                    type="button"
                    className="ag-prof-mas"
                    aria-label={`Más de ${prof.nombre}`}
                    onClick={(e) => p.onMenuProf(prof, e.currentTarget)}
                  >
                    <Trazo nombre="puntos" size={16} />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="ag-cuerpo" ref={cuerpoRef} style={{ height: escala.alto }}>
          <div className="ag-lineas" aria-hidden>
            {lineas.map((l) => (
              <div key={l.min} className="ag-linea-h" data-hora={l.hora ? 'si' : 'no'} style={{ top: l.topPx }} />
            ))}
          </div>
          <div className="ag-horas" aria-hidden>
            {lineas.filter((l) => l.etiqueta).map((l) => {
              // La hora de ahora tapa a la que tiene al lado: mejor que una lea bien.
              const hoy = mismoDia(new Date(ahoraMs), dia);
              const tapada = hoy && Math.abs(pxDeMinuto(escala, minutosDelDia(new Date(ahoraMs))) - l.topPx) < 16;
              return tapada ? null : <span key={l.min} className="ag-hora" style={{ top: l.topPx }}>{l.etiqueta}</span>;
            })}
            {mismoDia(new Date(ahoraMs), dia) &&
            minutosDelDia(new Date(ahoraMs)) >= escala.rango.iniMin &&
            minutosDelDia(new Date(ahoraMs)) < escala.rango.finMin ? (
              <span className="ag-ahora-hora" style={{ top: pxDeMinuto(escala, minutosDelDia(new Date(ahoraMs))) }}>
                {horaDe(ahoraMs)}
              </span>
            ) : null}
          </div>

          {columnas.map((prof) => (
            <Columna
              key={prof.id}
              prof={prof}
              bloques={bloquesPorCol.get(prof.id) ?? []}
              franjas={franjasPorProf.get(prof.id) ?? []}
              escala={escala}
              dia={dia}
              pasoMin={pasoMin}
              ahoraMs={ahoraMs}
              noCoinciden={noCoinciden}
              seleccionadaId={seleccionadaId}
              permiteReposo={solapamiento !== 'nunca'}
              cfgLlegada={cfgLlegada}
              modoForma={modoForma}
              citasDia={citasDia}
              citasTodas={citasTodas}
              clienteMap={clienteMap}
              servicioMap={servicioMap}
              nombreProf={nombreProf}
              propuestaPorCitaId={propuestaPorCitaId}
              zonas={zonas}
              acciones={acciones}
              onHueco={onHueco}
              onSoltarEspera={onSoltarEspera}
            />
          ))}

          <Cadenas grupos={grupos} activa={cadenaActiva} soloMismaColumna={unaColumnaPorPantalla} izquierda={gutterPx} />
          <LineaAhora dia={dia} escala={escala} ahoraMs={ahoraMs} />

          <DestinoArrastrado destino={destino} />
        </div>
        <div className="ag-pie" />
      </div>

      {arrastre.arrastre ? (
        <div
          ref={(nodo) => {
            arrastre.fantasmaRef.current = nodo;
          }}
          className="ag-fantasma"
          style={{ width: arrastre.arrastre.ancho, height: arrastre.arrastre.alto }}
        >
          {arrastre.arrastre.titulo}
        </div>
      ) : null}
    </div>
    </>
  );
});

export { enDia };

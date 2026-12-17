// La semana: una rejilla de tiempo de verdad. Una columna es la pareja (dia, persona), asi
// que en cuanto se mira se ven los huecos, y mover una cita entre dias es lo mismo que
// moverla entre personas: las mismas tarjetas, el mismo arrastre y la misma decision de
// soltar que el dia. Antes era una lista de fichas: no se veia ni un hueco, y soltar en
// otro dia se saltaba la regla de solapamiento.
//
// Con todo el equipo cada dia lleva una calle por persona, siempre en el mismo orden, para
// que la mirada aprenda donde esta cada una. Una persona que no trabaja ese dia deja su
// calle en gris: se ve quien falta sin leer nada.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { disenarColumna, type BloqueCita } from '@/lib/agenda/disenoColumna';
import { diaPlegado, type ContextoDia } from '@/lib/agenda/contextoDia';
import { escalaLineal, lineasDeEscala, pxDeMinuto } from '@/lib/agenda/escala';
import { COLUMNA_SIN_ASIGNAR, iniciales, nombreCorto } from '@/lib/agenda/columnas';
import { claveDia, horaDe, minutosDelDia, mismoDia, type RangoDia } from '@/lib/agenda/tiempo';
import { sinCarrilPropio } from '@/lib/constants';
import type { ModoForma } from '@/lib/agenda/formaCita';
import type { CfgLlegada } from '@/lib/agenda/llegada';
import type { Solapamiento } from '@/lib/agenda/ajustes';
import type { DecisionSuelta } from '@/lib/agenda/soltar';
import { Cadenas, Columna, DestinoArrastrado, gruposDeCadenas, LineaAhora, useAccionesRejilla, useAhoraMin, type RejillaProps } from './Rejilla.web';
import { useArrastreCita } from './useArrastreCita';

const NOMBRES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const SIN_ZONAS: never[] = [];
/** Por debajo de esto una calle no se puede pulsar con el dedo: la semana es un mapa. */
const CALLE_MIN_TOQUE_PX = 40;

export interface RejillaSemanaProps {
  dias: ContextoDia<any>[];
  carriles: any[];
  rango: RangoDia;
  /** Lo que pide la densidad. Si cabe mas, la semana llena la pantalla. */
  pxHoraMin: number;
  pasoMin: number;
  gutterPx: number;
  esMovil: boolean;
  solapamiento: Solapamiento;
  cfgLlegada: CfgLlegada;
  modoForma: ModoForma;
  noCoinciden: Set<string>;
  clienteMap: Map<string, any>;
  servicioMap: Map<string, any>;
  citasTodas: any[];
  seleccionadaId: string | null;
  propuestaPorCitaId: Map<string, any>;
  raizRef: React.RefObject<HTMLDivElement | null>;
  previsualizar: (cita: any, profId: string, inicioMs: number) => DecisionSuelta;
  soltar: (cita: any, profId: string, inicioMs: number) => void;
  previsualizarEstirado: (cita: any, finMs: number) => { tipo: string };
  estirar: (cita: any, finMs: number) => void;
  onAbrir: (cita: any) => void;
  onMenuCita: (cita: any, punto: { x: number; y: number }) => void;
  onHueco: RejillaProps['onHueco'];
  onPreguntaNoVino: (cita: any) => void;
  onSoltarEspera: RejillaProps['onSoltarEspera'];
  onElegirDia: (d: Date) => void;
  onFoco: (profId: string) => void;
}

export const RejillaSemana = memo(function RejillaSemana(p: RejillaSemanaProps) {
  const { dias, carriles, rango, pxHoraMin, pasoMin, gutterPx, esMovil, clienteMap, servicioMap, citasTodas, raizRef } = p;
  const lienzoRef = useRef<HTMLDivElement>(null);
  const cuerpoRef = useRef<HTMLDivElement>(null);
  const ahoraMs = useAhoraMin();
  const [medida, setMedida] = useState({ alto: 0, ancho: 0 });
  const [cadenaActiva, setCadenaActiva] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = lienzoRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const medir = () => setMedida({ alto: el.clientHeight, ancho: el.clientWidth });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plegados = useMemo(() => dias.map((d) => diaPlegado(d)), [dias]);
  const abiertos = plegados.filter((x) => !x).length;
  const anchoPlegado = esMovil ? 22 : 44;
  const anchoDia = abiertos > 0 ? (medida.ancho - gutterPx - (dias.length - abiertos) * anchoPlegado) / abiertos : 0;
  const anchoCalle = anchoDia / Math.max(1, carriles.length);
  // Con el dedo, una calle estrecha no se puede acertar: todo el equipo a la vez es un mapa
  // para ver huecos, y al pulsar se abre el dia. Para tocar citas, se elige a una persona.
  const esMapa = esMovil && anchoCalle < CALLE_MIN_TOQUE_PX && carriles.length > 1;
  const conIniciales = carriles.length > 1 && anchoCalle >= 15;

  const horas = (rango.finMin - rango.iniMin) / 60;
  const altoCabeza = esMovil ? 50 : 44;
  const altoIniciales = conIniciales ? 22 : 0;
  // Si la semana cabe entera en la pantalla, los huecos se ven sin hacer scroll.
  const pxHora = Math.max(pxHoraMin, Math.floor((medida.alto - altoCabeza - altoIniciales - 14) / Math.max(1, horas)));
  const escala = useMemo(() => escalaLineal(rango, pxHora), [pxHora, rango]);
  const lineas = useMemo(() => lineasDeEscala(escala), [escala]);

  const geo = useMemo(() => ({ escala, estrecha: anchoCalle < 90 }), [anchoCalle, escala]);
  const bloquesPorDia = useMemo(() => {
    const m = new Map<string, Map<string, BloqueCita<any>[]>>();
    for (const x of dias) {
      const porProf = new Map<string, any[]>();
      for (const c of x.citasDia) {
        const id = c.profesional_id ?? COLUMNA_SIN_ASIGNAR;
        const l = porProf.get(id) ?? [];
        l.push(c);
        porProf.set(id, l);
      }
      const hechos = new Map<string, BloqueCita<any>[]>();
      for (const prof of carriles) hechos.set(prof.id, disenarColumna(porProf.get(prof.id) ?? [], { ...geo, dia: x.dia }));
      m.set(claveDia(x.dia), hechos);
    }
    return m;
  }, [carriles, dias, geo]);

  // Las columnas en el orden del DOM: es lo que usa el arrastre para saber donde esta.
  const columnas = useMemo(() => {
    const lista: { id: string; dia: Date }[] = [];
    dias.forEach((x, i) => {
      if (!plegados[i]) for (const prof of carriles) lista.push({ id: prof.id, dia: x.dia });
    });
    return lista;
  }, [carriles, dias, plegados]);

  const citasDeDia = useCallback(
    (dia: Date) => dias.find((x) => mismoDia(x.dia, dia))?.citasDia ?? [],
    [dias],
  );
  const arrastre = useArrastreCita({
    lienzoRef,
    cuerpoRef,
    raizRef,
    columnas,
    escala,
    pasoMin,
    dia: dias[0].dia,
    citasDeDia,
    solapamiento: p.solapamiento,
    previsualizar: p.previsualizar,
    soltar: p.soltar,
  });

  const propsRef = useRef(p);
  propsRef.current = p;
  const acciones = useAccionesRejilla(arrastre, propsRef, lienzoRef, setCadenaActiva);
  const onHueco = useCallback<RejillaProps['onHueco']>((d) => propsRef.current.onHueco(d), []);
  const onSoltarEspera = useCallback<RejillaProps['onSoltarEspera']>((d, id, h, x) => propsRef.current.onSoltarEspera(d, id, h, x), []);
  const nombreProf = useCallback(
    (id: string) => {
      const prof = carriles.find((c) => c.id === id);
      return prof ? nombreCorto(prof, carriles) : 'otra persona';
    },
    [carriles],
  );

  // Si no cabe entera, la vista va a la hora actual, igual que el dia.
  const hoyEnSemana = dias.some((x) => mismoDia(x.dia, new Date()));
  useEffect(() => {
    const l = lienzoRef.current;
    if (!l || !hoyEnSemana) return;
    const m = minutosDelDia(new Date());
    if (m >= rango.iniMin && m < rango.finMin) l.scrollTop = Math.max(0, pxDeMinuto(escala, m) - l.clientHeight / 3);
    // Solo al llegar: despues manda quien hace scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoyEnSemana, rango.iniMin, rango.finMin]);

  const plantilla = plegados.map((x) => (x ? `${anchoPlegado}px` : 'minmax(0, 1fr)')).join(' ');
  const hoy = new Date(ahoraMs);
  const ahoraEnRango = minutosDelDia(hoy) >= rango.iniMin && minutosDelDia(hoy) < rango.finMin;

  return (
    <div className="ag-lienzo" ref={lienzoRef} data-vista="semana" data-estrecha={anchoCalle < 90 ? 'si' : 'no'}>
      <div className="ag-ancho" style={{ ['--ag-gutter' as any]: `${gutterPx}px`, ['--ag-plantilla' as any]: plantilla, ['--ag-cols' as any]: 1, ['--ag-col-min' as any]: '0px' }}>
        <div className="ag-cabeza ag-sem-rejilla">
          <div className="ag-esquina" />
          {dias.map((x, i) => {
            const vivas = x.citasDia.filter((c: any) => !sinCarrilPropio(c.estado)).length;
            return (
              <div key={claveDia(x.dia)} className="ag-sem-cabeza" data-hoy={mismoDia(x.dia, hoy) ? 'si' : 'no'} data-plegado={plegados[i] ? 'si' : 'no'}>
                <button type="button" className="ag-sem-dia-boton" style={{ height: altoCabeza }} title="Ver este día" onClick={() => p.onElegirDia(x.dia)}>
                  <span>{esMovil ? NOMBRES[x.dia.getDay()].charAt(0) : NOMBRES[x.dia.getDay()]}</span>
                  <strong>{x.dia.getDate()}</strong>
                  {!esMovil && !plegados[i] && vivas > 0 ? <small>{vivas}</small> : null}
                </button>
                {conIniciales && !plegados[i] ? (
                  <div className="ag-sem-iniciales" style={{ ['--ag-carriles' as any]: carriles.length }}>
                    {carriles.map((prof) => (
                      <button
                        key={prof.id}
                        type="button"
                        title={`Ver solo a ${prof.nombre}`}
                        disabled={prof.id === COLUMNA_SIN_ASIGNAR || esMovil}
                        onClick={() => p.onFoco(prof.id)}
                      >
                        {anchoCalle >= 24 ? iniciales(prof.nombre) : iniciales(prof.nombre).charAt(0)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="ag-cuerpo ag-sem-rejilla" ref={cuerpoRef} style={{ height: escala.alto }}>
          <div className="ag-lineas" aria-hidden>
            {lineas.map((l) => (
              <div key={l.min} className="ag-linea-h" data-hora={l.hora ? 'si' : 'no'} style={{ top: l.topPx }} />
            ))}
          </div>
          <div className="ag-horas" aria-hidden>
            {lineas.filter((l) => l.etiqueta).map((l) => (
              <span key={l.min} className="ag-hora" style={{ top: l.topPx }}>{esMovil ? String(Math.floor(l.min / 60)) : l.etiqueta}</span>
            ))}
            {hoyEnSemana && ahoraEnRango && !esMovil ? (
              <span className="ag-ahora-hora" style={{ top: pxDeMinuto(escala, minutosDelDia(hoy)) }}>{horaDe(ahoraMs)}</span>
            ) : null}
          </div>

          {dias.map((x, i) => {
            const clave = claveDia(x.dia);
            if (plegados[i]) {
              return (
                <button key={clave} type="button" className="ag-sem-plegado" title="Ver este día" onClick={() => p.onElegirDia(x.dia)}>
                  <span>{x.cierre?.motivo || 'Cerrado'}</span>
                </button>
              );
            }
            const hechos = bloquesPorDia.get(clave);
            const grupos = esMapa ? [] : gruposDeCadenas(carriles.map((prof) => hechos?.get(prof.id) ?? []), anchoCalle, citasTodas);
            return (
              <div
                key={clave}
                className="ag-sem-dia"
                data-mapa={esMapa ? 'si' : 'no'}
                style={{ ['--ag-carriles' as any]: carriles.length }}
                onClick={esMapa ? () => p.onElegirDia(x.dia) : undefined}
              >
                {carriles.map((prof) => (
                  <Columna
                    key={prof.id}
                    prof={prof}
                    bloques={hechos?.get(prof.id) ?? []}
                    franjas={x.franjasDe(prof.id)}
                    escala={escala}
                    dia={x.dia}
                    pasoMin={pasoMin}
                    ahoraMs={ahoraMs}
                    noCoinciden={p.noCoinciden}
                    seleccionadaId={p.seleccionadaId}
                    permiteReposo={p.solapamiento !== 'nunca'}
                    cfgLlegada={p.cfgLlegada}
                    modoForma={p.modoForma}
                    citasDia={x.citasDia}
                    citasTodas={citasTodas}
                    clienteMap={clienteMap}
                    servicioMap={servicioMap}
                    nombreProf={nombreProf}
                    nombrePila={anchoCalle < 130}
                    propuestaPorCitaId={p.propuestaPorCitaId}
                    zonas={SIN_ZONAS}
                    acciones={acciones}
                    onHueco={onHueco}
                    onSoltarEspera={onSoltarEspera}
                  />
                ))}
                {grupos.length > 0 ? <div className="ag-capa-cadenas" style={{ left: 0 }}><Cadenas grupos={grupos} activa={cadenaActiva} /></div> : null}
                <LineaAhora dia={x.dia} escala={escala} ahoraMs={ahoraMs} />
              </div>
            );
          })}

          <DestinoArrastrado destino={arrastre.destino} />
        </div>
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
  );
});

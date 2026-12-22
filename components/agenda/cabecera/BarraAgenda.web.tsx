// La cabecera de la agenda: una sola fila debajo de la barra global.
//
// Antes eran dos filas con una docena de botones. Ahora a la vista queda lo que se usa
// cien veces al dia; lo demas esta a un gesto: el calendario y las cifras al pulsar la
// fecha, los filtros en su boton, y densidad, cerrar el salon y el manual en los tres
// puntos. Crear un grupo o un bloqueo cuelga de Nueva cita, que es donde se busca.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Flotante } from '../ui/Flotante.web';
import { Trazo } from '../ui/Trazo.web';
import { AvatarProfesional } from '../ui/AvatarProfesional.web';
import { celdasDeMes, claveDia, diasDeSemana, letrasDeSemana, mismoDia } from '@/lib/agenda/tiempo';
import { ESTADOS_FILTRO, hayFiltros, type FiltrosAgenda } from '@/lib/agenda/filtros';
import { textoAusentes, type ResumenOrganizar } from '@/lib/agenda/resumen';
import type { PrimerDia } from '@/lib/agenda/ajustes';
import { voz } from '@/lib/negocio/voz';
import { Leyenda } from './Leyenda.web';
import type { CuentaFormas, OpcionesLeyenda } from '@/lib/agenda/leyenda';
import { COLORES_AGENDA, type ColorAgenda, type TonoCita } from '@/lib/agenda/colorCita';
import { local } from '@/lib/negocio/local';

export type DensidadAgenda = 'compacta' | 'normal' | 'amplia';
type Vista = 'day' | 'week' | 'month';

const VISTAS: { id: Vista; texto: string }[] = [
  { id: 'day', texto: 'Día' },
  { id: 'week', texto: 'Semana' },
  { id: 'month', texto: 'Mes' },
];

function Calendario({ fecha, primerDia, diasConCitas, onElegir }: { fecha: Date; primerDia: PrimerDia; diasConCitas: Set<string>; onElegir: (d: Date) => void }) {
  const [mes, setMes] = useState(() => new Date(fecha.getFullYear(), fecha.getMonth(), 1));
  const hoy = new Date();
  const celdas = celdasDeMes(mes.getFullYear(), mes.getMonth(), primerDia);
  return (
    <div className="ag-mes">
      <div className="ag-mes-cabeza">
        <span>{mes.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}</span>
        <span style={{ display: 'flex' }}>
          <button type="button" className="ag-boton ag-boton-icono" aria-label="Mes anterior" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}><Trazo nombre="izquierda" /></button>
          <button type="button" className="ag-boton ag-boton-icono" aria-label="Mes siguiente" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}><Trazo nombre="derecha" /></button>
        </span>
      </div>
      <div className="ag-mes-rejilla">
        {letrasDeSemana(primerDia).map((l) => <span key={l} className="ag-mes-sem">{l}</span>)}
        {celdas.map((d, i) => {
          if (!d) return <span key={i} />;
          const dia = new Date(mes.getFullYear(), mes.getMonth(), d);
          return (
            <button
              key={i}
              type="button"
              className="ag-mes-dia"
              data-hoy={mismoDia(dia, hoy) ? 'si' : 'no'}
              data-seleccionado={mismoDia(dia, fecha) ? 'si' : 'no'}
              {...(diasConCitas.has(claveDia(dia)) ? { 'data-carga': '' } : {})}
              onClick={() => onElegir(dia)}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface FilaResumen {
  id: string;
  texto: string;
  valor: string;
  onPulsar?: () => void;
}

export interface BarraAgendaProps {
  esMovil: boolean;
  compacta: boolean;
  fecha: Date;
  vista: Vista;
  primerDia: PrimerDia;
  diasConCitas: Set<string>;
  resumen: FilaResumen[];
  focoNombre: string | null;
  focoFoto?: string | null;
  filtros: FiltrosAgenda;
  servicios: any[];
  profesionales: any[];
  foco: string;
  busqueda: string;
  resultados: any[];
  clienteMap: Map<string, any>;
  verCanceladas: boolean;
  densidad: DensidadAgenda;
  colorear: ColorAgenda;
  /** Que color es cada cosa hoy, para la leyenda. */
  colores: TonoCita[];
  listaDia: boolean;
  colaCuenta: number;
  colaAbierta: boolean;
  problemas: ResumenOrganizar;
  ensenando: boolean;
  /** Que formas explica la leyenda en este negocio, y cuantas citas hay de cada una (null fuera del dia). */
  leyenda: OpcionesLeyenda;
  cuentaFormas: CuentaFormas | null;
  /** Quien falta hoy: sus columnas no estan, y es lo primero que se pregunta al telefono. */
  ausentes: string[];
  onboarding: ReactNode;
  onFecha: (d: Date) => void;
  onMover: (dir: -1 | 1) => void;
  onHoy: () => void;
  onVista: (v: Vista) => void;
  onLista: () => void;
  onQuitarFoco: () => void;
  onFoco: (id: string) => void;
  onFiltros: (f: FiltrosAgenda) => void;
  onBusqueda: (q: string) => void;
  onResultado: (cita: any) => void;
  onVerCanceladas: (v: boolean) => void;
  onDensidad: (d: DensidadAgenda) => void;
  onColorear: (c: ColorAgenda) => void;
  onListaDia: (v: boolean) => void;
  onCola: () => void;
  onOrganizar: () => void;
  onEnsenar: () => void;
  onNuevaCita: () => void;
  onGrupo: () => void;
  onBloquear: () => void;
  onCerrarSalon: () => void;
  onManual: () => void;
}

function tituloFecha(fecha: Date, vista: Vista, primerDia: PrimerDia, esMovil: boolean, corto: boolean): ReactNode {
  if (vista === 'month') {
    const mes = fecha.toLocaleDateString('es-ES', { month: esMovil ? 'short' : 'long' }).replace('.', '');
    return <>{mes.charAt(0).toUpperCase() + mes.slice(1)} <small>{fecha.getFullYear()}</small></>;
  }
  if (vista === 'week') {
    const dias = diasDeSemana(fecha, primerDia);
    const a = dias[0];
    const b = dias[6];
    const mes = b.toLocaleDateString('es-ES', { month: esMovil ? 'short' : 'long' });
    return <>{a.getDate()} – {b.getDate()} <small>{mes}</small></>;
  }
  const dia = fecha.toLocaleDateString('es-ES', { weekday: esMovil ? 'short' : 'long' }).replace('.', '');
  const titulo = dia.charAt(0).toUpperCase() + dia.slice(1);
  // En una tableta la fila entera no cabe por poco: el boton de crear se salia de la pantalla.
  const mes = fecha.toLocaleDateString('es-ES', { month: corto || esMovil ? 'short' : 'long' }).replace('.', '');
  return <>{titulo} {fecha.getDate()} <small>{mes}</small></>;
}

// En el movil, a la vista y no dentro de un menu: era la pregunta de siempre, como se ve la semana.
function VistasMovil({ vista, onVista }: { vista: Vista; onVista: (v: Vista) => void }) {
  return (
    <div className="ag-vistas ag-vistas-movil" role="group" aria-label="Vista">
      {VISTAS.map((v) => (
        <button key={v.id} type="button" aria-pressed={vista === v.id} onClick={() => onVista(v.id)}>{v.texto}</button>
      ))}
    </div>
  );
}

export function BarraAgenda(p: BarraAgendaProps) {
  const [menu, setMenu] = useState<null | 'fecha' | 'filtros' | 'mas' | 'crear' | 'leyenda'>(null);
  const botonFecha = useRef<HTMLButtonElement>(null);
  const botonFiltros = useRef<HTMLButtonElement>(null);
  const botonMas = useRef<HTMLButtonElement>(null);
  const botonCrear = useRef<HTMLButtonElement>(null);
  const cerrar = () => setMenu(null);
  const alternar = (m: NonNullable<typeof menu>) => setMenu((v) => (v === m ? null : m));

  const nFiltros =
    (p.filtros.servicio !== 'todos' ? 1 : 0) + (p.filtros.estado !== 'todos' ? 1 : 0) + (p.verCanceladas ? 1 : 0);
  const esHoy = useMemo(() => mismoDia(p.fecha, new Date()), [p.fecha]);

  // La hora siempre a la vista: la linea de ahora desaparece si el salon ya ha cerrado.
  const [reloj, setReloj] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setReloj(new Date()), 20_000);
    return () => clearInterval(id);
  }, []);

  const contenidoFiltros = (
    <div style={{ padding: 4 }}>
      <input
        className="ag-campo"
        placeholder="Buscar cita por nombre o teléfono"
        aria-label="Buscar cita"
        value={p.busqueda}
        onChange={(e) => p.onBusqueda(e.target.value)}
      />
      {p.resultados.length > 0 ? (
        <div style={{ marginTop: 4 }}>
          {p.resultados.map((c) => {
            const d = new Date(c.inicio);
            return (
              <button
                key={c.id}
                type="button"
                className="ag-opcion"
                onClick={() => {
                  p.onResultado(c);
                  cerrar();
                }}
              >
                {p.clienteMap.get(c.cliente_id)?.nombre ?? voz('Clienta', 'Cliente')}
                <small>{d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</small>
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="ag-seccion ag-seccion-con-enlace">
        Estado
        <button type="button" onClick={() => setMenu('leyenda')}>Qué significa cada forma</button>
      </div>
      <div className="ag-etiquetas">
        {ESTADOS_FILTRO.map((e) => (
          <button key={e.valor} type="button" aria-pressed={p.filtros.estado === e.valor} onClick={() => p.onFiltros({ ...p.filtros, estado: e.valor })}>
            {e.etiqueta}
          </button>
        ))}
      </div>
      <div className="ag-seccion">Servicio</div>
      <div style={{ padding: '2px 6px 6px' }}>
        <select className="ag-campo" aria-label="Servicio" value={p.filtros.servicio} onChange={(e) => p.onFiltros({ ...p.filtros, servicio: e.target.value })}>
          <option value="todos">Todos los servicios</option>
          {p.servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
        </select>
      </div>
      {p.profesionales.length > 1 ? (
        <>
          <div className="ag-seccion">Quién</div>
          <div className="ag-etiquetas">
            <button type="button" aria-pressed={p.foco === 'todos'} onClick={() => p.onFoco('todos')}>Todo el equipo</button>
            {p.profesionales.map((x) => (
              <button key={x.id} type="button" aria-pressed={p.foco === x.id} onClick={() => p.onFoco(x.id)}>{x.nombre.split(' ')[0]}</button>
            ))}
          </div>
        </>
      ) : null}
      <div className="ag-separador" />
      <div className="ag-fila-menu">
        <span>Ver canceladas</span>
        <button type="button" className="ag-interruptor" role="switch" aria-checked={p.verCanceladas} aria-label="Ver canceladas" onClick={() => p.onVerCanceladas(!p.verCanceladas)} />
      </div>
      {nFiltros > 0 ? (
        <button
          type="button"
          className="ag-opcion"
          onClick={() => {
            p.onFiltros({ servicio: 'todos', estado: 'todos' });
            p.onVerCanceladas(false);
          }}
        >
          Quitar filtros
        </button>
      ) : null}
    </div>
  );

  const densidades: { id: DensidadAgenda; texto: string }[] = [
    { id: 'compacta', texto: 'Compacta' },
    { id: 'normal', texto: 'Normal' },
    { id: 'amplia', texto: 'Amplia' },
  ];

  const contenidoMas = (
    <div>
      {p.esMovil || p.compacta ? (
        <>
          {p.esMovil && p.vista === 'day' ? (
            <div className="ag-fila-menu">
              <span>Día en lista</span>
              <button type="button" className="ag-interruptor" role="switch" aria-checked={p.listaDia} aria-label="Día en lista" onClick={() => p.onListaDia(!p.listaDia)} />
            </div>
          ) : null}
          {p.esMovil ? <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onLista(); }}>Todas las citas</button> : null}
          <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onCola(); }}>Pendiente<small>{p.colaCuenta || ''}</small></button>
          <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onOrganizar(); }}>Organizar<small>{p.problemas.corto}</small></button>
          {p.esMovil ? (
            <>
              <button type="button" className="ag-opcion" onClick={() => setMenu('filtros')}>Filtros<small>{nFiltros || ''}</small></button>
              <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onGrupo(); }}>Reserva de grupo o boda</button>
              <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onBloquear(); }}>Bloquear un hueco</button>
            </>
          ) : null}
          <div className="ag-separador" />
        </>
      ) : null}
      <div className="ag-fila-menu">
        <span>Densidad</span>
        <div className="ag-densidad">
          {densidades.map((d) => (
            <button key={d.id} type="button" aria-pressed={p.densidad === d.id} onClick={() => p.onDensidad(d.id)}>{d.texto}</button>
          ))}
        </div>
      </div>
      <div className="ag-fila-menu">
        <span>Color por</span>
        <div className="ag-densidad">
          {COLORES_AGENDA.map((c) => (
            <button key={c.id} type="button" aria-pressed={p.colorear === c.id} onClick={() => p.onColorear(c.id)}>{c.texto}</button>
          ))}
        </div>
      </div>
      <div className="ag-separador" />
      <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onEnsenar(); }}>
        {p.ensenando ? 'Dejar de resaltar problemas' : 'Enseñarme los problemas'}
      </button>
      <button type="button" className="ag-opcion" onClick={() => setMenu('leyenda')}>Qué significa cada cosa</button>
      <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onManual(); }}>Cómo funciona la agenda</button>
      <button type="button" className="ag-opcion" data-peligro="si" onClick={() => { cerrar(); p.onCerrarSalon(); }}>{local('Cerrar el salón hoy')}</button>
      {!p.esMovil ? (
        <>
          <div className="ag-separador" />
          <div className="ag-vacio" style={{ padding: '6px 10px' }}>N nueva cita · T hoy · ← → días · D S M vista · Ctrl Z deshacer</div>
        </>
      ) : null}
    </div>
  );

  const contenidoFecha = (
    <div>
      <Calendario
        fecha={p.fecha}
        primerDia={p.primerDia}
        diasConCitas={p.diasConCitas}
        onElegir={(d) => {
          p.onFecha(d);
          cerrar();
        }}
      />
      {p.resumen.length > 0 ? <div className="ag-separador" /> : null}
      {p.resumen.map((r) => (
        <button
          key={r.id}
          type="button"
          className="ag-opcion"
          disabled={!r.onPulsar}
          onClick={() => {
            r.onPulsar?.();
            cerrar();
          }}
        >
          {r.texto}
          <small>{r.valor}</small>
        </button>
      ))}
    </div>
  );

  return (
    <>
      <div className="ag-barra">
        {!p.esMovil ? (
          <button type="button" className="ag-boton ag-boton-icono" aria-label="Anterior" title="Anterior (←)" onClick={() => p.onMover(-1)}>
            <Trazo nombre="izquierda" />
          </button>
        ) : null}
        <button
          ref={botonFecha}
          type="button"
          className="ag-fecha"
          aria-expanded={menu === 'fecha'}
          title="Ir a una fecha y ver el resumen"
          onClick={() => alternar('fecha')}
        >
          {tituloFecha(p.fecha, p.vista, p.primerDia, p.esMovil, p.compacta && !p.esMovil)}
        </button>
        {!p.esMovil ? (
          <button type="button" className="ag-boton ag-boton-icono" aria-label="Siguiente" title="Siguiente (→)" onClick={() => p.onMover(1)}>
            <Trazo nombre="derecha" />
          </button>
        ) : null}
        {!p.esMovil ? (
          <span className="ag-ahora-barra" title="Hora actual">
            {reloj.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
          </span>
        ) : null}
        {p.esMovil ? <VistasMovil vista={p.vista} onVista={p.onVista} /> : null}
        {p.esMovil ? <div className="ag-barra-hueco" /> : null}
        <button type="button" className="ag-boton" onClick={p.onHoy} disabled={esHoy && p.vista === 'day'} title="Ir a hoy (T)">Hoy</button>

        {!p.esMovil ? (
          <div className="ag-vistas" role="group" aria-label="Vista">
            {VISTAS.map((v) => (
              <button key={v.id} type="button" aria-pressed={p.vista === v.id} onClick={() => p.onVista(v.id)}>{v.texto}</button>
            ))}
            <button type="button" aria-pressed={false} onClick={p.onLista}>Lista</button>
          </div>
        ) : null}

        {p.focoNombre && !p.esMovil ? (
          <button type="button" className="ag-foco" onClick={p.onQuitarFoco} title="Ver a todo el equipo">
            <AvatarProfesional nombre={p.focoNombre} foto={p.focoFoto} size={22} />
            {p.focoNombre.split(' ')[0]}
            <Trazo nombre="cerrar" size={14} />
          </button>
        ) : null}

        {!p.esMovil && !p.compacta && p.ausentes.length > 0 ? (
          <span className="ag-ausentes" title={p.ausentes.join(', ')}>{textoAusentes(p.ausentes)}</span>
        ) : null}

        {!p.esMovil ? <div className="ag-barra-hueco" /> : null}

        {!p.esMovil ? p.onboarding : null}

        {!p.esMovil && !p.compacta ? (
          <>
            <button type="button" className="ag-boton" aria-expanded={p.colaAbierta} data-aviso={p.colaCuenta > 0 ? 'si' : 'no'} onClick={p.onCola} title={voz('Reservas por confirmar, clientas sin llegar, turnos y lista de espera', 'Reservas por confirmar, clientes sin llegar, turnos y lista de espera')}>
              Pendiente {p.colaCuenta > 0 ? <small>{p.colaCuenta}</small> : null}
            </button>
            <button type="button" className="ag-boton" data-aviso={p.problemas.urgente ? 'si' : 'no'} onClick={p.onOrganizar} title={p.problemas.largo || 'Revisar el día y arreglar lo que no encaja'}>
              Organizar {p.problemas.corto ? <small>{p.problemas.corto}</small> : null}
            </button>
          </>
        ) : null}
        {!p.esMovil ? (
          <button ref={botonFiltros} type="button" className="ag-boton" aria-expanded={menu === 'filtros'} data-aviso={nFiltros > 0 || hayFiltros(p.filtros) ? 'si' : 'no'} onClick={() => alternar('filtros')}>
            Filtros {nFiltros > 0 ? <small>{nFiltros}</small> : null}
          </button>
        ) : null}
        <button ref={botonMas} type="button" className="ag-boton ag-boton-icono" aria-label="Más" aria-expanded={menu === 'mas'} onClick={() => alternar('mas')}>
          <Trazo nombre="puntos" />
        </button>
        {!p.esMovil ? (
          <div className="ag-primario">
            <button type="button" className="ag-primario-accion" onClick={p.onNuevaCita} title="Nueva cita (N)">Nueva cita</button>
            <button ref={botonCrear} type="button" className="ag-primario-mas" aria-label="Otras formas de crear" aria-expanded={menu === 'crear'} onClick={() => alternar('crear')}>
              <Trazo nombre="abajo" size={16} />
            </button>
          </div>
        ) : null}
      </div>

      <Flotante abierto={menu === 'fecha'} ancla={botonFecha.current} onCerrar={cerrar} etiqueta="Ir a una fecha">{contenidoFecha}</Flotante>
      <Flotante abierto={menu === 'filtros'} ancla={botonFiltros.current ?? botonMas.current} alinear="derecha" ancho={320} onCerrar={cerrar} etiqueta="Filtros">{contenidoFiltros}</Flotante>
      <Flotante abierto={menu === 'mas'} ancla={botonMas.current} alinear="derecha" ancho={300} onCerrar={cerrar} etiqueta="Más">{contenidoMas}</Flotante>
      <Flotante abierto={menu === 'leyenda'} ancla={botonMas.current} alinear="derecha" ancho={380} onCerrar={cerrar} etiqueta="Qué significa cada cosa">
        <Leyenda opciones={p.leyenda} cuenta={p.cuentaFormas} colores={p.colores} />
      </Flotante>
      <Flotante abierto={menu === 'crear'} ancla={botonCrear.current} alinear="derecha" ancho={240} onCerrar={cerrar} etiqueta="Crear">
        <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onGrupo(); }}>Reserva de grupo o boda</button>
        <button type="button" className="ag-opcion" onClick={() => { cerrar(); p.onBloquear(); }}>Bloquear un hueco</button>
      </Flotante>
    </>
  );
}

export function TiraSemana({ fecha, primerDia, onElegir }: { fecha: Date; primerDia: PrimerDia; onElegir: (d: Date) => void }) {
  const dias = diasDeSemana(fecha, primerDia);
  const letras = letrasDeSemana(primerDia);
  const hoy = new Date();
  const inicio = useRef<number | null>(null);
  return (
    <div
      className="ag-tira"
      onTouchStart={(e) => {
        inicio.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const x = e.changedTouches[0]?.clientX;
        if (inicio.current == null || x == null) return;
        const d = x - inicio.current;
        inicio.current = null;
        if (Math.abs(d) < 48) return;
        const destino = new Date(fecha);
        destino.setDate(destino.getDate() + (d < 0 ? 7 : -7));
        onElegir(destino);
      }}
    >
      {dias.map((d, i) => (
        <button key={i} type="button" aria-pressed={mismoDia(d, fecha)} data-hoy={mismoDia(d, hoy) ? 'si' : 'no'} onClick={() => onElegir(d)}>
          <span>{letras[i]}</span>
          <b>{d.getDate()}</b>
        </button>
      ))}
    </div>
  );
}

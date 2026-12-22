// La lista. Una fila, un nombre y lo que hace falta para decidir si abrirla.
//
// Va virtualizada: un salon que viene de Booksy tiene miles de fichas y la lista se filtra a cada
// tecla. Solo existen en el DOM las filas que se ven.
import { useEffect, useMemo, useRef, useState } from 'react';
import { buscar, prepararConsulta } from '@/lib/clientes/busqueda';
import { FILTROS, haceTexto, ORDENES, ordenar, pasaFiltro, type ClienteCartera, type FiltroId, type Orden } from '@/lib/clientes/cartera';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { Avatar, Boton, Icono, Menu, Pista } from './kit.web';
import { voz } from '@/lib/negocio/voz';

const ALTO_FILA = 60;
const ALTO_LETRA = 28;
const COLCHON = 8;

type Item = { tipo: 'letra'; letra: string; y: number } | { tipo: 'clienta'; c: ClienteCartera; y: number };

function colocar(lista: ClienteCartera[], conLetras: boolean): { items: Item[]; alto: number } {
  const items: Item[] = [];
  let y = 0;
  let letra = '';
  for (const c of lista) {
    if (conLetras) {
      const l = (c.indice.nombre[0] ?? '#').toUpperCase();
      if (l !== letra) { letra = l; items.push({ tipo: 'letra', letra: l, y }); y += ALTO_LETRA; }
    }
    items.push({ tipo: 'clienta', c, y });
    y += ALTO_FILA;
  }
  return { items, alto: y };
}

function lado(c: ClienteCartera): string {
  if (c.proxima_inicio) return new Date(c.proxima_inicio).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  if (c.momento === 'le_toca') return 'Le toca';
  if (c.momento === 'se_va') return 'Se va';
  return '';
}

export function ListaClientes({ clientes, conteos, servicio, seleccionada, filtro, onFiltro, onElegir, q, onBuscar, cargando, error, cabeza, onCrear, onTraer }: {
  clientes: ClienteCartera[];
  conteos: Record<FiltroId, number>;
  servicio: (id: string | null) => string | null;
  seleccionada: string | null;
  filtro: FiltroId;
  onFiltro: (f: FiltroId) => void;
  onElegir: (id: string) => void;
  q: string;
  onBuscar: (q: string) => void;
  cargando: boolean;
  error: string | null;
  cabeza?: React.ReactNode;
  /** Crear a alguien; con lo que habia escrito en el buscador, si lo habia. */
  onCrear: (texto: string) => void;
  onTraer: () => void;
}) {
  const [orden, setOrden] = useState<Orden>('nombre');
  const caja = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [scroll, setScroll] = useState(0);
  const [altoCaja, setAltoCaja] = useState(800);

  const consulta = prepararConsulta(q);
  const visibles = useMemo(() => {
    const filtradas = filtro === 'todas' ? clientes : clientes.filter((c) => pasaFiltro(c, filtro));
    return buscar(ordenar(filtradas, orden), q, (c) => c.indice);
  }, [clientes, filtro, orden, q]);

  const { items, alto } = useMemo(() => colocar(visibles, orden === 'nombre' && !consulta.texto), [visibles, orden, consulta.texto]);

  useEffect(() => {
    const el = caja.current;
    if (!el) return undefined;
    const medir = () => setAltoCaja(el.clientHeight);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => { caja.current?.scrollTo({ top: 0 }); setScroll(0); }, [filtro, orden, q]);

  // Teclado: / busca, flechas recorren la lista, Intro abre.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const escribiendo = /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable;
      if (e.key === '/' && !escribiendo) { e.preventDefault(); entrada.current?.focus(); return; }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (!escribiendo || t === entrada.current)) {
        if (visibles.length === 0) return;
        e.preventDefault();
        const i = visibles.findIndex((c) => c.id === seleccionada);
        const j = Math.max(0, Math.min(visibles.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
        onElegir(visibles[j].id);
        const it = items.find((x) => x.tipo === 'clienta' && x.c.id === visibles[j].id);
        const el = caja.current;
        if (it && el) {
          if (it.y < el.scrollTop) el.scrollTop = it.y;
          else if (it.y + ALTO_FILA > el.scrollTop + el.clientHeight) el.scrollTop = it.y + ALTO_FILA - el.clientHeight;
        }
      }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [visibles, items, seleccionada, onElegir]);

  const desde = scroll - COLCHON * ALTO_FILA;
  const hasta = scroll + altoCaja + COLCHON * ALTO_FILA;
  const enVentana = items.filter((it) => it.y + ALTO_FILA >= desde && it.y <= hasta);

  const masFiltros = FILTROS.filter((f) => !f.aLaVista);
  const filtroEscondido = masFiltros.find((f) => f.id === filtro);

  return (
    <>
      <label className="mc-busca">
        <Icono nombre="buscar" tam={16} />
        <input ref={entrada} value={q} onChange={(e) => onBuscar(e.target.value)} placeholder="Nombre, teléfono o correo" aria-label={voz('Buscar clientas', 'Buscar clientes')} autoComplete="off" />
        {q ? <button type="button" aria-label="Borrar búsqueda" onClick={() => onBuscar('')}><Icono nombre="cerrar" tam={14} /></button> : null}
      </label>

      <div className="mc-filtros" role="group" aria-label={voz('Filtrar clientas', 'Filtrar clientes')}>
        {FILTROS.filter((f) => f.aLaVista).map((f) => (
          <button key={f.id} type="button" className="mc-filtro" aria-pressed={filtro === f.id} onClick={() => onFiltro(f.id)}>{f.etiqueta} <span>{conteos[f.id]}</span></button>
        ))}
        {filtroEscondido ? <button type="button" className="mc-filtro" aria-pressed onClick={() => onFiltro('todas')}>{filtroEscondido.etiqueta} <span>{conteos[filtroEscondido.id]}</span></button> : null}
        <Menu etiqueta="Más filtros y orden" disparador="Más">
          {(cerrar) => (
            <>
              {masFiltros.map((f) => <button key={f.id} type="button" role="menuitem" onClick={() => { cerrar(); onFiltro(f.id); }}>{f.etiqueta} <span className="mc-segundo">{conteos[f.id]}</span></button>)}
              <hr />
              {ORDENES.map((o) => <button key={o.id} type="button" role="menuitem" onClick={() => { cerrar(); setOrden(o.id); }} style={orden === o.id ? { color: 'var(--m-acento)' } : undefined}>{o.etiqueta}</button>)}
            </>
          )}
        </Menu>
      </div>

      {cabeza}

      <div className="mc-lista" ref={caja} onScroll={(e) => setScroll((e.target as HTMLElement).scrollTop)}>
        {cargando ? Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="mc-esqueleto"><i style={{ width: 36, height: 36, borderRadius: '50%' }} /><i style={{ width: `${40 + (i % 4) * 10}%`, height: 12 }} /></div>
        )) : null}
        {error ? <Pista>{error}</Pista> : null}
        {!cargando && !error && visibles.length === 0 ? (
          <>
            <Pista>{clientes.length === 0 ? voz('Aún no tienes clientas. Trae tu lista de otro programa o de un Excel.', 'Aún no tienes clientes. Trae tu lista de otro programa o de un Excel.') : q ? `Nadie coincide con «${q}».` : 'Nadie en este filtro.'}</Pista>
            {clientes.length === 0 ? (
              <div className="mc-pista-accion">
                <Boton tipo="primario" onClick={onTraer}>{voz('Traer clientas', 'Traer clientes')}</Boton>
                <Boton onClick={() => onCrear(q)}>{voz('Crear una', 'Crear uno')}</Boton>
              </div>
            ) : q.trim() ? (
              <div className="mc-pista-accion"><Boton onClick={() => onCrear(q)}>{voz('Crear clienta', 'Crear cliente')}</Boton></div>
            ) : null}
          </>
        ) : null}
        {!cargando && visibles.length > 0 ? (
          <div style={{ position: 'relative', height: alto }}>
            {enVentana.map((it) => {
              if (it.tipo === 'letra') return <div key={`l-${it.letra}`} className="mc-letra" style={{ top: it.y }}>{it.letra}</div>;
              const c = it.c;
              const sub = consulta.telefono !== null
                ? telefonoLegible(c.telefono)
                : [c.ultima_visita ? haceTexto(c.dias) : 'Sin visitas', servicio(c.ultimo_servicio_id)].filter(Boolean).join(' · ');
              return (
                <button key={c.id} type="button" className="mc-clienta" style={{ top: it.y }} aria-current={c.id === seleccionada ? 'true' : undefined} onClick={() => onElegir(c.id)}>
                  <Avatar nombre={c.nombre} />
                  <span className="mc-clienta-texto">
                    <span className="mc-clienta-nombre" style={{ display: 'block' }}>{c.nombre}</span>
                    <span className="mc-clienta-sub" style={{ display: 'block' }}>{c.alergias?.trim() ? <><b>Alergia</b> · </> : null}{sub}</span>
                  </span>
                  <span className="mc-clienta-lado" data-momento={c.proxima_inicio ? undefined : c.momento}>{lado(c)}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatEUR } from '@/lib/dinero';
import { Entrada, Hoja, Segmento, Selector, Vacio } from '@/components/numeros/kit.web';

// Selector unico del catalogo para cobrar (peticiones 3, 5, 10 y 11 de Jose).
//
// Antes cada linea del ticket salia de un desplegable que solo cargaba
// `productos`, asi que cobrar un servicio suelto obligaba a escribirlo a mano
// (nombre y precio) y la linea quedaba sin `ref_id`: invisible para el desglose
// de ingresos por servicio de Informes.
//
// Y el desplegable era una lista dentro de un modal de 420 px con `maxHeight:
// 200`. Con los 178 servicios del salon de Jose eso es un scroll dentro de otro
// scroll. Subir el `maxHeight` no lo arregla -- vuelve en cuanto el catalogo
// crece --, asi que aqui la lista va VIRTUALIZADA: se pintan solo las filas
// visibles, valga el catalogo 20 o 2.000.

export type TipoCatalogo = 'servicio' | 'producto' | 'suplemento';

export interface ItemCatalogo {
  id: string;
  tipo: TipoCatalogo;
  nombre: string;
  // Categoria del catalogo; 'general' cuando el registro no trae ninguna.
  categoria: string;
  precioCents: number;
  // Solo servicios: minutos de trabajo activo. Informativo, no se cobra por el.
  duracionMin?: number;
}

interface SelectorCatalogoProps {
  items: ItemCatalogo[];
  cargando?: boolean;
  onElegir: (item: ItemCatalogo) => void;
  onCerrar: () => void;
}

// 'suplemento' es como se llama un add-on en cobro_lineas (cobro_lineas_tipo_check), pero al usuario
// se le dice "Extra", que es la palabra que usa Jose y la que aparece en la ficha de la cita.
const META_TIPO: Record<TipoCatalogo, { etiqueta: string; plural: string }> = {
  servicio: { etiqueta: 'Servicio', plural: 'Servicios' },
  producto: { etiqueta: 'Producto', plural: 'Productos' },
  suplemento: { etiqueta: 'Extra', plural: 'Extras' },
};

const ORDEN_TIPOS: TipoCatalogo[] = ['servicio', 'producto', 'suplemento'];

const ALTO_FILA = 56;
// Colchon de filas fuera de pantalla: sin el, un scroll rapido deja huecos.
const COLCHON = 5;

// Busqueda tolerante a tildes: "matiz" tiene que encontrar "Matiz" y
// "coloracion" tiene que encontrar "Coloración".
const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function SelectorCatalogo({ items, cargando, onElegir, onCerrar }: SelectorCatalogoProps) {
  const [busqueda, setBusqueda] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState<TipoCatalogo | 'todos'>('todos');
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas');
  const [resaltada, setResaltada] = useState(0);

  const listaRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  // Alto util de la lista: se calcula del alto de la ventana para que en un
  // portatil bajo o en una tablet el modal no se salga de la pantalla.
  const [altoLista, setAltoLista] = useState(400);

  useEffect(() => {
    const recalcular = () => {
      const alto = typeof window === 'undefined' ? 800 : window.innerHeight;
      setAltoLista(Math.max(200, alto - 260));
    };
    recalcular();
    if (typeof window === 'undefined') return;
    window.addEventListener('resize', recalcular);
    return () => window.removeEventListener('resize', recalcular);
  }, []);

  // Cuantos hay de cada tipo: la pildora lo dice, para no entrar a un filtro vacio.
  const porTipo = useMemo(() => {
    const cuenta: Record<TipoCatalogo, number> = { servicio: 0, producto: 0, suplemento: 0 };
    for (const it of items) cuenta[it.tipo] += 1;
    return cuenta;
  }, [items]);

  // Las categorias se sacan del tipo elegido: mezclar las de productos con las
  // de servicios daba una fila de pildoras que no cabia y no significaba nada.
  const categorias = useMemo(() => {
    const vistas = new Set<string>();
    for (const it of items) {
      if (tipoFiltro !== 'todos' && it.tipo !== tipoFiltro) continue;
      vistas.add(it.categoria);
    }
    return Array.from(vistas).sort((a, b) => a.localeCompare(b, 'es'));
  }, [items, tipoFiltro]);

  const filtrados = useMemo(() => {
    const q = normalizar(busqueda);
    return items.filter(
      (it) =>
        (tipoFiltro === 'todos' || it.tipo === tipoFiltro) &&
        (categoriaFiltro === 'todas' || it.categoria === categoriaFiltro) &&
        (!q || normalizar(it.nombre).includes(q)),
    );
  }, [items, busqueda, tipoFiltro, categoriaFiltro]);

  // Cambiar de filtro con el scroll a mitad dejaba la lista en blanco: la
  // ventana virtual apuntaba a filas que ya no existen.
  useEffect(() => {
    setScrollTop(0);
    setResaltada(0);
    if (listaRef.current) listaRef.current.scrollTop = 0;
  }, [busqueda, tipoFiltro, categoriaFiltro]);

  // Si el tipo elegido no tiene la categoria activa, se vuelve a "todas".
  useEffect(() => {
    if (categoriaFiltro !== 'todas' && !categorias.includes(categoriaFiltro)) {
      setCategoriaFiltro('todas');
    }
  }, [categorias, categoriaFiltro]);

  const desde = Math.max(0, Math.floor(scrollTop / ALTO_FILA) - COLCHON);
  const hasta = Math.min(filtrados.length, Math.ceil((scrollTop + altoLista) / ALTO_FILA) + COLCHON);
  const visibles = filtrados.slice(desde, hasta);

  const irA = (indice: number) => {
    const destino = Math.max(0, Math.min(filtrados.length - 1, indice));
    setResaltada(destino);
    const nodo = listaRef.current;
    if (!nodo) return;
    const arriba = destino * ALTO_FILA;
    const abajo = arriba + ALTO_FILA;
    if (arriba < nodo.scrollTop) nodo.scrollTop = arriba;
    else if (abajo > nodo.scrollTop + altoLista) nodo.scrollTop = abajo - altoLista;
  };

  const teclado = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); irA(resaltada + 1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); irA(resaltada - 1); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      const elegido = filtrados[resaltada];
      if (elegido) onElegir(elegido);
    }
  };

  return (
    <Hoja
      titulo="Añadir al ticket"
      detalle={`${filtrados.length} de ${items.length} · flechas para moverte, Intro para añadir`}
      tamano="ancha"
      alta
      onCerrar={onCerrar}
    >
      <div onKeyDown={teclado}>
        <Entrada autoFocus value={busqueda} placeholder="Buscar por nombre" aria-label="Buscar en el catálogo" onChange={(e) => setBusqueda(e.target.value)} />

        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Segmento<TipoCatalogo | 'todos'>
            etiqueta="Tipo"
            valor={tipoFiltro}
            onCambio={setTipoFiltro}
            opciones={[
              { valor: 'todos', etiqueta: 'Todo' },
              ...ORDEN_TIPOS.filter((t) => porTipo[t] > 0).map((t) => ({ valor: t, etiqueta: META_TIPO[t].plural })),
            ]}
          />
          {categorias.length > 1 ? (
            <Selector aria-label="Categoría" value={categoriaFiltro} onChange={(e) => setCategoriaFiltro(e.target.value)} style={{ flex: 1, minWidth: 140, height: 36 }}>
              <option value="todas">Todas las categorías</option>
              {categorias.map((c) => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
            </Selector>
          ) : null}
        </div>

        <div
          ref={listaRef}
          onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
          style={{ height: altoLista, marginTop: 10, overflowY: 'auto', position: 'relative' }}
        >
          {cargando ? <Vacio>Cargando catálogo…</Vacio> : filtrados.length === 0 ? (
            <Vacio>Nada con ese nombre. Si es algo puntual, escríbelo en «Línea a mano».</Vacio>
          ) : (
            // Lienzo del alto TOTAL de la lista: la barra de scroll representa el catalogo entero
            // aunque solo existan en el DOM las filas visibles.
            <div style={{ height: filtrados.length * ALTO_FILA, position: 'relative' }}>
              {visibles.map((it, i) => {
                const indice = desde + i;
                return (
                  <button
                    key={`${it.tipo}-${it.id}`}
                    type="button"
                    className={`n-fila${indice === resaltada ? ' marcada' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setResaltada(indice)}
                    onClick={() => onElegir(it)}
                    style={{ position: 'absolute', top: indice * ALTO_FILA, left: 0, right: 0, height: ALTO_FILA, minHeight: 0 }}
                  >
                    <span className="n-fila-principal">
                      <span className="n-fila-titulo">{it.nombre}</span>
                      <span className="n-fila-detalle">{[META_TIPO[it.tipo].etiqueta, it.duracionMin ? `${it.duracionMin} min` : ''].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="n-fila-valor">{formatEUR(it.precioCents, { decimales: 'auto' })}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Hoja>
  );
}

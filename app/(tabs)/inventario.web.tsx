// Stock. Responde a tres preguntas, en este orden: lo que falta, lo que hay que pedir y lo que se
// gasta. Debajo, el catalogo entero. Las cuentas viven en lib/inventario/stock.ts, con tests.
// Quien vende por la web tiene ademas, lo primero, lo que la gente le ha apartado.
import '@/components/stock/stock.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { withPlanGate } from '@/components/PlanGateOverlay';
import { getUserProfile, can, type UserProfile } from '@/lib/auth';
import { contar, formatEUR, formatNumero } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useLectorCodigoBarras } from '@/lib/hooks/useLectorCodigoBarras';
import { cargarConsumos, cargarMovimientos, cargarProductos, moverStock } from '@/lib/inventario/datos';
import {
  capacidadDe, coincideBusqueda, costeBaseMicros, DIAS_PARADO, enUnidades, estadoDe, lineasDePedido, loQueFalta, minimoSospechoso,
  MOTIVO_DESHACER, nombreCategoria, periodosMes, resumenConsumo, ritmosDeConsumo, salidasDe, textoCantidad, textoEnvases, valorStock,
  type ConsumoCita, type EstadoProducto, type MovimientoStock, type ProductoStock,
} from '@/lib/inventario/stock';
import { urlNegocio } from '@/lib/negocio/enlaces';
import { useMiNegocio } from '@/lib/negocio/miNegocio';
import { apartadasDe } from '@/lib/tienda/apartados';
import { FUERA_DE_LA_WEB } from '@/lib/tienda/datos';
import { cuandoSeVe, porQueNoSale } from '@/lib/tienda/enLaWeb';
import { useTienda } from '@/lib/tienda/useTienda';
import { manualInventario } from '@/lib/manuals/inventario';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { BarrasLista } from '@/components/charts/Graficas.web';
import {
  Aviso, Boton, Buscador, Cabecera, Campo, Cargando, Cifra, Cifras, Delta, Enlace, Fila, Lista, Pagina, Seccion, Segmento, Selector, useBreve, Vacio,
} from '@/components/numeros/kit.web';
import { EditarEnBloque } from '@/components/stock/EditarEnBloque.web';
import { HayQuePedir } from '@/components/stock/HayQuePedir.web';
import { InspectorProducto, marcaDeNivel } from '@/components/stock/InspectorProducto.web';
import { NuevoProducto } from '@/components/stock/NuevoProducto.web';
import { AnadirFotos } from '@/components/tienda/AnadirFotos.web';
import { Apartados } from '@/components/tienda/Apartados.web';
import { local } from '@/lib/negocio/local';

const DIA_MS = 24 * 60 * 60 * 1000;
const FALTAN_VISIBLES = 6;
const CATALOGO_VISIBLE = 60;

type FiltroEstado = 'todos' | 'web' | 'falta' | 'agotados' | 'sin-coste' | 'sin-proveedor' | 'sin-codigo';
type Orden = 'nombre' | 'stock' | 'gasto';

// La cantidad y el minimo ya van en la cifra: aqui solo lo que no se ve alli.
function detalleFalta(e: EstadoProducto): string {
  const p = e.producto;
  const seAcaba = e.nivel === 'agotado' || e.diasRestantes == null
    ? null
    : e.diasRestantes <= 1 ? 'Se acaba ya' : `Se acaba en unos ${formatNumero(e.diasRestantes)} días`;
  return [seAcaba, p.proveedor].filter(Boolean).join(' · ');
}

function InventarioScreen() {
  const router = useRouter();
  const { apartado: pedido } = useLocalSearchParams<{ apartado?: string }>();
  const { isMobile } = useResponsive();
  const { mostrar, nodo: breve } = useBreve();
  const avisar = useCallback((texto: string, error?: boolean) => mostrar(texto, { error }), [mostrar]);

  const [perfil, setPerfil] = useState<UserProfile | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [productos, setProductos] = useState<ProductoStock[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoStock[]>([]);
  const [consumos, setConsumos] = useState<ConsumoCita[]>([]);
  const [ahora, setAhora] = useState(() => Date.now());

  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState<{ codigo?: string } | null>(null);
  const [anadiendo, setAnadiendo] = useState(false);
  const [conApartado, setConApartado] = useState(false);
  const [bloque, setBloque] = useState<{ ids: string[]; minimo?: number } | null>(null);
  const [manual, setManual] = useState(false);
  const [verTodoFalta, setVerTodoFalta] = useState(false);
  const [mes, setMes] = useState<0 | 1>(0);

  const [busqueda, setBusqueda] = useState('');
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [categoria, setCategoria] = useState('todas');
  const [proveedor, setProveedor] = useState('todos');
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstado>('todos');
  const [orden, setOrden] = useState<Orden>('nombre');
  const [limite, setLimite] = useState(CATALOGO_VISIBLE);
  const [cambios, setCambios] = useState(0);
  const catalogo = useRef<HTMLDivElement | null>(null);

  const cargar = useCallback(async () => {
    try {
      const yo = await getUserProfile();
      setPerfil(yo);
      if (!yo?.negocio_id) return;
      const t = Date.now();
      const hoy = new Date(t);
      // Tres meses naturales: el mes pasado y con que se compara, mas los 90 dias de lo parado.
      const desde = new Date(Math.min(new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1).getTime(), t - DIAS_PARADO * DIA_MS)).toISOString();
      const [ps, ms, cs] = await Promise.all([cargarProductos(), cargarMovimientos(desde), cargarConsumos(yo.negocio_id, desde)]);
      setProductos(ps);
      setMovimientos(ms);
      setConsumos(cs);
      setAhora(t);
      setError('');
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  // Al volver de otra pestana tambien: sigue montada, y mientras tanto se ha podido vender en caja.
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const gestor = can(perfil, 'config.precios_servicios');
  const verDinero = can(perfil, 'informes.ver');

  const tienda = useTienda(perfil?.negocio_id);
  const miNegocio = useMiNegocio(perfil?.negocio_id);
  const panel = tienda.panel;
  const viva = panel?.viva ?? false;
  const cuando = cuandoSeVe(panel);
  const vendeEnLaWeb = !!panel && (panel.ajustes.abierta || panel.en_la_web > 0 || panel.apartados.length > 0);
  // Marcado y con todo lo que hace falta: lo que no lo tiene no sale, y aqui no se dice que si.
  const seVe = useCallback((p: ProductoStock) => !!tienda.web.get(p.id)?.publicado && !porQueNoSale(p), [tienda.web]);
  // Se sabe de antemano que hay tienda: se espera a sus apartados para que no empujen el resto al llegar.
  const esperandoTienda = !!miNegocio?.paginas.tienda && !panel && !tienda.error;
  const pedidoAtendido = useCallback(() => router.setParams({ apartado: undefined } as never), [router]);

  const activos = useMemo(() => productos.filter((p) => p.activo !== false), [productos]);
  const salidas = useMemo(() => salidasDe(movimientos, consumos), [movimientos, consumos]);
  const ritmos = useMemo(() => ritmosDeConsumo(salidas, ahora), [salidas, ahora]);
  const estados = useMemo(() => activos.map((p) => estadoDe(p, ritmos.get(p.id) ?? null, ahora)), [activos, ritmos, ahora]);
  const estadoPorId = useMemo(() => new Map(estados.map((e) => [e.producto.id, e])), [estados]);
  const faltan = useMemo(() => loQueFalta(estados), [estados]);
  const lineas = useMemo(() => lineasDePedido(faltan), [faltan]);
  const sospechoso = useMemo(() => minimoSospechoso(activos), [activos]);
  const periodos = useMemo(() => periodosMes(ahora, mes), [ahora, mes]);
  const gasto = useMemo(() => resumenConsumo(productos, salidas, periodos.actual, periodos.anterior), [productos, salidas, periodos]);
  const valor = useMemo(() => valorStock(activos, salidas, ahora), [activos, salidas, ahora]);

  const categorias = useMemo(() => [...new Set(activos.map((p) => (p.categoria ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [activos]);
  const proveedores = useMemo(() => [...new Set(activos.map((p) => (p.proveedor ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [activos]);

  const gastoPorId = useMemo(() => new Map(gasto.lineas.map((l) => [l.id, l.envases])), [gasto]);
  const filtrados = useMemo(() => {
    const lista = estados.filter(({ producto: p, nivel }) => {
      if (categoria !== 'todas' && (p.categoria ?? '').trim() !== categoria) return false;
      if (proveedor === 'ninguno' ? (p.proveedor ?? '').trim() !== '' : proveedor !== 'todos' && (p.proveedor ?? '').trim() !== proveedor) return false;
      if (estadoFiltro === 'web' && !seVe(p)) return false;
      if (estadoFiltro === 'falta' && nivel === 'ok') return false;
      if (estadoFiltro === 'agotados' && nivel !== 'agotado') return false;
      if (estadoFiltro === 'sin-coste' && costeBaseMicros(p) != null) return false;
      if (estadoFiltro === 'sin-proveedor' && (p.proveedor ?? '').trim() !== '') return false;
      if (estadoFiltro === 'sin-codigo' && (p.codigo_barras ?? '').trim() !== '') return false;
      return coincideBusqueda(p, busqueda);
    });
    const porNombre = (a: EstadoProducto, b: EstadoProducto) => a.producto.nombre.localeCompare(b.producto.nombre, 'es');
    return lista.sort((a, b) => {
      if (orden === 'stock') return a.producto.stock_actual / capacidadDe(a.producto) - b.producto.stock_actual / capacidadDe(b.producto) || porNombre(a, b);
      if (orden === 'gasto') return (gastoPorId.get(b.producto.id) ?? 0) - (gastoPorId.get(a.producto.id) ?? 0) || porNombre(a, b);
      return porNombre(a, b);
    });
  }, [estados, categoria, proveedor, estadoFiltro, busqueda, orden, gastoPorId, seVe]);
  const agotadosEnLaWeb = useMemo(() => activos.filter((p) => p.stock_actual <= 0 && seVe(p)).map((p) => p.id), [activos, seVe]);

  useEffect(() => { setLimite(CATALOGO_VISIBLE); }, [busqueda, categoria, proveedor, estadoFiltro, orden]);

  const filtrosActivos = [categoria !== 'todas', proveedor !== 'todos', estadoFiltro !== 'todos'].filter(Boolean).length;
  const limpiarFiltros = () => { setCategoria('todas'); setProveedor('todos'); setEstadoFiltro('todos'); setBusqueda(''); };

  const irACatalogo = (filtro: FiltroEstado) => {
    setEstadoFiltro(filtro);
    setFiltrosAbiertos(true);
    catalogo.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Pulsar + cinco veces seguidas es un movimiento de cinco, no cinco movimientos: se acumula un
  // momento y se manda junto. La pantalla cambia al instante.
  const pendientes = useRef(new Map<string, { delta: number; reloj: ReturnType<typeof setTimeout> }>());
  const paso = useCallback((p: ProductoStock, delta: number) => {
    setProductos((lista) => lista.map((x) => (x.id === p.id ? { ...x, stock_actual: x.stock_actual + delta } : x)));
    const previo = pendientes.current.get(p.id);
    if (previo) clearTimeout(previo.reloj);
    const total = (previo?.delta ?? 0) + delta;
    const reloj = setTimeout(async () => {
      pendientes.current.delete(p.id);
      if (total === 0) return;
      try {
        await moverStock({
          productoId: p.id, tipo: total > 0 ? 'entrada' : 'salida', unidades: Math.abs(total),
          motivo: total > 0 ? 'Entrada manual' : 'Uso en cabina',
        });
        setCambios((c) => c + 1);
        mostrar(`${p.nombre}: ${total > 0 ? '+' : '−'}${textoCantidad(p, Math.abs(total))}`, {
          accion: {
            etiqueta: 'Deshacer',
            // El movimiento contrario y no un recuento al valor de antes: entre medias pueden
            // haberse vendido unidades, y un recuento se las comeria.
            onPress: () => {
              moverStock({ productoId: p.id, tipo: total > 0 ? 'salida' : 'entrada', unidades: Math.abs(total), motivo: MOTIVO_DESHACER })
                .then(() => { setCambios((c) => c + 1); cargar(); })
                .catch((e) => avisar(mensajeDeError(e), true));
            },
          },
        });
        cargar();
      } catch (e) {
        avisar(mensajeDeError(e), true);
        cargar();
      }
    }, 700);
    pendientes.current.set(p.id, { delta: total, reloj });
  }, [avisar, cargar, mostrar]);

  useLectorCodigoBarras({
    // Al cobrar un apartado, el lector es de la caja.
    activo: !nuevo && !bloque && !manual && !anadiendo && !conApartado,
    onCodigo: (codigo) => {
      const p = activos.find((x) => (x.codigo_barras ?? '').trim() === codigo);
      if (!p) {
        setAbiertoId(null);
        if (gestor) setNuevo({ codigo });
        else avisar(`El código ${codigo} no está en tu catálogo.`, true);
        return;
      }
      // Con el producto ya abierto, cada lectura es una unidad mas: asi entra una caja entera.
      if (abiertoId === p.id) paso(p, capacidadDe(p));
      else setAbiertoId(p.id);
    },
    onLecturaMala: () => avisar('No se ha leído bien el código. Pásalo otra vez.', true),
  });

  const abierto = abiertoId ? estadoPorId.get(abiertoId) ?? null : null;
  const faltanVisibles = verTodoFalta ? faltan : faltan.slice(0, FALTAN_VISIBLES);
  const siguiente = useMemo(() => estados.filter((e) => e.diasRestantes != null).sort((a, b) => (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0))[0], [estados]);
  const hayDinero = gasto.costeCents > 0 || valor.costeCents > 0;
  const barrasCategoria = gasto.categorias.map((c) => ({
    id: c.categoria, etiqueta: nombreCategoria(c.categoria), valor: hayDinero ? c.costeCents : c.envases,
    nota: hayDinero ? `${formatNumero(c.envases, 1)} ud` : undefined,
  }));
  const barrasProducto = gasto.lineas.slice(0, 6).map((l) => ({
    id: l.id, etiqueta: l.nombre, valor: hayDinero ? l.costeCents ?? 0 : l.envases,
    nota: hayDinero ? textoCantidad(l.producto, l.cantidad) : undefined,
  }));
  const formatoBarras = (v: number) => (hayDinero ? formatEUR(v) : `${formatNumero(v, 1)} ud`);
  const clases = [
    gasto.porClase.venta > 0 ? `${formatNumero(gasto.porClase.venta, 1)} ${gasto.porClase.venta === 1 ? 'vendida' : 'vendidas'}` : null,
    gasto.porClase.uso > 0 ? `${formatNumero(gasto.porClase.uso, 1)} en cabina` : null,
    gasto.porClase.merma > 0 ? `${formatNumero(gasto.porClase.merma, 1)} de merma` : null,
    gasto.porClase.otro > 0 ? `${formatNumero(gasto.porClase.otro, 1)} sin motivo` : null,
  ].filter(Boolean).join(', ');

  return (
    <Pagina>
      <Cabecera
        titulo="Stock"
        atras={{ etiqueta: local('Salón'), onPress: () => router.replace('/(tabs)/salon' as never) }}
        detalle={activos.length ? contar(activos.length, 'producto') : undefined}
        acciones={(
          <>
            <Boton tipo="quieto" aria-label="Manual de esta pantalla" title="Manual de esta pantalla" onClick={() => setManual(true)}>
              <Ionicons color="currentColor" name="help-circle-outline" size={20} />
            </Boton>
            {gestor ? <Boton tipo={vendeEnLaWeb ? 'secundario' : 'principal'} onClick={() => setNuevo({})}>Nuevo producto</Boton> : null}
            {gestor ? <Boton tipo={vendeEnLaWeb ? 'principal' : 'secundario'} onClick={() => setAnadiendo(true)}>Añadir a la tienda</Boton> : null}
          </>
        )}
      />

      {error ? (
        <div style={{ marginBottom: 20 }}>
          <Aviso tono="error" titulo="No se ha podido cargar el stock" texto={error} acciones={<Boton compacto onClick={() => { setCargando(true); cargar(); }}>Reintentar</Boton>} />
        </div>
      ) : null}

      {tienda.error && (miNegocio?.paginas.tienda || pedido) ? (
        <div style={{ marginBottom: 20 }}>
          <Aviso tono="error" titulo="No se han podido cargar los apartados" texto={tienda.error} acciones={<Boton compacto onClick={() => { void tienda.recargar(); }}>Reintentar</Boton>} />
        </div>
      ) : null}
      {!cargando && perfil?.negocio_id && (vendeEnLaWeb || pedido) ? (
        <Apartados
          tienda={tienda} negocioId={perfil.negocio_id} gestor={gestor} agotadosEnLaWeb={agotadosEnLaWeb}
          pedido={pedido ?? null} onPedido={pedidoAtendido} onOcupado={setConApartado} onVendido={() => { setCambios((c) => c + 1); cargar(); }}
          onAjustes={() => router.push('/(tabs)/configuracion?tab=tienda' as never)}
          onPortal={() => router.push('/(tabs)/configuracion?tab=reserva&ajuste=portal_activo' as never)}
          onCaja={() => router.push('/(tabs)/caja' as never)}
          onVerTienda={miNegocio?.paginas.tienda ? () => window.open(urlNegocio(miNegocio, 'tienda'), '_blank', 'noopener') : null}
          mostrar={mostrar}
        />
      ) : null}

      {cargando || esperandoTienda ? <Cargando lineas={8} /> : activos.length === 0 && !error ? (
        <Vacio titulo="Aún no hay productos">
          {gestor ? <p className="n-parrafo">Crea el primero. Si tienes un albarán, en Ajustes puedes importarlo entero.</p> : <p className="n-parrafo">{local('Cuando el salón dé de alta sus productos, aparecerán aquí.')}</p>}
        </Vacio>
      ) : (
        <>
          <div data-demo="inventario-stock" className={vendeEnLaWeb ? 's-bloque' : undefined}>
            <Seccion titulo="Lo que falta" nota={faltan.length ? `${formatNumero(faltan.length)} de ${formatNumero(activos.length)}` : undefined}>
              {faltan.length === 0 ? (
                <p className="n-parrafo">
                  Todo en orden: nada por debajo del mínimo.
                  {siguiente?.diasRestantes != null ? ` Lo siguiente en acabarse es ${siguiente.producto.nombre}, en unos ${contar(siguiente.diasRestantes, 'día')}.` : ''}
                </p>
              ) : (
                <>
                  {sospechoso ? (
                    <div style={{ marginBottom: 12 }}>
                      <Aviso
                        tono="aviso" titulo="Casi todo sale bajo mínimo"
                        texto={`${contar(sospechoso.afectados, 'producto')} con el mismo mínimo: ${formatNumero(sospechoso.minimo)}. Si en tu estantería es normal tener menos, el mínimo es alto.`}
                        acciones={gestor ? (
                          <Boton compacto tipo="tinta" onClick={() => setBloque({ ids: activos.filter((p) => p.stock_minimo === sospechoso.minimo).map((p) => p.id), minimo: sospechoso.minimo })}>Cambiar mínimo</Boton>
                        ) : undefined}
                      />
                    </div>
                  ) : null}
                  <Lista>
                    {faltanVisibles.map((e) => (
                      <Fila
                        key={e.producto.id} titulo={e.producto.nombre} detalle={detalleFalta(e) || undefined}
                        cifra={e.nivel === 'agotado' ? 'Agotado' : textoCantidad(e.producto, e.producto.stock_actual)}
                        nota={e.producto.stock_minimo > 0 ? `mínimo ${textoCantidad(e.producto, e.producto.stock_minimo)}` : undefined}
                        tono={e.nivel === 'agotado' ? 'error' : 'aviso'}
                        flecha onPress={() => setAbiertoId(e.producto.id)}
                      />
                    ))}
                  </Lista>
                  {faltan.length > FALTAN_VISIBLES ? (
                    <div className="s-pie-lista">
                      <Enlace onClick={() => setVerTodoFalta((v) => !v)}>{verTodoFalta ? 'Ver menos' : `Ver los ${formatNumero(faltan.length)}`}</Enlace>
                    </div>
                  ) : null}
                </>
              )}
            </Seccion>
          </div>

          <div className="s-bloque">
          <HayQuePedir
            lineas={lineas} salon={(perfil?.nombre_negocio || '').trim() || local('Tu salón')} verDinero={verDinero}
            onRecibido={() => { setCambios((c) => c + 1); cargar(); }} avisar={avisar}
          />
          </div>

          <div className="s-bloque">
          <Seccion
            titulo="Lo que se gasta"
            accion={(
              <Segmento
                etiqueta="Mes" valor={String(mes)} onCambio={(v) => setMes(v === '1' ? 1 : 0)}
                opciones={[{ valor: '0', etiqueta: 'Este mes' }, { valor: '1', etiqueta: 'Mes pasado' }]}
              />
            )}
          >
            <div data-demo="inventario-kpis" style={{ marginTop: 12 }}>
              <Cifras>
                <Cifra
                  grande etiqueta="Ha salido" valor={`${formatNumero(gasto.unidades, 1)} ud`}
                  nota={<Delta bueno="ninguno" pct={gasto.variacionPct} sufijo={mes === 0 ? 'frente a los mismos días del mes pasado' : 'frente al mes anterior'} />}
                />
                {verDinero ? (
                  <Cifra
                    grande etiqueta="Lo que te ha costado" valor={gasto.costeCents > 0 ? formatEUR(gasto.costeCents) : '—'}
                    nota={gasto.sinCoste > 0 ? `Sin contar ${contar(gasto.sinCoste, 'producto')} sin coste` : undefined}
                  />
                ) : null}
                {verDinero ? (
                  <Cifra
                    grande etiqueta="En la estantería, a coste" valor={valor.costeCents > 0 ? formatEUR(valor.costeCents) : '—'}
                    nota={valor.paradoCents != null && valor.paradoCents > 0 ? `${formatEUR(valor.paradoCents)} sin moverse en ${DIAS_PARADO} días` : undefined}
                  />
                ) : null}
                {verDinero ? <Cifra grande etiqueta="A precio de venta" valor={formatEUR(valor.pvpCents)} /> : null}
              </Cifras>
            </div>

            {verDinero && valor.sinCoste > 0 ? (
              <p className="s-sin-coste">
                {valor.sinCoste === valor.conExistencias
                  ? `Ninguno de tus ${formatNumero(valor.conExistencias)} productos tiene coste puesto: sin eso no hay euros que contar. `
                  : `${contar(valor.sinCoste, 'producto')} sin coste no ${valor.sinCoste === 1 ? 'entra' : 'entran'} en estas cuentas. `}
                <Enlace onClick={() => irACatalogo('sin-coste')}>Verlos</Enlace>
              </p>
            ) : null}

            {gasto.lineas.length === 0 ? (
              <p className="n-parrafo" style={{ marginTop: 16 }}>
                Sin salidas registradas {mes === 0 ? 'este mes' : 'el mes pasado'}. Las ventas en Caja y los productos de las citas se descuentan solos; lo demás, apúntalo en cada producto.
              </p>
            ) : (
              <>
                {clases ? <p className="n-parrafo" style={{ marginTop: 16 }}>De lo que ha salido: {clases}.</p> : null}
                <div className="s-dos">
                  <div>
                    <h3>Por producto</h3>
                    <BarrasLista filas={barrasProducto} formato={formatoBarras} />
                  </div>
                  <div>
                    <h3>Por categoría</h3>
                    <BarrasLista filas={barrasCategoria} formato={formatoBarras} />
                  </div>
                </div>
              </>
            )}
          </Seccion>
          </div>

          <div ref={catalogo} className="s-bloque" style={{ scrollMarginTop: 16 }}>
            <Seccion titulo="Catálogo" nota={filtrados.length === activos.length ? contar(activos.length, 'producto') : `${formatNumero(filtrados.length)} de ${formatNumero(activos.length)}`}>
              <div className="s-barra" style={{ marginTop: 8 }}>
                <Buscador valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por nombre, código o proveedor" />
                <Boton
                  icono="options-outline" aria-label="Filtros" aria-expanded={filtrosAbiertos} data-demo="inventario-categorias"
                  onClick={() => setFiltrosAbiertos((v) => !v)}
                >
                  {isMobile ? (filtrosActivos ? String(filtrosActivos) : null) : `Filtros${filtrosActivos ? ` (${filtrosActivos})` : ''}`}
                </Boton>
              </div>
              {filtrosAbiertos ? (
                <div className="s-filtros">
                  <Campo etiqueta="Categoría">
                    <Selector value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                      <option value="todas">Todas</option>
                      {categorias.map((c) => <option key={c} value={c}>{nombreCategoria(c)}</option>)}
                    </Selector>
                  </Campo>
                  <Campo etiqueta="Proveedor">
                    <Selector value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
                      <option value="todos">Todos</option>
                      {proveedores.map((c) => <option key={c} value={c}>{c}</option>)}
                      <option value="ninguno">Sin proveedor</option>
                    </Selector>
                  </Campo>
                  <Campo etiqueta="Mostrar">
                    <Selector value={estadoFiltro} onChange={(e) => setEstadoFiltro(e.target.value as FiltroEstado)}>
                      <option value="todos">Todo</option>
                      <option value="web">En la web</option>
                      <option value="falta">Lo que falta</option>
                      <option value="agotados">Agotados</option>
                      {verDinero ? <option value="sin-coste">Sin coste</option> : null}
                      <option value="sin-proveedor">Sin proveedor</option>
                      <option value="sin-codigo">Sin código</option>
                    </Selector>
                  </Campo>
                  <Campo etiqueta="Ordenar por">
                    <Selector value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
                      <option value="nombre">Nombre</option>
                      <option value="stock">Menos stock</option>
                      <option value="gasto">Más gastados</option>
                    </Selector>
                  </Campo>
                </div>
              ) : null}
              {filtrosAbiertos && gestor && filtrados.length > 1 ? (
                <div style={{ marginBottom: 12 }}>
                  <Enlace onClick={() => setBloque({ ids: filtrados.map((e) => e.producto.id) })}>Cambiar los {formatNumero(filtrados.length)} de esta vista</Enlace>
                </div>
              ) : null}

              {filtrados.length === 0 ? (
                <Vacio titulo="Nada con esos filtros"><Enlace onClick={limpiarFiltros}>Quitar los filtros</Enlace></Vacio>
              ) : (
                <div className="n-lista">
                  {filtrados.slice(0, limite).map((e) => {
                    const p = e.producto;
                    const pasoProducto = capacidadDe(p);
                    const enLaWeb = seVe(p);
                    return (
                      <div className="s-fila" key={p.id}>
                        <button type="button" className="s-abrir" onClick={() => setAbiertoId(p.id)}>
                          <span className="n-fila-principal">
                            <span className="n-fila-titulo">{p.nombre}</span>
                            <span className="n-fila-detalle">
                              {enLaWeb ? <><b className="s-en-la-web">{viva ? 'En la web' : 'Para la web'}</b>{' · '}</> : null}
                              {[nombreCategoria(p.categoria), p.proveedor, p.ubicacion].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          {marcaDeNivel(e)}
                          <span className="n-fila-valor">
                            {textoCantidad(p, p.stock_actual)}
                            <small>{enUnidades(p) ? `mín. ${formatNumero(p.stock_minimo)}` : textoEnvases(p)}</small>
                          </span>
                        </button>
                        <span className="s-pasos">
                          <button type="button" className="s-paso" aria-label={`Quitar ${textoCantidad(p, pasoProducto)} de ${p.nombre}`} disabled={p.stock_actual < pasoProducto} onClick={() => paso(p, -pasoProducto)}>−</button>
                          <button type="button" className="s-paso" aria-label={`Añadir ${textoCantidad(p, pasoProducto)} a ${p.nombre}`} onClick={() => paso(p, pasoProducto)}>+</button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {filtrados.length > limite ? (
                <div className="s-pie-lista"><Enlace onClick={() => setLimite((l) => l + CATALOGO_VISIBLE)}>Ver {formatNumero(Math.min(CATALOGO_VISIBLE, filtrados.length - limite))} más</Enlace></div>
              ) : null}
            </Seccion>
          </div>
        </>
      )}

      {abierto && perfil?.negocio_id ? (
        <InspectorProducto
          key={abierto.producto.id} estado={abierto} negocioId={perfil.negocio_id} gestor={gestor} verDinero={verDinero}
          web={panel ? tienda.web.get(abierto.producto.id) ?? FUERA_DE_LA_WEB : null} cuando={cuando}
          apartadas={apartadasDe(abierto.producto.id, panel?.apartados ?? [], Date.now())}
          onWeb={(cambio) => { tienda.cambiarWeb([abierto.producto.id], cambio); if (cambio.publicado !== undefined) void tienda.recargar(); }}
          categorias={categorias} proveedores={proveedores} pendiente={cambios}
          onPaso={(delta) => paso(abierto.producto, delta)} onCerrar={() => setAbiertoId(null)}
          onCambio={() => { setCambios((c) => c + 1); cargar(); }} avisar={avisar}
        />
      ) : null}
      {nuevo ? (
        <NuevoProducto
          codigoInicial={nuevo.codigo} categorias={categorias} proveedores={proveedores} onCerrar={() => setNuevo(null)}
          onCreado={(nombre) => { setNuevo(null); avisar(`${nombre} creado.`); cargar(); }}
        />
      ) : null}
      {anadiendo && perfil?.negocio_id ? (
        <AnadirFotos
          negocioId={perfil.negocio_id} categorias={categorias} viva={viva} cuando={cuando}
          onCerrar={(guardados) => {
            setAnadiendo(false);
            // Aunque no haya acabado ninguno: si uno se ha creado y no ha llegado a la web, ya esta en el catalogo.
            cargar();
            void tienda.recargar();
            if (guardados === 0) return;
            const uno = guardados === 1;
            avisar(viva
              ? `${contar(guardados, 'producto')} ${uno ? 'nuevo' : 'nuevos'} en tu web.`
              : `${contar(guardados, 'producto')} ${uno ? 'guardado' : 'guardados'}.${cuando ? ` ${uno ? 'Se verá' : 'Se verán'} cuando ${cuando}.` : ''}`);
          }}
        />
      ) : null}
      {bloque && perfil?.negocio_id ? (
        <EditarEnBloque
          ids={bloque.ids} minimoInicial={bloque.minimo} negocioId={perfil.negocio_id} categorias={categorias} proveedores={proveedores}
          onCerrar={() => setBloque(null)}
          onHecho={() => { avisar(`${contar(bloque.ids.length, 'producto')} ${bloque.ids.length === 1 ? 'cambiado' : 'cambiados'}.`); setBloque(null); cargar(); }}
        />
      ) : null}
      {manual ? <ManualPanel content={manualInventario} isMobile={isMobile} onClose={() => setManual(false)} /> : null}
      {breve}
    </Pagina>
  );
}

export default withPlanGate(InventarioScreen, 'inventario');

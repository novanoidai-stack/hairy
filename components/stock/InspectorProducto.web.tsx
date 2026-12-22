// Un producto abierto: cuanto hay, sumar o restar en un gesto, y lo demas plegado. Sustituye a los
// cuatro modales de antes (ajustar, medida, historial y baja), que ademas no dejaban editar nada mas.
import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { aCentimos, centimosATexto, formatEUR, formatNumero } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import {
  cargarMovimientosProducto, darDeBajaProducto, guardarDatosProducto, guardarMedida, moverStock,
} from '@/lib/inventario/datos';
import { formatearCostePorUnidad, UNIDAD_SIMBOLO, type UnidadMedida } from '@/lib/inventario/escandallo';
import { guardarNotaWeb, type EnLaWeb as EstadoWeb } from '@/lib/tienda/datos';
import {
  capacidadDe, costeBaseMicros, microsACentimos, nombreCategoria, textoCantidad, textoEnvases, variacionDe,
  type EstadoProducto, type MovimientoStock,
} from '@/lib/inventario/stock';
import {
  Area, Aviso, Boton, Campo, Cargando, Dialogo, Entrada, Fila, Hoja, Lista, Marca, Pliegue, Segmento, Selector, Vacio,
} from '@/components/numeros/kit.web';
import { EnLaWeb } from '@/components/tienda/EnLaWeb.web';
import { IVAS } from './NuevoProducto.web';

type Tipo = 'entrada' | 'salida' | 'ajuste';

const MOTIVOS: Record<Tipo, string[]> = {
  entrada: ['Pedido a proveedor', 'Devolución', 'Otro'],
  salida: ['Uso en cabina', 'Venta en mostrador', 'Merma', 'Regalo', 'Otro'],
  ajuste: ['Recuento'],
};

const TITULO_MOVIMIENTO: Record<Tipo, string> = { entrada: 'Entrada', salida: 'Salida', ajuste: 'Recuento' };

export function marcaDeNivel(e: EstadoProducto) {
  if (e.nivel === 'agotado') return <Marca tono="error">Agotado</Marca>;
  if (e.nivel === 'bajo') return <Marca tono="aviso">Bajo mínimo</Marca>;
  if (e.nivel === 'pronto') return <Marca tono="aviso">Se acaba pronto</Marca>;
  return null;
}

export function InspectorProducto({ estado, web, tiendaAbierta, negocioId, gestor, verDinero, categorias, proveedores, pendiente, onPaso, onCerrar, onCambio, onWeb, avisar }: {
  estado: EstadoProducto;
  /** Como esta en la tienda: aparte, porque obtener_inventario no lo trae. */
  web: EstadoWeb;
  tiendaAbierta: boolean;
  negocioId: string;
  /** Propietario o direccion: crear_producto y eliminar_producto no dejan a nadie mas. */
  gestor: boolean;
  verDinero: boolean;
  categorias: string[];
  proveedores: string[];
  /** Sube al cambiar el stock desde fuera, para refrescar los movimientos. */
  pendiente: number;
  onPaso: (delta: number) => void;
  onCerrar: () => void;
  onCambio: () => void;
  onWeb: (cambio: Partial<EstadoWeb>) => void;
  avisar: (texto: string, error?: boolean) => void;
}) {
  const p = estado.producto;
  const paso = capacidadDe(p);
  const [movs, setMovs] = useState<MovimientoStock[] | null>(null);
  const [baja, setBaja] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const [tipo, setTipo] = useState<Tipo>('entrada');
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState(MOTIVOS.entrada[0]);
  const [notas, setNotas] = useState('');

  const inicial = useMemo(() => ({
    nombre: p.nombre, categoria: p.categoria ?? '', precio: centimosATexto(p.precio_cents), iva: String(p.iva_porcentaje ?? 21),
    minimo: String(p.stock_minimo), proveedor: p.proveedor ?? '', codigo: p.codigo_barras ?? '', ubicacion: p.ubicacion ?? '',
    descripcion: p.descripcion ?? '', capacidad: p.capacidad_envase ? String(p.capacidad_envase) : '',
    coste: p.coste_envase_cents != null ? centimosATexto(p.coste_envase_cents) : '', unidad: (p.unidad_medida ?? 'unidades') as UnidadMedida,
    nota: web.nota ?? '',
  }), [p, web.nota]);
  const [f, setF] = useState(inicial);
  // Por contenido y no por objeto: sumar una unidad no debe borrar lo que se esta editando.
  const claveInicial = JSON.stringify(inicial);
  useEffect(() => { setF(inicial); }, [claveInicial]); // eslint-disable-line react-hooks/exhaustive-deps
  const poner = (campo: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [campo]: e.target.value }));
  const cambiado = gestor && (Object.keys(f) as Array<keyof typeof f>).some((k) => f[k] !== inicial[k]);

  useEffect(() => {
    let vivo = true;
    cargarMovimientosProducto(p.id).then((m) => { if (vivo) setMovs(m); }).catch(() => { if (vivo) setMovs([]); });
    return () => { vivo = false; };
  }, [p.id, pendiente]);

  const u = UNIDAD_SIMBOLO[p.unidad_medida ?? 'unidades'];
  const numero = parseInt(cantidad, 10);
  const valido = Number.isFinite(numero) && (tipo === 'ajuste' ? numero >= 0 : numero > 0);
  const resultado = !valido ? null : tipo === 'entrada' ? p.stock_actual + numero : tipo === 'salida' ? p.stock_actual - numero : numero;

  const apuntar = async () => {
    if (!valido) return;
    setError(''); setOcupado(true);
    try {
      await moverStock({ productoId: p.id, tipo, unidades: numero, motivo, notas: notas.trim() || null });
      setCantidad(''); setNotas('');
      avisar(`${TITULO_MOVIMIENTO[tipo]} apuntada. Stock: ${textoCantidad(p, resultado ?? 0)}.`);
      onCambio();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally { setOcupado(false); }
  };

  const guardar = async () => {
    setError('');
    const nombre = f.nombre.trim();
    if (!nombre) { setError('El producto necesita un nombre.'); return; }
    const precio = f.precio.trim() ? aCentimos(f.precio) : 0;
    if (precio == null || precio < 0) { setError('El precio no se entiende. Escríbelo así: 12,50.'); return; }
    const coste = f.coste.trim() ? aCentimos(f.coste) : null;
    if (f.coste.trim() && (coste == null || coste < 0)) { setError('El coste no se entiende. Escríbelo así: 8,50.'); return; }
    const capacidad = parseInt(f.capacidad, 10) || 0;
    if (f.unidad !== 'unidades' && capacidad <= 0) { setError('Dime cuánto trae el envase: sin eso, el stock en gramos no significa nada.'); return; }
    setOcupado(true);
    try {
      await guardarDatosProducto(negocioId, p.id, {
        nombre, descripcion: f.descripcion.trim() || null, categoria: f.categoria.trim() || 'general', precio_cents: precio,
        iva_porcentaje: Number(f.iva), stock_minimo: Math.max(0, parseInt(f.minimo, 10) || 0),
        codigo_barras: f.codigo.trim() || null, proveedor: f.proveedor.trim() || null,
      }, f.ubicacion.trim() || null);
      await guardarMedida(p.id, f.unidad, f.unidad === 'unidades' ? null : capacidad, coste);
      if (f.nota.trim() !== (web.nota ?? '')) {
        await guardarNotaWeb(negocioId, p.id, f.nota);
        onWeb({ nota: f.nota.trim() || null });
      }
      avisar('Producto guardado.');
      onCambio();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally { setOcupado(false); }
  };

  const darDeBaja = async () => {
    setOcupado(true);
    try {
      await darDeBajaProducto(p.id);
      avisar(`${p.nombre} dado de baja.`);
      onCambio();
      onCerrar();
    } catch (e) {
      setError(mensajeDeError(e));
      setOcupado(false);
      setBaja(false);
    }
  };

  // Vista previa del coste por gramo mientras se teclea: es el numero que luego manda en el margen,
  // y verlo aqui evita cargar mal una garrafa.
  const capacidadForm = parseInt(f.capacidad, 10);
  const costeForm = aCentimos(f.coste);
  const microsPrevia = f.unidad !== 'unidades' && capacidadForm > 0 && costeForm != null ? Math.round((costeForm * 10000) / capacidadForm) : null;
  const unitario = costeBaseMicros(p);
  const envases = textoEnvases(p);

  return (
    <Hoja
      titulo={p.nombre} onCerrar={onCerrar} alta
      detalle={[nombreCategoria(p.categoria), p.proveedor].filter(Boolean).join(' · ')}
      pie={cambiado ? <Boton tipo="principal" ancho onClick={guardar} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar cambios'}</Boton> : undefined}
    >
      <div className="s-stock">
        <div style={{ minWidth: 0 }}>
          <div className="s-stock-cifra">{textoCantidad(p, p.stock_actual)}</div>
          <div className="n-suave n-t13">
            {envases ? `${envases} · ` : ''}mínimo {textoCantidad(p, p.stock_minimo)}
          </div>
        </div>
        <span className="s-stock-pasos">
          <button type="button" className="s-paso grande" aria-label={`Quitar ${textoCantidad(p, paso)}`} disabled={p.stock_actual < paso} onClick={() => onPaso(-paso)}>−</button>
          <button type="button" className="s-paso grande" aria-label={`Añadir ${textoCantidad(p, paso)}`} onClick={() => onPaso(paso)}>+</button>
        </span>
      </div>

      {error ? <div style={{ marginBottom: 12 }}><Aviso tono="error" texto={error} /></div> : null}

      <Lista>
        {marcaDeNivel(estado) ? <Fila titulo="Estado" valor={marcaDeNivel(estado)} /> : null}
        <Fila
          titulo="Se gasta"
          valor={estado.ritmo ? `${textoCantidad(p, estado.ritmo.consumoDiario * 30)} al mes` : <span className="n-suave">Aún sin datos</span>}
        />
        {estado.fechaFinISO ? (
          <Fila titulo="Se acaba" valor={`hacia el ${format(parseISO(estado.fechaFinISO), "d 'de' MMMM", { locale: es })}`} />
        ) : null}
        {verDinero && unitario != null && p.stock_actual > 0 ? (
          <Fila titulo="Lo que vale, a coste" valor={formatEUR(microsACentimos(unitario * p.stock_actual))} />
        ) : null}
        <Fila titulo="Precio de venta" valor={formatEUR(p.precio_cents)} />
      </Lista>

      <EnLaWeb
        negocioId={negocioId} producto={p} estado={web} tiendaAbierta={tiendaAbierta} gestor={gestor}
        nota={f.nota} onNota={(nota) => setF((v) => ({ ...v, nota }))} onCambio={onWeb} avisar={avisar}
      />

      <Pliegue titulo="Apuntar un movimiento">
        <div style={{ marginBottom: 14 }}>
          <Segmento
            ancho etiqueta="Tipo de movimiento" valor={tipo}
            onCambio={(t) => { setTipo(t); setMotivo(MOTIVOS[t][0]); setCantidad(t === 'ajuste' ? String(p.stock_actual) : ''); }}
            opciones={[{ valor: 'entrada', etiqueta: 'Entrada' }, { valor: 'salida', etiqueta: 'Salida' }, { valor: 'ajuste', etiqueta: 'Recuento' }]}
          />
        </div>
        <div className="n-rejilla-2">
          <Campo etiqueta={tipo === 'ajuste' ? `Lo que has contado (${u})` : `Cantidad (${u})`}>
            <Entrada inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ''))} />
          </Campo>
          <Campo etiqueta="Motivo">
            <Selector value={motivo} onChange={(e) => setMotivo(e.target.value)}>
              {MOTIVOS[tipo].map((m) => <option key={m} value={m}>{m}</option>)}
            </Selector>
          </Campo>
        </div>
        <Campo etiqueta="Nota"><Entrada value={notas} onChange={(e) => setNotas(e.target.value)} /></Campo>
        {resultado != null ? (
          <p className="n-parrafo" style={{ marginBottom: 12 }}>
            Te quedarán {textoCantidad(p, Math.max(0, resultado))}{resultado < p.stock_minimo ? ', por debajo del mínimo' : ''}.
          </p>
        ) : null}
        <Boton tipo="tinta" onClick={apuntar} disabled={!valido || ocupado}>Apuntar {TITULO_MOVIMIENTO[tipo].toLowerCase()}</Boton>
      </Pliegue>

      <Pliegue titulo="Datos del producto">
        <fieldset disabled={!gestor} style={{ border: 0, padding: 0, margin: 0 }}>
          {!gestor ? <p className="n-parrafo" style={{ marginBottom: 12 }}>Solo propietario y dirección pueden cambiar el catálogo.</p> : null}
          <Campo etiqueta="Nombre"><Entrada value={f.nombre} onChange={poner('nombre')} /></Campo>
          <div className="n-rejilla-2">
            <Campo etiqueta="Categoría"><Entrada value={f.categoria} onChange={poner('categoria')} list="s-cat-i" /></Campo>
            <Campo etiqueta="Proveedor"><Entrada value={f.proveedor} onChange={poner('proveedor')} list="s-prov-i" /></Campo>
            <Campo etiqueta="Precio de venta"><Entrada importe value={f.precio} onChange={poner('precio')} /></Campo>
            <Campo etiqueta="IVA">
              <Selector value={f.iva} onChange={poner('iva')}>
                {[...new Set([...IVAS, Number(f.iva)])].map((i) => <option key={i} value={i}>{i} %</option>)}
              </Selector>
            </Campo>
            <Campo etiqueta={`Mínimo (${u})`}><Entrada inputMode="numeric" value={f.minimo} onChange={poner('minimo')} /></Campo>
            <Campo etiqueta="Dónde está"><Entrada value={f.ubicacion} onChange={poner('ubicacion')} /></Campo>
          </div>
          <Campo etiqueta="Código de barras"><Entrada inputMode="numeric" value={f.codigo} onChange={poner('codigo')} /></Campo>
          <Campo etiqueta="Descripción"><Area value={f.descripcion} onChange={poner('descripcion')} rows={2} /></Campo>
          <datalist id="s-cat-i">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="s-prov-i">{proveedores.map((c) => <option key={c} value={c} />)}</datalist>
        </fieldset>
      </Pliegue>

      {verDinero ? (
        <Pliegue titulo="Cómo se mide y qué cuesta" nota={p.coste_envase_cents != null ? formatEUR(p.coste_envase_cents) : 'Sin coste'}>
          <fieldset disabled={!gestor} style={{ border: 0, padding: 0, margin: 0 }}>
            <div style={{ marginBottom: 14 }}>
              <Segmento
                ancho etiqueta="Se mide en" valor={f.unidad} onCambio={(v) => setF((x) => ({ ...x, unidad: v }))}
                opciones={[{ valor: 'unidades', etiqueta: 'Unidades' }, { valor: 'gramos', etiqueta: 'Gramos' }, { valor: 'mililitros', etiqueta: 'Mililitros' }]}
              />
            </div>
            {f.unidad !== 'unidades' ? (
              <Campo etiqueta={`Cuánto trae un envase (${UNIDAD_SIMBOLO[f.unidad]})`}>
                <Entrada inputMode="numeric" value={f.capacidad} onChange={poner('capacidad')} placeholder={f.unidad === 'gramos' ? '60' : '1000'} />
              </Campo>
            ) : null}
            <Campo
              etiqueta={f.unidad === 'unidades' ? 'Lo que te cuesta, sin IVA' : 'Lo que te cuesta un envase, sin IVA'}
              ayuda={microsPrevia != null ? `Te sale a ${formatearCostePorUnidad(microsPrevia, f.unidad)}.` : 'Lo que pagas al proveedor, no lo que cobras tú.'}
            >
              <Entrada importe value={f.coste} onChange={poner('coste')} placeholder="0,00" />
            </Campo>
          </fieldset>
        </Pliegue>
      ) : null}

      <Pliegue titulo="Movimientos" nota={movs ? (movs.length === 100 ? 'Últimos 100' : formatNumero(movs.length)) : undefined}>
        {movs == null ? <Cargando lineas={3} /> : movs.length === 0 ? <Vacio>Sin movimientos todavía.</Vacio> : (
          <Lista sinLinea>
            {movs.map((m) => {
              const v = variacionDe(m);
              return (
                <Fila
                  key={m.id}
                  titulo={m.motivo || TITULO_MOVIMIENTO[m.tipo]}
                  detalle={[format(parseISO(m.created_at), "d MMM yyyy, HH:mm", { locale: es }), m.creado_por, m.notas].filter(Boolean).join(' · ')}
                  valor={<span className="s-movimiento">{v > 0 ? '+' : v < 0 ? '−' : ''}{textoCantidad(p, Math.abs(v))}</span>}
                />
              );
            })}
          </Lista>
        )}
      </Pliegue>

      {gestor ? (
        <div style={{ marginTop: 16 }}>
          <Boton tipo="peligro" onClick={() => setBaja(true)}>Dar de baja</Boton>
        </div>
      ) : null}

      {baja ? (
        <Dialogo
          titulo={`¿Dar de baja ${p.nombre}?`} peligro ocupado={ocupado} confirmar="Dar de baja"
          texto="Sale del catálogo y deja de avisar. Sus movimientos se conservan."
          onConfirmar={darDeBaja} onCancelar={() => setBaja(false)}
        />
      ) : null}
    </Hoja>
  );
}

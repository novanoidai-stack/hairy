// Alta de producto: lo comun a la vista, lo demas plegado. Antes el alta no dejaba poner proveedor,
// codigo de barras, IVA ni ubicacion aunque crear_producto los admite, y el pedido por proveedor no
// se puede hacer sin ellos.
import { useState } from 'react';
import { aCentimos } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { crearProducto, guardarMedida } from '@/lib/inventario/datos';
import { UNIDAD_SIMBOLO, type UnidadMedida } from '@/lib/inventario/escandallo';
import { Area, Aviso, Boton, Campo, Entrada, Hoja, Pliegue, Segmento, Selector } from '@/components/numeros/kit.web';

export const IVAS = [21, 10, 4, 0];

export function NuevoProducto({ codigoInicial, categorias, proveedores, onCerrar, onCreado }: {
  codigoInicial?: string;
  categorias: string[];
  proveedores: string[];
  onCerrar: () => void;
  onCreado: (nombre: string) => void;
}) {
  const [f, setF] = useState({
    nombre: '', categoria: '', precio: '', inicial: '', minimo: '2', proveedor: '', codigo: codigoInicial ?? '',
    iva: '21', ubicacion: '', descripcion: '', capacidad: '', coste: '',
  });
  const [unidad, setUnidad] = useState<UnidadMedida>('unidades');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const poner = (campo: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [campo]: e.target.value }));
  const enGramos = unidad !== 'unidades';

  const crear = async () => {
    setError('');
    const nombre = f.nombre.trim();
    if (!nombre) { setError('Ponle nombre al producto.'); return; }
    const precio = f.precio.trim() ? aCentimos(f.precio) : 0;
    if (precio == null || precio < 0) { setError('El precio no se entiende. Escríbelo así: 12,50.'); return; }
    const coste = f.coste.trim() ? aCentimos(f.coste) : null;
    if (f.coste.trim() && (coste == null || coste < 0)) { setError('El coste no se entiende. Escríbelo así: 8,50.'); return; }
    const capacidad = parseInt(f.capacidad, 10) || 0;
    if (enGramos && capacidad <= 0) { setError('Dime cuánto trae el envase: sin eso, el stock en gramos no significa nada.'); return; }
    // En gramos se teclean envases, que es lo que hay en el armario; el stock se guarda en gramos.
    const inicial = (parseInt(f.inicial, 10) || 0) * (enGramos ? capacidad : 1);
    setOcupado(true);
    try {
      const id = await crearProducto({
        nombre, descripcion: f.descripcion.trim() || null, categoria: f.categoria.trim() || 'general', precio_cents: precio,
        iva_porcentaje: Number(f.iva), stock_minimo: Math.max(0, parseInt(f.minimo, 10) || 0) * (enGramos ? capacidad : 1),
        codigo_barras: f.codigo.trim() || null, proveedor: f.proveedor.trim() || null, inicial, ubicacion: f.ubicacion.trim() || null,
      });
      if (enGramos || coste != null) await guardarMedida(id, unidad, enGramos ? capacidad : null, coste);
      onCreado(nombre);
    } catch (e) {
      setError(mensajeDeError(e));
      setOcupado(false);
    }
  };

  return (
    <Hoja
      titulo="Nuevo producto" onCerrar={onCerrar} alta
      pie={<Boton tipo="principal" ancho grande onClick={crear} disabled={ocupado}>{ocupado ? 'Creando…' : 'Crear producto'}</Boton>}
    >
      {error ? <div style={{ marginBottom: 12 }}><Aviso tono="error" texto={error} /></div> : null}
      <Campo etiqueta="Nombre"><Entrada value={f.nombre} onChange={poner('nombre')} placeholder="Champú hidratante 300 ml" autoFocus /></Campo>
      <div className="n-rejilla-2">
        <Campo etiqueta="Categoría">
          <Entrada value={f.categoria} onChange={poner('categoria')} list="s-categorias" placeholder="General" />
        </Campo>
        <Campo etiqueta="Precio de venta"><Entrada importe value={f.precio} onChange={poner('precio')} placeholder="0,00" /></Campo>
        <Campo etiqueta={enGramos ? 'Envases que tienes' : 'Unidades que tienes'}><Entrada inputMode="numeric" value={f.inicial} onChange={poner('inicial')} placeholder="0" /></Campo>
        <Campo etiqueta={enGramos ? 'Avísame con menos de (envases)' : 'Avísame con menos de'}><Entrada inputMode="numeric" value={f.minimo} onChange={poner('minimo')} /></Campo>
      </div>
      <datalist id="s-categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="s-proveedores">{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
      <Pliegue titulo="Proveedor, código y más">
        <Campo etiqueta="Proveedor"><Entrada value={f.proveedor} onChange={poner('proveedor')} list="s-proveedores" /></Campo>
        <Campo etiqueta="Código de barras"><Entrada inputMode="numeric" value={f.codigo} onChange={poner('codigo')} /></Campo>
        <div className="n-rejilla-2">
          <Campo etiqueta="IVA">
            <Selector value={f.iva} onChange={poner('iva')}>{IVAS.map((i) => <option key={i} value={i}>{i} %</option>)}</Selector>
          </Campo>
          <Campo etiqueta="Dónde está"><Entrada value={f.ubicacion} onChange={poner('ubicacion')} placeholder="Expositor" /></Campo>
        </div>
        <Campo etiqueta="Descripción"><Area value={f.descripcion} onChange={poner('descripcion')} rows={2} /></Campo>
      </Pliegue>
      <Pliegue titulo="Cómo se mide y qué cuesta" abierto={enGramos}>
        <div style={{ marginBottom: 14 }}>
          <Segmento
            ancho etiqueta="Se mide en" valor={unidad} onCambio={setUnidad}
            opciones={[{ valor: 'unidades', etiqueta: 'Unidades' }, { valor: 'gramos', etiqueta: 'Gramos' }, { valor: 'mililitros', etiqueta: 'Mililitros' }]}
          />
        </div>
        {enGramos ? (
          <Campo etiqueta={`Cuánto trae un envase (${UNIDAD_SIMBOLO[unidad]})`}>
            <Entrada inputMode="numeric" value={f.capacidad} onChange={poner('capacidad')} placeholder={unidad === 'gramos' ? '60' : '1000'} />
          </Campo>
        ) : null}
        <Campo etiqueta={enGramos ? 'Lo que te cuesta un envase, sin IVA' : 'Lo que te cuesta, sin IVA'} ayuda="Lo que pagas al proveedor, no lo que cobras tú.">
          <Entrada importe value={f.coste} onChange={poner('coste')} placeholder="0,00" />
        </Campo>
      </Pliegue>
    </Hoja>
  );
}

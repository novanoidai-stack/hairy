// Cambiar proveedor, categoria o minimo de muchos productos a la vez. Sin esto, dar proveedor a 100
// referencias son 100 fichas, y sin proveedor el pedido no se puede separar.
import { useState } from 'react';
import { contar } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { editarEnBloque } from '@/lib/inventario/datos';
import { Aviso, Boton, Campo, Entrada, Hoja } from '@/components/numeros/kit.web';

export function EditarEnBloque({ ids, negocioId, minimoInicial, categorias, proveedores, onCerrar, onHecho }: {
  ids: string[];
  negocioId: string;
  minimoInicial?: number;
  categorias: string[];
  proveedores: string[];
  onCerrar: () => void;
  onHecho: () => void;
}) {
  const [proveedor, setProveedor] = useState('');
  const [categoria, setCategoria] = useState('');
  const [minimo, setMinimo] = useState(minimoInicial != null ? String(minimoInicial) : '');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const hayCambios = !!(proveedor.trim() || categoria.trim() || minimo.trim());

  const aplicar = async () => {
    setError(''); setOcupado(true);
    try {
      await editarEnBloque(negocioId, ids, {
        ...(proveedor.trim() ? { proveedor: proveedor.trim() } : {}),
        ...(categoria.trim() ? { categoria: categoria.trim() } : {}),
        ...(minimo.trim() ? { stock_minimo: Math.max(0, parseInt(minimo, 10) || 0) } : {}),
      });
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e));
      setOcupado(false);
    }
  };

  return (
    <Hoja
      titulo={`Cambiar ${contar(ids.length, 'producto')}`} detalle="Lo que dejes en blanco no se toca." onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho onClick={aplicar} disabled={!hayCambios || ocupado}>{ocupado ? 'Aplicando…' : `Aplicar a ${contar(ids.length, 'producto')}`}</Boton>}
    >
      {error ? <div style={{ marginBottom: 12 }}><Aviso tono="error" texto={error} /></div> : null}
      <Campo etiqueta="Proveedor"><Entrada value={proveedor} onChange={(e) => setProveedor(e.target.value)} list="s-prov-b" /></Campo>
      <Campo etiqueta="Categoría"><Entrada value={categoria} onChange={(e) => setCategoria(e.target.value)} list="s-cat-b" /></Campo>
      <Campo etiqueta="Mínimo" ayuda="Con menos de esto, el producto sale en lo que falta. Con 0 no avisa.">
        <Entrada inputMode="numeric" value={minimo} onChange={(e) => setMinimo(e.target.value.replace(/\D/g, ''))} />
      </Campo>
      <datalist id="s-prov-b">{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="s-cat-b">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
    </Hoja>
  );
}

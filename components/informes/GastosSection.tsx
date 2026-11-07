import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { getUserProfile, canAccessInformes } from '@/lib/auth';
import { NEGOCIO_ID_FALLBACK } from '@/lib/constants';
import { reportarError } from '@/lib/reportarError';
import { mensajeDeError } from '@/lib/errores';
import { startOfMonth, endOfMonth, format, parseISO, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import { BarrasLista } from '@/components/charts/Graficas.web';
import {
  Aviso, Boton, Campo, Cargando, Cifra, Dialogo, Entrada, Fila, Hoja, Interruptor, Lista, Seccion, Segmento, Selector, useBreve, Vacio,
} from '@/components/numeros/kit.web';
import { aCentimos, centimosATexto, contar, formatEUR } from '@/lib/dinero';
import {
  CATEGORIAS_GASTO,
  METODOS_PAGO_GASTO,
  etiquetaCategoria,
  etiquetaMetodoPago,
  type CategoriaGasto,
  type MetodoPagoGasto,
} from '@/lib/gastos';


interface Gasto {
  id: string;
  concepto: string;
  categoria: CategoriaGasto;
  importe_cents: number;
  fecha: string;
  es_recurrente: boolean;
  // Anadidos el 7 sep 2026 (migracion 20260907142944). Todos opcionales: las
  // filas de antes no los tienen y siguen siendo validas.
  proveedor?: string | null;
  metodo_pago?: MetodoPagoGasto | null;
  notas?: string | null;
  profesional_id?: string | null;
}

export function GastosSection({ 
  negocioId: propNegocioId, 
  onGastosChange,
  customInicio,
  customFin 
}: { 
  negocioId?: string, 
  onGastosChange?: () => void,
  customInicio?: string | null,
  customFin?: string | null 
}) {
  const [loading, setLoading] = useState(true);
  const [negocioId, setNegocioId] = useState(propNegocioId || '');
  const [mesSeleccionado, setMesSeleccionado] = useState<Date>(new Date());
  const [gastos, setGastos] = useState<Gasto[]>([]);
  // Form modal
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [nuevoGasto, setNuevoGasto] = useState<Partial<Gasto>>({
    categoria: 'otros',
    es_recurrente: false,
  });

  useEffect(() => {
    cargarNegocio();
  }, []);

  useEffect(() => {
    if (negocioId) {
      cargarGastos();
    }
  }, [negocioId, mesSeleccionado, customInicio, customFin]);

  async function cargarNegocio() {
    try {
      const profile = await getUserProfile();
      if (!canAccessInformes(profile)) return;
      setNegocioId(propNegocioId || profile?.negocio_id || NEGOCIO_ID_FALLBACK);
    } catch (e) {
      console.error(e);
    }
  }

  async function cargarGastos() {
    setLoading(true);
    const desde = customInicio ? customInicio : startOfMonth(mesSeleccionado).toISOString();
    const hasta = customFin ? customFin : endOfMonth(mesSeleccionado).toISOString();
    
    const { data, error } = await supabase
      .from('gastos')
      .select('*')
      .eq('negocio_id', negocioId)
      .gte('fecha', desde)
      .lte('fecha', hasta)
      .order('fecha', { ascending: false });

    if (!error && data) {
      setGastos(data as Gasto[]);
    } else if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
    }
    setLoading(false);
  }

  const handleGuardar = async () => {
    // El error se ensena DENTRO del formulario, no con un alert(): un alert se
    // descarta con Enter sin leerlo, borra lo escrito de la vista y ademas el
    // vigilante de silencios lo cuenta como fallo del sistema.
    setFormError('');
    if (!nuevoGasto.concepto?.trim()) {
      setFormError('Pon un concepto: es lo unico que se ve en la lista.');
      return;
    }
    if (!nuevoGasto.importe_cents || nuevoGasto.importe_cents <= 0) {
      setFormError('El importe tiene que ser mayor que cero.');
      return;
    }

    setGuardando(true);
    const { error } = await supabase.from('gastos').insert({
      negocio_id: negocioId,
      concepto: nuevoGasto.concepto.trim(),
      categoria: nuevoGasto.categoria || 'otros',
      importe_cents: nuevoGasto.importe_cents,
      fecha: nuevoGasto.fecha || new Date().toISOString(),
      es_recurrente: nuevoGasto.es_recurrente || false,
      proveedor: nuevoGasto.proveedor?.trim() || null,
      metodo_pago: nuevoGasto.metodo_pago || null,
      notas: nuevoGasto.notas?.trim() || null,
    });
    setGuardando(false);

    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      setFormError(mensajeDeError(error, 'No se pudo guardar el gasto.'));
    } else {
      setModalOpen(false);
      setNuevoGasto({ categoria: 'otros', es_recurrente: false });
      cargarGastos();
      if (onGastosChange) onGastosChange();
    }
  };

  const [abierto, setAbierto] = useState<Gasto | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [importe, setImporte] = useState('');
  const [fijos, setFijos] = useState<Gasto[]>([]);
  const [apuntandoFijos, setApuntandoFijos] = useState(false);
  const breve = useBreve();

  // Los gastos que se repiten cada mes: si el mes pasado estaban y este no, se apuntan de un toque.
  // Sin esto el resultado del mes solo era real si alguien tecleaba el alquiler cada vez.
  useEffect(() => {
    if (!negocioId || customInicio || customFin) return;
    let vivo = true;
    const mesActual = startOfMonth(new Date()).getTime() === startOfMonth(mesSeleccionado).getTime();
    if (!mesActual) { setFijos([]); return; }
    (async () => {
      const anterior = subMonths(mesSeleccionado, 1);
      const { data, error } = await supabase.from('gastos').select('*')
        .eq('negocio_id', negocioId).eq('es_recurrente', true)
        .gte('fecha', startOfMonth(anterior).toISOString()).lte('fecha', endOfMonth(anterior).toISOString());
      if (!vivo) return;
      if (error) { reportarError(error, { origen: 'app', tipo: 'operativo' }); return; }
      const yaEsteMes = new Set(gastos.map((g) => `${g.concepto}|${g.categoria}`));
      setFijos(((data ?? []) as Gasto[]).filter((g) => !yaEsteMes.has(`${g.concepto}|${g.categoria}`)));
    })();
    return () => { vivo = false; };
  }, [negocioId, mesSeleccionado, gastos, customInicio, customFin]);

  const apuntarFijos = async () => {
    setApuntandoFijos(true);
    const { error } = await supabase.from('gastos').insert(fijos.map((g) => ({
      negocio_id: negocioId,
      concepto: g.concepto,
      categoria: g.categoria,
      importe_cents: g.importe_cents,
      fecha: new Date().toISOString(),
      es_recurrente: true,
      proveedor: g.proveedor ?? null,
      metodo_pago: g.metodo_pago ?? null,
      notas: g.notas ?? null,
    })));
    setApuntandoFijos(false);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      breve.mostrar(mensajeDeError(error, 'No se han podido apuntar.'), { error: true });
      return;
    }
    breve.mostrar('Gastos fijos apuntados');
    void cargarGastos();
    onGastosChange?.();
  };

  const handleBorrar = async (id: string) => {
    setBorrando(false);
    setAbierto(null);
    const { error } = await supabase.from('gastos').delete().eq('id', id);
    if (error) {
      reportarError(error, { origen: 'app', tipo: 'operativo' });
      breve.mostrar(mensajeDeError(error, 'No se ha podido borrar el gasto.'), { error: true });
      return;
    }
    breve.mostrar('Gasto borrado');
    void cargarGastos();
    onGastosChange?.();
  };

  const meses = Array.from({ length: 6 }, (_, i) => {
    const d = subMonths(new Date(), i);
    return { fecha: d, clave: format(d, 'yyyy-MM'), etiqueta: format(d, 'MMM', { locale: es }) };
  });

  const totalMes = gastos.reduce((acc, g) => acc + g.importe_cents, 0);
  const totalFijos = fijos.reduce((acc, g) => acc + g.importe_cents, 0);

  const porCategoria = (() => {
    const suma = new Map<string, number>();
    for (const g of gastos) suma.set(g.categoria, (suma.get(g.categoria) ?? 0) + g.importe_cents);
    return Array.from(suma.entries())
      .map(([categoria, valor]) => ({ id: categoria, etiqueta: etiquetaCategoria(categoria), valor }))
      .sort((a, b) => b.valor - a.valor);
  })();

  const abrirAlta = () => {
    setFormError('');
    setImporte('');
    setNuevoGasto({ categoria: 'otros', es_recurrente: false });
    setModalOpen(true);
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
        <Cifra grande etiqueta={`Gastado en ${format(mesSeleccionado, 'MMMM', { locale: es })}`} valor={formatEUR(totalMes)} nota={contar(gastos.length, 'gasto')} />
        <Boton tipo="tinta" onClick={abrirAlta}>Apuntar gasto</Boton>
      </div>

      {!(customInicio && customFin) ? (
        <div style={{ marginBottom: 16 }}>
          <Segmento
            etiqueta="Mes"
            valor={format(mesSeleccionado, 'yyyy-MM')}
            onCambio={(v) => { const m = meses.find((x) => x.clave === v); if (m) setMesSeleccionado(m.fecha); }}
            opciones={meses.map((m) => ({ valor: m.clave, etiqueta: m.etiqueta }))}
          />
        </div>
      ) : null}

      {fijos.length > 0 ? (
        <div style={{ marginBottom: 16 }}>
          <Aviso
            titulo={`Faltan ${contar(fijos.length, 'gasto fijo', 'gastos fijos')} de este mes`}
            texto={`${fijos.slice(0, 3).map((g) => g.concepto).join(', ')} · ${formatEUR(totalFijos, { decimales: 'auto' })}`}
            acciones={<Boton compacto onClick={apuntarFijos} disabled={apuntandoFijos}>Apuntarlos</Boton>}
          />
        </div>
      ) : null}

      {loading ? <Cargando /> : gastos.length === 0 ? (
        <Vacio titulo="Sin gastos este mes">Apúntalos aquí y Números podrá decirte cuánto has ganado de verdad.</Vacio>
      ) : (
        <>
          <Seccion titulo="En qué">
            <BarrasLista filas={porCategoria} formato={(c) => formatEUR(c, { decimales: 'auto' })} />
          </Seccion>
          <Seccion titulo="Apuntes">
            <Lista>
              {gastos.map((g) => (
                <Fila
                  key={g.id}
                  titulo={g.concepto}
                  detalle={[format(parseISO(g.fecha), 'd MMM', { locale: es }), etiquetaCategoria(g.categoria), g.proveedor, g.metodo_pago ? etiquetaMetodoPago(g.metodo_pago) : '', g.es_recurrente ? 'Fijo' : ''].filter(Boolean).join(' · ')}
                  valor={formatEUR(g.importe_cents, { decimales: 'auto' })}
                  onPress={() => setAbierto(g)}
                />
              ))}
            </Lista>
          </Seccion>
        </>
      )}

      {abierto ? (
        <Hoja
          titulo={abierto.concepto}
          detalle={format(parseISO(abierto.fecha), "d 'de' MMMM yyyy", { locale: es })}
          onCerrar={() => setAbierto(null)}
          pie={<Boton tipo="peligro" onClick={() => setBorrando(true)}>Borrar gasto</Boton>}
        >
          <Lista>
            <Fila titulo="Importe" valor={formatEUR(abierto.importe_cents)} />
            <Fila titulo="Categoría" valor={etiquetaCategoria(abierto.categoria)} />
            {abierto.proveedor ? <Fila titulo="Proveedor" valor={abierto.proveedor} /> : null}
            {abierto.metodo_pago ? <Fila titulo="Forma de pago" valor={etiquetaMetodoPago(abierto.metodo_pago)} /> : null}
            <Fila titulo="Se repite cada mes" valor={abierto.es_recurrente ? 'Sí' : 'No'} />
            {abierto.notas ? <Fila titulo="Notas" detalle={abierto.notas} /> : null}
          </Lista>
        </Hoja>
      ) : null}

      {abierto && borrando ? (
        <Dialogo
          titulo="Borrar este gasto"
          texto={`${abierto.concepto}, ${formatEUR(abierto.importe_cents)}. Queda registrado quién lo ha borrado.`}
          confirmar="Borrar gasto"
          peligro
          onConfirmar={() => void handleBorrar(abierto.id)}
          onCancelar={() => setBorrando(false)}
        />
      ) : null}

      {modalOpen ? (
        <Hoja
          titulo="Apuntar gasto"
          onCerrar={() => setModalOpen(false)}
          alta
          pie={(
            <>
              {formError ? <div className="n-error-texto" role="alert" style={{ marginBottom: 8 }}>{formError}</div> : null}
              <Boton tipo="principal" grande ancho onClick={handleGuardar} disabled={guardando}>
                {guardando ? 'Guardando…' : nuevoGasto.importe_cents ? `Apuntar ${formatEUR(nuevoGasto.importe_cents, { decimales: 'auto' })}` : 'Apuntar'}
              </Boton>
            </>
          )}
        >
          <Campo etiqueta="Concepto">
            <Entrada autoFocus value={nuevoGasto.concepto || ''} placeholder="Alquiler del local" onChange={(e) => setNuevoGasto({ ...nuevoGasto, concepto: e.target.value })} />
          </Campo>
          <div className="n-rejilla-2">
            <Campo etiqueta="Importe">
              <Entrada
                importe value={importe} placeholder="0"
                onChange={(e) => { setImporte(e.target.value); setNuevoGasto({ ...nuevoGasto, importe_cents: aCentimos(e.target.value) ?? 0 }); }}
                onBlur={() => { if (nuevoGasto.importe_cents) setImporte(centimosATexto(nuevoGasto.importe_cents)); }}
              />
            </Campo>
            <Campo etiqueta="Fecha">
              <Entrada
                type="date"
                value={nuevoGasto.fecha ? format(parseISO(nuevoGasto.fecha), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd')}
                onChange={(e) => e.target.value && setNuevoGasto({ ...nuevoGasto, fecha: new Date(`${e.target.value}T12:00:00`).toISOString() })}
              />
            </Campo>
          </div>
          {/* Las opciones salen de lib/gastos.ts: la misma lista que admite el CHECK de la tabla. */}
          <Campo etiqueta="Categoría">
            <Selector value={nuevoGasto.categoria} onChange={(e) => setNuevoGasto({ ...nuevoGasto, categoria: e.target.value as CategoriaGasto })}>
              {CATEGORIAS_GASTO.map((c) => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
            </Selector>
          </Campo>
          <div className="n-rejilla-2">
            <Campo etiqueta="Proveedor">
              <Entrada value={nuevoGasto.proveedor || ''} placeholder="Opcional" onChange={(e) => setNuevoGasto({ ...nuevoGasto, proveedor: e.target.value })} />
            </Campo>
            <Campo etiqueta="Forma de pago" ayuda={nuevoGasto.metodo_pago === 'efectivo' ? 'Se resta del cajón en el arqueo.' : undefined}>
              <Selector value={nuevoGasto.metodo_pago || ''} onChange={(e) => setNuevoGasto({ ...nuevoGasto, metodo_pago: (e.target.value || null) as MetodoPagoGasto | null })}>
                <option value="">Sin indicar</option>
                {METODOS_PAGO_GASTO.map((m) => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
              </Selector>
            </Campo>
          </div>
          <Campo etiqueta="Notas">
            <Entrada value={nuevoGasto.notas || ''} placeholder="Número de factura o lo que haga falta" onChange={(e) => setNuevoGasto({ ...nuevoGasto, notas: e.target.value })} />
          </Campo>
          <div className="n-fila" style={{ borderBottom: 0 }}>
            <span className="n-fila-principal">
              <span className="n-fila-titulo">Se repite cada mes</span>
              <span className="n-fila-detalle">El mes que viene te lo propondremos.</span>
            </span>
            <Interruptor etiqueta="Se repite cada mes" activo={!!nuevoGasto.es_recurrente} onCambio={(v) => setNuevoGasto({ ...nuevoGasto, es_recurrente: v })} />
          </div>
        </Hoja>
      ) : null}
      {breve.nodo}
    </>
  );
}

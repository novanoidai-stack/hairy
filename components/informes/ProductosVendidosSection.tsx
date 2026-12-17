import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { todasLasFilas } from '@/lib/datos/todasLasFilas';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { contar, formatEUR, formatNumero } from '@/lib/dinero';
import { BarrasLista } from '@/components/charts/Graficas.web';
import { Aviso, Boton, Cargando, Cifra, Cifras, Fila, Lista, Pliegue, Seccion, Vacio } from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

// ─────────────────────────────────────────────────────────────────────────────
// Sección "Productos vendidos" para la pestaña Informes.
//
// Lee el libro real de ventas (cobro_lineas tipo='producto' + cobros) en el
// periodo activo y muestra:
//   - KPIs globales (unidades, ingresos, ticket medio de producto)
//   - Ranking de productos más vendidos
//   - Desglose por profesional y por cliente
//   - Registro detallado (qué producto, a quién, en qué cita/venta suelta)
//
// Esto cubre la ausencia que teníamos: cobro_lineas era write-only (los RPC lo
// llenaban, pero ninguna pantalla lo leía). Ahora Informes es la fuente visible
// del registro de productos vendidos.
// ─────────────────────────────────────────────────────────────────────────────


const fmtEur = (cents: number) => formatEUR(cents, { decimales: 'auto' });

interface CobroConLineas {
  id: string;
  cobrado_at: string | null;
  profesional_id: string | null;
  cliente_id: string | null;
  cita_id: string | null;
  lineas: Array<{
    id: string;
    nombre: string;
    precio_cents: number;
    cantidad: number;
    ref_id: string | null;
  }>;
}

type CobroBase = { id: string; cobrado_at: string | null; profesional_id: string | null; cliente_id: string | null; cita_id: string | null };

interface Props {
  negocioId: string;
  desde: Date;
  hasta: Date;
  // Mapas para resolver nombres (ya cargados por la pantalla principal).
  clientesMap?: Map<string, { nombre: string; telefono?: string }>;
  profesionalesMap?: Map<string, { nombre: string }>;
}

export function ProductosVendidosSection({ negocioId, desde, hasta, clientesMap, profesionalesMap }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cobros, setCobros] = useState<CobroConLineas[]>([]);
  const [visibles, setVisibles] = useState(50);

  useEffect(() => {
    let cancelado = false;
    async function cargar() {
      if (!negocioId) return;
      setLoading(true);
      setError('');
      try {
        const base = await todasLasFilas<CobroBase>((a, b) => supabase
          .from('cobros')
          .select('id, cobrado_at, profesional_id, cliente_id, cita_id')
          .eq('negocio_id', negocioId)
          .eq('estado', 'completado')
          .gte('cobrado_at', desde.toISOString())
          .lte('cobrado_at', hasta.toISOString())
          .order('cobrado_at', { ascending: false })
          .range(a, b) as unknown as PromiseLike<{ data: CobroBase[] | null; error: unknown }>);
        if (base.error) throw base.error;

        // cobro_lineas no tiene negocio_id: se filtra por cobro, a tramos para no pasarse de URL.
        const ids = base.filas.map((c) => c.id);
        const tramos: string[][] = [];
        for (let i = 0; i < ids.length; i += 200) tramos.push(ids.slice(i, i + 200));
        const respuestas = await Promise.all(tramos.map((t) => supabase
          .from('cobro_lineas')
          .select('id, cobro_id, tipo, nombre, precio_cents, cantidad, ref_id')
          .in('cobro_id', t)
          .eq('tipo', 'producto')));
        const fallo = respuestas.find((r) => r.error)?.error;
        if (fallo) throw fallo;

        const lineasPorCobro = new Map<string, CobroConLineas['lineas']>();
        for (const l of respuestas.flatMap((r) => r.data ?? [])) {
          const arr = lineasPorCobro.get(l.cobro_id) ?? [];
          arr.push({ id: l.id, nombre: l.nombre, precio_cents: l.precio_cents, cantidad: l.cantidad, ref_id: l.ref_id });
          lineasPorCobro.set(l.cobro_id, arr);
        }
        if (!cancelado) {
          setCobros(base.filas
            .filter((c) => lineasPorCobro.has(c.id))
            .map((c) => ({ ...c, lineas: lineasPorCobro.get(c.id) ?? [] })));
        }
      } catch (err) {
        reportarError(err, { origen: 'app', tipo: 'operativo' });
        if (!cancelado) {
          setCobros([]);
          setError(mensajeDeError(err, 'No se han podido cargar los productos vendidos.'));
        }
      } finally {
        if (!cancelado) setLoading(false);
      }
    }
    void cargar();
    return () => { cancelado = true; };
  }, [negocioId, desde.toISOString(), hasta.toISOString()]);

  // ── Agregaciones ──────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    let unidades = 0;
    let ingresosCents = 0;
    const porProducto = new Map<string, { nombre: string; unidades: number; ingresosCents: number }>();
    const porProfesional = new Map<string, { unidades: number; ingresosCents: number }>();
    const porCliente = new Map<string, { unidades: number; ingresosCents: number }>();

    for (const cobro of cobros) {
      for (const l of cobro.lineas) {
        const importe = l.precio_cents * l.cantidad;
        unidades += l.cantidad;
        ingresosCents += importe;

        // Por producto (agrupa por ref_id si existe, si no por nombre).
        const claveProd = l.ref_id || `nombre:${l.nombre}`;
        const p = porProducto.get(claveProd) ?? { nombre: l.nombre, unidades: 0, ingresosCents: 0 };
        p.unidades += l.cantidad;
        p.ingresosCents += importe;
        porProducto.set(claveProd, p);

        // Por profesional.
        if (cobro.profesional_id) {
          const pr = porProfesional.get(cobro.profesional_id) ?? { unidades: 0, ingresosCents: 0 };
          pr.unidades += l.cantidad;
          pr.ingresosCents += importe;
          porProfesional.set(cobro.profesional_id, pr);
        }

        // Por cliente.
        if (cobro.cliente_id) {
          const cl = porCliente.get(cobro.cliente_id) ?? { unidades: 0, ingresosCents: 0 };
          cl.unidades += l.cantidad;
          cl.ingresosCents += importe;
          porCliente.set(cobro.cliente_id, cl);
        }
      }
    }

    const numCobrosConProducto = cobros.length;
    return {
      unidades,
      ingresosCents,
      ticketMedioCents: numCobrosConProducto > 0 ? Math.round(ingresosCents / numCobrosConProducto) : 0,
      numCobrosConProducto,
      rankingProductos: Array.from(porProducto.values()).sort((a, b) => b.ingresosCents - a.ingresosCents),
      rankingProfesionales: Array.from(porProfesional.entries())
        .map(([id, v]) => ({ id, ...v, nombre: profesionalesMap?.get(id)?.nombre ?? 'Sin profesional' }))
        .sort((a, b) => b.ingresosCents - a.ingresosCents),
      rankingClientes: Array.from(porCliente.entries())
        .map(([id, v]) => ({ id, ...v, nombre: clientesMap?.get(id)?.nombre ?? 'Cliente desconocido' }))
        .sort((a, b) => b.ingresosCents - a.ingresosCents),
    };
  }, [cobros, clientesMap, profesionalesMap]);

  const ventas = useMemo(() => cobros.flatMap((c) => c.lineas.map((l, i) => ({ c, l, clave: `${c.id}-${i}` }))), [cobros]);

  if (loading) return <Cargando />;
  if (error) return <Aviso tono="error" titulo={error} />;
  if (cobros.length === 0) {
    return <Vacio titulo="Sin productos vendidos en este periodo">Lo que vendas en una cita o suelto desde Caja aparecerá aquí.</Vacio>;
  }

  return (
    <>
      <Cifras>
        <Cifra grande etiqueta="Vendido" valor={fmtEur(stats.ingresosCents)} />
        <Cifra grande etiqueta="Unidades" valor={formatNumero(stats.unidades)} />
        <Cifra grande etiqueta="Por ticket" valor={fmtEur(stats.ticketMedioCents)} nota={contar(stats.numCobrosConProducto, 'ticket')} />
      </Cifras>

      <Seccion titulo="Más vendidos">
        <BarrasLista
          filas={stats.rankingProductos.slice(0, 8).map((p, i) => ({ id: String(i), etiqueta: p.nombre, nota: `${p.unidades} u.`, valor: p.ingresosCents }))}
          formato={fmtEur}
        />
      </Seccion>

      {stats.rankingProfesionales.length > 0 ? (
        <Seccion titulo="Quién los vende">
          <BarrasLista
            filas={stats.rankingProfesionales.slice(0, 8).map((p) => ({ id: p.id, etiqueta: p.nombre, nota: `${p.unidades} u.`, valor: p.ingresosCents }))}
            formato={fmtEur}
          />
        </Seccion>
      ) : null}

      <Seccion titulo="Registro de ventas">
        <Lista>
          {ventas.slice(0, visibles).map(({ c, l, clave }) => {
            const cliente = c.cliente_id ? clientesMap?.get(c.cliente_id)?.nombre : null;
            const prof = c.profesional_id ? profesionalesMap?.get(c.profesional_id)?.nombre : null;
            return (
              <Fila
                key={clave}
                titulo={`${l.cantidad > 1 ? `${l.cantidad} × ` : ''}${l.nombre}`}
                detalle={[
                  c.cobrado_at ? format(parseISO(c.cobrado_at), 'd MMM · H:mm', { locale: es }) : '',
                  cliente ?? voz('Sin clienta', 'Sin cliente'),
                  prof,
                  c.cita_id ? 'En cita' : 'Suelto',
                ].filter(Boolean).join(' · ')}
                valor={fmtEur(l.precio_cents * l.cantidad)}
              />
            );
          })}
        </Lista>
        {ventas.length > visibles ? (
          <div style={{ marginTop: 12 }}>
            <Boton ancho onClick={() => setVisibles((v) => v + 50)}>Ver más ({ventas.length - visibles})</Boton>
          </div>
        ) : null}
      </Seccion>

      {stats.rankingClientes.length > 0 ? (
        <div style={{ marginTop: 24 }}>
          <Pliegue titulo={voz('Clientas que más compran', 'Clientes que más compran')}>
            <Lista>
              {stats.rankingClientes.slice(0, 8).map((c) => (
                <Fila key={c.id} titulo={c.nombre} detalle={`${c.unidades} u.`} valor={fmtEur(c.ingresosCents)} />
              ))}
            </Lista>
          </Pliegue>
        </div>
      ) : null}
    </>
  );
}

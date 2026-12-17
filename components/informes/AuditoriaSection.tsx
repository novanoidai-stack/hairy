// Registro de auditoria: quien toco que y cuando.
//
// Los asientos los escriben triggers y RPC en el servidor (no el cliente), asi
// que no se pueden falsear desde la app:
//   - citas   / cambio_estado    -> trigger citas_audit_cambio_estado
//   - caja    / anulacion_cobro  -> RPC anular_cobro (exige motivo)
//   - caja    / gasto_modificado -> trigger gastos_audit_cambios
//   - caja    / gasto_eliminado  -> trigger gastos_audit_cambios
//
// Aqui solo se leen y se presentan en cristiano. La RPC ya restringe a
// owner/admin/direccion; si el rol no llega, devuelve no_autorizado y se dice.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { metaEstadoCita } from '@/lib/citasEstadoUi';
import { formatEUR } from '@/lib/dinero';
import { Aviso, Boton, Buscador, Cargando, Fila, Lista, Segmento, Vacio } from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

interface Props {
  desde: Date;
  hasta: Date;
  clientesMap?: Map<string, { nombre: string }>;
  profesionalesMap?: Map<string, { nombre: string }>;
}

interface Asiento {
  id: string;
  usuario_nombre: string | null;
  modulo: string;
  tipo_evento: string;
  detalles: any;
  created_at: string;
}

const PAGINA = 50;

// Como se lee cada tipo de evento. Lo que no este aqui se muestra en crudo pero
// legible, en vez de dejar un snake_case suelto en pantalla.
const ETIQUETA_EVENTO: Record<string, string> = {
  cambio_estado: 'Cambio de estado de cita',
  anulacion_cobro: 'Anulación de cobro',
  gasto_modificado: 'Gasto modificado',
  gasto_eliminado: 'Gasto eliminado',
};

const eur = (c: number | null | undefined) => formatEUR(c ?? 0);

export function AuditoriaSection({ desde, hasta, clientesMap, profesionalesMap }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [asientos, setAsientos] = useState<Asiento[]>([]);
  const [filtroModulo, setFiltroModulo] = useState<'todos' | 'citas' | 'caja'>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [visibles, setVisibles] = useState(PAGINA);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcErr } = await supabase.rpc('obtener_auditoria_historica', {
        p_desde: format(desde, 'yyyy-MM-dd'),
        p_hasta: format(hasta, 'yyyy-MM-dd'),
        p_modulo: null,
        p_limit: 1000,
      });
      if (rpcErr) throw rpcErr;
      const res = data as { ok?: boolean; error?: string; registros?: Asiento[] };
      if (!res?.ok) {
        setError(
          res?.error === 'no_autorizado'
            ? 'Solo dirección puede ver quién cambió qué.'
            : 'No se ha podido cargar el registro.',
        );
        setAsientos([]);
        return;
      }
      setAsientos(res.registros ?? []);
    } catch (err) {
      setError(mensajeDeError(err, 'No se ha podido cargar el registro.'));
    } finally {
      setLoading(false);
    }
  }, [desde, hasta]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    setVisibles(PAGINA);
  }, [filtroModulo, busqueda, asientos]);

  // Traduce un asiento a una frase que se entienda sin saber como esta hecho.
  const describir = useCallback(
    (a: Asiento): { titulo: string; detalle: string } => {
      const d = a.detalles ?? {};
      const cliente = d.cliente_id ? clientesMap?.get(d.cliente_id)?.nombre : null;
      const prof = d.profesional_id ? profesionalesMap?.get(d.profesional_id)?.nombre : null;

      if (a.tipo_evento === 'cambio_estado') {
        const antes = metaEstadoCita(d.estado_anterior).label;
        const ahora = metaEstadoCita(d.estado_nuevo).label;
        const cuando = d.inicio
          ? format(parseISO(d.inicio), "d MMM 'a las' HH:mm", { locale: es })
          : null;
        return {
          titulo: `${antes} → ${ahora}`,
          detalle: [
            cliente ? `Cita de ${cliente}` : 'Cita',
            prof ? `con ${prof}` : null,
            cuando,
            d.cobrada ? '(cobrada)' : null,
          ]
            .filter(Boolean)
            .join(' · '),
        };
      }

      if (a.tipo_evento === 'anulacion_cobro') {
        return {
          titulo: `Cobro anulado · ${eur(d.total_cents)}`,
          detalle: [
            d.metodo ? `Pagado por ${d.metodo}` : null,
            d.cobrado_at ? format(parseISO(d.cobrado_at), "d MMM yyyy", { locale: es }) : null,
            d.motivo ? `Motivo: ${d.motivo}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
        };
      }

      if (a.tipo_evento === 'gasto_modificado') {
        const antes = d.antes ?? {};
        const desp = d.despues ?? {};
        const cambios: string[] = [];
        if (antes.importe_cents !== desp.importe_cents) {
          cambios.push(`importe ${eur(antes.importe_cents)} → ${eur(desp.importe_cents)}`);
        }
        if (antes.concepto !== desp.concepto) cambios.push(`concepto «${antes.concepto}» → «${desp.concepto}»`);
        if (antes.categoria !== desp.categoria) cambios.push(`categoría ${antes.categoria} → ${desp.categoria}`);
        return {
          titulo: 'Gasto modificado',
          detalle: cambios.length ? cambios.join(' · ') : `${desp.concepto ?? ''}`.trim() || 'Sin cambios de importe',
        };
      }

      if (a.tipo_evento === 'gasto_eliminado') {
        return {
          titulo: `Gasto eliminado · ${eur(d.importe_cents)}`,
          detalle: [d.concepto, d.categoria].filter(Boolean).join(' · '),
        };
      }

      return {
        titulo: ETIQUETA_EVENTO[a.tipo_evento] ?? a.tipo_evento.replace(/_/g, ' '),
        detalle: '',
      };
    },
    [clientesMap, profesionalesMap],
  );

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return asientos.filter((a) => {
      if (filtroModulo !== 'todos' && a.modulo !== filtroModulo) return false;
      if (!q) return true;
      const { titulo, detalle } = describir(a);
      return [a.usuario_nombre, titulo, detalle].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [asientos, filtroModulo, busqueda, describir]);

  return (
    <>
      <p className="n-seccion-texto">Quién cambió qué y cuándo. Los apuntes los escribe el servidor: no se pueden editar ni borrar.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
        <Segmento
          etiqueta="Qué ver"
          valor={filtroModulo}
          onCambio={setFiltroModulo}
          opciones={[{ valor: 'todos', etiqueta: 'Todo' }, { valor: 'citas', etiqueta: 'Citas' }, { valor: 'caja', etiqueta: 'Caja y gastos' }]}
        />
        <Buscador valor={busqueda} onCambio={setBusqueda} placeholder={voz('Persona, clienta o motivo', 'Persona, cliente o motivo')} />
      </div>
      {loading ? <Cargando /> : error ? <Aviso tono="error" titulo={error} /> : filtrados.length === 0 ? (
        <Vacio>{asientos.length === 0 ? 'Aún no hay movimientos en este periodo.' : 'Ningún movimiento coincide con el filtro.'}</Vacio>
      ) : (
        <>
          <Lista>
            {filtrados.slice(0, visibles).map((a) => {
              const { titulo, detalle } = describir(a);
              return (
                <div key={a.id} className="n-fila" style={{ alignItems: 'flex-start' }}>
                  <span className="n-fila-principal">
                    <span className="n-fila-titulo" style={{ whiteSpace: 'normal' }}>{titulo}</span>
                    {detalle ? <span className="n-fila-detalle" style={{ whiteSpace: 'normal' }}>{detalle}</span> : null}
                  </span>
                  <span className="n-t13 n-suave n-derecha" style={{ flexShrink: 0 }}>
                    {format(parseISO(a.created_at), 'd MMM · H:mm', { locale: es })}
                    {a.usuario_nombre ? <div>{a.usuario_nombre}</div> : null}
                  </span>
                </div>
              );
            })}
          </Lista>
          {filtrados.length > visibles ? (
            <div style={{ marginTop: 12 }}>
              <Boton ancho onClick={() => setVisibles((v) => v + PAGINA)}>Ver más ({filtrados.length - visibles})</Boton>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}

// Registro de tickets de venta.
//
// ANTES ESTO MENTIA: pintaba un QR que apuntaba a una URL inventada de la AEAT y
// un "hash" fabricado en el navegador con el id del cobro y Date.now() (o sea,
// que cambiaba en cada render), presentado como "Firma VeriFactu". Ahora todo lo
// que se ve sale de la tabla `tickets_verifactu`: numero de serie correlativo y
// huella SHA-256 encadenada con el ticket anterior, calculada en el servidor.
//
// Lo que sigue SIN ser: una factura remitida a la AEAT. No hay alta en VeriFactu
// ni QR de verificacion oficial. Es un registro interno inalterable, y la
// pantalla lo dice tal cual (regla 5 de CLAUDE.md: sin claims falsos).

import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { DESIGN_TOKENS as T } from '@/lib/designTokens';
import { mensajeDeError } from '@/lib/errores';
import { generarTicketPdf, descargarBlob } from '@/lib/caja/ticketPdf';
import { comoSePago, METODO_LABEL, regaloDe, type CobroDia } from '@/lib/caja/resumenDia';
import { todasLasFilas } from '@/lib/datos/todasLasFilas';
import { contar, formatEUR } from '@/lib/dinero';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { Aviso, Boton, Buscador, Cargando, Enlace, Fila, Hoja, Lista, Vacio } from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

interface Props {
  negocioId: string;
  desde: Date;
  hasta: Date;
  /** Para poner nombre a las ventas sueltas, que no pasan por una cita. */
  clientes: Map<string, { nombre: string }>;
  /** Lleva a completar los datos fiscales. */
  onAjustes: () => void;
}

interface TicketRow {
  cobro_id: string;
  cobrado_at: string | null;
  total_cents: number;
  propina_cents: number;
  descuento_cents: number;
  /** Su codigo; si pago una tarjeta regalo, ya escrito. */
  metodo: string;
  cliente: string | null;
  servicio: string | null;
  // Del ticket (puede faltar si la emision fallo)
  serie: string | null;
  numero: number | null;
  numero_factura: string | null;
  hash: string | null;
  hash_anterior: string | null;
  qr_url: string | null;
  formato_huella: string | null;
  estado_envio: string | null;
  fecha_emision: string | null;
  base_cents: number | null;
  cuota_cents: number | null;
  reconstruido: boolean;
}

interface Emisor {
  razon_social: string | null;
  nif: string | null;
  direccion_fiscal: string | null;
  cp_fiscal: string | null;
  poblacion_fiscal: string | null;
  nombre_publico: string | null;
  telefono: string | null;
}

const PAGINA = 50;
const eurCsv = (c: number) => (c / 100).toFixed(2);
const metodoDe = (m: string) => METODO_LABEL[m] ?? m;

type CobroCrudo = CobroDia & {
  id: string;
  cobrado_at: string | null;
  cliente_id: string | null;
  citas?: { clientes?: { nombre?: string | null } | null; servicios?: { nombre?: string | null } | null } | Array<{ clientes?: { nombre?: string | null } | null; servicios?: { nombre?: string | null } | null }> | null;
};

// `in` con mil ids no cabe en la URL de PostgREST: se pide a tramos.
async function porTramos<T>(ids: string[], pedir: (tramo: string[]) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const tramos: string[][] = [];
  for (let i = 0; i < ids.length; i += 200) tramos.push(ids.slice(i, i + 200));
  const respuestas = await Promise.all(tramos.map(pedir));
  return respuestas.flatMap((r) => r.data ?? []);
}

export function FacturasRegistroSection({ negocioId, desde, hasta, clientes, onAjustes }: Props) {
  const { isMobile } = useResponsive();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filas, setFilas] = useState<TicketRow[]>([]);
  const [emisor, setEmisor] = useState<Emisor | null>(null);
  const [lineasPorCobro, setLineasPorCobro] = useState<Record<string, any[]>>({});
  const [selected, setSelected] = useState<TicketRow | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [visibles, setVisibles] = useState(PAGINA);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      if (!negocioId) return;
      setLoading(true);
      setError('');
      try {
        const [cobrosRes, emisorRes] = await Promise.all([
          todasLasFilas<CobroCrudo>((a, b) => supabase
            .from('cobros')
            .select('id, cobrado_at, total_cents, propina_cents, descuento_cents, efectivo_cents, datafono_cents, online_cents, bizum_cents, metodo, estado, cliente_id, tarjetas_regalo_movimientos ( importe_cents ), citas!cobros_cita_id_fkey ( clientes ( nombre ), servicios ( nombre ) )')
            .eq('negocio_id', negocioId)
            .eq('estado', 'completado')
            .gte('cobrado_at', desde.toISOString())
            .lte('cobrado_at', hasta.toISOString())
            .order('cobrado_at', { ascending: false })
            .range(a, b) as unknown as PromiseLike<{ data: CobroCrudo[] | null; error: unknown }>),
          supabase
            .from('negocio_portal')
            .select('razon_social, nif, direccion_fiscal, cp_fiscal, poblacion_fiscal, nombre_publico, telefono')
            .eq('negocio_id', negocioId)
            .maybeSingle(),
        ]);
        if (cobrosRes.error) throw cobrosRes.error;
        if (cancelado) return;
        setEmisor((emisorRes.data as Emisor) ?? null);

        const cobros = cobrosRes.filas;
        const ids = cobros.map((c) => c.id);

        // Tickets y lineas se piden aparte: no cuelgan de `cobros` por FK navegable desde PostgREST.
        const [tickets, lineas] = await Promise.all([
          porTramos<any>(ids, (t) => supabase
            .from('tickets_verifactu')
            .select('cobro_id, serie, numero, hash, hash_anterior, fecha_emision, payload, qr_url, formato_huella, estado_envio, base_cents, cuota_cents')
            .in('cobro_id', t)),
          porTramos<any>(ids, (t) => supabase
            .from('cobro_lineas')
            .select('cobro_id, tipo, nombre, precio_cents, cantidad')
            .in('cobro_id', t)),
        ]);
        if (cancelado) return;

        const ticketPorCobro = new Map<string, any>(tickets.map((t) => [t.cobro_id, t]));
        const porCobro: Record<string, any[]> = {};
        lineas.forEach((l) => { (porCobro[l.cobro_id] ||= []).push(l); });
        setLineasPorCobro(porCobro);

        setFilas(cobros.map((c) => {
          const t = ticketPorCobro.get(c.id);
          const cita = Array.isArray(c.citas) ? c.citas[0] : c.citas;
          return {
            cobro_id: c.id,
            cobrado_at: c.cobrado_at,
            total_cents: c.total_cents ?? 0,
            propina_cents: c.propina_cents ?? 0,
            descuento_cents: c.descuento_cents ?? 0,
            metodo: regaloDe(c) > 0 ? comoSePago(c) : c.metodo ?? '',
            cliente: cita?.clientes?.nombre ?? (c.cliente_id ? clientes.get(c.cliente_id)?.nombre ?? null : null),
            servicio: cita?.servicios?.nombre ?? null,
            serie: t?.serie ?? null,
            numero: t?.numero ?? null,
            numero_factura: t?.payload?.numero_factura ?? null,
            hash: t?.hash ?? null,
            hash_anterior: t?.hash_anterior ?? null,
            qr_url: t?.qr_url ?? null,
            formato_huella: t?.formato_huella ?? null,
            estado_envio: t?.estado_envio ?? null,
            fecha_emision: t?.fecha_emision ?? null,
            base_cents: t?.base_cents ?? null,
            cuota_cents: t?.cuota_cents ?? null,
            reconstruido: t?.payload?.backfill === true,
          };
        }));
      } catch (err) {
        if (!cancelado) setError(mensajeDeError(err, 'No se han podido cargar los tickets.'));
      } finally {
        if (!cancelado) setLoading(false);
      }
    })();
    return () => { cancelado = true; };
  }, [negocioId, desde.toISOString(), hasta.toISOString(), clientes]);

  useEffect(() => { setVisibles(PAGINA); }, [busqueda, filas]);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return filas;
    return filas.filter((f) =>
      [f.numero_factura, f.cliente, f.servicio, metodoDe(f.metodo), f.hash]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [filas, busqueda]);

  const sinTicket = useMemo(() => filas.filter((f) => !f.hash).length, [filas]);
  const razonEmisor = emisor?.razon_social || emisor?.nombre_publico || local('Tu salón');
  const faltanDatosFiscales = !emisor?.nif || !emisor?.razon_social;

  const descargarCSV = () => {
    const filasCsv = [['Numero', 'Fecha', 'Cliente', 'Metodo', 'Importe EUR', 'Huella']];
    filtradas.forEach((f) => filasCsv.push([
      f.numero_factura ?? '',
      f.cobrado_at ? format(parseISO(f.cobrado_at), 'yyyy-MM-dd HH:mm:ss') : '',
      f.cliente ?? '',
      f.metodo,
      eurCsv(f.total_cents),
      f.hash ?? '',
    ]));
    const csv = filasCsv.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([`﻿${csv}\n`], { type: 'text/csv;charset=utf-8;' });
    descargarBlob(blob, `tickets_${format(desde, 'yyyy-MM-dd')}_${format(hasta, 'yyyy-MM-dd')}.csv`);
  };

  const descargarPdf = async (f: TicketRow) => {
    setGenerando(true);
    try {
      const lineas = (lineasPorCobro[f.cobro_id] ?? []).map((l: any) => ({
        nombre: l.nombre || (l.tipo === 'servicio' ? 'Servicio' : 'Producto'),
        precio_cents: l.precio_cents ?? 0,
        cantidad: l.cantidad ?? 1,
      }));
      const blob = await generarTicketPdf({
        razonSocial: razonEmisor,
        nif: emisor?.nif ?? null,
        direccionFiscal: emisor?.direccion_fiscal,
        cpFiscal: emisor?.cp_fiscal,
        poblacionFiscal: emisor?.poblacion_fiscal,
        telefono: emisor?.telefono,
        color: T.primary,
        numeroFactura: f.numero_factura ?? 'sin numero',
        fechaEmision: f.fecha_emision
          ? parseISO(f.fecha_emision)
          : f.cobrado_at
            ? parseISO(f.cobrado_at)
            : new Date(),
        clienteNombre: f.cliente,
        lineas: lineas.length
          ? lineas
          : [{ nombre: f.servicio || 'Venta', precio_cents: f.total_cents, cantidad: 1 }],
        totalCents: f.total_cents,
        propinaCents: f.propina_cents,
        descuentoCents: f.descuento_cents,
        metodo: f.metodo,
        hash: f.hash ?? '(sin registro)',
        hashAnterior: f.hash_anterior,
        qrUrl: f.qr_url,
        formatoHuella: f.formato_huella,
        reconstruido: f.reconstruido,
      });
      descargarBlob(blob, `ticket_${f.numero_factura ?? f.cobro_id.slice(0, 8)}.pdf`);
    } catch (err) {
      setError(mensajeDeError(err, 'No se ha podido generar el PDF del ticket.'));
    } finally {
      setGenerando(false);
    }
  };

  const lineasSel = selected ? lineasPorCobro[selected.cobro_id] ?? [] : [];

  return (
    <>
      <p className="n-seccion-texto">
        Cada cobro deja un ticket numerado con una huella encadenada al anterior: si se alterase uno, la cadena deja de cuadrar.
        Es tu libro de tickets. No se envía a la AEAT.
      </p>

      {faltanDatosFiscales ? (
        <div style={{ marginBottom: 10 }}>
          <Aviso tono="aviso" titulo={local('Faltan los datos fiscales del salón')} texto="Sin razón social y NIF, los tickets salen sin emisor." acciones={<Enlace onClick={onAjustes}>Completar</Enlace>} />
        </div>
      ) : null}
      {sinTicket > 0 ? (
        <div style={{ marginBottom: 10 }}>
          <Aviso tono="aviso" titulo={`${contar(sinTicket, 'cobro')} sin ticket emitido`} />
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Buscador valor={busqueda} onCambio={setBusqueda} placeholder={voz('Número, clienta, servicio o huella', 'Número, cliente, servicio o huella')} />
        </div>
        {filtradas.length > 0 ? <Boton onClick={descargarCSV}>Descargar</Boton> : null}
      </div>

      {loading ? <Cargando /> : error ? <Aviso tono="error" titulo={error} /> : filtradas.length === 0 ? (
        <Vacio>{filas.length === 0 ? 'No hay cobros en este periodo.' : 'Ningún ticket coincide con la búsqueda.'}</Vacio>
      ) : isMobile ? (
        <Lista>
          {filtradas.slice(0, visibles).map((f) => (
            <Fila
              key={f.cobro_id}
              titulo={f.cliente ?? 'Venta directa'}
              detalle={[f.numero_factura ?? 'Sin emitir', f.cobrado_at ? format(parseISO(f.cobrado_at), 'd MMM · H:mm', { locale: es }) : '', metodoDe(f.metodo)].filter(Boolean).join(' · ')}
              valor={formatEUR(f.total_cents)}
              onPress={() => setSelected(f)}
            />
          ))}
        </Lista>
      ) : (
        <div className="n-tabla-marco">
          <table className="n-tabla">
            <thead>
              <tr>
                <th>Número</th>
                <th>Fecha</th>
                <th>{voz('Clienta', 'Cliente')}</th>
                <th>Método</th>
                <th className="n-derecha">Importe</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, visibles).map((f) => (
                <tr key={f.cobro_id} className="n-tabla-fila" onClick={() => setSelected(f)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(f); }}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {f.numero_factura ?? 'Sin emitir'}
                    {f.reconstruido ? <span className="n-t12 n-suave"> · reconstruido</span> : null}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{f.cobrado_at ? format(parseISO(f.cobrado_at), 'd MMM yyyy · H:mm', { locale: es }) : '—'}</td>
                  <td>
                    {f.cliente ?? 'Venta directa'}
                    {f.servicio ? <span className="n-t13 n-suave"> · {f.servicio}</span> : null}
                  </td>
                  <td>{metodoDe(f.metodo)}</td>
                  <td className="n-derecha">{formatEUR(f.total_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtradas.length > visibles ? (
        <div style={{ marginTop: 12 }}>
          <Boton ancho onClick={() => setVisibles((v) => v + PAGINA)}>Ver más ({filtradas.length - visibles})</Boton>
        </div>
      ) : null}

      {selected ? (
        <Hoja
          titulo={selected.numero_factura ?? 'Sin número'}
          detalle={selected.cobrado_at ? format(parseISO(selected.cobrado_at), "d 'de' MMMM yyyy 'a las' H:mm", { locale: es }) : undefined}
          onCerrar={() => setSelected(null)}
          pie={<Boton tipo="tinta" grande ancho onClick={() => void descargarPdf(selected)} disabled={generando}>{generando ? 'Generando…' : 'Descargar PDF'}</Boton>}
        >
          <div className="n-t13 n-suave" style={{ marginBottom: 12 }}>
            {[razonEmisor, emisor?.nif ? `NIF ${emisor.nif}` : ''].filter(Boolean).join(' · ')}
            {emisor?.direccion_fiscal || emisor?.poblacion_fiscal ? (
              <div>{[emisor?.direccion_fiscal, [emisor?.cp_fiscal, emisor?.poblacion_fiscal].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</div>
            ) : null}
          </div>

          <Lista>
            {selected.cliente ? <Fila titulo={voz('Clienta', 'Cliente')} valor={selected.cliente} /> : null}
            {lineasSel.length === 0 ? <Fila titulo="Sin desglose de líneas" /> : lineasSel.map((l: any, i: number) => (
              <Fila key={i} titulo={`${(l.cantidad ?? 1) > 1 ? `${l.cantidad} × ` : ''}${l.nombre}`} valor={formatEUR((l.precio_cents ?? 0) * (l.cantidad ?? 1))} />
            ))}
            {lineasSel.some((l: any) => /\(bono\)/i.test(l.nombre || '')) ? <Fila titulo="Servicio cubierto por bono" valor={formatEUR(0)} /> : null}
            {selected.descuento_cents > 0 ? <Fila titulo="Descuento" valor={`−${formatEUR(selected.descuento_cents)}`} /> : null}
            {selected.propina_cents > 0 ? <Fila titulo="Propina" valor={formatEUR(selected.propina_cents)} /> : null}
            {selected.base_cents != null ? <Fila titulo="Base imponible" valor={formatEUR(selected.base_cents)} /> : null}
            {selected.cuota_cents != null ? <Fila titulo="Cuota" valor={formatEUR(selected.cuota_cents)} /> : null}
            <Fila titulo={<strong className="n-fuerte">Total</strong>} valor={<strong className="n-fuerte">{formatEUR(selected.total_cents)}</strong>} />
            <Fila titulo="Forma de pago" valor={metodoDe(selected.metodo)} />
          </Lista>

          <div style={{ marginTop: 16 }}>
            <div className="n-t13 n-fuerte">Huella</div>
            {selected.hash ? (
              <>
                <div className="n-t12 n-suave" style={{ wordBreak: 'break-all', marginTop: 4 }}>{selected.hash}</div>
                {selected.hash_anterior ? <div className="n-t12 n-pista" style={{ wordBreak: 'break-all', marginTop: 4 }}>Enlaza con {selected.hash_anterior}</div> : null}
                {selected.reconstruido ? <div className="n-t12 n-suave" style={{ marginTop: 6 }}>Reconstruida después del cobro: este ticket no se emitió en el momento.</div> : null}
              </>
            ) : <div className="n-t13 n-suave" style={{ marginTop: 4 }}>Este cobro no tiene ticket emitido.</div>}
            <p className="n-t12 n-pista" style={{ margin: '10px 0 0' }}>Comprobante sin valor fiscal: no se ha remitido a la AEAT.</p>
          </div>
        </Hoja>
      ) : null}
    </>
  );
}

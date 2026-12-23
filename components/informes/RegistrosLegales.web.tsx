// Los registros: lo que hay que poder enseñar, separado de la lectura del negocio. Tickets, caja dia
// a dia, productos vendidos, jornada y quien toco que. El libro de tickets y la jornada son legales:
// aqui solo se consultan y se descargan.
import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { formatEUR } from '@/lib/dinero';
import { Boton, Segmento, Vacio } from '@/components/numeros/kit.web';
import { FacturasRegistroSection } from '@/components/informes/FacturasRegistroSection';
import { ProductosVendidosSection } from '@/components/informes/ProductosVendidosSection';
import { ControlHorarioSection } from '@/components/informes/ControlHorarioSection.web';
import { AuditoriaSection } from '@/components/informes/AuditoriaSection';
import { descargarCajaDiariaCsv, type DiaCaja } from '@/components/informes/exportarInforme.web';
import { porFormaDePago } from '@/lib/caja/resumenDia';
import type { CobroInforme } from '@/lib/informes/lecturaNegocio';

type Registro = 'tickets' | 'caja' | 'productos' | 'jornada' | 'cambios';

export function RegistrosLegales({ negocioId, desde, hasta, cobros, clientes, profesionales, isMobile, onAjustes }: {
  negocioId: string;
  desde: Date;
  hasta: Date;
  cobros: CobroInforme[];
  clientes: Array<{ id: string; nombre: string }>;
  profesionales: Array<{ id: string; nombre: string; activo: boolean }>;
  isMobile: boolean;
  onAjustes: () => void;
}) {
  const [registro, setRegistro] = useState<Registro>('tickets');
  const dias = useMemo<DiaCaja[]>(() => {
    const mapa = new Map<string, DiaCaja>();
    for (const c of cobros) {
      if (!c.cobrado_at) continue;
      // Dia del salon, no de Greenwich: un cobro a las 00:30 no es de ayer.
      const dia = format(new Date(c.cobrado_at), 'yyyy-MM-dd');
      const e = mapa.get(dia) ?? { fecha: dia, cobros: 0, totalCents: 0, efectivoCents: 0, tarjetaCents: 0, otrosCents: 0, regaloCents: 0, propinasCents: 0 };
      const pago = porFormaDePago(c);
      e.cobros += 1;
      e.totalCents += c.total_cents ?? 0;
      e.efectivoCents += pago.efectivoCents;
      e.tarjetaCents += pago.tarjetaCents;
      e.otrosCents += pago.onlineCents + pago.bizumCents;
      e.regaloCents += pago.regaloCents;
      e.propinasCents += c.propina_cents ?? 0;
      mapa.set(dia, e);
    }
    return Array.from(mapa.values()).sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [cobros]);

  // Quien no vende tarjetas regalo no tiene por que ver una columna a cero.
  const conRegalo = dias.some((d) => d.regaloCents > 0);
  const mapaClientes = useMemo(() => new Map(clientes.map((c) => [c.id, { nombre: c.nombre }])), [clientes]);
  const mapaProfesionales = useMemo(() => new Map(profesionales.map((p) => [p.id, { nombre: p.nombre }])), [profesionales]);

  return (
    <>
      <div style={{ marginBottom: 18 }}>
        <Segmento<Registro>
          etiqueta="Registro"
          valor={registro}
          onCambio={setRegistro}
          opciones={[
            { valor: 'tickets', etiqueta: 'Tickets' },
            { valor: 'caja', etiqueta: 'Caja' },
            { valor: 'productos', etiqueta: 'Productos' },
            { valor: 'jornada', etiqueta: 'Jornada' },
            { valor: 'cambios', etiqueta: 'Cambios' },
          ]}
        />
      </div>

      {registro === 'tickets' ? (
        <FacturasRegistroSection negocioId={negocioId} desde={desde} hasta={hasta} clientes={mapaClientes} onAjustes={onAjustes} />
      ) : null}

      {registro === 'caja' ? (
        dias.length === 0 ? <Vacio>Sin cobros en este periodo.</Vacio> : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 }}>
              <p className="n-seccion-texto" style={{ margin: 0 }}>Lo que entró cada día, por dónde entró.</p>
              <Boton compacto onClick={() => descargarCajaDiariaCsv(dias)}>Descargar</Boton>
            </div>
            <div className="n-tabla-marco">
              <table className="n-tabla">
                <thead>
                  <tr>
                    <th>Día</th>
                    <th className="n-derecha">Cobros</th>
                    <th className="n-derecha">Total</th>
                    <th className="n-derecha">Efectivo</th>
                    <th className="n-derecha">Tarjeta</th>
                    <th className="n-derecha">Bizum y online</th>
                    {conRegalo ? <th className="n-derecha">Tarjeta regalo</th> : null}
                    <th className="n-derecha">Propinas</th>
                  </tr>
                </thead>
                <tbody>
                  {dias.slice(0, 62).map((d) => (
                    <tr key={d.fecha}>
                      <td style={{ whiteSpace: 'nowrap' }}>{format(new Date(`${d.fecha}T12:00:00`), 'EEE d MMM', { locale: es })}</td>
                      <td className="n-derecha">{d.cobros}</td>
                      <td className="n-derecha n-fuerte">{formatEUR(d.totalCents)}</td>
                      <td className="n-derecha">{formatEUR(d.efectivoCents)}</td>
                      <td className="n-derecha">{formatEUR(d.tarjetaCents)}</td>
                      <td className="n-derecha">{formatEUR(d.otrosCents)}</td>
                      {conRegalo ? <td className="n-derecha">{formatEUR(d.regaloCents)}</td> : null}
                      <td className="n-derecha">{formatEUR(d.propinasCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : null}

      {registro === 'productos' ? (
        <ProductosVendidosSection
          negocioId={negocioId}
          desde={desde}
          hasta={hasta}
          clientesMap={mapaClientes as unknown as Map<string, { nombre: string; telefono?: string }>}
          profesionalesMap={mapaProfesionales}
        />
      ) : null}

      {registro === 'jornada' ? (
        <ControlHorarioSection
          profesionales={profesionales.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: p.nombre }))}
          isMobile={isMobile}
          customInicio={format(desde, 'yyyy-MM-dd')}
          customFin={format(hasta, 'yyyy-MM-dd')}
        />
      ) : null}

      {registro === 'cambios' ? <AuditoriaSection desde={desde} hasta={hasta} clientesMap={mapaClientes} profesionalesMap={mapaProfesionales} /> : null}
    </>
  );
}

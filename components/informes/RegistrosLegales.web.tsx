// Los registros: lo que hay que poder enseñar, separado de la lectura del negocio. Tickets, caja dia
// a dia, productos vendidos, jornada y quien toco que. El libro de tickets y la jornada son legales:
// aqui solo se consultan y se descargan.
import { useMemo } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { formatEUR } from '@/lib/dinero';
import { Enlace, Seccion, Vacio } from '@/components/numeros/kit.web';
import { FacturasRegistroSection } from '@/components/informes/FacturasRegistroSection';
import { ProductosVendidosSection } from '@/components/informes/ProductosVendidosSection';
import { ControlHorarioSection } from '@/components/informes/ControlHorarioSection.web';
import { AuditoriaSection } from '@/components/informes/AuditoriaSection';
import { descargarCajaDiariaCsv, type DiaCaja } from '@/components/informes/exportarInforme.web';
import type { CobroInforme } from '@/lib/informes/lecturaNegocio';

export function RegistrosLegales({ negocioId, desde, hasta, cobros, clientes, profesionales, isMobile }: {
  negocioId: string;
  desde: Date;
  hasta: Date;
  cobros: CobroInforme[];
  clientes: Array<{ id: string; nombre: string }>;
  profesionales: Array<{ id: string; nombre: string; activo: boolean }>;
  isMobile: boolean;
}) {
  const dias = useMemo<DiaCaja[]>(() => {
    const mapa = new Map<string, DiaCaja>();
    for (const c of cobros) {
      if (!c.cobrado_at) continue;
      // Dia del salon, no de Greenwich: un cobro a las 00:30 no es de ayer.
      const dia = format(new Date(c.cobrado_at), 'yyyy-MM-dd');
      const e = mapa.get(dia) ?? { fecha: dia, cobros: 0, totalCents: 0, efectivoCents: 0, tarjetaCents: 0, otrosCents: 0, propinasCents: 0 };
      e.cobros += 1;
      e.totalCents += c.total_cents ?? 0;
      e.efectivoCents += c.efectivo_cents ?? 0;
      e.tarjetaCents += c.datafono_cents ?? 0;
      e.otrosCents += (c.online_cents ?? 0) + (c.bizum_cents ?? 0);
      e.propinasCents += c.propina_cents ?? 0;
      mapa.set(dia, e);
    }
    return Array.from(mapa.values()).sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [cobros]);

  const mapaClientes = useMemo(() => new Map(clientes.map((c) => [c.id, { nombre: c.nombre }])), [clientes]);
  const mapaProfesionales = useMemo(() => new Map(profesionales.map((p) => [p.id, { nombre: p.nombre }])), [profesionales]);

  return (
    <>
      <FacturasRegistroSection negocioId={negocioId} desde={desde} hasta={hasta} />

      <Seccion
        titulo="Caja día a día"
        accion={dias.length ? <Enlace neutro onClick={() => descargarCajaDiariaCsv(dias)}>Descargar</Enlace> : undefined}
      >
        {dias.length === 0 ? <Vacio>Sin cobros en este periodo.</Vacio> : (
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
                    <td className="n-derecha">{formatEUR(d.propinasCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      <ProductosVendidosSection
        negocioId={negocioId}
        desde={desde}
        hasta={hasta}
        clientesMap={mapaClientes as unknown as Map<string, { nombre: string; telefono?: string }>}
        profesionalesMap={mapaProfesionales}
      />
      <ControlHorarioSection
        profesionales={profesionales.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: p.nombre }))}
        isMobile={isMobile}
        customInicio={format(desde, 'yyyy-MM-dd')}
        customFin={format(hasta, 'yyyy-MM-dd')}
      />
      <AuditoriaSection desde={desde} hasta={hasta} clientesMap={mapaClientes} profesionalesMap={mapaProfesionales} />
    </>
  );
}

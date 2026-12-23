// Descargas de Numeros. El PDF es un documento imprimible en ventana nueva, con lo mismo que se lee
// en pantalla, para que el papel no contradiga a la app.
import { formatEUR, formatNumero, formatPct } from '@/lib/dinero';
import { etiquetaCanal } from '@/lib/informes/lecturaNegocio';
import { frasesPorQue, type DatosNumeros } from './VistasNumeros.web';
import { marcaActual } from '@/lib/negocio/marca';
import { voz } from '@/lib/negocio/voz';

const decimal = (cents: number | null | undefined) => ((cents ?? 0) / 100).toFixed(2).replace('.', ',');

function descargar(nombre: string, filas: Array<Array<string | number>>) {
  const texto = filas.map((f) => f.map((c) => {
    const s = String(c ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`﻿${texto}`], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type DiaCaja = {
  fecha: string;
  cobros: number;
  totalCents: number;
  efectivoCents: number;
  tarjetaCents: number;
  otrosCents: number;
  regaloCents: number;
  propinasCents: number;
};

export function descargarCajaDiariaCsv(dias: DiaCaja[]) {
  const filas: Array<Array<string | number>> = [['Fecha', 'Cobros', 'Total (EUR)', 'Efectivo (EUR)', 'Tarjeta (EUR)', 'Bizum y online (EUR)', 'Tarjeta regalo (EUR)', 'Propinas (EUR)']];
  dias.forEach((d) => filas.push([d.fecha, d.cobros, decimal(d.totalCents), decimal(d.efectivoCents), decimal(d.tarjetaCents), decimal(d.otrosCents), decimal(d.regaloCents), decimal(d.propinasCents)]));
  descargar('caja_diaria.csv', filas);
}

type CrudoCitas = {
  citas: Array<{ id: string; inicio: string; estado?: string | null; profesional_id?: string | null; servicio_id?: string | null; cliente_id?: string | null }>;
  profesionales: Array<{ id: string; nombre: string }>;
  servicios: Array<{ id: string; nombre: string; precio: number | null }>;
  clientes: Array<{ id: string; nombre: string }>;
};

export function descargarCitasCsv(c: CrudoCitas, etiqueta: string) {
  const pro = new Map(c.profesionales.map((p) => [p.id, p.nombre]));
  const srv = new Map(c.servicios.map((s) => [s.id, s]));
  const cli = new Map(c.clientes.map((x) => [x.id, x.nombre]));
  const filas: Array<Array<string | number>> = [['Fecha', 'Profesional', 'Servicio', voz('Clienta', 'Cliente'), 'Estado', 'Precio de catálogo (EUR)']];
  c.citas.forEach((x) => {
    const s = srv.get(x.servicio_id ?? '');
    filas.push([
      new Date(x.inicio).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }),
      pro.get(x.profesional_id ?? '') ?? '', s?.nombre ?? '', cli.get(x.cliente_id ?? '') ?? '', x.estado ?? '',
      String(s?.precio ?? 0).replace('.', ','),
    ]);
  });
  descargar(`citas_${etiqueta.replace(/\s+/g, '_')}.csv`, filas);
}

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]));

export function abrirInformePdf(d: DatosNumeros, etiqueta: string) {
  const eur = (c: number) => formatEUR(c, { decimales: 'nunca' });
  const { m } = d;
  const tabla = (titulo: string, filas: Array<[string, string]>) => (filas.length ? `<section><h2>${esc(titulo)}</h2><table>${filas.map(([a, b]) => `<tr><td>${esc(a)}</td><td class="n">${esc(b)}</td></tr>`).join('')}</table></section>` : '');
  const lista = (titulo: string, filas: string[]) => (filas.length ? `<section><h2>${esc(titulo)}</h2><table>${filas.map((f) => `<tr><td>${esc(f)}</td></tr>`).join('')}</table></section>` : '');
  const top = (r: Map<string, number>, nombre: (id: string) => string, tope = 10): Array<[string, string]> =>
    Array.from(r.entries()).sort((a, b) => b[1] - a[1]).slice(0, tope).map(([id, v]) => [nombre(id), eur(v)]);

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Números ${esc(etiqueta)}</title><style>
  *{box-sizing:border-box}body{margin:0;padding:32px;font:13px/1.45 -apple-system,BlinkMacSystemFont,Inter,Arial,sans-serif;color:#1d1d1f}
  h1{margin:0;font-size:28px;font-weight:600;letter-spacing:-.02em}.p{color:#6e6e73;margin:2px 0 24px}
  h2{margin:26px 0 6px;font-size:15px;font-weight:600}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid rgba(0,0,0,.08)}
  .n{text-align:right;font-variant-numeric:tabular-nums}.c{display:flex;gap:40px;flex-wrap:wrap}.c div{min-width:110px}.c small{display:block;color:#6e6e73}.c b{font-size:21px;font-weight:600}
  section{page-break-inside:avoid}footer{margin-top:28px;color:#6e6e73;font-size:11px}@page{margin:14mm}@media print{body{padding:0}}
  </style></head><body>
  <h1>Números</h1><div class="p">${esc(etiqueta)}</div>
  <div class="c">
    <div><small>Ingresos</small><b>${esc(eur(m.ingresosCents))}</b></div>
    <div><small>Citas hechas</small><b>${esc(formatNumero(m.citasHechas))}</b></div>
    <div><small>Ticket medio</small><b>${esc(m.ticketMedioCents != null ? eur(m.ticketMedioCents) : '—')}</b></div>
    <div><small>Ocupación</small><b>${esc(d.ocupacionPct != null ? formatPct(d.ocupacionPct) : '—')}</b></div>
    <div><small>Gastos apuntados</small><b>${esc(eur(d.gastosCents))}</b></div>
  </div>
  ${lista('Por qué', frasesPorQue(d))}
  ${lista('Qué hacer', d.acciones.map((a) => `${a.titulo}. ${a.detalle}`))}
  ${tabla('Por servicio', top(d.porServicio, d.nombreServicio))}
  ${tabla('Por profesional', top(d.porProfesional, d.nombreProfesional))}
  ${tabla(voz('Mejores clientas', 'Mejores clientes'), top(d.porClienta, d.nombreClienta))}
  ${tabla('Agenda', [
    ['Ausencias', String(m.ausencias)],
    ['Se ha dejado de ingresar por ausencias', eur(m.perdidoAusenciasCents)],
    ['Canceladas', String(m.canceladas)],
    ['Reposo aprovechado', d.reposoPct != null ? formatPct(d.reposoPct) : '—'],
    ['Hueco medio entre citas', d.huecoMin != null ? `${formatNumero(d.huecoMin)} min` : '—'],
    ...Array.from(d.reservas.porCanal.entries()).map(([c, n]): [string, string] => [`Reservas: ${etiquetaCanal(c)}`, String(n)]),
  ])}
  ${tabla(voz('Clientas', 'Clientes'), [
    [voz('Clientas nuevas', 'Clientes nuevos'), String(d.nuevas)],
    ['Volvieron una segunda vez', `${d.embudo.volvieron} (${formatPct(d.embudo.pctVuelven)})`],
    ['Vuelven cada', d.frecuencia.global.intervalos > 0 ? `${formatNumero(d.frecuencia.global.medianaDias)} días` : '—'],
    ['En riesgo', String(d.enRiesgo.length)],
  ])}
  <footer>${esc(marcaActual()?.nombre || 'Mecha')} · ${esc(new Date().toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' }))}</footer>
  </body></html>`;

  // Sin noopener: con esa bandera window.open devuelve null y no se puede escribir el documento.
  const ventana = window.open('', '_blank', 'width=900,height=1100');
  if (!ventana) return;
  ventana.document.open();
  ventana.document.write(html);
  ventana.document.close();
  ventana.focus();
  setTimeout(() => { try { ventana.print(); } catch { /* se puede imprimir a mano */ } }, 400);
}

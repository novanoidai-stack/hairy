// La ficha en PDF: ventana imprimible que el navegador guarda como PDF.
// Antes pedia cliente_fotos.url, que es null desde que el bucket es privado (fotos rotas), y la
// formula la sacaba de los campos antiguos de la cita, asi que salia vacia.
import { supabase } from '@/lib/supabase';
import { euros, type ClienteCartera } from './cartera';
import { esSimulacion, formulaEnUnaLinea, TIPOS_COLOR, type FichaColor, type FilaHistorial } from './ficha';
import { telefonoLegible } from './telefono';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export async function abrirFichaPdf(c: ClienteCartera, datos: { notas: string | null; salon: string | null; fichas: FichaColor[]; historial: FilaHistorial[] }): Promise<string | null> {
  const ventana = window.open('', '_blank');
  if (!ventana) return 'Activa las ventanas emergentes para sacar la ficha en PDF.';

  let fotos = '';
  const { data, error } = await supabase.from('cliente_fotos').select('storage_path').eq('cliente_id', c.id).order('created_at', { ascending: false }).limit(12);
  if (!error && data?.length) {
    const { data: firmadas } = await supabase.storage.from('cliente-fotos').createSignedUrls(data.map((f) => f.storage_path), 900);
    const urls = (firmadas ?? []).map((f) => f.signedUrl).filter(Boolean);
    if (urls.length) fotos = `<h2>Fotos</h2><div class="fotos">${urls.map((u) => `<img src="${esc(u)}" alt="" />`).join('')}</div>`;
  }

  const formulas = datos.fichas.filter((f) => !esSimulacion(f)).slice(0, 6)
    .map((f) => `<tr><td>${esc(new Date(f.created_at).toLocaleDateString('es-ES'))}</td><td>${esc(TIPOS_COLOR[f.tipo_servicio] ?? f.tipo_servicio)}</td><td>${esc(formulaEnUnaLinea(f))}</td></tr>`).join('');
  const visitas = datos.historial.slice(0, 40)
    .map((v) => `<tr><td>${esc(new Date(v.fecha).toLocaleDateString('es-ES'))}</td><td>${esc(v.titulo)}</td><td>${esc(v.profesional ?? '')}</td><td>${v.importeCents != null ? esc(euros(v.importeCents)) : ''}</td></tr>`).join('');
  const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const alergias = (c.alergias ?? '').trim();
  const notas = (datos.notas ?? '').trim();

  ventana.document.open();
  ventana.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ficha de ${esc(c.nombre)}</title><style>
    * { margin: 0; box-sizing: border-box; }
    body { font: 14px/1.45 -apple-system, BlinkMacSystemFont, Inter, "Helvetica Neue", Arial, sans-serif; color: #1d1d1f; padding: 32px; }
    h1 { font-size: 28px; font-weight: 600; letter-spacing: -.02em; }
    h2 { font-size: 15px; font-weight: 600; margin: 24px 0 6px; }
    .sub, .pie { color: #6e6e73; }
    .pie { margin-top: 28px; font-size: 12px; }
    .alerta { margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: #d70015; color: #fff; font-weight: 500; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 6px 8px 6px 0; border-bottom: 1px solid rgba(0,0,0,.08); vertical-align: top; }
    .fotos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .fotos img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; }
  </style></head><body>
    <h1>${esc(c.nombre)}</h1>
    <p class="sub">${esc([telefonoLegible(c.telefono), c.email].filter(Boolean).join(' · ') || 'Sin contacto')}</p>
    <p class="sub">${esc(c.visitas)} visitas${c.ticket_medio_cents ? ` · ${esc(euros(c.ticket_medio_cents))} por visita` : ''}</p>
    ${alergias ? `<p class="alerta">Alergias: ${esc(alergias)}</p>` : ''}
    ${formulas ? `<h2>Color</h2><table>${formulas}</table>` : ''}
    ${notas ? `<h2>Notas</h2><p style="white-space:pre-wrap">${esc(notas)}</p>` : ''}
    ${fotos}
    ${visitas ? `<h2>Visitas</h2><table>${visitas}</table>` : ''}
    <p class="pie">${esc(datos.salon ?? '')}${datos.salon ? ' · ' : ''}${esc(hoy)}</p>
  </body></html>`);
  ventana.document.close();
  ventana.focus();
  setTimeout(() => { try { ventana.print(); } catch { /* se puede imprimir a mano */ } }, 500);
  return null;
}

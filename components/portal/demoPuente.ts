// Puente con el recorrido guiado de demo.html. El portal se abre dentro de su iframe y ya no es la
// app, asi que escucha aqui lo mismo que escuchaba DemoZonaGlobal: `mecha-nav` para salir a otra
// pantalla y `mecha-demo` con `zona-<clave>` para iluminar una parte. El foco lo pinta demo.html
// con el rectangulo que le mandamos. Solo se carga embebido: una clienta nunca descarga esto.

const LATIDO_MS = 400;

export function conectarPuenteDemo(): void {
  let zona: string | null = null;
  let reloj: ReturnType<typeof setInterval> | null = null;

  const avisar = () => {
    if (!zona) return;
    const el = document.querySelector<HTMLElement>(`[data-demo="${zona}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.height <= 0) return;
    const margen = 10;
    window.parent.postMessage(
      { type: 'mecha-spotlight', rect: { top: r.top - margen, left: r.left - margen, width: r.width + margen * 2, height: r.height + margen * 2 } },
      window.location.origin,
    );
  };

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== window.location.origin) return;
    const d = e.data as { type?: string; route?: string; action?: string } | null;
    if (!d) return;
    if (d.type === 'mecha-nav' && typeof d.route === 'string' && !d.route.startsWith('/r/')) {
      window.location.assign(`/app${d.route.replace('/(tabs)', '')}?demo=1`);
      return;
    }
    if (d.type !== 'mecha-demo' || typeof d.action !== 'string') return;
    if (reloj) clearInterval(reloj);
    reloj = null;
    if (!d.action.startsWith('zona-')) {
      zona = null;
      window.parent.postMessage({ type: 'mecha-spotlight', rect: null }, window.location.origin);
      return;
    }
    zona = d.action.slice('zona-'.length);
    window.dispatchEvent(new CustomEvent('portal-demo', { detail: zona }));
    reloj = setInterval(avisar, LATIDO_MS);
    avisar();
  });
}

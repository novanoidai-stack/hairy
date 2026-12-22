// Lo que queda al terminar: el enlace para compartir y lo que falta. Este panel solo
// pinta. Lo montan la lista real (ListaInicio) y la vista previa con los mismos datos.
import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { textoParaCompartir } from '@/lib/inicio/salon';
import type { ItemFalta } from '@/lib/inicio/falta';
import { urlCorta } from '@/lib/negocio/enlaces';
import { Cruz, Flecha } from './piezas.web';
import './inicio.css';
import { local } from '@/lib/negocio/local';

export interface PropsPanel {
  titulo: string;
  enlace: string | null;
  nombreSalon: string;
  items: ItemFalta[];
  abierto: boolean;
  onAbrir: () => void;
  onCerrar: () => void;
  onItem: (i: ItemFalta) => void;
  onCompartido: () => void;
  onNoRecordar: () => void;
}

function svgDeQr(texto: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

export function PanelLista(p: PropsPanel) {
  const [copiado, setCopiado] = useState(false);
  const [verQr, setVerQr] = useState(false);
  const qr = useMemo(() => (verQr && p.enlace ? svgDeQr(p.enlace) : ''), [verQr, p.enlace]);
  const { abierto, onCerrar } = p;

  useEffect(() => {
    if (!abierto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [abierto, onCerrar]);

  if (!p.abierto) {
    if (p.items.length === 0) return null;
    return (
      <button type="button" className="i-pastilla" onClick={p.onAbrir} aria-label={`Lo que falta: ${p.items.length}`}>
        <span>Falta {p.items.length}</span>
      </button>
    );
  }

  const copiar = async () => {
    if (!p.enlace) return;
    try {
      await navigator.clipboard.writeText(p.enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
      p.onCompartido();
    } catch {
      window.prompt('Copia tu enlace', p.enlace);
    }
  };

  const whatsapp = () => {
    if (!p.enlace) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(textoParaCompartir(p.nombreSalon, p.enlace))}`, '_blank', 'noopener');
    p.onCompartido();
  };

  return (
    <aside className="i-panel" aria-label={local('Tu salón')}>
      <div className="i-panel-cabeza">
        <h2>{p.titulo}</h2>
        <button type="button" className="i-panel-cerrar" aria-label="Ocultar" onClick={p.onCerrar}><Cruz tam={14} /></button>
      </div>

      {p.enlace ? (
        <>
          <p className="i-panel-titulo">Tu enlace de reservas</p>
          <p className="i-url">{urlCorta(p.enlace)}</p>
          <div className="i-acciones">
            <button type="button" className="i-accion principal" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar enlace'}</button>
            <button type="button" className="i-accion" onClick={whatsapp}>WhatsApp</button>
            <button type="button" className="i-accion" aria-expanded={verQr} onClick={() => setVerQr((v) => !v)}>QR</button>
          </div>
          {qr ? <div className="i-qr" role="img" aria-label="Código QR de tu enlace" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
        </>
      ) : null}

      {p.items.length > 0 ? (
        <>
          <p className="i-panel-titulo">Lo que falta</p>
          <ul className="i-falta">
            {p.items.map((i, n) => (
              <li key={i.id}>
                <button type="button" className={`i-falta-item${n === 0 ? ' primero' : ''}`} onClick={() => p.onItem(i)}>
                  <span>{i.titulo}</span>
                  <Flecha />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="i-panel-pie" onClick={p.onNoRecordar}>No me lo recuerdes</button>
        </>
      ) : null}
    </aside>
  );
}

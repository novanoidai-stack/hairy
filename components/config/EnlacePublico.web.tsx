// Un enlace publico del negocio, listo para usar: se copia, se manda, se abre o se imprime su QR. Lo llevan
// las reservas y la tienda, y los dos reciben la direccion ya hecha (lib/negocio/enlaces.ts).
import { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { Btn } from '@/components/ui/SettingsAtoms';
import { BloqueQr } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';

function qrDe(url: string): string {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch {
    return '';
  }
}

export function EnlacePublico({ url, mensaje, abrir, textoQr, archivo }: {
  url: string;
  /** Lo que se manda, con el enlace dentro. */
  mensaje: string;
  abrir: string;
  textoQr: string;
  archivo: string;
}) {
  const { avisar } = useAjustes();
  const qr = useMemo(() => qrDe(url), [url]);
  // En un ordenador casi nunca hay con que compartir: ahi se dice a donde va.
  const conMenu = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copiar = () => {
    if (!navigator.clipboard) { avisar('No se pudo copiar. Cópialo a mano.'); return; }
    navigator.clipboard.writeText(url).then(() => avisar('Enlace copiado'), () => avisar('No se pudo copiar. Cópialo a mano.'));
  };

  const compartir = () => {
    if (!conMenu) { window.open(`https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener'); return; }
    navigator.share({ text: mensaje }).catch((e: unknown) => {
      // Cerrar el menu sin elegir tambien llega como fallo.
      if ((e as { name?: string } | null)?.name !== 'AbortError') avisar('No se pudo compartir. Copia el enlace.');
    });
  };

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Btn variant="soft" size="sm" onClick={copiar}>Copiar enlace</Btn>
        <Btn variant="soft" size="sm" onClick={compartir}>{conMenu ? 'Compartir' : 'Mandar por WhatsApp'}</Btn>
        <Btn variant="soft" size="sm" onClick={() => window.open(url, '_blank', 'noopener')}>{abrir}</Btn>
      </div>
      {qr ? <BloqueQr svg={qr} texto={textoQr} archivo={archivo} /> : null}
    </>
  );
}

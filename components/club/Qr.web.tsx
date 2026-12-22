// Un QR para leer de la pantalla. El fondo blanco y el margen van dentro del propio dibujo: en oscuro, sin
// ellos, hay camaras que no lo encuentran.
import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

export function Qr({ texto, etiqueta, lado = 240 }: { texto: string; etiqueta: string; lado?: number }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  }, [texto]);
  return (
    <div
      role="img" aria-label={etiqueta}
      style={{ width: lado, maxWidth: '100%', aspectRatio: '1 / 1', margin: '0 auto', borderRadius: 14, overflow: 'hidden' }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

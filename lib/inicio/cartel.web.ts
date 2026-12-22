// Cartel A4 con el QR de las reservas (o de otra pagina del negocio, con otra frase), para el escaparate o el
// mostrador. Lleva solo lo del salon: su nombre, su color y su enlace. En PDF porque se imprime igual en
// cualquier sitio.

import { local } from '../negocio/local';

function colorRgb(hex: string | null | undefined): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  const n = m ? parseInt(m[1], 16) : 0x1d1d1f;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export async function cartelDeReservas(d: { nombre: string; enlace: string; legible: string; color?: string | null; frase?: string }): Promise<Blob> {
  const [{ jsPDF }, { default: qrcode }] = await Promise.all([import('jspdf'), import('qrcode-generator')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const centro = 105;
  const tinta: [number, number, number] = [29, 29, 31];
  const suave: [number, number, number] = [110, 110, 115];

  doc.setFillColor(...colorRgb(d.color));
  doc.rect(0, 0, 210, 8, 'F');

  // El nombre baja de tamano hasta caber en dos lineas.
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...tinta);
  let cuerpo = 40;
  let lineas: string[] = [];
  do {
    doc.setFontSize(cuerpo);
    lineas = doc.splitTextToSize(d.nombre || local('Nuestro salón'), 170) as string[];
    cuerpo -= 2;
  } while (lineas.length > 2 && cuerpo > 18);
  doc.text(lineas, centro, 42, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(26);
  doc.text(d.frase ?? 'Reserva tu cita', centro, 84, { align: 'center' });

  // Correccion Q: aguanta un reflejo del escaparate o una esquina rozada.
  const qr = qrcode(0, 'Q');
  qr.addData(d.enlace);
  qr.make();
  const modulos = qr.getModuleCount();
  const lado = 112;
  const paso = lado / modulos;
  doc.setFillColor(...tinta);
  for (let f = 0; f < modulos; f++) {
    for (let c = 0; c < modulos; c++) {
      if (qr.isDark(f, c)) doc.rect(centro - lado / 2 + c * paso, 98 + f * paso, paso + 0.03, paso + 0.03, 'F');
    }
  }

  doc.setFontSize(17);
  doc.setTextColor(...suave);
  doc.text('Apunta con la cámara del móvil', centro, 230, { align: 'center' });
  doc.setFontSize(13);
  doc.text(d.legible, centro, 240, { align: 'center' });

  return doc.output('blob');
}

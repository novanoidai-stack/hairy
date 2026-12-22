// La imagen para historias: 1080 x 1920, con el rotulo y los colores del negocio.
//
// El rotulo y las cartas viven en otro origen. Puestos tal cual mancharian el lienzo y ya no se podria sacar la
// imagen: se bajan con fetch y se pintan desde la memoria.
//
// Se descarga aparte y no importa nada de lo comun: lo que comparte con las demas paginas les parte en mas trozos lo
// suyo, y la de reservar va justa de peso. Por eso los colores y las direcciones llegan ya hechos.

import { svgConTamano } from '@/lib/portal/svg';

const ANCHO = 1080;
const ALTO = 1920;
const CENTRO = ANCHO / 2;
const LETRA = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Helvetica Neue", Arial, sans-serif';

export interface Aspecto {
  nombre: string;
  logo: string | null;
  oscuro: boolean;
  acento: string;
  sobreAcento: string;
}

export interface Lamina {
  // «He ganado», «Me ha tocado»...
  arriba: string;
  dibujo: { tipo: 'ficha'; cuantas: string } | { tipo: 'vale'; nombre: string } | { tipo: 'carta'; imagen: string };
  debajo: string | null;
  // La frase pequena: de donde sale.
  pie: string;
  direccion: string;
}

async function bajar(src: string): Promise<HTMLImageElement> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const esSvg = /svg/.test(blob.type) || /\.svg(\?|$)/i.test(src);
  const url = URL.createObjectURL(esSvg ? new Blob([svgConTamano(await blob.text())], { type: 'image/svg+xml' }) : blob);
  try {
    return await new Promise((bien, mal) => {
      const img = new Image();
      img.onload = () => bien(img);
      img.onerror = () => mal(new Error('imagen'));
      img.src = url;
    });
  } finally {
    // Cargada, la imagen ya no necesita la direccion.
    URL.revokeObjectURL(url);
  }
}

/** Un texto centrado en las lineas que hagan falta. Devuelve donde acaba. */
function escribir(ctx: CanvasRenderingContext2D, texto: string, y: number, tam: number, peso: number, color: string, ancho = 860): number {
  ctx.font = `${peso} ${tam}px ${LETRA}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const lineas: string[] = [];
  for (const palabra of texto.split(' ')) {
    const junto = lineas.length ? `${lineas[lineas.length - 1]} ${palabra}` : palabra;
    if (lineas.length && ctx.measureText(junto).width <= ancho) lineas[lineas.length - 1] = junto;
    else lineas.push(palabra);
  }
  lineas.forEach((l, i) => ctx.fillText(l, CENTRO, y + i * tam * 1.14, ancho));
  return y + (lineas.length - 1) * tam * 1.14;
}

function caja(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ficha(ctx: CanvasRenderingContext2D, y: number, radio: number, cuerpo: string, raya: string, cuantas: string): void {
  ctx.save();
  ctx.translate(CENTRO, y);
  ctx.shadowColor = 'rgba(0,0,0,.35)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 34;
  ctx.fillStyle = cuerpo;
  ctx.beginPath();
  ctx.arc(0, 0, radio, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = raya;
  ctx.lineWidth = radio * 0.2;
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, radio * 0.895, (i * Math.PI) / 4 - 0.13, (i * Math.PI) / 4 + 0.13);
    ctx.stroke();
  }
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, radio * 0.74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = raya;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${radio * (cuantas.length > 4 ? 0.42 : 0.56)}px ${LETRA}`;
  ctx.fillText(cuantas, 0, radio * 0.02);
  ctx.restore();
}

/** El vale, sin su codigo: quien lo vea en una historia no lo puede gastar. */
function vale(ctx: CanvasRenderingContext2D, y: number, papel: string, tinta: string, nombre: string): void {
  const w = 760;
  const h = 460;
  const x = CENTRO - w / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 34;
  ctx.fillStyle = papel;
  // El papel y sus dos muescas van en un solo trazo: asi la sombra sale tambien por ellas.
  ctx.beginPath();
  const r = 44;
  const corte = y + h * 0.7;
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, corte, r);
  ctx.arc(x + w, corte, 32, -Math.PI / 2, Math.PI / 2, true);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, corte, r);
  ctx.arc(x, corte, 32, Math.PI / 2, -Math.PI / 2, true);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = tinta;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 5;
  ctx.setLineDash([16, 14]);
  ctx.beginPath();
  ctx.moveTo(x + 56, corte);
  ctx.lineTo(x + w - 56, corte);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  const tam = nombre.length > 24 ? 66 : 84;
  ctx.font = `700 ${tam}px ${LETRA}`;
  const dos = ctx.measureText(nombre).width > 620;
  escribir(ctx, nombre, y + h * 0.35 + (dos ? 0 : tam * 0.36), tam, 700, tinta, 620);
  // Donde iria el codigo, unas barras: se entiende que es un vale y no se puede copiar nada.
  ctx.fillStyle = tinta;
  let bx = CENTRO - 190;
  for (let i = 0; bx < CENTRO + 190; i++) {
    const ancho = 4 + ((i * 7) % 4) * 4;
    ctx.fillRect(bx, corte + 38, ancho, 62);
    bx += ancho + 6 + ((i * 5) % 3) * 4;
  }
  ctx.restore();
}

export async function dibujar({ nombre, logo, oscuro, acento, sobreAcento }: Aspecto, lamina: Lamina): Promise<Blob> {
  const lienzo = document.createElement('canvas');
  lienzo.width = ANCHO;
  lienzo.height = ALTO;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('sin lienzo');
  const tinta = oscuro ? '#F5F5F7' : '#1D1D1F';
  const segunda = oscuro ? '#A1A1A6' : '#6E6E73';
  ctx.fillStyle = oscuro ? '#0B0B0C' : '#FFFFFF';
  ctx.fillRect(0, 0, ANCHO, ALTO);

  // Sin rotulo (o si no baja) se escribe el nombre: la imagen sale igual.
  const rotulo = logo ? await bajar(logo).catch(() => null) : null;
  if (rotulo) {
    const k = Math.min(560 / rotulo.width, 190 / rotulo.height);
    ctx.drawImage(rotulo, CENTRO - (rotulo.width * k) / 2, 365 - (rotulo.height * k) / 2, rotulo.width * k, rotulo.height * k);
  } else {
    escribir(ctx, nombre, 385, 76, 700, tinta);
  }

  escribir(ctx, lamina.arriba, 600, 64, 600, tinta);
  const { dibujo } = lamina;
  let y = 1300;
  if (dibujo.tipo === 'ficha') {
    ficha(ctx, 960, 270, acento, sobreAcento, dibujo.cuantas);
    y = 1360;
  } else if (dibujo.tipo === 'vale') {
    vale(ctx, 740, acento, sobreAcento, dibujo.nombre);
  } else {
    const foto = await bajar(dibujo.imagen);
    const w = 470;
    const h = (w * foto.height) / foto.width;
    ctx.save();
    ctx.translate(CENTRO, 1000);
    ctx.rotate(-0.05);
    ctx.shadowColor = 'rgba(0,0,0,.4)';
    ctx.shadowBlur = 80;
    ctx.shadowOffsetY = 40;
    ctx.fillStyle = tinta;
    caja(ctx, -w / 2, -h / 2, w, h, 26);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    ctx.drawImage(foto, -w / 2, -h / 2, w, h);
    ctx.restore();
    y = 1450;
  }
  if (lamina.debajo) y = escribir(ctx, lamina.debajo, y, 64, 700, tinta) + 70;
  escribir(ctx, lamina.pie, y, 44, 500, segunda);
  // Ni arriba ni abajo del todo: ahi pone sus botones la red social.
  escribir(ctx, lamina.direccion, 1690, 42, 600, tinta);

  return new Promise((bien, mal) => lienzo.toBlob((b) => (b ? bien(b) : mal(new Error('sin imagen'))), 'image/png'));
}

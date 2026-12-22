/**
 * Un SVG con su ancho y su alto escritos, sacados de su viewBox. Los rotulos suelen venir sin ellos, y entonces
 * hay navegadores que en un lienzo los pintan a cero.
 */
export function svgConTamano(svg: string): string {
  const [etiqueta] = /<svg\b[^>]*>/i.exec(svg) ?? [];
  if (!etiqueta || /\swidth=/.test(etiqueta)) return svg;
  const caja = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(etiqueta);
  return caja ? svg.replace(etiqueta, etiqueta.replace(/<svg/i, `<svg width="${caja[1]}" height="${caja[2]}"`)) : svg;
}

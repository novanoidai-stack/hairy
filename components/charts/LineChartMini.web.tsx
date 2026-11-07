// La grafica de linea de los bloques de Chispa. Antes tenia su propio dibujo, con degradado de area
// y sombra de color; ahora es la misma linea que Numeros, para que hable igual en todas partes.
import { useMemo } from 'react';
import { GraficaLinea, type PuntoLinea } from './Graficas.web';

export interface LineChartMiniProps {
  serie: { fecha: Date; valor: number }[];
  /** Se ignora: las graficas van en tinta. Se mantiene para no tocar a quien lo pasa. */
  color?: string;
  fmt: (n: number) => string;
}

const corto = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const largo = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

export function LineChartMini({ serie, fmt }: LineChartMiniProps) {
  const puntos = useMemo<PuntoLinea[]>(() => {
    const paso = Math.max(1, Math.ceil(serie.length / 5));
    return serie.map((p, i) => ({
      eje: (i % paso === 0 && serie.length - 1 - i >= paso / 2) || i === serie.length - 1 ? corto.format(p.fecha) : '',
      titulo: largo.format(p.fecha),
      valor: p.valor,
    }));
  }, [serie]);

  if (serie.length === 0) return <div className="n-t13 n-suave">No hay datos para mostrar.</div>;
  return <GraficaLinea puntos={puntos} formato={fmt} alto={170} resumen="Evolución" />;
}

export default LineChartMini;

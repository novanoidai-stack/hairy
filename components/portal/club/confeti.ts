// Confeti en un lienzo que se pone encima de todo y se quita solo. Dura lo que una celebracion: dos segundos.

interface Papel {
  x: number;
  y: number;
  vx: number;
  vy: number;
  giro: number;
  vGiro: number;
  lado: number;
  color: string;
  redondo: boolean;
  edad: number;
}

const VIDA = 115;

/** `desde`: de donde sale, en tanto por uno de la pantalla. */
export function lanzarConfeti({ cuantos = 90, colores, desde = [0.5, 0.42] }: { cuantos?: number; colores: string[]; desde?: [number, number] }): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d');
  if (!ctx) return;
  const escala = Math.min(2, window.devicePixelRatio || 1);
  const ancho = window.innerWidth;
  const alto = window.innerHeight;
  lienzo.className = 'club-confeti';
  lienzo.setAttribute('aria-hidden', 'true');
  lienzo.width = ancho * escala;
  lienzo.height = alto * escala;
  // Un <dialog> abierto va por encima de toda la pagina: el confeti tiene que caer dentro.
  const abiertos = document.querySelectorAll('dialog[open]');
  (abiertos[abiertos.length - 1] ?? document.body).appendChild(lienzo);
  ctx.scale(escala, escala);

  const papeles: Papel[] = Array.from({ length: cuantos }, (_, i) => {
    const angulo = Math.random() * Math.PI * 2;
    const fuerza = 3 + Math.random() * 10;
    return {
      x: ancho * desde[0], y: alto * desde[1],
      vx: Math.cos(angulo) * fuerza, vy: Math.sin(angulo) * fuerza - 5.5,
      giro: Math.random() * 6, vGiro: (Math.random() - 0.5) * 0.45,
      lado: 4 + Math.random() * 6, color: colores[i % colores.length], redondo: i % 4 === 0, edad: -Math.floor(Math.random() * 8),
    };
  });

  let antes = performance.now();
  const paso = (ahora: number) => {
    // En pantallas de 120 Hz tiene que caer igual de deprisa que en las de 60.
    const k = Math.min(3, (ahora - antes) / 16.7);
    antes = ahora;
    ctx.clearRect(0, 0, ancho, alto);
    let vivos = 0;
    for (const p of papeles) {
      p.edad += k;
      if (p.edad > VIDA) continue;
      vivos++;
      if (p.edad < 0) continue;
      p.vy += 0.3 * k;
      p.vx *= 0.985 ** k;
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.giro += p.vGiro * k;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.giro);
      // El papel se ve mas o menos ancho segun como caiga.
      ctx.scale(1, p.redondo ? 1 : Math.abs(Math.cos(p.giro * 1.7)) * 0.8 + 0.2);
      ctx.globalAlpha = Math.min(1, (VIDA - p.edad) / 35);
      ctx.fillStyle = p.color;
      if (p.redondo) {
        ctx.beginPath();
        ctx.arc(0, 0, p.lado * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.lado / 2, -p.lado / 3, p.lado, p.lado * 0.62);
      }
      ctx.restore();
    }
    if (vivos) requestAnimationFrame(paso);
    else lienzo.remove();
  };
  requestAnimationFrame(paso);
}

/** Los colores del juego, y los de fuera de el: ahi manda el acento del negocio. */
export const DEL_JUEGO = ['#E8B84A', '#FFFFFF', '#A1A1A6'];
export function delNegocio(): string[] {
  const estilo = getComputedStyle(document.documentElement);
  return ['--acento', '--tinta-3', '--acento'].map((v) => estilo.getPropertyValue(v).trim() || '#86868B');
}

// La fisica del arrastre. El fantasma se mueve escribiendo su transform en el DOM dentro
// de un requestAnimationFrame, sin pasar por React: arrastrar con un setState por evento
// repintaba la agenda entera (tests/agenda-demo.spec.ts lo congela). React solo se entera
// cuando cambia el hueco de destino, cada 5 o 15 minutos de recorrido.
//
// DOS SISTEMAS DE COORDENADAS: con el zoom de texto de lib/tamanoTexto los rect y
// clientX llegan escalados, y lo que se compara con la rejilla son pixeles CSS. El
// cociente entre rect y offsetWidth da el factor exacto.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { ajustarAlReposo, reposoEn, type DecisionSuelta } from '@/lib/agenda/soltar';
import { minutoDePx, pxDeMinuto, type EscalaDia } from '@/lib/agenda/escala';
import { enDia, horaDe, minutosEnDia } from '@/lib/agenda/tiempo';
import { COLUMNA_SIN_ASIGNAR } from '@/lib/agenda/columnas';
import type { Solapamiento } from '@/lib/agenda/ajustes';

export interface DestinoArrastre {
  columna: number;
  profId: string;
  inicioMs: number;
  topPx: number;
  altoPx: number;
  /** Donde esta la columna: en la semana no todas miden lo mismo. */
  leftPx: number;
  anchoPx: number;
  enReposo: boolean;
  estado: 'ok' | 'aviso' | 'rechazo';
  texto: string;
}

interface Opciones {
  lienzoRef: RefObject<HTMLDivElement | null>;
  cuerpoRef: RefObject<HTMLDivElement | null>;
  raizRef: RefObject<HTMLDivElement | null>;
  /** En el mismo orden que los `.ag-col` del DOM. En la semana, cada una trae su dia. */
  columnas: { id: string; dia?: Date }[];
  escala: EscalaDia;
  pasoMin: number;
  dia: Date;
  citasDeDia: (dia: Date) => any[];
  solapamiento: Solapamiento;
  previsualizar: (cita: any, profId: string, inicioMs: number) => DecisionSuelta;
  soltar: (cita: any, profId: string, inicioMs: number) => void;
}

const MOVIMIENTO_MINIMO = 5;
const PULSACION_LARGA_MS = 320;

function textoDeDecision(d: DecisionSuelta, hora: string): { estado: DestinoArrastre['estado']; texto: string } {
  switch (d.tipo) {
    case 'ok':
    case 'sin_cambio':
      return { estado: 'ok', texto: d.tipo === 'ok' && d.enReposo ? `${hora} · en el reposo` : hora };
    case 'aviso_franja':
      return { estado: 'aviso', texto: `${hora} · ${d.motivo}` };
    case 'aviso_reposo':
      return { estado: 'aviso', texto: `${hora} · se pasa ${d.overflowMin} min` };
    case 'aviso_solape':
      return { estado: 'aviso', texto: `${hora} · encima de otra` };
    case 'alternativa':
      return { estado: 'rechazo', texto: d.overflowMin ? `Se pasa ${d.overflowMin} min del reposo` : 'No cabe' };
    default:
      return { estado: 'rechazo', texto: 'No cabe' };
  }
}

export function useArrastreCita(op: Opciones) {
  const ref = useRef(op);
  ref.current = op;
  const [arrastre, setArrastre] = useState<{ cita: any; ancho: number; alto: number; titulo: string } | null>(null);
  const [destino, setDestino] = useState<DestinoArrastre | null>(null);
  const fantasmaRef = useRef<HTMLDivElement | null>(null);
  const s = useRef<any>(null);
  // Tras arrastrar llega un click sobre la tarjeta que no debe abrirla.
  const hubo = useRef(false);

  const colocarFantasma = () => {
    const e = s.current;
    if (!e || e.frame != null) return;
    e.frame = requestAnimationFrame(() => {
      const a = s.current;
      if (!a) return;
      a.frame = null;
      if (fantasmaRef.current) {
        fantasmaRef.current.style.transform = `translate3d(${a.x / a.k - a.offX}px, ${a.y / a.k - a.offY}px, 0)`;
      }
    });
  };

  const calcular = useCallback(() => {
    const e = s.current;
    const o = ref.current;
    const cuerpo = o.cuerpoRef.current;
    if (!e?.activo || !cuerpo || o.columnas.length === 0) return;
    const r = cuerpo.getBoundingClientRect();
    const k = e.k;
    const relY = (e.y - r.top) / k - e.offY;
    // La columna se busca en el DOM: un dia plegado de la semana no mide como los demas.
    const nodos = cuerpo.querySelectorAll<HTMLElement>('.ag-col');
    let columna = nodos.length - 1;
    for (let i = 0; i < nodos.length; i++) {
      if (e.x < nodos[i].getBoundingClientRect().right) {
        columna = i;
        break;
      }
    }
    const nodo = nodos[columna];
    const prof = o.columnas[columna];
    if (!nodo || !prof || prof.id === COLUMNA_SIN_ASIGNAR) return;
    const rc = nodo.getBoundingClientRect();
    const dia = prof.dia ?? o.dia;
    const citasDia = o.citasDeDia(dia);

    const crudo = minutoDePx(o.escala, relY);
    const fino = Math.round(crudo / 5) * 5;
    const finoMs = enDia(dia, fino).getTime();
    const enReposo = o.solapamiento !== 'nunca' && !!reposoEn(finoMs, citasDia, prof.id, e.cita.id);
    const inicioMs = enReposo
      ? ajustarAlReposo(e.cita, finoMs, citasDia, prof.id, o.solapamiento)
      : enDia(dia, Math.round(crudo / o.pasoMin) * o.pasoMin).getTime();

    if (e.ultimo === `${columna}:${inicioMs}`) return;
    e.ultimo = `${columna}:${inicioMs}`;

    const decision = o.previsualizar(e.cita, prof.id, inicioMs);
    const { estado, texto } = textoDeDecision(decision, horaDe(inicioMs));
    const iniMin = minutosEnDia(inicioMs, dia);
    const finMin = iniMin + e.durMin;
    const topPx = pxDeMinuto(o.escala, iniMin);
    setDestino({
      columna,
      profId: prof.id,
      inicioMs,
      topPx,
      altoPx: Math.max(16, pxDeMinuto(o.escala, finMin) - topPx),
      leftPx: (rc.left - r.left) / k,
      anchoPx: rc.width / k,
      enReposo,
      estado,
      texto,
    });
  }, []);

  const activar = () => {
    const e = s.current;
    e.activo = true;
    hubo.current = true;
    setArrastre({ cita: e.cita, ancho: e.ancho, alto: e.alto, titulo: e.titulo });
    ref.current.raizRef.current?.classList.add('ag-arrastrando');
    const paso = () => {
      const a = s.current;
      const lienzo = ref.current.lienzoRef.current;
      if (!a?.activo || !lienzo) return;
      const r = lienzo.getBoundingClientRect();
      let dx = 0;
      let dy = 0;
      if (a.y < r.top + 64) dy = -9;
      else if (a.y > r.bottom - 36) dy = 9;
      if (a.x < r.left + 64) dx = -11;
      else if (a.x > r.right - 36) dx = 11;
      if (dx || dy) {
        lienzo.scrollBy(dx, dy);
        calcular();
      }
      a.auto = requestAnimationFrame(paso);
    };
    e.auto = requestAnimationFrame(paso);
  };

  const terminar = useCallback((confirmar: boolean) => {
    const e = s.current;
    if (!e) return;
    s.current = null;
    if (e.frame != null) cancelAnimationFrame(e.frame);
    if (e.auto != null) cancelAnimationFrame(e.auto);
    if (e.timer) clearTimeout(e.timer);
    e.limpiar?.();
    ref.current.raizRef.current?.classList.remove('ag-arrastrando');
    setArrastre(null);
    setDestino((d) => {
      if (confirmar && e.activo && d) {
        const o = ref.current;
        // Fuera del updater: un setState de otro componente aqui dentro avisa en consola.
        queueMicrotask(() => o.soltar(e.cita, d.profId, d.inicioMs));
      }
      return null;
    });
  }, []);

  const preparar = (cita: any, el: HTMLElement, x: number, y: number, titulo: string) => {
    const rect = el.getBoundingClientRect();
    const k = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
    return {
      cita,
      k,
      x,
      y,
      x0: x,
      y0: y,
      offX: (x - rect.left) / k,
      offY: (y - rect.top) / k,
      // En la semana una tarjeta puede medir 20 pixeles: el fantasma tiene que leerse.
      ancho: Math.max(rect.width / k, 140),
      alto: Math.max(Math.min(rect.height / k, 120), 30),
      durMin: (new Date(cita.fin).getTime() - new Date(cita.inicio).getTime()) / 60000,
      titulo,
      activo: false,
      frame: null,
      auto: null,
      timer: null,
      ultimo: '',
      limpiar: null as null | (() => void),
    };
  };

  const iniciarRaton = useCallback(
    (cita: any, e: React.MouseEvent<HTMLElement>, titulo: string) => {
      if (e.button !== 0) return;
      e.preventDefault();
      hubo.current = false;
      const estado = preparar(cita, e.currentTarget, e.clientX, e.clientY, titulo);
      s.current = estado;

      const mover = (ev: MouseEvent) => {
        const a = s.current;
        if (!a) return;
        a.x = ev.clientX;
        a.y = ev.clientY;
        if (!a.activo) {
          if (Math.abs(a.x - a.x0) <= MOVIMIENTO_MINIMO && Math.abs(a.y - a.y0) <= MOVIMIENTO_MINIMO) return;
          activar();
        }
        colocarFantasma();
        calcular();
      };
      const soltarRaton = () => terminar(true);
      const tecla = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') terminar(false);
      };
      const alScroll = () => calcular();
      window.addEventListener('mousemove', mover);
      window.addEventListener('mouseup', soltarRaton);
      document.addEventListener('keydown', tecla);
      window.addEventListener('scroll', alScroll, true);
      estado.limpiar = () => {
        window.removeEventListener('mousemove', mover);
        window.removeEventListener('mouseup', soltarRaton);
        document.removeEventListener('keydown', tecla);
        window.removeEventListener('scroll', alScroll, true);
      };
    },
    [calcular, terminar],
  );

  // En tactil, una pulsacion larga levanta la cita: deslizar sin mas tiene que seguir
  // moviendo la agenda. El listener no es pasivo para poder frenar el scroll una vez
  // levantada, cuando el navegador aun no lo ha empezado porque el dedo estaba quieto.
  const iniciarToque = useCallback(
    (cita: any, e: React.TouchEvent<HTMLElement>, titulo: string) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return;
      hubo.current = false;
      const el = e.currentTarget;
      const estado = preparar(cita, el, t.clientX, t.clientY, titulo);
      s.current = estado;

      const mover = (ev: TouchEvent) => {
        const a = s.current;
        const toque = ev.touches[0];
        if (!a || !toque) return;
        a.x = toque.clientX;
        a.y = toque.clientY;
        if (!a.activo) {
          if (Math.abs(a.x - a.x0) > 8 || Math.abs(a.y - a.y0) > 8) terminar(false);
          return;
        }
        ev.preventDefault();
        colocarFantasma();
        calcular();
      };
      const fin = () => terminar(true);
      el.addEventListener('touchmove', mover, { passive: false });
      el.addEventListener('touchend', fin);
      el.addEventListener('touchcancel', fin);
      estado.limpiar = () => {
        el.removeEventListener('touchmove', mover);
        el.removeEventListener('touchend', fin);
        el.removeEventListener('touchcancel', fin);
      };
      estado.timer = setTimeout(() => {
        const a = s.current;
        if (!a) return;
        activar();
        navigator.vibrate?.(10);
        colocarFantasma();
        calcular();
      }, PULSACION_LARGA_MS) as any;
    },
    [calcular, terminar],
  );

  useEffect(() => () => terminar(false), [terminar]);

  const ignorarClick = useCallback(() => {
    const v = hubo.current;
    hubo.current = false;
    return v;
  }, []);

  return { arrastre, destino, fantasmaRef, iniciarRaton, iniciarToque, ignorarClick };
}

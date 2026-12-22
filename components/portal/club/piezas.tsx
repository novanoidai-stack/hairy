// Piezas que usan varias partes del club.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { coloresDeAcento } from '@/lib/portal/acento';
import { diasHasta, type Gana, type Vale } from '@/lib/portal/club';
import type { TClub } from '@/lib/portal/textos/club';
import { ZONA_POR_DEFECTO } from '@/lib/portal/tiempo';
import { Icono, urlPropia } from '../ui';
import { useClub } from './contexto';

const TRAZOS = {
  inicio: 'M7 22 24 7l17 15v19H7z',
  mesa: 'M41 24a17 17 0 1 1-34 0 17 17 0 0 1 34 0ZM28 24a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM24 7v13M24 28v13M7 24h13M28 24h13',
  sobres: 'M12.5 14.6 29 11.7a3 3 0 0 1 3.5 2.4l3.8 21.7a3 3 0 0 1-2.4 3.4l-16.5 2.9a3 3 0 0 1-3.5-2.4L10.1 18a3 3 0 0 1 2.4-3.4ZM16 13.9 14.5 9.6a3 3 0 0 1 1.9-3.8l2.2-.8M35 20l3.5-9.6a3 3 0 0 0-1.8-3.8L26 3.5',
  premios: 'M8 18h32v8H8zM11 26h26v15H11zM24 18v23M24 18c-3-7-12-8-12-2 0 2 2 2 12 2ZM24 18c3-7 12-8 12-2 0 2-2 2-12 2Z',
  tienda: 'M9 16h30l-2.5 25h-25zM17 16v-3a7 7 0 0 1 14 0v3',
  suena: 'M8 18v12h7l10 8V10l-10 8zM31 18a8 8 0 0 1 0 12M35.5 13a15 15 0 0 1 0 22',
  callado: 'M8 18v12h7l10 8V10l-10 8zM32 19l10 10M42 19 32 29',
  compartir: 'M24 30V6M15 14l9-9 9 9M14 21h-4v20h28V21h-4',
  anadir: 'M10 8h28a2 2 0 0 1 2 2v28a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM24 17v14M17 24h14',
} as const;

export function IconoClub({ nombre, tam = 24 }: { nombre: keyof typeof TRAZOS; tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

/** Una ficha, del color del texto que la acompana. Las de colores solo existen dentro del juego. */
export function Ficha({ tam = 18 }: { tam?: number }) {
  return (
    <svg className="club-ficha" width={tam} height={tam} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="6.95 3" />
      <circle cx="12" cy="12" r="5" fill="currentColor" />
    </svg>
  );
}

const CANTO = 9;

/** La ficha del club, del color del negocio y con su icono. Con movimiento reducido no gira. */
export function Moneda({ imagen }: { imagen: string | null }) {
  return (
    <div className="club-moneda" aria-hidden="true">
      <div className="club-moneda-giro">
        {Array.from({ length: CANTO }, (_, i) => <i key={i} className="club-moneda-canto" style={{ '--z': i - (CANTO - 1) / 2 } as CSSProperties} />)}
        {['cara', 'cruz'].map((lado) => (
          <span key={lado} className={`club-moneda-lado club-moneda-${lado}`}>
            <span className="club-moneda-centro">{imagen ? <img src={urlPropia(imagen)} alt="" onError={(e) => e.currentTarget.remove()} /> : null}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Un numero que sube o baja contando hasta el que es. */
export function Cifra({ valor }: { valor: number }) {
  const { n, quieto } = useClub();
  const ref = useRef<HTMLSpanElement>(null);
  const visto = useRef(valor);
  // Se pinta una vez y despues lo cambia el efecto: si fuera pintando el valor, el nuevo se veria antes de contar.
  const [alLlegar] = useState(() => n(valor));
  useEffect(() => {
    const texto = ref.current?.firstChild as Text | null;
    if (!texto) return;
    const de = visto.current;
    const pon = (v: number) => {
      visto.current = v;
      texto.data = n(v);
    };
    if (de === valor || quieto) return pon(valor);
    let cuadro = 0;
    const empieza = performance.now();
    const dura = Math.min(1100, 320 + Math.abs(valor - de) * 3);
    const paso = (ahora: number) => {
      const k = Math.min(1, Math.max(0, (ahora - empieza) / dura));
      pon(k < 1 ? Math.round(de + (valor - de) * (1 - (1 - k) ** 3)) : valor);
      if (k < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor, quieto]);
  return <span ref={ref} className="club-cifra">{alLlegar}</span>;
}

/** El saldo, siempre a la vista. Al ganar, lo que entra sube un momento al lado. */
export function Saldo({ alTocar }: { alTocar?: () => void }) {
  const { estado, saldo, t, n } = useClub();
  const previo = useRef(estado.saldo);
  const [entra, setEntra] = useState<{ id: number; n: number } | null>(null);
  useEffect(() => {
    const mas = estado.saldo - previo.current;
    previo.current = estado.saldo;
    if (mas <= 0) return;
    setEntra({ id: Date.now(), n: mas });
    const reloj = setTimeout(() => setEntra(null), 1500);
    return () => clearTimeout(reloj);
  }, [estado.saldo]);
  const dentro = (
    <>
      <Ficha />
      <span aria-hidden="true"><Cifra valor={saldo} /></span>
      <span className="club-oculto">{t('tienes', { n: n(saldo) })}</span>
      {entra ? <span key={entra.id} className="club-entra" aria-hidden="true">+{n(entra.n)}</span> : null}
    </>
  );
  return alTocar ? <button type="button" className="club-saldo" onClick={alTocar}>{dentro}</button> : <span className="club-saldo">{dentro}</span>;
}

/**
 * Al cerrarse un dialogo, el navegador devuelve el foco al boton que lo abrio. Si ese boton ya no esta (era el ultimo
 * sobre), el foco se queda en la nada: quien va con teclado sigue desde el principio de la parte.
 */
function recogerFoco(): void {
  setTimeout(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('.club-cuerpo')?.focus({ preventScroll: true });
  });
}

/**
 * La sala a oscuras: lo que pasa aqui (la ruleta, un sobre, un vale recien hecho) se lleva la pantalla entera. Va
 * siempre en oscuro, tambien en un negocio claro, y por eso vuelve a calcular el acento. El saldo sigue a la vista.
 */
export function Escena({ abierta, titulo, alCerrar, cerrable = true, children }: {
  abierta: boolean;
  titulo: string;
  alCerrar: () => void;
  // Mientras gira la ruleta no hay nada que cerrar.
  cerrable?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const quitada = useRef(false);
  const { marca, t } = useClub();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Algun navegador antiguo no trae showModal: la escena se abre igual, sin atrapar el foco.
    if (abierta && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!abierta && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
      recogerFoco();
    }
  }, [abierta]);
  // Quien la quita de la pagina sin cerrarla antes tambien tiene que devolver el foco, y eso solo lo hace close().
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      quitada.current = true;
      if (d?.open && typeof d.close === 'function') d.close();
      recogerFoco();
    };
  }, []);
  const { acento, sobreAcento, acentoTexto } = coloresDeAcento(marca.color, true);
  return (
    <dialog
      ref={ref}
      className="club-escena"
      aria-label={titulo}
      style={{ '--acento': acento, '--sobre-acento': sobreAcento, '--acento-texto': acentoTexto } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !cerrable) e.preventDefault();
      }}
      onCancel={(e) => {
        if (!cerrable) e.preventDefault();
      }}
      onClose={() => {
        if (quitada.current) return;
        // Insistiendo con el gesto de atras, Android la cierra aunque se le diga que no: se vuelve a abrir.
        if (abierta && !cerrable) ref.current?.showModal();
        else alCerrar();
      }}
    >
      {abierta ? (
        <>
          <div className="club-escena-barra">
            {cerrable ? <button type="button" className="boton-icono" aria-label={t('cerrar')} onClick={alCerrar}><Icono nombre="cerrar" /></button> : <span />}
            <Saldo />
          </div>
          <div className="club-escena-cuerpo">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}

export function dia(iso: string, loc: string): string {
  return new Intl.DateTimeFormat(loc, { timeZone: ZONA_POR_DEFECTO, day: 'numeric', month: 'long' }).format(new Date(iso));
}

/** Hasta cuando vale algo, con las palabras de los ultimos dias. */
export function cuandoCaduca(iso: string, t: TClub, loc: string): string {
  const faltan = diasHasta(iso);
  if (faltan <= 0) return t('caduca_hoy');
  return faltan === 1 ? t('caduca_manana') : t('hasta', { fecha: dia(iso, loc) });
}

/** El codigo de un vale: grande para ensenarlo, y letra a letra para quien lo oye. */
function CodigoVale({ codigo }: { codigo: string }) {
  const { t } = useClub();
  return (
    <>
      <span className="vale-codigo" aria-hidden="true">{codigo}</span>
      <span className="club-oculto">{t('codigo_de', { codigo: codigo.split('').join(' ') })}</span>
    </>
  );
}

export function ValeCorto({ vale }: { vale: Vale }) {
  const { t, loc } = useClub();
  return (
    <li className="vale">
      <span className="vale-que">
        <span className="vale-nombre">{vale.nombre}</span>
        <span className="vale-fecha">{cuandoCaduca(vale.caduca, t, loc)}</span>
      </span>
      <span className="vale-talon"><CodigoVale codigo={vale.codigo} /></span>
    </li>
  );
}

export function ValeEntero({ vale }: { vale: Vale }) {
  const { t, loc, marca } = useClub();
  return (
    <div className="vale-entero">
      <div className="vale-mitad vale-arriba">
        <p>{marca.nombre}</p>
        <p className="vale-premio">{vale.nombre}</p>
      </div>
      <div className="vale-mitad vale-abajo">
        <CodigoVale codigo={vale.codigo} />
        <p>{cuandoCaduca(vale.caduca, t, loc)}</p>
      </div>
    </div>
  );
}

/** Como se ganan, con lo que da cada cosa. Lo que el negocio ha puesto a cero no sale. */
export function ListaGana({ gana, t, n }: { gana: Gana; t: TClub; n: (x: number) => string }) {
  const filas: { que: string; como?: string; da?: number }[] = [
    { que: t('g_euro'), como: t('g_euro_ej', { n: n(15 * gana.por_euro) }), da: gana.por_euro },
    { que: t('g_producto'), da: gana.por_euro_tienda },
    { que: t('g_reservar'), como: t('g_reservar_det'), da: gana.por_reservar },
    { que: t('g_amigo'), como: gana.amigo_nuevo ? t('g_amigo_det2', { n: n(gana.amigo_nuevo) }) : t('g_amigo_det'), da: gana.por_amigo },
    { que: t('g_bienvenida'), da: gana.bienvenida },
    ...(gana.sobres ? [{ que: t('g_sobre'), como: t('g_sobre_det') }] : []),
  ];
  return (
    <ul className="club-lista">
      {filas.filter((f) => f.da !== 0).map((f) => (
        <li key={f.que} className="club-linea">
          <span className="fila-texto">
            <span className="fila-titulo">{f.que}</span>
            {f.como ? <span className="fila-sub">{f.como}</span> : null}
          </span>
          {f.da ? <span className="club-cuanto">+{n(f.da)}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export const formato = (loc: string) => {
  // 'always': en espanol, 1.5 y no 1500. Los navegadores que no lo conocen lo leen como «si».
  const f = new Intl.NumberFormat(loc, { useGrouping: 'always' as unknown as boolean });
  return (x: number) => f.format(x);
};

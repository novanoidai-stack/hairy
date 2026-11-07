// Dia y hora en una sola pantalla: una tira de dias y las horas debajo. Lo usan la reserva, el
// cambio de cita y la reserva de grupo. Que dia y que hora son validos lo dice el servidor: aqui
// no se aplica ninguna regla de antelacion ni de horario.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useAjustes } from './base';
import { Boton, Icono, MensajeError } from './ui';
import { agruparPorFranja, horasCercanas, horasUnicas, mismoHueco, type Hueco } from '@/lib/portal/huecos';
import { claveDia, diferenciaDias, fmtDiaClave, fmtHora, hoyEnSalon, mayusculaInicial, sumarDias } from '@/lib/portal/tiempo';

// La tira va de hoy hasta el ultimo dia con hueco. Los dias sin hueco se ven apagados: tambien
// informan, y saltarselos haria creer que la semana tiene cuatro dias.
function diasDeLaTira(dias: string[], hoy: string): string[] {
  const ultimo = dias[dias.length - 1];
  const salida: string[] = [];
  for (let d = hoy; d <= ultimo; d = sumarDias(d, 1)) salida.push(d);
  return salida;
}

export function etiquetaDia(clave: string, hoy: string, t: ReturnType<typeof useAjustes>['t'], loc: string): string {
  const distancia = diferenciaDias(hoy, clave);
  if (distancia === 0) return t('hoy');
  if (distancia === 1) return t('manana_rel');
  return fmtDiaClave(clave, loc, { weekday: 'short' });
}

export function SelectorHora({ dias, horasDe, diaInicial, elegido, perdido, avisoPerdido, alElegir, alCambiarDia, recargar = 0 }: {
  dias: string[];
  horasDe: (dia: string) => Promise<Hueco[]>;
  diaInicial?: string | null;
  elegido?: Hueco | null;
  perdido?: Hueco | null;
  avisoPerdido?: string | null;
  alElegir: (h: Hueco, dia: string) => void;
  alCambiarDia?: (dia: string) => void;
  recargar?: number;
}) {
  const { t, loc, zona } = useAjustes();
  const hoy = useMemo(() => hoyEnSalon(zona), [zona]);
  const [dia, setDia] = useState<string>(diaInicial && dias.includes(diaInicial) ? diaInicial : dias[0]);
  const [horas, setHoras] = useState<Hueco[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const tira = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    setHoras(null);
    setFallo(false);
    horasDe(dia).then(
      (h) => {
        if (vivo) setHoras(horasUnicas(h));
      },
      () => {
        if (vivo) setFallo(true);
      },
    );
    return () => {
      vivo = false;
    };
  }, [dia, intento, recargar, horasDe]);

  // El dia elegido siempre a la vista. Sin mover la pagina: solo la tira.
  useEffect(() => {
    const cont = tira.current;
    const el = cont?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (cont && el) cont.scrollLeft = el.offsetLeft - cont.clientWidth / 2 + el.clientWidth / 2;
  }, [dia]);

  const cambiarDia = (d: string) => {
    setDia(d);
    alCambiarDia?.(d);
  };

  const dentro = useMemo(() => new Set(dias), [dias]);
  const fechaCompleta = (d: string) => mayusculaInicial(fmtDiaClave(d, loc, { weekday: 'long', day: 'numeric', month: 'long' }));
  const mover = (sentido: number) => tira.current?.scrollBy({ left: sentido * 320, behavior: 'smooth' });
  const siguiente = dias.find((d) => d > dia);
  const hayExpress = !!horas?.some((h) => h.en_reposo);
  const cercanas = perdido && horas ? horasCercanas(horas, perdido.slot) : [];
  // Ha cambiado la cesta y la hora de antes ya no cabe: se dice, no se borra sin avisar (H-14.2).
  const yaNoCabe = !!elegido && !perdido && !!horas && claveDia(elegido.slot, zona) === dia && !horas.some((h) => h.slot === elegido.slot);

  const botonHora = (h: Hueco, clave: string) => {
    const express = !!h.en_reposo;
    const titulo = express ? (h.reposo_disponible_min ? t('express_titulo_min', { min: h.reposo_disponible_min }) : t('express_titulo')) : undefined;
    return (
      <button key={clave} type="button" className={express ? 'hora hora-express' : 'hora'} title={titulo} aria-pressed={mismoHueco(h, elegido) || h.slot === elegido?.slot} onClick={() => alElegir(h, dia)}>
        <span>{fmtHora(h.slot, loc, zona)}</span>
        {express ? <span className="hora-etiqueta">{t('express')}</span> : null}
      </button>
    );
  };

  return (
    <div className="selector-hora" data-demo="portal-hora">
      {perdido && avisoPerdido ? <MensajeError>{avisoPerdido}</MensajeError> : null}
      {yaNoCabe ? <MensajeError>{t('hora_no_cabe')}</MensajeError> : null}

      <div className="tira-marco">
        <button type="button" className="tira-flecha" aria-label={t('dias_anteriores')} onClick={() => mover(-1)}><Icono nombre="izquierda" /></button>
        <div className="tira" ref={tira}>
          {diasDeLaTira(dias, hoy).map((d, i) => {
            const libre = dentro.has(d);
            // Al pasar de mes se dice: un 3 detras de un 30 no se explica solo.
            const mesNuevo = i > 0 && d.endsWith('-01');
            return (
              <Fragment key={d}>
                {mesNuevo ? <span className="tira-mes">{fmtDiaClave(d, loc, { month: 'short' })}</span> : null}
                <button type="button" className="dia" aria-pressed={d === dia} aria-label={fechaCompleta(d)} disabled={!libre} onClick={() => cambiarDia(d)}>
                  <span className="dia-semana">{etiquetaDia(d, hoy, t, loc)}</span>
                  <span className="dia-numero">{Number(d.slice(8))}</span>
                </button>
              </Fragment>
            );
          })}
        </div>
        <button type="button" className="tira-flecha" aria-label={t('dias_siguientes')} onClick={() => mover(1)}><Icono nombre="derecha" /></button>
      </div>

      <p className="dia-elegido">{fechaCompleta(dia)}</p>

      {fallo ? (
        <div className="sin-horas">
          <p>{t('fallo_horas')}</p>
          <Boton variante="secundario" onClick={() => setIntento((n) => n + 1)}>{t('reintentar')}</Boton>
        </div>
      ) : horas === null ? (
        <div className="horas" aria-hidden="true">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <i key={i} className="esq esq-hora" />)}</div>
      ) : horas.length === 0 ? (
        <div className="sin-horas">
          <p>{t('sin_horas_dia')}</p>
          {siguiente ? <Boton variante="secundario" onClick={() => cambiarDia(siguiente)}>{t('ver_dia', { dia: fmtDiaClave(siguiente, loc, { weekday: 'long', day: 'numeric' }) })}</Boton> : null}
        </div>
      ) : (
        <>
          {cercanas.length > 0 ? (
            <div className="franja">
              <h3>{t('hora_cercana')}</h3>
              <div className="horas">{cercanas.map((h) => botonHora(h, `c${h.slot}`))}</div>
            </div>
          ) : null}
          {agruparPorFranja(horas, zona).map((g) => (
            <div className="franja" key={g.franja}>
              <h3>{t(g.franja === 'manana' ? 'franja_manana' : g.franja === 'tarde' ? 'franja_tarde' : 'franja_noche')}</h3>
              <div className="horas">{g.horas.map((h) => botonHora(h, h.slot))}</div>
            </div>
          ))}
          {hayExpress ? <p className="nota leyenda"><i className="muestra-express" aria-hidden="true" />{t('express_leyenda')}</p> : null}
        </>
      )}
    </div>
  );
}

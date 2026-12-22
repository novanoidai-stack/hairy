// El mostrador: cambiar fichas por un vale. El vale sale en pantalla en el momento, y queda guardado en Inicio.

import { useState } from 'react';
import { estadoPremio, nuevaClave, type PendienteDe, type Premio, type Vale } from '@/lib/portal/club';
import { reportarErrorPortal } from '@/lib/portal/reportar';
import type { ClaveClub } from '@/lib/portal/textos/club';
import { Boton, Hoja } from '../ui';
import { delNegocio, lanzarConfeti } from './confeti';
import { useClub } from './contexto';
import { pedirJugada, useRetomar, useTurno } from './jugada';
import { canjear, esNegativa } from './llamadas';
import { Escena, Ficha, ValeEntero } from './piezas';
import { sonarVale, vibrar } from './sonido';

const FALLOS: Record<string, ClaveClub> = { premio: 'e_premio', por_persona: 'e_por_persona', agotado: 'e_agotado', saldo: 'e_saldo' };

function Fila({ premio, alElegir }: { premio: Premio; alElegir: () => void }) {
  const { saldo, t, n } = useClub();
  const como = estadoPremio(premio, saldo);
  const quedan = premio.quedan === null || como === 'agotado' ? null : premio.quedan === 1 ? t('queda_uno') : t('quedan', { n: n(premio.quedan) });
  return (
    <li className={como === 'puede' ? 'club-premio' : 'club-premio club-premio-lejos'}>
      <span className="fila-texto">
        <span className="fila-titulo">{premio.nombre}</span>
        {premio.detalle ? <span className="fila-sub">{premio.detalle}</span> : null}
        {quedan ? <span className="fila-sub club-quedan">{quedan}</span> : null}
      </span>
      <span className="club-precio"><Ficha tam={16} />{n(premio.fichas)}</span>
      {como === 'puede' ? (
        <button type="button" className="club-canjear" aria-label={t('p_canjear_por', { premio: premio.nombre, n: n(premio.fichas) })} onClick={alElegir}>{t('p_canjear')}</button>
      ) : (
        <span className="club-falta">{como === 'llevado' ? t('p_llevado') : como === 'agotado' ? t('agotado') : t('p_faltan', { n: n(premio.fichas - saldo) })}</span>
      )}
      {como === 'faltan' ? <span className="club-avance" aria-hidden="true"><i style={{ transform: `scaleX(${saldo / premio.fichas})` }} /></span> : null}
    </li>
  );
}

export function Premios() {
  const club = useClub();
  const { estado, saldo, t, n } = club;
  const [elegido, setElegido] = useState<Premio | null>(null);
  const [vale, setVale] = useState<Vale | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  // Un canje pedido que aun no ha contestado. Hasta saber que ha pasado solo se puede seguir con ese, con su misma clave:
  // empezar otro seria cobrar dos veces.
  const [enElAire, setEnElAire] = useState<PendienteDe<'canje'> | null>(null);
  const turno = useTurno(club);

  const entregar = (nuevo: Vale, saldoNuevo: number, premios: Premio[]) => {
    // Al repetir un canje que ya habia llegado, el vale puede estar ya en la lista.
    club.cambiar({ saldo: saldoNuevo, premios, vales: [nuevo, ...estado.vales.filter((v) => v.id !== nuevo.id)] });
    setElegido(null);
    setVale(nuevo);
    sonarVale();
    vibrar([20, 30, 40]);
    setTimeout(() => lanzarConfeti({ colores: delNegocio(), desde: [0.5, 0.4] }), 420);
  };

  const resolver = async (jugada: PendienteDe<'canje'>) => {
    if (!turno.tomar()) return;
    setPidiendo(true);
    setEnElAire(jugada);
    setError(null);
    let contesta = false;
    try {
      const r = await pedirJugada(club, jugada, () => canjear(club.llave, jugada.premio, jugada.clave), () => setError(t('sin_respuesta')));
      contesta = r !== null;
      if (!turno.sigue()) {
        // Se ha ido a otra parte antes de que llegara: el vale ya es suyo, y hay que decirle donde esta.
        if (r !== null && !esNegativa(r)) club.avisar(t('s_en_vales'));
        return;
      }
      if (r !== null) setEnElAire(null);
      if (r === null) setError(t('a_medias'));
      else if (esNegativa(r)) setError(t(FALLOS[r.error] ?? 'fallo'));
      else entregar(r.vale, r.saldo, r.premios);
    } catch (e) {
      reportarErrorPortal(e);
      setError(t('fallo'));
    }
    setPidiendo(false);
    turno.soltar();
    if (contesta) club.refrescar().catch(() => undefined);
  };
  useRetomar(club, 'canje', resolver);

  // Con uno en el aire, la hoja que se abre es la suya, se toque el premio que se toque.
  const hoja = elegido && enElAire ? estado.premios.find((p) => p.id === enElAire.premio) ?? null : elegido;
  const cortado = enElAire !== null && !pidiendo;
  const elegir = (premio: Premio | null) => {
    if (!enElAire) setError(null);
    setElegido(premio);
  };
  const cerrar = () => elegir(null);

  return (
    <>
      <section className="club-cabeza">
        <h1>{t('f_premios')}</h1>
        <p className="club-frase">{t('p_texto')}</p>
      </section>
      {(error || enElAire) && !hoja ? (
        <div className="aviso" role="alert">
          <p>{error ?? t('a_medias')}</p>
          {enElAire ? <Boton variante="enlace" cargando={pidiendo} onClick={() => resolver(enElAire)}>{t('reintentar')}</Boton> : null}
        </div>
      ) : null}
      <ul className="club-lista">
        {estado.premios.map((p) => <Fila key={p.id} premio={p} alElegir={() => elegir(p)} />)}
      </ul>
      <p className="club-reglas">{t('reglas')}</p>

      <Hoja abierta={hoja !== null} alCerrar={cerrar} titulo={hoja ? t('p_seguro', { n: n(hoja.fichas), premio: hoja.nombre }) : ''}>
        {hoja ? (
          <>
            <p className="club-frase">
              {t('p_seguro_texto', { m: n(Math.max(0, saldo - hoja.fichas)), d: estado.gana.vale_dias })} {hoja.por_persona === 1 ? t('p_uno_al_mes') : t('p_varios_al_mes', { n: hoja.por_persona })}
            </p>
            {error ? <p className="mensaje-error" role="alert">{error}</p> : null}
            <div className="acciones">
              <Boton cargando={pidiendo} onClick={() => resolver(enElAire ?? { tipo: 'canje', clave: nuevaClave(), premio: hoja.id })}>{cortado ? t('reintentar') : t('p_si', { n: n(hoja.fichas) })}</Boton>
              <Boton variante="enlace" disabled={pidiendo} onClick={cerrar}>{t(cortado ? 'cerrar' : 'p_no')}</Boton>
            </div>
          </>
        ) : null}
      </Hoja>

      <Escena abierta={vale !== null} titulo={t('p_vale')} alCerrar={() => setVale(null)}>
        {vale ? (
          <div className="club-celebra">
            <h2 role="status">{t('p_vale')}</h2>
            <ValeEntero vale={vale} />
            <p>{t('p_vale_texto')}</p>
            <div className="club-celebra-botones">
              <Boton onClick={() => setVale(null)}>{t('p_listo')}</Boton>
              <Boton variante="secundario" onClick={() => club.compartir({ que: 'canje', nombre: vale.nombre })}>{t('x_compartir')}</Boton>
            </div>
          </div>
        ) : null}
      </Escena>
    </>
  );
}

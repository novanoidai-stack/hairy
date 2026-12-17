// Todo lo que no es reservar: donde esta el salon, como llamarle y que dicen de el. Va en una hoja
// para no competir con la pregunta, que es a lo que ha venido la clienta.

import { useAjustes } from '../base';
import { BotonEnlace, Enlace, Estrella, Hoja } from '../ui';
import type { PortalInfo, ResenaItem, ResenaResumen } from '@/lib/reservaPublica';
import { barrasDistribucion } from '@/lib/portalResenas';
import { enlaceMapa } from '@/lib/portal/calendario';

function hace(iso: string, t: ReturnType<typeof useAjustes>['t'], loc: string): string {
  const dias = Math.round((Date.now() - new Date(iso).getTime()) / 86400000);
  if (dias < 1) return t('hace_hoy');
  if (dias === 1) return t('hace_ayer');
  if (dias < 7) return t('hace_dias', { n: dias });
  if (dias < 30) {
    const s = Math.floor(dias / 7);
    return s === 1 ? t('hace_semana') : t('hace_semanas', { n: s });
  }
  if (dias < 365) {
    const m = Math.floor(dias / 30);
    return m === 1 ? t('hace_mes') : t('hace_meses', { n: m });
  }
  return new Date(iso).toLocaleDateString(loc, { month: 'long', year: 'numeric' });
}

function Opinion({ r }: { r: ResenaItem }) {
  const { t, loc } = useAjustes();
  const meta = [r.servicio, hace(r.fecha, t, loc), r.verificada ? t('verificada') : null].filter(Boolean).join(' · ');
  return (
    <div className="opinion">
      <div className="opinion-cabeza">
        <span className="opinion-autor">{r.autor || t('anonimo')}</span>
        <span className="opinion-estrellas" role="img" aria-label={t('rs_estrellas', { n: r.puntuacion })}>
          {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= Math.round(r.puntuacion) ? '' : 'apagada'}><Estrella tam={13} /></span>)}
        </span>
      </div>
      <p className="opinion-meta">{meta}</p>
      {r.profesional ? <p className="opinion-meta">{t('atendido_por', { pro: r.profesional })}</p> : null}
      {r.comentario ? <p className="opinion-texto">{r.comentario}</p> : null}
    </div>
  );
}

export function HojaSalon({ abierta, alCerrar, info, resenas, slug, conResenas }: {
  abierta: boolean;
  alCerrar: () => void;
  info: PortalInfo;
  resenas: ResenaResumen | null;
  slug: string;
  conResenas: boolean;
}) {
  const { t, loc } = useAjustes();
  const n = info.negocio;
  const telefono = n.telefono?.replace(/[^\d+]/g, '');
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={n.nombre || t('salon_generico')}>
      {n.direccion ? (
        <div className="linea-info">
          <span>{[n.direccion, n.ciudad].filter(Boolean).join(', ')}</span>
          <Enlace href={enlaceMapa(n.direccion, n.ciudad)}>{t('como_llegar')}</Enlace>
        </div>
      ) : null}
      {telefono ? <div className="linea-info"><span>{n.telefono}</span><a href={`tel:${telefono}`}>{t('llamar')}</a></div> : null}
      {n.web ? <div className="linea-info"><span>{n.web.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}</span><Enlace href={/^https?:/i.test(n.web) ? n.web : `https://${n.web}`}>{t('abrir_web')}</Enlace></div> : null}
      <div className="linea-info"><span>{t('contactar')}</span><a href={`/app/contacto/${encodeURIComponent(slug)}`}>{t('escribir')}</a></div>

      {resenas && resenas.total > 0 ? (
        <div className="hoja-bloque">
          <h3>{t('opiniones')}</h3>
          <div className="nota-media">
            <b>{String(resenas.media).replace('.', loc.startsWith('es') ? ',' : '.')}</b>
            <div className="barras" aria-hidden="true">
              {barrasDistribucion(resenas.distribucion, resenas.total).map((b) => (
                <div className="barra-nota" key={b.star}><span>{b.star}</span><i><span style={{ width: `${b.pct}%` }} /></i></div>
              ))}
            </div>
          </div>
          {resenas.ultimas.map((r, i) => <Opinion key={i} r={r} />)}
        </div>
      ) : null}
      {conResenas ? <div className="acciones"><BotonEnlace href={`/app/resena/${encodeURIComponent(slug)}`}>{t('escribir_opinion')}</BotonEnlace></div> : null}
    </Hoja>
  );
}

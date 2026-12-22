// El final del flujo. Una cita `pendiente` no se vende como confirmada: hay tres finales posibles.

import { useAjustes } from '../base';
import { Boton, BotonEnlace, Dato, Enlace } from '../ui';
import type { CrearCitaResult, PortalInfo } from '@/lib/reservaPublica';
import { duracionTotal, fmtPrecio, nombreVisita, type ServicioCesta } from '@/lib/portal/cesta';
import { fmtDuracion, fmtFechaLarga, fmtHora } from '@/lib/portal/tiempo';
import { contenidoIcs, enlaceGoogle, enlaceMapa, type EventoCita } from '@/lib/portal/calendario';
import { desenlaceReserva } from '@/lib/portal/desenlace';
import type { Hueco } from '@/lib/portal/huecos';
import { diferido } from '../diferido';

// Es un detalle del final: si no llega, la cita ya esta puesta y no se dice nada.
const FichasClub = diferido(() => import('./FichasClub').then((m) => m.FichasClub), true);

function descargarIcs(evento: EventoCita, salon: string): void {
  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}@mechaa.es`;
  const url = URL.createObjectURL(new Blob([contenidoIcs(evento, uid)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `cita-${salon.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function PasoListo({ info, slug, cesta, hueco, resultado, refTitulo, alOtra, conResenas, domicilio, telefono }: {
  info: PortalInfo;
  slug: string;
  cesta: ServicioCesta[];
  hueco: Hueco;
  resultado: CrearCitaResult;
  refTitulo: { current: HTMLHeadingElement | null };
  alOtra: () => void;
  conResenas: boolean;
  // A domicilio: donde y cuanto cuesta ir. null en el salon.
  domicilio?: { direccion: string; tarifa: number } | null;
  telefono: string;
}) {
  const { t, loc, zona } = useAjustes();
  const n = info.negocio;
  const desenlace = desenlaceReserva(resultado);
  const fecha = fmtFechaLarga(hueco.slot, loc, zona);
  const hora = fmtHora(hueco.slot, loc, zona);
  const importe = resultado.deposito_importe ? fmtPrecio(Number(resultado.deposito_importe), loc) : null;
  const salon = n.nombre || t('salon_generico');
  const evento: EventoCita = { titulo: nombreVisita(cesta), salon, inicioISO: hueco.slot, minutos: duracionTotal(cesta), direccion: domicilio ? domicilio.direccion : n.direccion };
  const gestionar = `/app/cita/${resultado.cita_id}?s=${encodeURIComponent(slug)}`;

  const titular = desenlace === 'confirmada' ? t('ok_confirmada') : desenlace === 'senal' ? t('ok_senal') : t('ok_solicitud');
  const texto = desenlace === 'confirmada'
    ? t(domicilio ? 'ok_vamos' : 'ok_esperamos', { fecha, hora })
    : desenlace === 'solicitud'
      ? t('ok_solicitud_texto', { fecha, hora })
      : importe ? t('ok_senal_texto', { fecha, hora, imp: importe }) : t('ok_senal_sin_importe', { fecha, hora });

  return (
    <>
      <h2 className="titular" ref={refTitulo} tabIndex={-1}>{titular}</h2>
      <p className="entradilla">{texto}</p>

      <div className="cita">
        <Dato etiqueta={cesta.length > 1 ? t('c_servicios') : t('c_servicio')}>{nombreVisita(cesta)}</Dato>
        <Dato etiqueta={t('c_profesional')}>{hueco.profesional_nombre}</Dato>
        <Dato etiqueta={t('duracion')}>{fmtDuracion(duracionTotal(cesta))}</Dato>
        {domicilio ? <Dato etiqueta={t('c_donde')}>{domicilio.direccion}</Dato> : null}
        {domicilio && domicilio.tarifa > 0 && n.mostrar_precios !== 'nunca' ? <Dato etiqueta={t('desplazamiento')}>{fmtPrecio(domicilio.tarifa, loc)}</Dato> : null}
        {!domicilio && n.direccion ? <Dato etiqueta={n.direccion}><Enlace href={enlaceMapa(n.direccion, n.ciudad)}>{t('como_llegar')}</Enlace></Dato> : null}
      </div>

      {desenlace === 'senal' ? (
        <>
          <p className="nota">{t('ok_senal_plazo')}</p>
          <div className="acciones">
            {resultado.pago_token ? (
              <BotonEnlace variante="principal" href={`/app/pago/${resultado.pago_token}`}>{importe ? t('ok_pagar', { imp: importe }) : t('ok_pagar_sin_importe')}</BotonEnlace>
            ) : <p className="aviso">{t('ok_senal_whatsapp')}</p>}
            <BotonEnlace href={gestionar}>{t('gestionar')}</BotonEnlace>
          </div>
        </>
      ) : (
        <>
          {desenlace === 'confirmada' ? <p className="nota">{t('ok_whatsapp')}</p> : null}
          <div className="acciones">
            {/* Una solicitud todavia no es una cita: al calendario, cuando el salon la confirme. */}
            {desenlace === 'confirmada' ? (
              <>
                <BotonEnlace href={enlaceGoogle(evento)} target="_blank" rel="noopener noreferrer">{t('cal_google')}</BotonEnlace>
                <Boton variante="secundario" onClick={() => descargarIcs(evento, salon)}>{t('cal_apple')}</Boton>
              </>
            ) : null}
            <BotonEnlace href={gestionar}>{t('gestionar')}</BotonEnlace>
          </div>
        </>
      )}

      {n.marca?.paginas.club ? <FichasClub marca={n.marca} slug={slug} citaId={resultado.cita_id} telefono={telefono} /> : null}

      <div className="acciones">
        <Boton variante="enlace" onClick={alOtra}>{t('otra')}</Boton>
        {conResenas ? <BotonEnlace variante="enlace" href={`/app/resena/${encodeURIComponent(slug)}`}>{t('opinion_invitar')}</BotonEnlace> : null}
      </div>
    </>
  );
}

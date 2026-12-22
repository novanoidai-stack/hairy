// Al acabar de reservar, lo que da el club del negocio por haber reservado aqui y, si alguien le ha
// invitado (?amigo=<codigo>), lo que se lleva de mas. Se dice en futuro: las fichas entran al venir.

import { useEffect, useState } from 'react';
import { rutaNegocio, type MarcaNegocio } from '@/lib/negocio/enlaces';
import { quienInvita } from '@/lib/portal/invitacion';
import { leer } from '@/lib/portal/red';
import { quien } from '@/lib/portal/sitio';
import { useAjustes } from '../base';
import { BotonEnlace } from '../ui';

export function FichasClub({ marca, slug, citaId, telefono }: { marca: MarcaNegocio; slug: string; citaId: string; telefono: string }) {
  const { t } = useAjustes();
  const [gana, setGana] = useState<{ reservar: number; amigo: number } | null>(null);

  useEffect(() => {
    let vivo = true;
    const amigo = quienInvita(slug);
    Promise.all([
      leer<{ gana?: { por_reservar?: number } } | null>('club_publico', { p_slug: slug }),
      amigo
        ? leer<{ ok?: boolean; fichas?: number } | null>('club_me_invita', { p_slug: slug, p_cita_id: citaId, p_telefono: telefono, p_codigo: amigo })
        : null,
    ]).then(
      ([club, invitado]) => {
        if (vivo) setGana({ reservar: club?.gana?.por_reservar ?? 0, amigo: invitado?.ok ? invitado.fichas ?? 0 : 0 });
      },
      // La cita ya esta puesta: si esto no llega, no hay nada que contar.
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (!gana || gana.reservar + gana.amigo <= 0) return null;
  return (
    <div className="acciones">
      <p className="nota">
        {gana.reservar > 0 ? t('club_reservar', { n: gana.reservar }) : null}
        {gana.reservar > 0 && gana.amigo > 0 ? ' ' : null}
        {gana.amigo > 0 ? t('club_amigo', { n: gana.amigo }) : null}
      </p>
      <BotonEnlace variante="enlace" href={rutaNegocio(marca, 'club', quien().propio)}>{t('club_ver')}</BotonEnlace>
    </div>
  );
}

/** @jsxImportSource preact */
// Solo si el salon mide con GA4. Sin cookies que pedir, no hay aviso que tape la primera pregunta.

import { useEffect, useState } from 'preact/hooks';
import { useAjustes } from '../base';
import type { PortalInfo } from '@/lib/reservaPublica';
import { activarAnalitica, analiticaConfigurada, decisionGuardada, guardarDecision } from '@/lib/portal/analitica';
import { estaEmbebido } from '@/lib/portal/reportar';

export function AvisoCookies({ info, slug }: { info: PortalInfo; slug: string }) {
  const { t } = useAjustes();
  const config = info.negocio.analytics_config;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!analiticaConfigurada(config) || estaEmbebido()) return;
    const decision = decisionGuardada();
    if (decision === true) void activarAnalitica(config!, slug, info.negocio.nombre || '');
    if (decision === null) setVisible(true);
  }, [config, slug, info.negocio.nombre]);

  if (!visible) return null;

  const decidir = (acepta: boolean) => {
    guardarDecision(acepta);
    setVisible(false);
    if (acepta) void activarAnalitica(config!, slug, info.negocio.nombre || '');
  };

  return (
    <div class="cookies" role="region" aria-label={t('cookies_mas')}>
      <p>{t('cookies_texto')} <a href="/privacidad.html" target="_blank" rel="noopener noreferrer">{t('cookies_mas')}</a></p>
      <div class="cookies-botones">
        <button type="button" onClick={() => decidir(false)}>{t('cookies_rechazar')}</button>
        <button type="button" class="aceptar" onClick={() => decidir(true)}>{t('cookies_aceptar')}</button>
      </div>
    </div>
  );
}

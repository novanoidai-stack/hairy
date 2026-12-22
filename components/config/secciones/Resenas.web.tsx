// Pedir opiniones. El QR de la pagina propia se calculaba y nunca se pintaba.
import { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { STextInput, Section } from '@/components/ui/SettingsAtoms';
import { Ajuste, BloqueQr, FilaIr, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { urlSuelta } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';

function svgDe(texto: string): string {
  if (!texto) return '';
  try {
    const qr = qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch {
    return '';
  }
}

export function SeccionResenas() {
  const { negocioId, portal, ponerPortal, ir } = useAjustes();
  const dir = useDireccion(negocioId, portal?.slug);
  const enlace = dir ? urlSuelta(dir, 'resena', dir.slug) : '';
  const google = String(portal?.link_resena_google ?? '').trim();
  const qrPropio = useMemo(() => svgDe(enlace), [enlace]);
  const qrGoogle = useMemo(() => svgDe(google), [google]);

  if (!portal) {
    return (
      <>
        <Mensaje>Primero crea tu enlace de reservas: de él sale tu página de opiniones.</Mensaje>
        <FilaIr titulo="Portal de reservas" onClick={() => ir('reserva')} />
      </>
    );
  }

  return (
    <Section title="Dónde te dejan opinión">
      <Ajuste id="qr_resena" full>
        {qrPropio ? <BloqueQr svg={qrPropio} texto={enlace} archivo={`qr-resenas-${portal.slug}.svg`} /> : null}
      </Ajuste>
      <Ajuste id="link_resena_google" full>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
          <STextInput value={portal.link_resena_google ?? ''} onChange={(v) => ponerPortal({ link_resena_google: v.trim() || null })} placeholder="https://g.page/r/…" />
          {qrGoogle ? <BloqueQr svg={qrGoogle} texto="Imprímelo y déjalo en el mostrador." archivo={`qr-google-${portal.slug}.svg`} /> : null}
        </div>
      </Ajuste>
    </Section>
  );
}

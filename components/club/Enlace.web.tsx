// La pagina publica del club: para una red social, un mensaje o el escaparate. No es el enlace de nadie: el de
// cada persona sale al cobrarle y esta en su ficha.
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { PanelClub } from '@/lib/club/tipos';
import { consultaMarca } from '@/lib/club/useClub';
import { urlCorta, urlNegocio } from '@/lib/negocio/enlaces';
import { Boton, Seccion } from '@/components/numeros/kit.web';
import type { Acciones } from './comun.web';

export function Enlace({ negocioId, panel, gestiona, acciones }: { negocioId: string; panel: PanelClub; gestiona: boolean; acciones: Acciones }) {
  const router = useRouter();
  const { data: marca } = useQuery(consultaMarca(negocioId));
  const [creando, setCreando] = useState(false);

  if (!panel.slug) {
    if (!gestiona) return null;
    return (
      <Seccion titulo="La página del club" texto="Para que tenga página hay que encender antes las reservas por internet: comparten dirección.">
        <Boton onClick={() => router.push('/(tabs)/configuracion?tab=reserva&ajuste=portal_activo' as never)}>Encender las reservas</Boton>
      </Seccion>
    );
  }
  if (!marca) return null;
  const enlace = urlNegocio(marca, 'club');

  const cartel = async () => {
    setCreando(true);
    try {
      const { cartelDeReservas } = await import('@/lib/inicio/cartel.web');
      const pdf = await cartelDeReservas({ nombre: marca.nombre ?? '', enlace, legible: urlCorta(enlace), color: marca.color, frase: 'Gana fichas cada vez que vienes' });
      const url = URL.createObjectURL(pdf);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cartel-club-${marca.slug}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      acciones.mostrar('Cartel descargado. Imprímelo en A4.');
    } catch {
      acciones.mostrar('No se ha podido crear el cartel. Prueba otra vez.', { error: true });
    } finally {
      setCreando(false);
    }
  };

  return (
    <Seccion titulo="La página del club">
      <p className="n-seccion-texto">
        <span style={{ userSelect: 'all', overflowWrap: 'anywhere', color: 'var(--m-tinta)' }}>{urlCorta(enlace)}</span><br />
        {panel.ajustes.abierto ? 'Cuenta cómo funciona y qué premios hay. Para entrar, cada persona usa su enlace: sale al cobrarle.' : 'Mientras el club esté cerrado, solo dice que abre pronto.'}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Boton icono="copy-outline" onClick={() => acciones.copiar(enlace)}>Copiar</Boton>
        <Boton icono="logo-whatsapp" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Así funciona nuestro club: ${enlace}`)}`, '_blank', 'noopener')}>WhatsApp</Boton>
        <Boton icono="qr-code-outline" disabled={creando} onClick={() => void cartel()}>{creando ? 'Creando…' : 'Cartel con QR'}</Boton>
      </div>
    </Seccion>
  );
}

// El enlace de reservas, a mano. Es lo que mas veces se comparte de todo el programa y vivia solo
// dentro de Ajustes: aqui se copia, se manda por WhatsApp o se imprime sin buscarlo.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { textoParaCompartir } from '@/lib/inicio/salon';
import { urlCorta, urlNegocio } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';
import { Boton, Enlace, Seccion, useBreve } from '@/components/numeros/kit.web';

interface Portal { slug: string | null; nombre_publico: string | null; portal_activo: boolean | null; color_acento: string | null }

export function EnlaceReservas({ negocioId, gestiona, onAjustes }: {
  negocioId: string; gestiona: boolean; onAjustes: () => void;
}) {
  const [portal, setPortal] = useState<Portal | null | undefined>(undefined);
  const [imprimiendo, setImprimiendo] = useState(false);
  const breve = useBreve();
  const dir = useDireccion(negocioId, portal?.slug);

  useEffect(() => {
    let vivo = true;
    void supabase.from('negocio_portal').select('slug, nombre_publico, portal_activo, color_acento').eq('negocio_id', negocioId).maybeSingle()
      .then(({ data, error }) => { if (vivo && !error) setPortal((data as Portal | null) ?? null); });
    return () => { vivo = false; };
  }, [negocioId]);

  if (portal === undefined) return null;

  if (!portal?.slug || !portal.portal_activo) {
    if (!gestiona) return null;
    return (
      <Seccion titulo="Reservas por internet" texto="Están apagadas: nadie puede pedir cita desde el móvil.">
        <Boton icono="globe-outline" onClick={onAjustes}>Encender las reservas</Boton>
      </Seccion>
    );
  }

  if (!dir) return null;
  const enlace = urlNegocio(dir, 'reservar');
  // El nombre que ve quien reserva, que es quien va a leer el mensaje y el cartel.
  const nombre = (portal.nombre_publico ?? '').trim();

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      breve.mostrar('Enlace copiado');
    } catch {
      breve.mostrar('No se pudo copiar. Selecciónalo y cópialo a mano.', { error: true });
    }
  };

  const cartel = async () => {
    setImprimiendo(true);
    try {
      const { cartelDeReservas } = await import('@/lib/inicio/cartel.web');
      const url = URL.createObjectURL(await cartelDeReservas({ nombre, enlace, legible: urlCorta(enlace), color: portal.color_acento }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `cartel-reservas-${portal.slug}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      breve.mostrar('Cartel descargado. Imprímelo en A4.');
    } catch {
      breve.mostrar('No se pudo crear el cartel. Prueba otra vez.', { error: true });
    }
    setImprimiendo(false);
  };

  return (
    <Seccion titulo="Tu enlace de reservas" accion={gestiona ? <Enlace neutro onClick={onAjustes}>Ajustar</Enlace> : null}>
      <p className="n-seccion-texto" style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>{urlCorta(enlace)}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Boton icono="copy-outline" onClick={() => void copiar()}>Copiar</Boton>
        <Boton
          icono="logo-whatsapp"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(textoParaCompartir(nombre, enlace))}`, '_blank', 'noopener')}
        >
          WhatsApp
        </Boton>
        <Boton icono="qr-code-outline" onClick={() => void cartel()} disabled={imprimiendo}>{imprimiendo ? 'Creando…' : 'Cartel con QR'}</Boton>
      </div>
      {breve.nodo}
    </Seccion>
  );
}

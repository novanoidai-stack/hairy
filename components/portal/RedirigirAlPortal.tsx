import { useEffect, useState } from 'react';

// Las paginas publicas ya no viven en la app: vercel.json las reescribe a web/portal/ y una carga
// normal nunca llega aqui. Solo se pasa por esta pantalla navegando DENTRO de la app, como hace el
// recorrido de la demo con `router.push('/r/demo')`: entonces hay que cargar la pagina de verdad.
//
// El parametro evita un bucle si la reescritura faltase (un despliegue a medias).
export function RedirigirAlPortal() {
  const [perdido, setPerdido] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('portal')) {
      setPerdido(true);
      return;
    }
    url.searchParams.set('portal', '1');
    window.location.replace(url.toString());
  }, []);

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'system-ui, sans-serif', color: '#6E6E73' }}>
      {perdido ? <p>Esta página no está disponible ahora mismo. Inténtalo de nuevo en un momento.</p> : null}
    </div>
  );
}

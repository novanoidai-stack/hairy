// Un trozo de pagina que no hace falta para empezar: se pide al llegar a el. Asi reservar una cita no
// carga con lo de reservar en grupo. Si no llega (el movil ha perdido la red), se puede reintentar: el
// flujo esta guardado en la sesion y al recargar se vuelve al mismo sitio.

import { useEffect, useState, type ComponentType } from 'react';
import { useAjustes } from './base';
import { Boton, Cargando } from './ui';

export function diferido<P extends object>(pedir: () => Promise<ComponentType<P>>, callado = false): ComponentType<P> {
  let Pieza: ComponentType<P> | null = null;
  return function Diferido(props: P) {
    const { t } = useAjustes();
    const [estado, setEstado] = useState<'pidiendo' | 'lista' | 'fallo'>(Pieza ? 'lista' : 'pidiendo');
    useEffect(() => {
      if (Pieza) return;
      pedir().then((c) => {
        Pieza = c;
        setEstado('lista');
      }, () => setEstado('fallo'));
    }, []);
    if (Pieza) return <Pieza {...props} />;
    if (callado) return null;
    return estado === 'fallo' ? <Boton variante="secundario" onClick={() => window.location.reload()}>{t('reintentar')}</Boton> : <Cargando />;
  };
}

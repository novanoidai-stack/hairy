// Red a domicilio. Quien da el sello lleva aqui a sus barberos; quien lo tiene (o lo quiere) ve que le
// falta, cuanta gente le ha traido y como va su cuota. Una pagina y dos caras: cual toca lo dice el
// servidor (red_panel). No envia nada ni cobra: abre WhatsApp o el enlace de pago de la barberia.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { can } from '@/lib/auth';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { usePerfil } from '@/lib/hooks/usePerfil';
import { RED_VISTA } from '@/lib/red/claves';
import { ejemploBarberia, ejemploBarbero } from '@/lib/red/ejemplo';
import { fraseDe, type PanelRed } from '@/lib/red/red';
import { Aviso, Boton, Cabecera, Cargando, Pagina, Segmento, Vacio, useBreve } from '@/components/numeros/kit.web';
import { CaraBarberia } from '@/components/red/Barberia.web';
import { CaraBarbero, CaraFuera } from '@/components/red/Barbero.web';
import type { Acciones } from '@/components/red/comun.web';
import { local } from '@/lib/negocio/local';

const EN_LA_DEMO = 'En la demo no se guarda nada. Con tu cuenta, sí.';

export default function RedWeb() {
  const router = useRouter();
  const perfil = usePerfil();
  const breve = useBreve();
  const [panel, setPanel] = useState<PanelRed | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cara, setCara] = useState<'barberia' | 'barbero'>('barberia');
  const gestiona = IS_DEMO_MODE || can(perfil, 'config.ver');
  const { mostrar } = breve;

  const cargar = useCallback(async () => {
    if (IS_DEMO_MODE) return;
    try {
      const { data, error } = await supabase.rpc('red_panel');
      if (error) throw error;
      setPanel(data as PanelRed);
      setFallo(null);
    } catch (e) {
      setFallo(fraseDe(e) ?? mensajeDeError(e, 'No se ha podido abrir. Prueba otra vez.'));
    }
  }, []);

  useEffect(() => {
    // Quien ha estado aqui una vez la encuentra luego en Salon, aunque aun no haya pedido nada.
    if (IS_DEMO_MODE) return;
    try { window.localStorage.setItem(RED_VISTA, '1'); } catch { /* modo privado: tendra el enlace */ }
  }, []);
  useEffect(() => { if (perfil && gestiona) void cargar(); }, [perfil, gestiona, cargar]);
  // Al volver de Ajustes o de otra pestana, lo que faltaba puede estar ya.
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible') void cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [cargar]);

  const acciones = useMemo<Acciones>(() => ({
    ocupado,
    hacer: async (rpc, args, hecho) => {
      if (IS_DEMO_MODE) { mostrar(EN_LA_DEMO); return false; }
      setOcupado(true);
      try {
        const { data, error } = await supabase.rpc(rpc, args);
        if (error) throw error;
        setPanel(data as PanelRed);
        if (hecho) mostrar(hecho);
        return true;
      } catch (e) {
        mostrar(fraseDe(e) ?? mensajeDeError(e, 'No se ha podido hacer. Prueba otra vez.'), { error: true });
        await cargar();
        return false;
      } finally {
        setOcupado(false);
      }
    },
    intentar: async (que) => {
      if (IS_DEMO_MODE) { mostrar(EN_LA_DEMO); return false; }
      setOcupado(true);
      try {
        const hecho = await que();
        if (hecho) mostrar(hecho);
        await cargar();
        return true;
      } catch (e) {
        mostrar(mensajeDeError(e, 'No se ha podido guardar.'), { error: true });
        return false;
      } finally {
        setOcupado(false);
      }
    },
    abrir: (url) => {
      if (!url) return;
      if (IS_DEMO_MODE) { mostrar('En la demo no se abre nada: estas personas son inventadas.'); return; }
      window.open(url, '_blank', 'noopener');
    },
    copiar: (texto) => {
      navigator.clipboard.writeText(texto).then(
        () => mostrar('Enlace copiado'),
        () => mostrar('No se pudo copiar.', { error: true }),
      );
    },
  }), [ocupado, mostrar, cargar]);

  const detalle = (v: PanelRed | null) => {
    if (v?.papel === 'barberia') return 'Barberos que van a casas con tu sello.';
    if (v?.papel === 'barbero' && v.estado === 'con_sello' && v.red.nombre) return `Tienes el sello de ${v.red.nombre}.`;
    return undefined;
  };

  const visto: PanelRed | null = IS_DEMO_MODE ? (cara === 'barberia' ? ejemploBarberia() : ejemploBarbero()) : panel;
  const negocioId = perfil?.negocio_id ?? '';

  let cuerpo;
  if (perfil && !gestiona) cuerpo = <Vacio titulo="Esto lo lleva quien dirige el negocio" />;
  else if (fallo && !visto) cuerpo = <Aviso tono="error" titulo={fallo} acciones={<Boton compacto onClick={() => void cargar()}>Reintentar</Boton>} />;
  else if (!visto || !perfil) cuerpo = <Cargando />;
  else if (visto.papel === 'barberia') cuerpo = <CaraBarberia panel={visto} negocioId={negocioId} acciones={acciones} />;
  else if (visto.papel === 'barbero') cuerpo = <CaraBarbero panel={visto} negocioId={negocioId} correo={perfil.email ?? null} acciones={acciones} />;
  else cuerpo = <CaraFuera panel={visto} acciones={acciones} />;

  return (
    <Pagina ancho="estrecho">
      <Cabecera
        titulo="Red a domicilio" atras={{ etiqueta: local('Salón'), onPress: () => router.push('/(tabs)/salon' as never) }}
        detalle={detalle(visto)}
        acciones={IS_DEMO_MODE ? (
          <Segmento
            etiqueta="Quién lo ve" valor={cara} onCambio={setCara}
            opciones={[{ valor: 'barberia', etiqueta: 'La barbería' }, { valor: 'barbero', etiqueta: 'El barbero' }]}
          />
        ) : undefined}
      />
      {cuerpo}
      {breve.nodo}
    </Pagina>
  );
}

// El club de fichas. Quien lleva el negocio mira aqui como va y pone las reglas; el resto del equipo entrega
// vales. Las fichas se dan solas al cobrar: el dia a dia del club esta en la hoja de cobrar, no aqui.
//
// Un negocio sin club no llega a esta pantalla: no sale en Salon ni en el buscador. Lo enciende Mecha.
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { can } from '@/lib/auth';
import { consultaPanel } from '@/lib/club/useClub';
import { usePerfil } from '@/lib/hooks/usePerfil';
import { Aviso, Boton, Cabecera, Cargando, Pagina, Vacio } from '@/components/numeros/kit.web';
import { Ajustes } from '@/components/club/Ajustes.web';
import { useAcciones } from '@/components/club/comun.web';
import { Directo } from '@/components/club/Directo.web';
import { Enlace } from '@/components/club/Enlace.web';
import { Mes } from '@/components/club/Mes.web';
import { Mostrador } from '@/components/club/Mostrador.web';
import { Personas } from '@/components/club/Personas.web';
import { Vales } from '@/components/club/Vales.web';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { local } from '@/lib/negocio/local';

function ClubWeb() {
  const router = useRouter();
  const perfil = usePerfil();
  const negocioId = perfil?.negocio_id ?? '';
  const gestiona = can(perfil, 'config.ver');
  const { acciones, nodo } = useAcciones(negocioId);
  // Lo que se ve al entrar es de ahora, y al volver a la pestana tambien: aqui se mira si queda algo por dar.
  const { data: panel, isError, refetch } = useQuery({ ...consultaPanel(negocioId), refetchOnMount: 'always', refetchOnWindowFocus: 'always' });

  let cuerpo;
  if (panel) {
    cuerpo = (
      <div className="cl">
        {gestiona && !panel.ajustes.abierto ? (
          <div style={{ marginBottom: 32 }}>
            <Aviso
              titulo="El club está cerrado" texto="Pon los premios, pruébalo con tu equipo y ábrelo cuando quieras."
              acciones={<Boton tipo="quieto" onClick={() => document.getElementById('club-ajustes')?.scrollIntoView({ block: 'start' })}>Ajustes</Boton>}
            />
          </div>
        ) : null}
        <Vales negocioId={negocioId} gestiona={gestiona} acciones={acciones} />
        {gestiona ? <Mes mes={panel.mes} /> : null}
        <Mostrador negocioId={negocioId} panel={panel} gestiona={gestiona} acciones={acciones} />
        <Directo negocioId={negocioId} panel={panel} gestiona={gestiona} acciones={acciones} />
        <Personas negocioId={negocioId} cuantas={panel.mes.personas} />
        {gestiona ? <Ajustes negocioId={negocioId} panel={panel} acciones={acciones} /> : null}
        <Enlace negocioId={negocioId} panel={panel} gestiona={gestiona} acciones={acciones} />
      </div>
    );
  } else if (panel === null) cuerpo = <Vacio titulo="Este negocio no tiene club" />;
  else if (isError) cuerpo = <Aviso tono="error" titulo="No se ha podido abrir el club" texto="Revisa tu internet y prueba otra vez." acciones={<Boton onClick={() => void refetch()}>Reintentar</Boton>} />;
  else cuerpo = <Cargando />;

  return (
    <Pagina ancho="estrecho">
      <Cabecera titulo="Club" atras={{ etiqueta: local('Salón'), onPress: () => router.push('/(tabs)/salon' as never) }} />
      {cuerpo}
      {nodo}
    </Pagina>
  );
}

export default withClientDataGate(ClubWeb, 'Club');

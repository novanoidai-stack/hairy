// Quien esta en el club y cuantas fichas tiene. Lo demas (vales, movimientos, su enlace) esta en su ficha.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fichas } from '@/lib/club/textos';
import type { PersonaClub } from '@/lib/club/tipos';
import { claveClub, pedir } from '@/lib/club/useClub';
import { Boton, Buscador, Fila, Lista, Seccion } from '@/components/numeros/kit.web';

const A_LA_VISTA = 6;
// Lo mas que devuelve club_personas de una vez.
const TOPE = 100;

export function Personas({ negocioId, cuantas }: { negocioId: string; cuantas: number }) {
  const router = useRouter();
  const [escrito, setEscrito] = useState('');
  const [busca, setBusca] = useState('');
  const [todas, setTodas] = useState(false);
  useEffect(() => {
    const reloj = setTimeout(() => setBusca(escrito.trim()), 250);
    return () => clearTimeout(reloj);
  }, [escrito]);

  const { data, isError, isPending, refetch } = useQuery({
    queryKey: claveClub(negocioId, 'personas', busca),
    queryFn: () => pedir<PersonaClub[]>('club_personas', { p_busca: busca || null }),
    enabled: !!negocioId, placeholderData: keepPreviousData,
  });
  const gente = data ?? [];
  const vistas = todas || busca ? gente : gente.slice(0, A_LA_VISTA);

  const detalle = (p: PersonaClub) => [
    p.bloqueado ? 'No puede entrar' : '', p.de_la_casa ? 'De la casa' : '', p.entro_en ? '' : 'Aún no ha abierto su enlace',
  ].filter(Boolean).join('. ') || undefined;

  return (
    <Seccion titulo="Personas">
      {isError ? (
        <Fila titulo="No se han podido cargar" detalle="Revisa tu internet." accion={<Boton onClick={() => void refetch()}>Reintentar</Boton>} />
      ) : cuantas === 0 ? (
        <p className="n-parrafo">Aún no hay nadie. Cada persona entra sola la primera vez que le cobras con su nombre puesto.</p>
      ) : (
        <>
          <div style={{ marginBottom: 12 }}><Buscador valor={escrito} onCambio={setEscrito} placeholder="Nombre o teléfono" etiqueta="Buscar en el club" /></div>
          {vistas.length > 0 ? (
            <Lista entera>
              {vistas.map((p) => (
                <Fila key={p.cliente_id} titulo={p.nombre} detalle={detalle(p)} valor={fichas(p.saldo)} flecha onPress={() => router.push(`/(tabs)/clientes?clienteId=${p.cliente_id}` as never)} />
              ))}
            </Lista>
          ) : (
            <p className="n-suave" role="status" style={{ margin: '4px 2px' }}>{isPending ? 'Buscando…' : 'No hay nadie así en el club.'}</p>
          )}
          {!busca && gente.length > A_LA_VISTA ? <Boton tipo="quieto" onClick={() => setTodas((t) => !t)}>{todas ? 'Ver menos' : 'Ver más'}</Boton> : null}
          {todas && !busca && gente.length === TOPE && cuantas > TOPE ? <p className="n-suave" style={{ margin: '4px 2px' }}>Salen las {TOPE} con más fichas. Al resto, búscalas por su nombre.</p> : null}
        </>
      )}
    </Seccion>
  );
}

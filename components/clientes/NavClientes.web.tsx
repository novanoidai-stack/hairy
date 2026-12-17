// Navegacion interna del destino Clientes: dos palabras grandes que hacen de titulo y de pestanas.
import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { voz } from '@/lib/negocio/voz';

export function NavClientes({ actual, total, sinLeer, acciones }: { actual: 'clientas' | 'mensajes'; total?: number; sinLeer?: number; acciones?: ReactNode }) {
  const router = useRouter();
  return (
    <header className="mc-cabeza">
      <nav className="mc-nav" aria-label="Clientes">
        <button type="button" aria-current={actual === 'clientas' ? 'page' : undefined} onClick={() => { if (actual !== 'clientas') router.replace('/(tabs)/clientes' as never); }}>
          {voz('Clientas', 'Clientes')}{total ? <small>{total}</small> : null}
        </button>
        <button type="button" aria-current={actual === 'mensajes' ? 'page' : undefined} onClick={() => { if (actual !== 'mensajes') router.replace('/(tabs)/bandeja' as never); }}>
          Mensajes{sinLeer ? <small className="mc-sinleer">{sinLeer}</small> : null}
        </button>
      </nav>
      {acciones ? <div className="mc-cabeza-acciones">{acciones}</div> : null}
    </header>
  );
}

// Elegir clienta tecleando. Antes era un desplegable con las 500 primeras por orden alfabetico: en un
// salon con 1.300 fichas, las de la M en adelante no salian nunca y nadie lo decia.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { Enlace, Entrada, Fila, Lista } from '@/components/numeros/kit.web';

export type ClientaElegida = { id: string; nombre: string; telefono?: string | null };

export function BuscaClienta({ valor, onCambio, placeholder = 'Nombre o teléfono' }: {
  valor: ClientaElegida | null;
  onCambio: (c: ClientaElegida | null) => void;
  placeholder?: string;
}) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<ClientaElegida[]>([]);
  const peticion = useRef(0);

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) { setResultados([]); return; }
    const esta = ++peticion.current;
    const reloj = setTimeout(async () => {
      const perfil = await getUserProfile();
      if (!perfil?.negocio_id) return;
      // Los telefonos se guardan con y sin espacios: se busca solo por las cifras.
      const cifras = q.replace(/\D/g, '');
      const segura = q.replace(/[%,()*]/g, ' ');
      const condicion = cifras.length >= 3
        ? `nombre.ilike.%${segura}%,telefono.ilike.%${cifras.split('').join('%')}%`
        : `nombre.ilike.%${segura}%`;
      const { data } = await supabase.from('clientes').select('id, nombre, telefono')
        .eq('negocio_id', perfil.negocio_id).or(condicion).order('nombre').limit(6);
      if (esta === peticion.current) setResultados((data ?? []) as ClientaElegida[]);
    }, 180);
    return () => clearTimeout(reloj);
  }, [texto]);

  if (valor) {
    return (
      <div className="n-entrada" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span className="n-corta">{valor.nombre}</span>
        <Enlace neutro onClick={() => { onCambio(null); setTexto(''); setResultados([]); }}>Cambiar</Enlace>
      </div>
    );
  }

  return (
    <>
      <Entrada value={texto} placeholder={placeholder} onChange={(e) => setTexto(e.target.value)} />
      {resultados.length > 0 ? (
        <div style={{ marginTop: 4 }}>
          <Lista>
            {resultados.map((c) => (
              <Fila key={c.id} titulo={c.nombre} detalle={c.telefono ?? undefined} onPress={() => onCambio(c)} />
            ))}
          </Lista>
        </div>
      ) : null}
    </>
  );
}

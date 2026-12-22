// Lo que comparten las dos caras de la red: que falta para salir en la pagina y los enlaces que se mandan.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { aCentimos, centimosATexto } from '@/lib/dinero';
import { codigoPostalValido, leerCodigosPostales } from '@/lib/portal/domicilio';
import { encenderReservas, guardarDondeVoy, leerDondeVoy, type Sitio } from '@/lib/red/preparar';
import type { Falta } from '@/lib/red/red';
import { Boton, Campo, Entrada, Fila, Hoja, Lista, Segmento } from '@/components/numeros/kit.web';

/** Lo que puede hacer una cara. En la demo nada de esto toca datos ni sale de la pagina. */
export interface Acciones {
  /** Llama al servidor y pinta lo que devuelve. true si ha ido bien. */
  hacer: (rpc: string, args: Record<string, unknown>, hecho?: string) => Promise<boolean>;
  /** Algo propio de la pantalla (guardar los codigos): mismo aviso y mismo repintado. */
  intentar: (que: () => Promise<string | null>) => Promise<boolean>;
  abrir: (url: string | null) => void;
  copiar: (texto: string) => void;
  ocupado: boolean;
}

const AJUSTES = '/(tabs)/configuracion';
const QUE_FALTA: Record<Falta, { titulo: string; detalle: string; ir?: string }> = {
  portal: { titulo: 'Tus reservas por internet', detalle: 'Están apagadas, y ahí es donde se pide la cita.' },
  domicilio: { titulo: 'A dónde vas', detalle: 'Los códigos postales y lo que cobras por ir.' },
  zona: { titulo: 'A dónde vas', detalle: 'Los códigos postales y lo que cobras por ir.' },
  servicio: { titulo: 'Un servicio con precio', detalle: 'Que se reserve por internet y se pueda hacer en una casa.', ir: `${AJUSTES}?tab=servicios` },
  horario: { titulo: 'Tu horario', detalle: 'Sin él no hay horas que ofrecer.', ir: `${AJUSTES}?tab=horarios` },
  persona: { titulo: 'Solo tú en el equipo', detalle: 'El sello es de una persona y ahora tienes a más de una activa.', ir: '/(tabs)/equipo' },
};

/** La lista de lo que falta, cada cosa con su boton. Vacia no pinta nada. */
export function LoQueFalta({ falta, negocioId, acciones }: { falta: Falta[]; negocioId: string; acciones: Acciones }) {
  const router = useRouter();
  const [donde, setDonde] = useState(false);
  // «domicilio» y «zona» se arreglan en la misma hoja: una sola fila.
  const filas = falta.filter((f) => f !== 'zona' || !falta.includes('domicilio'));
  if (filas.length === 0) return null;

  const encender = () => acciones.intentar(async () => {
    if (await encenderReservas(negocioId)) return 'Reservas encendidas';
    router.push(`${AJUSTES}?tab=reserva&ajuste=portal_activo` as never);
    return null;
  });

  return (
    <>
      <Lista entera>
        {filas.map((f) => {
          const q = QUE_FALTA[f];
          const alPulsar = q.ir ? () => router.push(q.ir as never) : f === 'portal' ? () => void encender() : () => setDonde(true);
          return (
            <Fila
              key={f} titulo={q.titulo} detalle={q.detalle}
              accion={<Boton compacto disabled={acciones.ocupado} onClick={alPulsar}>{f === 'portal' ? 'Encender' : q.ir ? 'Ir' : 'Poner'}</Boton>}
            />
          );
        })}
      </Lista>
      {donde ? <DondeVoy negocioId={negocioId} acciones={acciones} onCerrar={() => setDonde(false)} /> : null}
    </>
  );
}

function DondeVoy({ negocioId, acciones, onCerrar }: { negocioId: string; acciones: Acciones; onCerrar: () => void }) {
  const [codigos, setCodigos] = useState('');
  const [precio, setPrecio] = useState('');
  // undefined mientras se lee: sin saber si esta solo no se puede guardar donde atiende.
  const [ficha, setFicha] = useState<string | null | undefined>(undefined);
  const [sitio, setSitio] = useState<Sitio>('domicilio');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    leerDondeVoy(negocioId).then(
      (d) => {
        if (!vivo) return;
        setFicha(d.ficha);
        setSitio(d.sitio);
        setCodigos((c) => c || d.codigos.join(', '));
        setPrecio((p) => p || (d.tarifa > 0 ? centimosATexto(Math.round(d.tarifa * 100)) : ''));
      },
      () => { if (vivo) setError('No se ha podido leer lo que tenías. Cierra y vuelve a abrir.'); },
    );
    return () => { vivo = false; };
  }, [negocioId]);

  const guardar = () => {
    const lista = leerCodigosPostales(codigos);
    const mal = lista.find((c) => !/^\d{5}$/.test(c) || !codigoPostalValido(c));
    if (lista.length === 0) { setError('Escribe al menos un código postal.'); return; }
    if (mal) { setError(`«${mal}» no es un código postal: son cinco números.`); return; }
    const cents = precio.trim() === '' ? 0 : aCentimos(precio);
    if (cents === null || cents > 100_000) { setError('Revisa lo que cobras por ir.'); return; }
    setError(null);
    void acciones.intentar(async () => {
      await guardarDondeVoy(negocioId, { codigos: lista, tarifa: cents / 100, ficha: ficha ?? null, sitio });
      return 'Guardado';
    }).then((bien) => { if (bien) onCerrar(); });
  };

  return (
    <Hoja
      titulo="A dónde vas" detalle="Solo te pedirán cita desde esos códigos postales." onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho disabled={acciones.ocupado || ficha === undefined} onClick={guardar}>Guardar</Boton>}
    >
      <Campo etiqueta="Códigos postales" ayuda="Separados por comas." error={error}>
        <Entrada value={codigos} inputMode="text" autoFocus placeholder="28001, 28002" onChange={(e) => setCodigos(e.target.value)} />
      </Campo>
      <Campo etiqueta="Lo que cobras por ir" ayuda="Se suma a cada visita. Vacío si no cobras.">
        <Entrada importe value={precio} placeholder="0 €" onChange={(e) => setPrecio(e.target.value)} />
      </Campo>
      {ficha ? (
        <Campo etiqueta="Dónde atiendes">
          <Segmento
            etiqueta="Dónde atiendes" ancho valor={sitio} onCambio={setSitio}
            opciones={[{ valor: 'domicilio', etiqueta: 'Solo en casas' }, { valor: 'ambos', etiqueta: 'También en mi local' }]}
          />
        </Campo>
      ) : null}
    </Hoja>
  );
}

/** Un enlace para mandar: se copia o se pasa por WhatsApp. */
export function EnlaceParaMandar({ titulo, detalle, enlace, mensaje, acciones }: {
  titulo: string; detalle: string; enlace: string; mensaje: string; acciones: Acciones;
}) {
  return (
    <Fila
      titulo={titulo} detalle={detalle}
      accion={(
        <span style={{ display: 'inline-flex', gap: 8, flexShrink: 0 }}>
          <Boton compacto icono="copy-outline" aria-label={`Copiar: ${titulo}`} onClick={() => acciones.copiar(enlace)}>Copiar</Boton>
          <Boton
            compacto icono="logo-whatsapp" aria-label={`Mandar por WhatsApp: ${titulo}`}
            onClick={() => acciones.abrir(`https://wa.me/?text=${encodeURIComponent(`${mensaje} ${enlace}`)}`)}
          />
        </span>
      )}
    />
  );
}

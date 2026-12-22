// Lo que ha ganado quien acaba de pagar, con su enlace del club en un QR para que se lo lleve en el movil.
//
// Vive en el marco del programa y no en la hoja de cobrar: aquella se cierra en cuanto cobra y el siguiente
// cobro queda a un toque. Esta deja a la vista y sin bloquear lo de detras (en una pantalla grande es un
// recuadro abajo, no una hoja entera), y se va sola al empezar otro cobro o al cambiar de pantalla. CobroSheet
// solo avisa si el negocio tiene club.
import './club.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'expo-router';
import { getUserProfile } from '@/lib/auth';
import { enlaceWhatsapp, nombreDePila } from '@/lib/clientes/mensajes';
import { escucharCobros, type CobroHecho as Hecho } from '@/lib/club/avisoCobro';
import { contarSobres, fichas, mensajeDelEnlace } from '@/lib/club/textos';
import type { DeCobro, SocioClub } from '@/lib/club/tipos';
import { pedir } from '@/lib/club/useClub';
import { formatNumero } from '@/lib/dinero';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { direccionDe, urlNegocio } from '@/lib/negocio/enlaces';
import { leerMiNegocio } from '@/lib/negocio/miNegocio';
import { voz } from '@/lib/negocio/voz';
import { supabase } from '@/lib/supabase';
import { Boton, Hoja, Segmento } from '@/components/numeros/kit.web';
import { Qr } from './Qr.web';

interface Persona { nombre: string | null; telefono: string | null }
interface Ganado { socio: SocioClub; quien: Persona | undefined; dadas: number; enlace: string }

/** De quien es cada cobro. En dos pasos: entre las dos tablas no hay una clave que las una. */
async function personasDe(negocioId: string, ids: string[]): Promise<Map<string, Persona>> {
  const cobros = await supabase.from('cobros').select('id, cliente_id').eq('negocio_id', negocioId).in('id', ids);
  const suyos = (cobros.data ?? []).flatMap((c) => (c.cliente_id ? [[c.id as string, c.cliente_id as string] as const] : []));
  if (cobros.error || suyos.length === 0) return new Map();
  const gente = await supabase.from('clientes').select('id, nombre, telefono').eq('negocio_id', negocioId).in('id', suyos.map(([, cliente]) => cliente));
  if (gente.error) return new Map();
  const porId = new Map((gente.data as Array<Persona & { id: string }>).map((p) => [p.id, p]));
  return new Map(suyos.flatMap(([cobro, cliente]) => (porId.has(cliente) ? [[cobro, porId.get(cliente)!] as const] : [])));
}

export function CobroHecho() {
  const ruta = usePathname();
  const { isMobile } = useResponsive();
  const [gente, setGente] = useState<Ganado[]>([]);
  const [quien, setQuien] = useState<string | null>(null);
  const [nota, setNota] = useState<{ texto: string; error: boolean } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const turno = useRef(0);

  const quitar = useCallback(() => { turno.current += 1; setGente([]); setNota(null); }, []);

  const ensenar = useCallback(async ({ ids, fallos }: Hecho) => {
    quitar();
    const este = turno.current;
    if (fallos.length > 0) setNota({ texto: `El cobro está hecho, pero falta un vale. ${fallos.join(' ')}`, error: true });
    if (ids.length === 0) return;
    try {
      const negocioId = (await getUserProfile())?.negocio_id ?? '';
      const [marca, personas, cobros] = await Promise.all([
        leerMiNegocio(negocioId),
        personasDe(negocioId, ids),
        Promise.all(ids.map((id) => pedir<DeCobro | null>('club_de_cobro', { p_cobro_id: id }))),
      ]);
      if (este !== turno.current) return;
      if (cobros.every((c) => c === null)) {
        if (fallos.length === 0) {
          setNota({
            texto: voz('Cobrado sin clienta: sus fichas no son de nadie. La próxima vez, ponla antes de cobrar.', 'Cobrado sin cliente: sus fichas no son de nadie. La próxima vez, ponlo antes de cobrar.'),
            error: false,
          });
        }
        return;
      }
      // Varias citas de una persona son varios cobros: se suman.
      const porSocio = new Map<string, Ganado>();
      cobros.forEach((c, i) => {
        const socio = c?.socio;
        const dir = socio?.slug ? direccionDe(marca, socio.slug) : null;
        // Sin pagina que abrir (club cerrado, persona bloqueada o portal apagado) el QR no llevaria a nada.
        if (!c || !socio || !dir || socio.bloqueado || !(socio.abierto || socio.de_la_casa)) return;
        const previo = porSocio.get(socio.id);
        porSocio.set(socio.id, {
          socio, quien: personas.get(ids[i]), dadas: (previo?.dadas ?? 0) + c.dadas,
          enlace: urlNegocio(dir, 'club', `#${socio.llave}`),
        });
      });
      setGente([...porSocio.values()]);
      setQuien(null);
      setCopiado(false);
    } catch {
      // El cobro esta hecho y las fichas dadas: que no se pueda ensenar no es para parar a quien cobra. Lo
      // tiene en la ficha de esa persona.
    }
  }, [quitar]);

  useEffect(() => escucharCobros({ abierto: quitar, hecho: (c) => { void ensenar(c); } }), [quitar, ensenar]);
  useEffect(() => { quitar(); }, [ruta, quitar]);
  useEffect(() => {
    if (!nota) return;
    const reloj = setTimeout(() => setNota(null), nota.error ? 12_000 : 6000);
    return () => clearTimeout(reloj);
  }, [nota]);

  // Por encima del aviso de la pantalla que ha cobrado («Venta registrada»), que sale en el mismo sitio.
  const aviso = nota ? createPortal(
    <div className={`n-breve${nota.error ? ' error' : ''}`} role={nota.error ? 'alert' : 'status'} style={{ bottom: isMobile ? 132 : 84 }}>
      <span>{nota.texto}</span>
    </div>,
    document.body,
  ) : null;

  const g = gente.find((x) => x.socio.id === quien) ?? gente[0];
  if (!g) return aviso;

  const nombre = nombreDePila(g.quien?.nombre);
  const mensaje = mensajeDelEnlace(g.enlace);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(g.enlace); setCopiado(true); } catch { /* sin permiso: queda el QR */ }
  };

  return (
    <>
      {aviso}
      <Hoja
        velo={false} data-club="cobro-hecho" data-lado={ruta === '/' ? 'izquierda' : 'derecha'} onCerrar={quitar}
        titulo={g.dadas > 0 ? `${nombre || 'Esta visita'} gana ${fichas(g.dadas)}` : `${nombre || 'Esta persona'} tiene ${fichas(g.socio.saldo)}`}
        detalle={[
          g.dadas > 0 ? `Tiene ${formatNumero(g.socio.saldo)} en total.` : 'Con este cobro no gana ninguna.',
          g.socio.sobres > 0 ? `${contarSobres(g.socio.sobres)} por abrir.` : '',
        ].filter(Boolean).join(' ')}
        pie={<Boton tipo="tinta" ancho grande onClick={quitar}>Listo</Boton>}
      >
        {gente.length > 1 ? (
          <div style={{ marginBottom: 16 }}>
            <Segmento
              ancho alto etiqueta="De quién" valor={g.socio.id} onCambio={(v) => { setQuien(v); setCopiado(false); }}
              opciones={gente.map((x, i) => ({ valor: x.socio.id, etiqueta: nombreDePila(x.quien?.nombre) || `Persona ${i + 1}` }))}
            />
          </div>
        ) : null}
        <Qr texto={g.enlace} etiqueta={`Código QR del club de ${nombre || 'esta persona'}`} />
        <p className="n-t17" style={{ margin: '14px 0 2px', textAlign: 'center' }}>Que lo lea con la cámara del móvil</p>
        <p className="n-suave" style={{ margin: 0, textAlign: 'center' }}>Es su enlace: entra en el club sin contraseña.</p>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
          <Boton tipo="quieto" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar enlace'}</Boton>
          <Boton tipo="quieto" onClick={() => window.open(enlaceWhatsapp(g.quien?.telefono, mensaje) ?? `https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener')}>
            Mandar por WhatsApp
          </Boton>
        </div>
      </Hoja>
    </>
  );
}

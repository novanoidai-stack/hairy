// Lo hablado con la clienta: conversaciones de la bandeja, lo que le ha mandado el salon de forma
// automatica y los contactos apuntados. Todo junto, de lo nuevo a lo antiguo.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { cargarHistorialMensajes, ESTADO_MENSAJE_META, resumenMensaje } from '@/lib/historialMensajes';
import { normalizarTelefono } from '@/lib/clientes/telefono';
import { useConversacionesCliente } from '@/lib/datos/fichaCliente';
import type { Contacto } from '@/lib/datos/contactos';
import { Seccion } from '../kit.web';

type Linea = { id: string; fecha: string; titulo: string; detalle?: string; ruta?: string };

const CANAL: Record<string, string> = { whatsapp: 'por WhatsApp', llamada: 'por teléfono', email: 'por correo', en_persona: 'en persona' };

export function SeccionMensajes({ negocioId, clienteId, telefono, puedeVerEnvios, contactos, refCaja }: {
  negocioId: string; clienteId: string; telefono: string | null; puedeVerEnvios: boolean; contactos: Contacto[]; refCaja?: (el: HTMLElement | null) => void;
}) {
  const router = useRouter();
  const conversaciones = useConversacionesCliente(negocioId, clienteId, telefono);
  const digitos = normalizarTelefono(telefono);
  const envios = useQuery({
    queryKey: ['historial_mensajes', negocioId, clienteId],
    enabled: puedeVerEnvios && digitos.length >= 7,
    queryFn: () => cargarHistorialMensajes(null, digitos, 0),
  });

  const lineas = useMemo(() => {
    const l: Linea[] = [];
    for (const c of conversaciones.data ?? []) {
      l.push({ id: `c-${c.id}`, fecha: c.ultimo_mensaje_at, titulo: c.origen === 'presupuesto' ? `Presupuesto${c.presupuestos?.numero ? ` P-${c.presupuestos.numero}` : ''}` : 'Conversación', detalle: c.estado === 'resuelta' ? 'Resuelta' : 'Abierta', ruta: `/(tabs)/bandeja?conversacion=${c.id}` });
    }
    for (const m of envios.data?.items ?? []) {
      // Un aviso que no llego de una cita ya borrada no deja nada por hacer y en la ficha solo tapa
      // lo que importa. Sigue en Campanas, en lo que ha salido del salon.
      if (m.estado === 'fallido' && !m.cita_inicio && m.tipo !== 'campana' && m.tipo !== 'lista_espera') continue;
      l.push({ id: m.id, fecha: m.fecha, titulo: resumenMensaje(m), detalle: ESTADO_MENSAJE_META[m.estado].label });
    }
    for (const c of contactos) {
      if (c.cliente_id !== clienteId || c.canal === 'ninguno') continue;
      l.push({ id: c.id, fecha: c.created_at, titulo: `Le escribiste ${CANAL[c.canal] ?? ''}`.trim(), detalle: c.nota ?? undefined });
    }
    return l.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
  }, [conversaciones.data, envios.data, contactos, clienteId]);

  return (
    <Seccion id="ficha-mensajes" titulo="Mensajes" refCaja={refCaja}>
      {lineas.length === 0 ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Aún no habéis hablado por aquí.</p> : null}
      {lineas.map((m) => {
        const dentro = (
          <>
            <span className="mc-visita-fecha">{new Date(m.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
            <span className="mc-visita-texto"><strong style={{ fontSize: 13, fontWeight: 400 }}>{m.titulo}</strong>{m.detalle ? <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.detalle}</span> : null}</span>
          </>
        );
        return m.ruta
          ? <button key={m.id} type="button" className="mc-visita" onClick={() => router.push(m.ruta as never)}>{dentro}</button>
          : <div key={m.id} className="mc-visita">{dentro}</div>;
      })}
    </Seccion>
  );
}

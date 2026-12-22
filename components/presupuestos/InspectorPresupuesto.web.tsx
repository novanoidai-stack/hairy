// Un presupuesto abierto. La accion principal cambia con lo que toca hacer: enviar, dar cita, cobrar.
// Lo demas, un gesto mas abajo.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { formatEUR } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { cargarMensajes, type MensajeConversacion } from '@/lib/bandeja';
import {
  actualizarPresupuesto, cargarLineas, eliminarPresupuesto, enviarPresupuestoPorCorreo, subirPresupuestoPdf,
  type Presupuesto, type PresupuestoLinea,
} from '@/lib/presupuestos';
import { descargarBlob, generarPresupuestoPdf } from '@/lib/presupuestoPdf';
import {
  fechaValidez, fraseSituacion, telefonoWhatsapp, textoWhatsapp, type Situacion,
} from '@/lib/presupuestosEstado';
import { Aviso, Boton, Cargando, Dialogo, Enlace, Fila, Hoja, Lista, Marca, Pliegue } from '@/components/numeros/kit.web';
import { urlSuelta } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

export interface SalonPdf { nombre: string; color: string; direccion: string | null; telefono: string | null; }
export interface CitaEnlazada { id: string; inicio: string; estado: string; cobrada: boolean | null; }

const dia = (iso: string) => format(parseISO(iso), "d 'de' MMMM", { locale: es });
const diaHora = (iso: string) => format(parseISO(iso), "EEEE d 'de' MMMM, HH:mm", { locale: es });

export function InspectorPresupuesto({ p, situacion, ahora, salon, gestor, cita, conversacionId, onCerrar, onCambio, onEditar, onCita, onCobrar, avisar }: {
  p: Presupuesto;
  situacion: Situacion;
  ahora: number;
  salon: SalonPdf;
  /** Cobrar es de propietario y direccion, igual que en Caja. */
  gestor: boolean;
  cita: CitaEnlazada | null;
  conversacionId: string | null;
  onCerrar: () => void;
  onCambio: () => void;
  onEditar: (lineas: PresupuestoLinea[]) => void;
  onCita: (lineas: PresupuestoLinea[]) => void;
  onCobrar: () => void;
  avisar: (texto: string, error?: boolean) => void;
}) {
  const router = useRouter();
  const [lineas, setLineas] = useState<PresupuestoLinea[] | null>(null);
  const [mensajes, setMensajes] = useState<MensajeConversacion[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [borrar, setBorrar] = useState(false);
  const telefono = telefonoWhatsapp(p.contacto_telefono);
  const enlace = urlSuelta(useDireccion(p.negocio_id), 'presupuesto', p.token);
  const cerrado = situacion === 'cobrado';

  useEffect(() => {
    let vivo = true;
    cargarLineas(p.id).then((l) => { if (vivo) setLineas(l); }).catch(() => { if (vivo) setLineas([]); });
    return () => { vivo = false; };
  }, [p.id, p.total_cents]);

  useEffect(() => {
    if (!conversacionId) return;
    let vivo = true;
    cargarMensajes(conversacionId).then((m) => { if (vivo) setMensajes(m); }).catch(() => {});
    return () => { vivo = false; };
  }, [conversacionId]);

  const hacer = async (quien: string, accion: () => Promise<void>) => {
    setError(''); setOcupado(quien);
    try { await accion(); } catch (e) { setError(mensajeDeError(e)); } finally { setOcupado(null); }
  };

  const crearPdf = () => generarPresupuestoPdf({
    salonNombre: salon.nombre, color: salon.color, salonDireccion: salon.direccion, salonTelefono: salon.telefono,
    numero: p.numero, fecha: parseISO(p.created_at), contactoNombre: p.contacto_nombre, titulo: p.titulo, notas: p.notas,
    lineas: (lineas ?? []).map((l) => ({ nombre: l.nombre, precio_cents: l.precio_cents, cantidad: l.cantidad })),
    totalCents: p.total_cents, validoHasta: p.valido_hasta,
  });

  // El estado lo cambia el edge cuando el correo sale. Antes se marcaba enviado antes de intentarlo
  // y un fallo dejaba como enviado lo que nunca salio.
  const correo = () => hacer('correo', async () => {
    await subirPresupuestoPdf(p.negocio_id, p.id, await crearPdf());
    await enviarPresupuestoPorCorreo(p.id);
    avisar(`Presupuesto enviado a ${p.contacto_email}.`);
    onCambio();
  });

  // El enlace solo se puede aceptar si esta enviado: un borrador compartido no le servia a la clienta.
  const marcarEnviado = () => (p.estado === 'borrador' ? { estado: 'enviado' as const } : {});

  const whatsapp = () => {
    if (!telefono) return;
    const texto = textoWhatsapp({ nombre: p.contacto_nombre, salon: salon.nombre, enlace });
    // Antes de ningun await: pasado ese punto el navegador lo trata como ventana emergente.
    window.open(`https://wa.me/${telefono}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
    hacer('whatsapp', async () => {
      await actualizarPresupuesto(p.id, { ...marcarEnviado(), enviado_whatsapp_at: new Date().toISOString() });
      avisar('WhatsApp abierto con el mensaje. Púlsale enviar allí.');
      onCambio();
    });
  };

  const copiar = () => hacer('copiar', async () => {
    await navigator.clipboard.writeText(enlace);
    if (p.estado === 'borrador') {
      await actualizarPresupuesto(p.id, marcarEnviado());
      onCambio();
    }
    avisar(p.estado === 'borrador' ? 'Enlace copiado. Queda como enviado.' : 'Enlace copiado.');
  });

  const descargar = () => hacer('pdf', async () => {
    const blob = await crearPdf();
    await subirPresupuestoPdf(p.negocio_id, p.id, blob).catch(() => {});
    descargarBlob(blob, `presupuesto-P-${p.numero}.pdf`);
  });

  const cambiar = (quien: string, cambios: Parameters<typeof actualizarPresupuesto>[1], texto: string) => hacer(quien, async () => {
    await actualizarPresupuesto(p.id, cambios);
    avisar(texto);
    onCambio();
  });

  const renovar = () => cambiar('renovar', {
    valido_hasta: fechaValidez(30, Date.now()), ...(p.estado === 'caducado' ? { estado: 'enviado' as const } : {}),
  }, voz('Vale 30 días más. Reenvíalo si quieres avisarla.', 'Vale 30 días más. Reenvíalo si quieres avisarlo.'));

  const eliminar = () => hacer('borrar', async () => {
    await eliminarPresupuesto(p.id);
    avisar(`Presupuesto P-${p.numero} eliminado.`);
    onCambio();
    onCerrar();
  });

  const cobrarTexto = `Cobrar ${formatEUR(p.total_cents, { decimales: 'auto' })}`;
  const reenvio = situacion === 'esperando' || situacion === 'sin_respuesta';
  const enviar = situacion === 'por_enviar' || reenvio;
  const verboEnviar = reenvio ? 'Reenviar' : 'Enviar';

  const principal = (() => {
    if (enviar && p.contacto_email) return <Boton tipo="principal" ancho onClick={correo} disabled={!!ocupado || !lineas}>{ocupado === 'correo' ? 'Enviando…' : `${verboEnviar} por correo`}</Boton>;
    if (enviar && telefono) return <Boton tipo="principal" ancho onClick={whatsapp} disabled={!!ocupado}>{verboEnviar} por WhatsApp</Boton>;
    if (enviar) return <Boton tipo="principal" ancho onClick={() => lineas && onEditar(lineas)}>Añadir correo o teléfono</Boton>;
    if (situacion === 'por_citar') return <Boton tipo="principal" ancho onClick={() => lineas && onCita(lineas)} disabled={!lineas}>Convertir en cita</Boton>;
    if (situacion === 'por_cobrar' && gestor) return <Boton tipo="principal" ancho onClick={onCobrar}>{cobrarTexto}</Boton>;
    if (situacion === 'caducado') return <Boton tipo="principal" ancho onClick={renovar} disabled={!!ocupado}>Renovar 30 días</Boton>;
    if (situacion === 'rechazado') return <Boton tipo="principal" ancho onClick={() => cambiar('reabrir', { estado: 'borrador' }, 'Vuelve a estar por enviar.')} disabled={!!ocupado}>Volver a por enviar</Boton>;
    return null;
  })();

  return (
    <Hoja
      titulo={`P-${p.numero} · ${p.contacto_nombre || 'Sin nombre'}`} onCerrar={onCerrar} alta tamano="ancha"
      detalle={fraseSituacion(p, situacion, ahora)}
      pie={principal ?? undefined}
    >
      {error ? <div style={{ marginBottom: 12 }}><Aviso tono="error" texto={error} /></div> : null}
      {cita?.cobrada && p.estado !== 'cobrado' ? (
        <div style={{ marginBottom: 12 }}><Aviso tono="aviso" titulo="La cita ya está cobrada" texto="Por eso no se ofrece cobrar el presupuesto: se cobraría dos veces." /></div>
      ) : null}

      {p.titulo ? <p className="n-t17" style={{ margin: '4px 0 10px' }}>{p.titulo}</p> : null}
      {lineas == null ? <Cargando lineas={3} /> : (
        <Lista>
          {lineas.map((l) => (
            <Fila key={l.id ?? l.nombre} titulo={l.nombre} detalle={l.cantidad > 1 ? `${l.cantidad} × ${formatEUR(l.precio_cents)}` : undefined} valor={formatEUR(l.precio_cents * l.cantidad)} />
          ))}
        </Lista>
      )}
      <div className="p-total"><span>Total</span><strong>{formatEUR(p.total_cents)}</strong></div>

      <Lista>
        {p.contacto_telefono ? <Fila titulo="Teléfono" valor={p.contacto_telefono} /> : null}
        {p.contacto_email ? <Fila titulo="Correo" valor={<span className="n-corta" style={{ display: 'block', maxWidth: 260 }}>{p.contacto_email}</span>} /> : null}
        {p.valido_hasta ? <Fila titulo="Vale hasta" valor={dia(p.valido_hasta)} /> : null}
        {p.enviado_email_at ? <Fila titulo="Enviado por correo" valor={dia(p.enviado_email_at)} /> : null}
        {p.enviado_whatsapp_at ? <Fila titulo="Enviado por WhatsApp" valor={dia(p.enviado_whatsapp_at)} /> : null}
        {p.aceptado_at ? <Fila titulo="Aceptado" valor={dia(p.aceptado_at)} /> : null}
        {cita ? <Fila titulo="Cita" valor={<span style={{ textTransform: 'capitalize' }}>{diaHora(cita.inicio)}</span>} /> : null}
        {p.notas ? <Fila titulo="Notas" detalle={p.notas} /> : null}
      </Lista>

      {mensajes.length > 0 ? (
        <>
          <p className="p-etiqueta">{voz('Lo que ha dicho la clienta', 'Lo que ha dicho el cliente')}</p>
          {mensajes.slice(-3).map((m) => (
            <div className="p-mensaje" key={m.id}>
              {m.tipo === 'rechazo' ? <Marca tono="error">Rechazo</Marca> : m.tipo === 'cambio' ? <Marca tono="aviso">Pide un cambio</Marca> : null}
              <div>{m.cuerpo}</div>
              <small>{m.autor === 'cliente' ? voz('Clienta', 'Cliente') : local('Salón')} · {dia(m.created_at)}</small>
            </div>
          ))}
          <div style={{ marginTop: 8 }}><Enlace onClick={() => router.push('/(tabs)/bandeja' as never)}>Contestar en la bandeja</Enlace></div>
        </>
      ) : null}

      <div style={{ height: 14 }} />
      <Pliegue titulo="Más acciones" abierto={!principal}>
        <div className="p-acciones">
          {!cerrado && lineas ? <Boton compacto icono="create-outline" onClick={() => onEditar(lineas)}>Editar</Boton> : null}
          <Boton compacto icono="document-outline" onClick={descargar} disabled={!!ocupado || !lineas}>{ocupado === 'pdf' ? 'Generando…' : 'PDF'}</Boton>
          <Boton compacto icono="link-outline" onClick={copiar} disabled={!!ocupado}>Copiar enlace</Boton>
          {enviar && p.contacto_email && telefono ? <Boton compacto icono="chatbubble-outline" onClick={whatsapp} disabled={!!ocupado}>{verboEnviar} por WhatsApp</Boton> : null}
          {situacion === 'por_citar' && gestor ? <Boton compacto onClick={onCobrar}>Cobrar sin cita</Boton> : null}
          {enviar || situacion === 'caducado' ? <Boton compacto icono="checkmark" onClick={() => cambiar('aceptar', { estado: 'aceptado', aceptado_at: new Date().toISOString() }, 'Marcado como aceptado.')} disabled={!!ocupado}>Ha dicho que sí</Boton> : null}
          {reenvio || situacion === 'caducado' ? <Boton compacto onClick={() => cambiar('rechazar', { estado: 'rechazado' }, 'Marcado como rechazado.')} disabled={!!ocupado}>Ha dicho que no</Boton> : null}
          {situacion === 'esperando' || situacion === 'sin_respuesta' ? <Boton compacto onClick={renovar} disabled={!!ocupado}>Alargar 30 días</Boton> : null}
          {!cerrado ? <Boton compacto tipo="peligro" onClick={() => setBorrar(true)}>Eliminar</Boton> : null}
        </div>
      </Pliegue>

      {borrar ? (
        <Dialogo
          titulo={`¿Eliminar P-${p.numero}?`} texto={voz('La clienta dejará de poder abrir su enlace. No se puede deshacer.', 'El cliente dejará de poder abrir su enlace. No se puede deshacer.')} peligro
          confirmar="Eliminar" ocupado={ocupado === 'borrar'} onConfirmar={eliminar} onCancelar={() => setBorrar(false)}
        />
      ) : null}
    </Hoja>
  );
}

// Lo que no tiene vuelta atras vive junto y se confirma escribiendo. Antes la retencion RGPD estaba
// entre las politicas de senal y el borrado de la cuenta, debajo de la informacion del plan.
import { useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { Btn, Section } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

export function SeccionPrivacidad() {
  const { perfil, confirmar, avisar } = useAjustes();
  const demo = IS_DEMO_MODE;
  const [exportando, setExportando] = useState(false);
  const [depurando, setDepurando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tono: 'bien' | 'error' | 'neutro'; texto: string } | null>(null);

  // Portabilidad RGPD (art. 20). Que entra lo decide baja_salon_clasificacion() en BD, y la RPC
  // comprueba en servidor que quien pide es gestor.
  const exportar = async () => {
    setMensaje(null);
    setExportando(true);
    const { data, error } = await supabase.rpc('exportar_datos_negocio');
    setExportando(false);
    const resp = (data ?? null) as { ok: boolean; error?: string } | null;
    if (error || !resp?.ok) {
      setMensaje({ tono: 'error', texto: resp?.error || 'No se ha podido preparar el archivo. Inténtalo de nuevo.' });
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `mecha-export-${new Date().toISOString().slice(0, 10)}.json`;
    enlace.click();
    URL.revokeObjectURL(url);
  };

  const anonimizar = async () => {
    setMensaje(null);
    setDepurando(true);
    try {
      // Primero CONTAR: quien vive de su cartera tiene derecho a saber a cuantas fichas afecta antes
      // de que sea irreversible. Preguntar «¿seguro?» sin decir el numero no es avisar.
      const { data: previo, error: errorPrevio } = await supabase.rpc('ejecutar_retencion_rgpd', { p_solo_contar: true });
      if (errorPrevio) throw errorPrevio;
      const cuenta = previo as { ok?: boolean; error?: string; candidatos?: number; por_tanda?: number } | null;
      if (!cuenta?.ok) throw new Error(cuenta?.error ?? 'No se ha podido consultar.');

      const candidatas = cuenta.candidatos ?? 0;
      if (candidatas === 0) {
        setMensaje({ tono: 'neutro', texto: voz('Ninguna clienta lleva 3 años sin venir. No se ha tocado nada.', 'Ningún cliente lleva 3 años sin venir. No se ha tocado nada.') });
        return;
      }
      const tanda = Math.min(candidatas, cuenta.por_tanda ?? 100);
      const seguir = await confirmar({
        titulo: `Anonimizar ${tanda} ${tanda === 1 ? voz('clienta', 'cliente') : voz('clientas', 'clientes')}`,
        texto: `${candidatas === 1 ? voz('Hay 1 clienta', 'Hay 1 cliente') : voz(`Hay ${candidatas} clientas`, `Hay ${candidatas} clientes`)} sin actividad en más de 3 años. `
          + `Se borran los datos personales, la ficha de color y las notas de ${tanda}. No se puede deshacer.\n\nEscribe ANONIMIZAR para seguir.`,
        accion: 'Anonimizar',
        peligro: true,
        escribir: 'ANONIMIZAR',
      });
      if (!seguir) return;

      const { data, error } = await supabase.rpc('ejecutar_retencion_rgpd');
      if (error) throw error;
      const res = data as { ok?: boolean; error?: string; clientes_anonimizados?: number; quedan?: number } | null;
      if (!res?.ok) throw new Error(res?.error ?? 'No se ha podido completar.');
      const quedan = res.quedan ?? 0;
      setMensaje({
        tono: 'bien',
        texto: voz(`Clientas anonimizadas: ${res.clientes_anonimizados ?? 0}.${quedan > 0 ? ` Quedan ${quedan}: vuelve a pulsar para la siguiente tanda.` : ''}`, `Clientes anonimizados: ${res.clientes_anonimizados ?? 0}.${quedan > 0 ? ` Quedan ${quedan}: vuelve a pulsar para la siguiente tanda.` : ''}`),
      });
    } catch (e) {
      setMensaje({ tono: 'error', texto: mensajeDeError(e, 'No se ha podido completar. Inténtalo de nuevo.') });
    } finally {
      setDepurando(false);
    }
  };

  // Un salon con datos no se cierra borrando una cuenta: hay que devolverle sus datos, parar la
  // suscripcion y conservar lo fiscal. Eso lo tramita el equipo.
  const solicitarBaja = async () => {
    const seguir = await confirmar({
      titulo: local('Solicitar la baja del salón'),
      texto: voz(local('Eres titular de un salón con datos, así que tu cuenta no se puede borrar por sí sola. Te entregamos una copia, cancelamos la suscripción y borramos los datos de tus clientas, conservando solo lo que la ley obliga.'), local('Eres titular de un salón con datos, así que tu cuenta no se puede borrar por sí sola. Te entregamos una copia, cancelamos la suscripción y borramos los datos de tus clientes, conservando solo lo que la ley obliga.')),
      accion: 'Solicitar la baja',
      peligro: true,
    });
    if (!seguir) return;
    const asunto = local('Solicitud de baja del salón');
    const texto = local`El titular solicita la baja del salón ${perfil.nombre_negocio || ''}.`;
    const { error } = await supabase.rpc('crear_mensaje_soporte', { p_asunto: asunto, p_mensaje: texto, p_origen: 'ajustes' });
    if (error) {
      setMensaje({ tono: 'error', texto: mensajeDeError(error, 'No se ha podido enviar la solicitud. Inténtalo de nuevo.') });
      return;
    }
    // Aviso por correo al equipo. Si falla, la solicitud ya esta guardada y se ve en el panel.
    void supabase.functions.invoke('notificar-soporte', {
      body: { asunto, mensaje: texto, negocio: perfil.nombre_negocio, autor_email: perfil.email },
    }).then(() => {}, () => {});
    setMensaje({ tono: 'bien', texto: local('Solicitud enviada. Te escribiremos para entregarte la copia y cerrar el salón en un máximo de 30 días.') });
  };

  const eliminar = async () => {
    setMensaje(null);
    const correo = perfil.email || '';
    const seguir = await confirmar({
      titulo: 'Eliminar tu cuenta',
      texto: `Se borra tu perfil y pierdes el acceso para siempre. No se puede deshacer.\n\nEscribe tu correo (${correo}) para seguir.`,
      accion: 'Eliminar mi cuenta',
      peligro: true,
      escribir: correo,
    });
    if (!seguir) return;
    setEliminando(true);
    const { error } = await supabase.rpc('eliminar_propia_cuenta');
    setEliminando(false);
    if (error?.message?.includes('baja_salon_requerida')) { await solicitarBaja(); return; }
    if (error) {
      setMensaje({ tono: 'error', texto: mensajeDeError(error, 'No se ha podido eliminar la cuenta. Inténtalo de nuevo.') });
      return;
    }
    avisar('Cuenta eliminada');
    // La cuenta ya no existe: aunque cerrar la sesion falle, se sale igual.
    const { error: errorSalir } = await supabase.auth.signOut();
    if (errorSalir) reportarError(errorSalir, { origen: 'app', tipo: 'operativo' });
    window.location.href = '/index.html';
  };

  const alFallar = (e: unknown) => {
    reportarError(e, { origen: 'app', tipo: 'operativo' });
    setMensaje({ tono: 'error', texto: mensajeDeError(e, 'No se ha podido completar. Inténtalo de nuevo.') });
  };

  return (
    <>
      {demo ? <Mensaje>En la demo compartida no se exportan ni se borran datos.</Mensaje> : null}
      {mensaje ? <Mensaje tono={mensaje.tono}>{mensaje.texto}</Mensaje> : null}

      <Section title="Tus datos">
        <Ajuste id="exportar">
          <Btn variant="soft" size="sm" onClick={() => { exportar().catch(alFallar); }} disabled={demo || exportando}>
            {exportando ? 'Preparando…' : 'Descargar'}
          </Btn>
        </Ajuste>
      </Section>

      <Section title="Lo que no tiene vuelta atrás">
        <Ajuste id="retencion">
          <Btn variant="danger" size="sm" onClick={() => { anonimizar().catch(alFallar); }} disabled={demo || depurando}>
            {depurando ? 'Comprobando…' : 'Revisar'}
          </Btn>
        </Ajuste>
        <Ajuste id="eliminar_cuenta">
          <Btn variant="danger" size="sm" onClick={() => { eliminar().catch(alFallar); }} disabled={demo || eliminando}>
            {eliminando ? 'Eliminando…' : 'Eliminar'}
          </Btn>
        </Ajuste>
      </Section>
    </>
  );
}

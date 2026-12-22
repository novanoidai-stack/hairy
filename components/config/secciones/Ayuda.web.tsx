// Hablar con Mecha y las salidas que no son ajustes. Antes habia tres formas de escribir (mensaje,
// cuatro temas por mailto y un correo) para lo mismo: queda el mensaje, que llega al panel sin
// depender de que el navegador tenga un correo configurado, y los canales directos.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { isStaff } from '@/lib/auth';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { Btn, FieldRow, Section, SSelect } from '@/components/ui/SettingsAtoms';
import { Ajuste, CampoLargo, FilaIr, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { mensajeDeError } from '@/lib/errores';
import { local } from '@/lib/negocio/local';

// Canal de contacto oficial: el mismo que en las paginas legales de la web.
const SOPORTE_EMAIL = 'novanoidai@gmail.com';
const SOPORTE_TEL = '+34690792975';

const ASUNTOS = ['Reporte de problema', 'Sugerencia', 'Facturación y plan', 'Ayuda con el uso', 'Otro'];

export function SeccionAyuda() {
  const { negocioId, perfil, avisar } = useAjustes();
  const router = useRouter();
  const { isMobile } = useResponsive();
  const [esStaff, setEsStaff] = useState(false);
  const [asunto, setAsunto] = useState(ASUNTOS[0]);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    isStaff().then(setEsStaff).catch(() => setEsStaff(false));
  }, []);

  const enviar = async () => {
    const mensaje = texto.trim();
    if (!mensaje) { setError('Escribe el mensaje antes de enviarlo.'); return; }
    setEnviando(true);
    setError('');
    const { error: fallo } = await supabase.rpc('crear_mensaje_soporte', {
      p_asunto: asunto,
      p_mensaje: mensaje,
      // Ver el comentario gemelo en ayuda.web.tsx: al staff le llegaban iguales los dos formularios.
      p_origen: 'ajustes',
    });
    setEnviando(false);
    if (fallo) { setError(mensajeDeError(fallo, 'No se ha podido enviar. Inténtalo de nuevo.')); return; }
    setEnviado(true);
    setTexto('');
    // Aviso por correo al equipo. Si falla, el mensaje ya esta guardado y se ve en el panel.
    void supabase.functions.invoke('notificar-soporte', {
      body: { asunto, mensaje, negocio: perfil.nombre_negocio, autor_email: perfil.email },
    }).then(() => {}, () => {});
  };

  // Lleva los datos del salon para que nadie tenga que buscarlos.
  const correoPreparado = () => {
    const salon = perfil.nombre_negocio || '';
    const titulo = encodeURIComponent(`Mecha - Consulta${salon ? ` (${salon})` : ''}`);
    const cuerpo = encodeURIComponent(
      local`Hola equipo de Mecha,\n\n\n\n------------------------------\nSalón: ${salon || '--'}\nReferencia: ${negocioId}\nCorreo de la cuenta: ${perfil.email || '--'}`,
    );
    return `mailto:${SOPORTE_EMAIL}?subject=${titulo}&body=${cuerpo}`;
  };

  const copiarReferencia = () => {
    try { void navigator.clipboard?.writeText(negocioId); avisar('Referencia copiada'); } catch { /* sin portapapeles */ }
  };

  return (
    <>
      <Section title="Escríbenos">
        {enviado ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 0' }}>
            <span style={{ fontSize: 15, color: 'var(--m-bien)' }}>Mensaje enviado.</span>
            <Btn variant="soft" size="sm" onClick={() => setEnviado(false)}>Enviar otro</Btn>
          </div>
        ) : (
          <Ajuste id="mensaje_soporte" full>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
              <SSelect value={asunto} onChange={setAsunto} options={ASUNTOS.map((a) => ({ value: a, label: a }))} width={260} />
              <CampoLargo value={texto} onChange={setTexto} etiqueta="Mensaje" placeholder="Cuéntanos qué ha pasado" />
              {error ? <span role="alert" style={{ fontSize: 13, color: 'var(--m-error)' }}>{error}</span> : null}
              <div>
                <Btn variant="primary" onClick={() => { void enviar(); }} disabled={enviando || !texto.trim()}>
                  {enviando ? 'Enviando…' : 'Enviar mensaje'}
                </Btn>
              </div>
            </div>
          </Ajuste>
        )}
      </Section>

      <Section title="Otras formas de hablar con nosotros">
        <div className="aj-ancla">
          <FieldRow label="Correo" hint={SOPORTE_EMAIL}>
            <Btn variant="soft" size="sm" onClick={() => { window.location.href = correoPreparado(); }}>Escribir</Btn>
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label="Teléfono" hint={`${SOPORTE_TEL}. De lunes a viernes, de 9:00 a 19:00.`}>
            <Btn variant="soft" size="sm" onClick={() => { window.location.href = `tel:${SOPORTE_TEL}`; }}>Llamar</Btn>
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label={local('Referencia de tu salón')} hint={negocioId || '--'}>
            <Btn variant="soft" size="sm" onClick={copiarReferencia} disabled={!negocioId}>Copiar</Btn>
          </FieldRow>
        </div>
      </Section>

      <Section title="Más">
        <div data-ajuste="manuales">
          <FilaIr titulo="Manuales y preguntas frecuentes" onClick={() => router.push('/(tabs)/ayuda' as never)} />
        </div>
        <div data-ajuste="puesta_en_marcha">
          <FilaIr
            titulo="Repetir la puesta en marcha"
            sub="Vuelve al asistente del principio."
            onClick={() => router.push({ pathname: '/(tabs)', params: { onboarding: '1' } } as never)}
          />
        </div>
        {esStaff ? (
          <FilaIr
            titulo="Panel de staff"
            sub={local('Solicitudes, altas de salones y estado de cuentas.')}
            onClick={() => { window.location.href = '/admin.html'; }}
          />
        ) : null}
        {/* Salir del software sin cerrar sesion. En escritorio esta en el menu de la persona. */}
        {isMobile && !IS_DEMO_MODE ? (
          <FilaIr
            titulo="Volver a la web"
            onClick={() => { try { (window.top || window).location.href = '/'; } catch { window.location.href = '/'; } }}
          />
        ) : null}
      </Section>

      {IS_DEMO_MODE ? <Mensaje>En la demo los mensajes no llegan a nadie.</Mensaje> : null}
    </>
  );
}

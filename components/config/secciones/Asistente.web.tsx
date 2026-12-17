// El asistente. Antes Ajustes decia «siempre activo», pero `asistenteAgendaActivo` lo apagaba y no
// habia interruptor en ninguna pantalla. La palabra de activacion vivia en una pestana inalcanzable.
import { useEffect, useRef, useState } from 'react';
import { Section, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, FilaIr, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { soportaVozNavegador } from '@/lib/hooks/useChispaVoz.web';
import { WAKEWORD_ACTIVO_KEY } from '@/lib/hooks/useChispaWakeWord.web';
import { CHISPA_WAKEWORD_TOGGLE_EVENT } from '@/lib/chispaBloques';

export function SeccionAsistente() {
  const { cfg, poner, incluye, ir } = useAjustes();
  const [escucha, setEscucha] = useState(false);
  const soporta = useRef(soportaVozNavegador()).current;

  useEffect(() => {
    try { setEscucha(localStorage.getItem(WAKEWORD_ACTIVO_KEY) === '1'); } catch { /* sin almacenamiento */ }
  }, []);

  // No monta la escucha: esa vive en el panel, siempre montado. Solo guarda la preferencia y le
  // avisa, para que el cambio surta efecto sin recargar.
  const cambiarEscucha = (v: boolean) => {
    setEscucha(v);
    try { localStorage.setItem(WAKEWORD_ACTIVO_KEY, v ? '1' : '0'); } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new CustomEvent(CHISPA_WAKEWORD_TOGGLE_EVENT, { detail: { activo: v } }));
  };

  if (!incluye('ia_chispa')) {
    return (
      <>
        <Mensaje>El asistente se contrata aparte de tu plan.</Mensaje>
        <FilaIr titulo="Ver tu plan" onClick={() => ir('plan')} />
      </>
    );
  }

  const on = cfg.asistenteAgendaActivo;
  return (
    <Section title="Asistente">
      <Ajuste id="asistenteAgendaActivo"><Toggle on={on} onChange={(v) => poner('asistenteAgendaActivo', v)} /></Ajuste>
      <Ajuste id="briefingProactivoActivo" disabled={!on}>
        <Toggle on={cfg.briefingProactivoActivo} disabled={!on} onChange={(v) => poner('briefingProactivoActivo', v)} />
      </Ajuste>
      <Ajuste id="asistenteProfesionalEscribe" disabled={!on}>
        <Toggle on={cfg.asistenteProfesionalEscribe} disabled={!on} onChange={(v) => poner('asistenteProfesionalEscribe', v)} />
      </Ajuste>
      <Ajuste
        id="palabra_activacion"
        disabled={!on || !soporta}
        efecto={soporta ? 'El audio lo procesa tu navegador. Mecha no lo recibe hasta que oye la frase.' : 'Necesitas Chrome o Edge.'}
      >
        <Toggle on={escucha} disabled={!on || !soporta} onChange={cambiarEscucha} />
      </Ajuste>
    </Section>
  );
}

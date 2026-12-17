// Registro de jornada y lo que cada persona ve de si misma en Mi jornada.
import { NumberInput, Section, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { voz } from '@/lib/negocio/voz';

export function SeccionJornada() {
  const { cfg, poner, confirmar } = useAjustes();

  const cambiarBloqueo = async (v: boolean) => {
    if (v) {
      const ok = await confirmar({
        titulo: 'Exigir fichar para trabajar',
        texto: voz('Nadie podrá usar la agenda ni la caja hasta fichar la entrada. Si alguien se olvida, se queda sin acceso delante de una clienta.', 'Nadie podrá usar la agenda ni la caja hasta fichar la entrada. Si alguien se olvida, se queda sin acceso delante de un cliente.'),
        accion: 'Exigir fichar',
        peligro: true,
      });
      if (!ok) return;
    }
    poner('control_horario_bloquear', v);
  };

  return (
    <>
      <Mensaje>Mecha guarda cada entrada, salida y pausa con la hora del servidor, sin poder editarlas, y las conserva cuatro años.</Mensaje>
      <Section title="Fichar">
        <Ajuste id="control_horario_exigir_fichaje">
          <Toggle on={cfg.control_horario_exigir_fichaje} onChange={(v) => poner('control_horario_exigir_fichaje', v)} />
        </Ajuste>
        <Ajuste id="control_horario_bloquear"><Toggle on={cfg.control_horario_bloquear} onChange={cambiarBloqueo} /></Ajuste>
        <Ajuste id="control_horario_jornada_semanal">
          <NumberInput value={cfg.control_horario_jornada_semanal} onChange={(v) => poner('control_horario_jornada_semanal', v as number)} unit="h" min={1} max={60} step={0.5} />
        </Ajuste>
      </Section>
      <Section title="Lo que ve cada persona en Mi jornada">
        <Ajuste id="mi_jornada_mostrar_importes">
          <Toggle on={cfg.mi_jornada_mostrar_importes} onChange={(v) => poner('mi_jornada_mostrar_importes', v)} />
        </Ajuste>
        <Ajuste id="mi_jornada_mostrar_comision">
          <Toggle on={cfg.mi_jornada_mostrar_comision} onChange={(v) => poner('mi_jornada_mostrar_comision', v)} />
        </Ajuste>
      </Section>
    </>
  );
}

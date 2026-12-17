// Mensajes automaticos a clientas. Los manda el motor de WhatsApp segun `notificaciones_pendientes`.
import { NumberInput, Section, TimeInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { efectoNoMolestar, efectoRecordatorio } from '@/lib/ajustes/efectos';

export function SeccionAvisos() {
  const { cfg, poner } = useAjustes();
  return (
    <>
      <Mensaje>Salen por WhatsApp. El texto lo aprueba Meta: solo cambian los datos de cada cita.</Mensaje>
      <Section title="Qué se envía">
        <Ajuste id="notifConfirmacionActiva"><Toggle on={cfg.notifConfirmacionActiva} onChange={(v) => poner('notifConfirmacionActiva', v)} /></Ajuste>
        <Ajuste id="notifRecordatorioActiva" efecto={cfg.notifRecordatorioActiva ? efectoRecordatorio(Number(cfg.notifRecordatorioHoras)) : null}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {cfg.notifRecordatorioActiva ? (
              <NumberInput value={cfg.notifRecordatorioHoras} onChange={(v) => poner('notifRecordatorioHoras', v as number)} unit="h antes" min={1} max={72} />
            ) : null}
            <Toggle on={cfg.notifRecordatorioActiva} onChange={(v) => poner('notifRecordatorioActiva', v)} />
          </div>
        </Ajuste>
        <Ajuste id="notifResenaActiva"><Toggle on={cfg.notifResenaActiva} onChange={(v) => poner('notifResenaActiva', v)} /></Ajuste>
        <Ajuste id="notifSenalActiva"><Toggle on={cfg.notifSenalActiva} onChange={(v) => poner('notifSenalActiva', v)} /></Ajuste>
        <Ajuste id="notifRetrasoActiva"><Toggle on={cfg.notifRetrasoActiva} onChange={(v) => poner('notifRetrasoActiva', v)} /></Ajuste>
        <Ajuste id="notifCumpleanosActiva">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {cfg.notifCumpleanosActiva ? (
              <NumberInput value={cfg.notifCumpleanosDescuentoPct} onChange={(v) => poner('notifCumpleanosDescuentoPct', v as number)} unit="% regalo" min={0} max={100} step={5} />
            ) : null}
            <Toggle on={cfg.notifCumpleanosActiva} onChange={(v) => poner('notifCumpleanosActiva', v)} />
          </div>
        </Ajuste>
      </Section>
      <Section title="Cuándo">
        <Ajuste id="notifNoMolestar" efecto={cfg.notifNoMolestar ? efectoNoMolestar(cfg.notifNoMolestarInicio, cfg.notifNoMolestarFin) : null}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {cfg.notifNoMolestar ? (
              <>
                <TimeInput value={cfg.notifNoMolestarInicio} onChange={(v) => { if (v) poner('notifNoMolestarInicio', v); }} />
                <span style={{ fontSize: 13, color: 'var(--m-tinta-2)' }}>a</span>
                <TimeInput value={cfg.notifNoMolestarFin} onChange={(v) => { if (v) poner('notifNoMolestarFin', v); }} />
              </>
            ) : null}
            <Toggle on={cfg.notifNoMolestar} onChange={(v) => poner('notifNoMolestar', v)} />
          </div>
        </Ajuste>
      </Section>
    </>
  );
}

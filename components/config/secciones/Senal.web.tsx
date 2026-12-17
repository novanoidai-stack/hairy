// Senal y fianza: cuanto se pide por adelantado y a quien. El servidor exige plan Estudio; quien no
// lo tiene no llega aqui.
import { NumberInput, Section, Segmented, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, FilaIr } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { ajusteDe } from '@/lib/ajustes/registro';
import { efectoSenal } from '@/lib/ajustes/efectos';
import { voz } from '@/lib/negocio/voz';

// Lo que solo tiene sentido con la senal segun la clienta encendida. Si el buscador apunta aqui, se
// ensena igual, apagado: llegar a una pantalla sin el ajuste buscado seria peor.
const DETALLE = [
  'depositoModoClasificacion', 'depositoUmbralFiableCompletadas', 'depositoVipExento', 'depositoFactorRiesgo',
  'depositoUmbralAltoNoShows', 'depositoStaffExigir',
];

export function SeccionSenal() {
  const { cfg, poner, confirmar, ir, foco } = useAjustes();
  const on = cfg.depositoDinamicoActivo;
  const verDetalle = on || (foco !== null && DETALLE.includes(foco));
  const soloManual = cfg.depositoModoClasificacion === 'manual';
  const retener = cfg.depositoModoFianza === 'hold';
  const porServicio = ajusteDe('prepago_servicio');

  const cambiarCaptura = async (activo: boolean) => {
    if (activo) {
      const ok = await confirmar({
        titulo: 'Cobrar la retención sola',
        texto: voz('Al marcar una cita como «no vino», se cobrará de la tarjeta de esa clienta sin más pasos. Si te equivocas de cita, tendrás que devolverlo.', 'Al marcar una cita como «no vino», se cobrará de la tarjeta de ese cliente sin más pasos. Si te equivocas de cita, tendrás que devolverlo.'),
        accion: 'Cobrar sola',
        peligro: true,
      });
      if (!ok) return;
    }
    poner('depositoNoShowCapturaAuto', activo);
  };

  return (
    <>
      <Section title="Cuánto se pide">
        <div className="aj-ancla" data-ajuste="prepago_servicio">
          <FilaIr titulo={porServicio?.etiqueta ?? ''} sub={porServicio?.ayuda} onClick={() => ir('servicios')} />
        </div>
        <Ajuste id="depositoDinamicoActivo">
          <Toggle on={on} onChange={(v) => poner('depositoDinamicoActivo', v)} />
        </Ajuste>
        {verDetalle ? (
          <>
            <Ajuste id="depositoModoClasificacion" disabled={!on}>
              <Segmented
                disabled={!on}
                value={cfg.depositoModoClasificacion}
                onChange={(v) => poner('depositoModoClasificacion', v)}
                options={[
                  { value: 'auto', label: 'Historial' },
                  { value: 'manual', label: 'Tú' },
                  { value: 'ambos', label: 'Los dos' },
                ]}
              />
            </Ajuste>
            <Ajuste id="depositoUmbralFiableCompletadas" disabled={!on || soloManual}>
              <NumberInput
                disabled={!on || soloManual}
                value={cfg.depositoUmbralFiableCompletadas}
                onChange={(v) => poner('depositoUmbralFiableCompletadas', v as never)}
                unit="citas" min={1} max={20}
              />
            </Ajuste>
            <Ajuste id="depositoVipExento" disabled={!on || soloManual}>
              <Toggle disabled={!on || soloManual} on={cfg.depositoVipExento} onChange={(v) => poner('depositoVipExento', v)} />
            </Ajuste>
            <Ajuste id="depositoFactorRiesgo" disabled={!on}>
              <NumberInput disabled={!on} value={cfg.depositoFactorRiesgo} onChange={(v) => poner('depositoFactorRiesgo', v as never)} unit="×" min={1} max={5} />
            </Ajuste>
            <Ajuste
              id="depositoUmbralAltoNoShows"
              disabled={!on || soloManual}
              efecto={on ? efectoSenal(Number(cfg.depositoFactorRiesgo), Number(cfg.depositoUmbralFiableCompletadas), Number(cfg.depositoUmbralAltoNoShows)) : null}
            >
              <NumberInput
                disabled={!on || soloManual}
                value={cfg.depositoUmbralAltoNoShows}
                onChange={(v) => poner('depositoUmbralAltoNoShows', v as never)}
                unit="fallos" min={1} max={10}
              />
            </Ajuste>
            <Ajuste id="depositoStaffExigir" disabled={!on}>
              <Toggle disabled={!on} on={cfg.depositoStaffExigir} onChange={(v) => poner('depositoStaffExigir', v)} />
            </Ajuste>
          </>
        ) : null}
      </Section>

      <Section title="Cobrar o retener">
        <Ajuste id="depositoModoFianza">
          <Segmented
            value={cfg.depositoModoFianza}
            onChange={(v) => poner('depositoModoFianza', v)}
            options={[{ value: 'cobro', label: 'Cobrar' }, { value: 'hold', label: 'Retener' }]}
          />
        </Ajuste>
        {retener || foco === 'depositoNoShowCapturaAuto' ? (
          <Ajuste id="depositoNoShowCapturaAuto" disabled={!retener}>
            <Toggle disabled={!retener} on={cfg.depositoNoShowCapturaAuto} onChange={cambiarCaptura} />
          </Ajuste>
        ) : null}
      </Section>
    </>
  );
}

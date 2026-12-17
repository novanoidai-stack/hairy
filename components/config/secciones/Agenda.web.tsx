// Reglas de la agenda. Las de vista, retraso y reposos las aplica la propia agenda.
import { NumberInput, Section, Segmented, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, ListaOpciones, Plegable } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { useModulo } from '@/lib/negocio/usePerfil';

const ORGANIZADOR = ['agendaUmbralHuecoMin', 'agendaMargenReaccionMin', 'agendaMaxAdelantoMin'];

export function SeccionAgenda() {
  const { cfg, poner, foco } = useAjustes();
  const conFases = useModulo('fases');
  return (
    <>
      <Section title="Vista">
        <Ajuste id="defaultView">
          <Segmented value={cfg.defaultView} onChange={(v) => poner('defaultView', v)} options={[
            { value: 'dia', label: 'Día' }, { value: 'semana', label: 'Semana' }, { value: 'mes', label: 'Mes' },
          ]} />
        </Ajuste>
        <Ajuste id="startOfWeek">
          <Segmented value={cfg.startOfWeek} onChange={(v) => poner('startOfWeek', v)} options={[
            { value: 'lun', label: 'Lunes' }, { value: 'dom', label: 'Domingo' },
          ]} />
        </Ajuste>
        <Ajuste id="showOutsideHours"><Toggle on={cfg.showOutsideHours} onChange={(v) => poner('showOutsideHours', v)} /></Ajuste>
        <Ajuste id="compactEmpty"><Toggle on={cfg.compactEmpty} onChange={(v) => poner('compactEmpty', v)} /></Ajuste>
      </Section>

      <Section title="Citas">
        <Ajuste id="solapamiento" full>
          <ListaOpciones
            etiqueta="Dos citas a la vez"
            value={cfg.solapamiento as 'nunca' | 'reposo' | 'siempre'}
            onChange={(v) => poner('solapamiento', v)}
            opciones={[
              { value: 'nunca', label: 'Nunca. Ni siquiera dentro de un reposo' },
              { value: 'reposo', label: 'Solo dentro de un reposo' },
              { value: 'siempre', label: 'También encima de otra cita, con un aviso antes de guardar' },
            ]}
          />
        </Ajuste>
        <Ajuste id="completarManual"><Toggle on={cfg.completarManual} onChange={(v) => poner('completarManual', v)} /></Ajuste>
      </Section>

      <Section title="Si llega tarde o no viene">
        <Ajuste id="retrasoGrace">
          <NumberInput value={cfg.retrasoGrace} onChange={(v) => poner('retrasoGrace', v as number)} unit="min" min={0} max={60} step={5} />
        </Ajuste>
        <Ajuste id="noShowGrace">
          <NumberInput value={cfg.noShowGrace} onChange={(v) => poner('noShowGrace', v as number)} unit="min" min={5} max={120} step={5} />
        </Ajuste>
        <Ajuste id="contadorRetraso"><Toggle on={cfg.contadorRetraso} onChange={(v) => poner('contadorRetraso', v)} /></Ajuste>
        <Ajuste id="recolocarRetraso"><Toggle on={cfg.recolocarRetraso} onChange={(v) => poner('recolocarRetraso', v)} /></Ajuste>
      </Section>

      {conFases ? (
      <Section title="Reposos">
        <Ajuste id="aprovecharReposo"><Toggle on={cfg.aprovecharReposo} onChange={(v) => poner('aprovecharReposo', v)} /></Ajuste>
        <Ajuste id="reposoMargen" disabled={!cfg.aprovecharReposo}>
          <NumberInput value={cfg.reposoMargen} onChange={(v) => poner('reposoMargen', v as number)} unit="min" min={0} max={30} disabled={!cfg.aprovecharReposo} />
        </Ajuste>
        <Ajuste id="alertaReposo"><Toggle on={cfg.alertaReposo} onChange={(v) => poner('alertaReposo', v)} /></Ajuste>
        {cfg.alertaReposo ? (
          <div className="aj-ancla">
            <div className="sa-fila">
              <span className="sa-fila-etiqueta">Avisar a partir de</span>
              <div className="sa-fila-control">
                <NumberInput value={cfg.alertaReposoUmbral} onChange={(v) => poner('alertaReposoUmbral', v as number)} unit="a la vez" min={2} max={10} />
              </div>
            </div>
          </div>
        ) : null}
      </Section>
      ) : null}

      <Plegable titulo="Organizador de la agenda" foco={foco} ids={ORGANIZADOR}>
        <Ajuste id="agendaUmbralHuecoMin">
          <NumberInput value={cfg.agendaUmbralHuecoMin} onChange={(v) => poner('agendaUmbralHuecoMin', v as number)} unit="min" min={15} max={240} step={15} />
        </Ajuste>
        <Ajuste id="agendaMargenReaccionMin">
          <NumberInput value={cfg.agendaMargenReaccionMin} onChange={(v) => poner('agendaMargenReaccionMin', v as number)} unit="min" min={30} max={1440} step={30} />
        </Ajuste>
        <Ajuste id="agendaMaxAdelantoMin">
          <NumberInput value={cfg.agendaMaxAdelantoMin} onChange={(v) => poner('agendaMaxAdelantoMin', v as number)} unit="min" min={30} max={720} step={30} />
        </Ajuste>
      </Plegable>
    </>
  );
}

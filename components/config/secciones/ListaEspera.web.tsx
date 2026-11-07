// Oferta automatica de huecos. Apagada, la lista funciona a mano desde Hoy.
import { NumberInput, SSelect, Section, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { efectoListaEspera } from '@/lib/ajustes/efectos';

export function SeccionListaEspera() {
  const { cfg, poner } = useAjustes();
  const on = cfg.listaEsperaMatchingActivo;
  return (
    <Section title="Cuando se libera un hueco">
      <Ajuste id="listaEsperaMatchingActivo"><Toggle on={on} onChange={(v) => poner('listaEsperaMatchingActivo', v)} /></Ajuste>
      <Ajuste id="listaEsperaVentanaMin" disabled={!on}>
        <NumberInput value={cfg.listaEsperaVentanaMin} onChange={(v) => poner('listaEsperaVentanaMin', v as number)} unit="min" min={5} max={180} step={5} disabled={!on} />
      </Ajuste>
      <Ajuste
        id="listaEsperaMaxBloqueoHoras"
        disabled={!on}
        efecto={on ? efectoListaEspera(Number(cfg.listaEsperaVentanaMin), Number(cfg.listaEsperaMaxBloqueoHoras)) : null}
      >
        <NumberInput value={cfg.listaEsperaMaxBloqueoHoras} onChange={(v) => poner('listaEsperaMaxBloqueoHoras', v as number)} unit="h" min={1} max={48} disabled={!on} />
      </Ajuste>
      <Ajuste id="listaEsperaDesbloqueoDesde" disabled={!on}>
        <SSelect width={200} value={cfg.listaEsperaDesbloqueoDesde} disabled={!on} onChange={(v) => poner('listaEsperaDesbloqueoDesde', v)} options={[
          { value: 'primer_aviso', label: 'El primer aviso' },
          { value: 'ultimo_aviso', label: 'El último aviso' },
        ]} />
      </Ajuste>
      <Ajuste id="listaEsperaAntelacionMinHoras" disabled={!on}>
        <NumberInput value={cfg.listaEsperaAntelacionMinHoras} onChange={(v) => poner('listaEsperaAntelacionMinHoras', v as number)} unit="h" min={0} max={72} disabled={!on} />
      </Ajuste>
      <Ajuste id="listaEsperaOfertaPideSenal" disabled={!on}>
        <Toggle on={cfg.listaEsperaOfertaPideSenal} disabled={!on} onChange={(v) => poner('listaEsperaOfertaPideSenal', v)} />
      </Ajuste>
      <Ajuste id="listaEsperaAvisarCaducado" disabled={!on}>
        <Toggle on={cfg.listaEsperaAvisarCaducado} disabled={!on} onChange={(v) => poner('listaEsperaAvisarCaducado', v)} />
      </Ajuste>
    </Section>
  );
}

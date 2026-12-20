// Las citas a domicilio de este salon: cuanto se tarda en ir y volver, cuanto se cobra, si se pueden
// pedir desde la pagina de reservas, a que codigos postales se va y quien va.
//
// Todo esto lo lee tambien el servidor (config_domicilio): el portal nunca decide el trayecto ni la
// tarifa. Solo se pinta con el modulo domicilio encendido (Ajuste esconde lo que no esta en uso).
import { useEffect, useState } from 'react';
import { NumberInput, ScopeChip, Section, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { usePerfilNegocio } from '@/lib/negocio/usePerfil';
import { leerCodigosPostales } from '@/lib/portal/domicilio';

export function BloqueDomicilio() {
  const { cfg, poner, profesionales } = useAjustes();
  const perfil = usePerfilNegocio();
  const guardados = cfg.domicilioCodigosPostales ?? [];
  const [codigos, setCodigos] = useState(guardados.join(', '));
  const claveGuardados = guardados.join(',');

  // Si llegan de la cuenta despues de pintar (o los cambia otra pestaña), se ve lo guardado.
  useEffect(() => { setCodigos(claveGuardados.split(',').filter(Boolean).join(', ')); }, [claveGuardados]);

  if (!perfil.modulos.domicilio) return null;

  const elegidos = new Set(cfg.domicilioProfesionales ?? []);
  const equipo = profesionales.filter((p) => p.activo !== false);
  const alternar = (id: string) => {
    const siguiente = new Set(elegidos);
    if (siguiente.has(id)) siguiente.delete(id); else siguiente.add(id);
    poner('domicilioProfesionales', [...siguiente]);
  };

  return (
    <Section title="A domicilio">
      <Ajuste id="domicilioIdaMin">
        <NumberInput value={cfg.domicilioIdaMin} onChange={(v) => poner('domicilioIdaMin', v as never)} unit="min" step={5} max={240} />
      </Ajuste>
      <Ajuste id="domicilioVueltaMin">
        <NumberInput value={cfg.domicilioVueltaMin} onChange={(v) => poner('domicilioVueltaMin', v as never)} unit="min" step={5} max={240} />
      </Ajuste>
      <Ajuste id="domicilioTarifa">
        <NumberInput value={cfg.domicilioTarifa} onChange={(v) => poner('domicilioTarifa', v as never)} unit="€" step={1} max={1000} />
      </Ajuste>
      <Ajuste id="domicilioEnPortal">
        <Toggle on={cfg.domicilioEnPortal} onChange={(v) => poner('domicilioEnPortal', v)} />
      </Ajuste>
      {cfg.domicilioEnPortal ? (
        <>
          <Ajuste id="domicilioCodigosPostales" full>
            <div onBlur={() => poner('domicilioCodigosPostales', leerCodigosPostales(codigos))}>
              <STextInput value={codigos} onChange={setCodigos} placeholder="28001, 28002, 28003" />
            </div>
          </Ajuste>
          {equipo.length > 1 ? (
            <Ajuste id="domicilioProfesionales" full>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {equipo.map((p) => (
                  <ScopeChip key={p.id} label={p.nombre} active={elegidos.has(p.id)} onClick={() => alternar(p.id)} />
                ))}
              </div>
            </Ajuste>
          ) : null}
        </>
      ) : null}
    </Section>
  );
}

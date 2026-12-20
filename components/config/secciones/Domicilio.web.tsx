// Las citas a domicilio de este salon: cuanto se tarda en ir y volver, cuanto se cobra, si se pueden
// pedir desde la pagina de reservas, a que codigos postales se va, donde trabaja cada uno (solo en el
// salon, solo a domicilio o en los dos) y que servicios no se hacen en una casa.
//
// Todo esto lo lee tambien el servidor (config_domicilio): el portal nunca decide el trayecto ni la
// tarifa. Solo se pinta con el modulo domicilio encendido (Ajuste esconde lo que no esta en uso).
import { useEffect, useState } from 'react';
import { NumberInput, ScopeChip, Section, Segmented, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { usePerfilNegocio } from '@/lib/negocio/usePerfil';
import { leerCodigosPostales, leerEquipoDomicilio, leerSinServicios, type DondeAtiende } from '@/lib/portal/domicilio';
import { supabase } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';

const DONDE: { value: DondeAtiende; label: string }[] = [
  { value: 'salon', label: 'Salón' },
  { value: 'ambos', label: 'Los dos' },
  { value: 'domicilio', label: 'Domicilio' },
];

interface ServicioCorto { id: string; nombre: string }

export function BloqueDomicilio() {
  const { cfg, poner, profesionales, negocioId } = useAjustes();
  const perfil = usePerfilNegocio();
  const guardados = cfg.domicilioCodigosPostales ?? [];
  const [codigos, setCodigos] = useState(guardados.join(', '));
  const claveGuardados = guardados.join(',');
  const [servicios, setServicios] = useState<ServicioCorto[] | null>(null);
  const encendido = perfil.modulos.domicilio;

  // Si llegan de la cuenta despues de pintar (o los cambia otra pestaña), se ve lo guardado.
  useEffect(() => { setCodigos(claveGuardados.split(',').filter(Boolean).join(', ')); }, [claveGuardados]);

  useEffect(() => {
    if (!encendido || !negocioId) return;
    let vivo = true;
    supabase.from('servicios').select('id, nombre').eq('negocio_id', negocioId).eq('activo', true).order('nombre').then(({ data, error }) => {
      if (!vivo) return;
      if (error) { reportarError(error, { origen: 'app', tipo: 'operativo' }); setServicios([]); return; }
      setServicios((data ?? []) as ServicioCorto[]);
    });
    return () => { vivo = false; };
  }, [encendido, negocioId]);

  if (!encendido) return null;

  const equipo = profesionales.filter((p) => p.activo !== false);
  const donde = leerEquipoDomicilio(cfg.domicilioEquipo);
  // «Los dos» es lo de siempre: no se guarda, asi una persona nueva nace en los dos sitios.
  const ponerDonde = (id: string, valor: DondeAtiende) => {
    const siguiente = { ...donde };
    if (valor === 'ambos') delete siguiente[id]; else siguiente[id] = valor;
    poner('domicilioEquipo', siguiente);
  };
  const sin = new Set(leerSinServicios(cfg.domicilioSinServicios));
  const alternarServicio = (id: string) => {
    const siguiente = new Set(sin);
    if (siguiente.has(id)) siguiente.delete(id); else siguiente.add(id);
    poner('domicilioSinServicios', [...siguiente]);
  };
  const nadieEnSalon = equipo.length > 0 && equipo.every((p) => donde[p.id] === 'domicilio');
  const nadieACasa = equipo.length > 0 && equipo.every((p) => donde[p.id] === 'salon');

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
      {equipo.length > 0 ? (
        <Ajuste
          id="domicilioEquipo"
          full
          efecto={nadieACasa ? 'Nadie va a domicilio: no se podrá reservar a domicilio.' : nadieEnSalon ? 'Nadie atiende en el salón: por internet solo se podrá reservar a domicilio.' : null}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {equipo.map((p) => (
              <div key={p.id} role="group" aria-label={`Dónde trabaja ${p.nombre}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--m-tinta)', fontSize: 15, minWidth: 0 }}>{p.nombre}</span>
                <Segmented value={donde[p.id] ?? 'ambos'} options={DONDE} onChange={(v: DondeAtiende) => ponerDonde(p.id, v)} />
              </div>
            ))}
          </div>
        </Ajuste>
      ) : null}
      {servicios && servicios.length > 0 ? (
        <Ajuste id="domicilioSinServicios" full>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {servicios.map((x) => (
              <ScopeChip key={x.id} label={x.nombre} active={!sin.has(x.id)} onClick={() => alternarServicio(x.id)} />
            ))}
          </div>
        </Ajuste>
      ) : null}
      {cfg.domicilioEnPortal ? (
        <Ajuste id="domicilioCodigosPostales" full>
          <div onBlur={() => poner('domicilioCodigosPostales', leerCodigosPostales(codigos))}>
            <STextInput value={codigos} onChange={setCodigos} placeholder="28001, 28002, 28003" />
          </div>
        </Ajuste>
      ) : null}
    </Section>
  );
}

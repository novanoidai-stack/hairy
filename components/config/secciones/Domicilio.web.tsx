// Las citas a domicilio de este salon: cuanto se tarda en ir y volver, cuanto se cobra, si se pueden
// pedir desde la pagina de reservas, a que codigos postales se va, las zonas con otro precio y otro
// trayecto, donde trabaja cada uno (solo en el salon, solo a domicilio o en los dos) y que servicios no
// se hacen en una casa.
//
// Todo esto lo lee tambien el servidor (config_domicilio): el portal nunca decide el trayecto ni la
// tarifa. Solo se pinta con el modulo domicilio encendido (Ajuste esconde lo que no esta en uso).
import { useEffect, useState } from 'react';
import { Btn, IconBtn, NumberInput, ScopeChip, Section, Segmented, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { usePerfilNegocio } from '@/lib/negocio/usePerfil';
import {
  defectosDomicilio, leerCodigosPostales, leerEquipoDomicilio, leerSinServicios, type DefectosDomicilio, type DondeAtiende,
} from '@/lib/portal/domicilio';
import { supabase } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';
import { local } from '@/lib/negocio/local';

const DONDE: { value: DondeAtiende; label: string }[] = [
  { value: 'salon', label: local('Salón') },
  { value: 'ambos', label: 'Los dos' },
  { value: 'domicilio', label: 'Domicilio' },
];

interface ServicioCorto { id: string; nombre: string }

// Como se guarda una zona. Lo que no apunta es lo general (leerZonas y config_domicilio).
interface ZonaGuardada { nombre?: string; codigos?: string[]; tarifa?: number; ida?: number; vuelta?: number }

// Lo que devuelve NumberInput (numero o texto) como numero; lo que no se entiende, 0.
function numero_(v: string | number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function MiniCampo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 13, color: 'var(--m-tinta)' }}>{etiqueta}</span>
      {children}
    </label>
  );
}

function ZonaFila({ zona, numero, general, onCambio, onQuitar }: {
  zona: ZonaGuardada;
  numero: number;
  general: DefectosDomicilio;
  onCambio: (parte: ZonaGuardada) => void;
  onQuitar: () => void;
}) {
  const [nombre, setNombre] = useState(zona.nombre ?? '');
  const [codigos, setCodigos] = useState((zona.codigos ?? []).join(', '));
  const sinCodigos = (zona.codigos ?? []).length === 0;
  return (
    <div
      role="group"
      aria-label={`Zona ${zona.nombre || numero}`}
      style={{ border: '1px solid var(--m-linea)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }} onBlur={() => onCambio({ nombre: nombre.trim().slice(0, 40) })}>
          <STextInput value={nombre} onChange={setNombre} placeholder={`Zona ${numero} (por ejemplo, Centro)`} />
        </div>
        <IconBtn icon="trash" tone="danger" title="Quitar esta zona" onClick={onQuitar} />
      </div>
      <MiniCampo etiqueta="Códigos postales">
        <div onBlur={() => onCambio({ codigos: leerCodigosPostales(codigos) })}>
          <STextInput value={codigos} onChange={setCodigos} placeholder="28013, 28014" />
        </div>
      </MiniCampo>
      {sinCodigos ? <p className="aj-nota" style={{ margin: 0, padding: 0 }}>Sin códigos postales, esta zona no cuenta.</p> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <MiniCampo etiqueta="Precio">
          <NumberInput value={zona.tarifa ?? general.tarifa} onChange={(v) => onCambio({ tarifa: numero_(v) })} unit="€" step={1} max={1000} />
        </MiniCampo>
        <MiniCampo etiqueta="Ida">
          <NumberInput value={zona.ida ?? general.ida} onChange={(v) => onCambio({ ida: Math.round(numero_(v)) })} unit="min" step={5} max={240} />
        </MiniCampo>
        <MiniCampo etiqueta="Vuelta">
          <NumberInput value={zona.vuelta ?? general.vuelta} onChange={(v) => onCambio({ vuelta: Math.round(numero_(v)) })} unit="min" step={5} max={240} />
        </MiniCampo>
      </div>
    </div>
  );
}

function ZonasDomicilio({ valor, general, alCambiar }: {
  valor: unknown;
  general: DefectosDomicilio;
  alCambiar: (zonas: ZonaGuardada[]) => void;
}) {
  const zonas: ZonaGuardada[] = Array.isArray(valor)
    ? (valor.filter((z) => z && typeof z === 'object' && !Array.isArray(z)) as ZonaGuardada[])
    : [];
  const cambiar = (i: number, parte: ZonaGuardada) => alCambiar(zonas.map((z, j) => (j === i ? { ...z, ...parte } : z)));
  const quitar = (i: number) => alCambiar(zonas.filter((_, j) => j !== i));
  // Una zona nueva nace con lo general: se cambia solo lo que sea distinto.
  const anadir = () => alCambiar([...zonas, { nombre: '', codigos: [], tarifa: general.tarifa, ida: general.ida, vuelta: general.vuelta }]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {zonas.map((z, i) => (
        // La clave cambia al guardar los codigos: la fila vuelve a leer lo guardado (y si se quita una
        // de en medio, las de debajo no heredan el texto de otra).
        <ZonaFila
          key={`${i}|${(z.codigos ?? []).join(',')}|${zonas.length}`}
          zona={z} numero={i + 1} general={general}
          onCambio={(parte) => cambiar(i, parte)} onQuitar={() => quitar(i)}
        />
      ))}
      <div>
        <Btn icon="plus" size="sm" onClick={anadir}>Añadir zona</Btn>
      </div>
    </div>
  );
}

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
          efecto={nadieACasa ? 'Nadie va a domicilio: no se podrá reservar a domicilio.' : nadieEnSalon ? local('Nadie atiende en el salón: por internet solo se podrá reservar a domicilio.') : null}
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
      <Ajuste id="domicilioZonas" full>
        <ZonasDomicilio
          valor={cfg.domicilioZonas}
          general={defectosDomicilio(cfg as unknown as Record<string, unknown>)}
          alCambiar={(zonas) => poner('domicilioZonas', zonas)}
        />
      </Ajuste>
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

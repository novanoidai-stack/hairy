// Las redes del negocio, que salen en la portada de su web. Se escribe el usuario o se pega el enlace, y se
// guarda el enlace entero al salir de la casilla: a medio escribir aun no se sabe si vale.
import { useState } from 'react';
import { FieldRow, Section, STextInput } from '@/components/ui/SettingsAtoms';
import { Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { ejemploRed, enlaceDeRed, nombreRed, REDES, usuarioDeRed, type Red, type Redes } from '@/lib/negocio/redes';

type PorRed = Partial<Record<Red, string>>;
const sin = (o: PorRed, red: Red): PorRed => { const { [red]: _, ...resto } = o; return resto; };

export function RedesDelNegocio() {
  const { portal, ponerPortal } = useAjustes();
  const redes = (portal?.redes ?? {}) as Redes;
  const [escrito, setEscrito] = useState<PorRed>({});
  const [errores, setErrores] = useState<PorRed>({});

  const alSalir = (red: Red) => {
    const texto = escrito[red];
    if (texto === undefined) return;
    const r = enlaceDeRed(red, texto);
    if ('error' in r) { setErrores((e) => ({ ...e, [red]: r.error })); return; }
    setErrores((e) => sin(e, red));
    setEscrito((e) => sin(e, red));
    if ((redes[red] ?? null) === r.enlace) return;
    ponerPortal({ redes: r.enlace ? { ...redes, [red]: r.enlace } : sin(redes, red) });
  };

  return (
    <Section title="Tus redes" desc="Salen en la portada de tu web. Escribe tu usuario o pega el enlace.">
      <div className="aj-ancla" data-ajuste="redes">
        {REDES.map((red) => (
          <div key={red} onBlur={() => alSalir(red)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLElement).blur(); }}>
            <FieldRow label={nombreRed(red)}>
              <STextInput
                type="url" width={280} placeholder={ejemploRed(red)} value={escrito[red] ?? usuarioDeRed(red, redes[red])}
                onChange={(v) => setEscrito((e) => ({ ...e, [red]: v }))}
              />
            </FieldRow>
            {errores[red] ? <Mensaje tono="error">{errores[red]}</Mensaje> : null}
          </div>
        ))}
      </div>
    </Section>
  );
}

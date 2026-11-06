// Textos que se repiten en la ficha de una clienta, para no escribirlos cada vez.
import { useState } from 'react';
import { Btn, IconBtn, NumberInput, STextInput, Section } from '@/components/ui/SettingsAtoms';
import { Ajuste, CampoLargo, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { ajusteDe } from '@/lib/ajustes/registro';
import { ALERGIAS_HABITUALES, type PlantillaTexto } from '@/lib/ajustes/config';

export function SeccionPlantillas() {
  const { cfg, poner, incluye } = useAjustes();
  const [nueva, setNueva] = useState('');
  const alergias = cfg.catalogoAlergias ?? [];
  const ayuda = ajusteDe('catalogoAlergias');

  const anadir = () => {
    const v = nueva.trim();
    if (!v) return;
    if (!alergias.some((a) => a.toLowerCase() === v.toLowerCase())) poner('catalogoAlergias', [...alergias, v]);
    setNueva('');
  };

  return (
    <>
      <div data-ajuste="catalogoAlergias" className="aj-ancla" style={{ borderBottom: 0 }}>
        <Section title={ayuda?.etiqueta ?? 'Alergias'} desc={ayuda?.ayuda}>
          <div className="aj-chips">
            {alergias.map((a) => (
              <span key={a} className="aj-chip">
                {a}
                <IconBtn icon="x" size={26} title={`Quitar ${a}`} onClick={() => poner('catalogoAlergias', alergias.filter((x) => x !== a))} />
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <STextInput value={nueva} onChange={setNueva} placeholder="Añadir una alergia" />
            </div>
            <Btn variant="soft" onClick={anadir} disabled={!nueva.trim()}>Añadir</Btn>
            {alergias.length === 0 ? (
              <Btn variant="soft" onClick={() => poner('catalogoAlergias', ALERGIAS_HABITUALES)}>Usar las habituales</Btn>
            ) : null}
          </div>
        </Section>
      </div>

      <div data-demo-config="plantillas">
        <EditorPlantillas id="plantillasFormula" valores={cfg.plantillasFormula ?? []} onCambio={(v) => poner('plantillasFormula', v)}
          nombre="Cobrizo intenso" texto="7-77 + 8-77 a partes iguales, oxidante 20 vol, 35 min" />
      </div>
      <EditorPlantillas id="plantillasNota" valores={cfg.plantillasNota ?? []} onCambio={(v) => poner('plantillasNota', v)}
        nombre="Cuero sensible" texto="Proteger el contorno. Evitar amoniaco." />

      {incluye('inventario') ? (
        <Section title="Stock">
          <Ajuste id="merma_pct">
            <NumberInput value={cfg.merma_pct} onChange={(v) => poner('merma_pct', v as number)} unit="%" min={0} max={50} />
          </Ajuste>
        </Section>
      ) : null}
    </>
  );
}

function EditorPlantillas({ id, valores, onCambio, nombre, texto }: {
  id: string;
  valores: PlantillaTexto[];
  onCambio: (v: PlantillaTexto[]) => void;
  nombre: string;
  texto: string;
}) {
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoTexto, setNuevoTexto] = useState('');
  const a = ajusteDe(id);
  const cambiar = (i: number, clave: keyof PlantillaTexto, v: string) =>
    onCambio(valores.map((p, x) => (x === i ? { ...p, [clave]: v } : p)));
  const anadir = () => {
    if (!nuevoNombre.trim() || !nuevoTexto.trim()) return;
    onCambio([...valores, { nombre: nuevoNombre.trim(), texto: nuevoTexto.trim() }]);
    setNuevoNombre(''); setNuevoTexto('');
  };
  return (
    <div data-ajuste={id} className="aj-ancla" style={{ borderBottom: 0 }}>
      <Section title={a?.etiqueta ?? id} desc={a?.ayuda}>
        {a?.pendiente ? <Mensaje tono="aviso">Aún no hace efecto: se guarda, pero la ficha todavía no las ofrece.</Mensaje> : null}
        {valores.map((p, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0', borderBottom: '1px solid var(--m-linea)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}><STextInput value={p.nombre} onChange={(v) => cambiar(i, 'nombre', v)} placeholder={nombre} /></div>
              <IconBtn icon="trash" size={34} title="Quitar" onClick={() => onCambio(valores.filter((_, x) => x !== i))} />
            </div>
            <CampoLargo value={p.texto} onChange={(v) => cambiar(i, 'texto', v)} placeholder={texto} etiqueta="Texto" />
          </div>
        ))}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0' }}>
          <STextInput value={nuevoNombre} onChange={setNuevoNombre} placeholder={`Nombre, como «${nombre}»`} />
          <CampoLargo value={nuevoTexto} onChange={setNuevoTexto} placeholder={texto} etiqueta="Texto nuevo" />
          <div><Btn variant="soft" onClick={anadir} disabled={!nuevoNombre.trim() || !nuevoTexto.trim()}>Guardar</Btn></div>
        </div>
      </Section>
    </div>
  );
}

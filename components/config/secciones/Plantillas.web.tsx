// Textos que se repiten en la ficha de una clienta, para no escribirlos cada vez.
import { useState } from 'react';
import { Btn, IconBtn, NumberInput, STextInput, Section } from '@/components/ui/SettingsAtoms';
import { Ajuste, CampoLargo, FilaIr, Mensaje, PanelLateral } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { ajusteDe } from '@/lib/ajustes/registro';
import { mensajeDeError } from '@/lib/errores';
import { ALERGIAS_HABITUALES, normalizarPlantillas, type PlantillaTexto } from '@/lib/ajustes/config';
import { useModulo } from '@/lib/negocio/usePerfil';

export function SeccionPlantillas() {
  const { cfg, poner, incluye } = useAjustes();
  const conColor = useModulo('color');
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

      {conColor ? (
      <div data-demo-config="plantillas">
        <ListaPlantillas id="plantillasFormula" valores={normalizarPlantillas(cfg.plantillasFormula)} onCambio={(v) => poner('plantillasFormula', v)}
          nombre="Cobrizo intenso" texto="7-77 + 8-77 a partes iguales, oxidante 20 vol, 35 min" />
      </div>
      ) : null}
      <ListaPlantillas id="plantillasNota" valores={normalizarPlantillas(cfg.plantillasNota)} onCambio={(v) => poner('plantillasNota', v)}
        nombre="Cuero sensible" texto="Proteger el contorno. Evitar amoniaco." />

      {conColor && incluye('inventario') ? (
        <Section title="Stock">
          <Ajuste id="merma_pct">
            <NumberInput value={cfg.merma_pct} onChange={(v) => poner('merma_pct', v as number)} unit="%" min={0} max={50} />
          </Ajuste>
        </Section>
      ) : null}
    </>
  );
}

// Una fila por plantilla y el texto en un panel: abiertas todas a la vez eran una pagina de cajas.
function ListaPlantillas({ id, valores, onCambio, nombre, texto }: {
  id: string;
  valores: PlantillaTexto[];
  onCambio: (v: PlantillaTexto[]) => void;
  nombre: string;
  texto: string;
}) {
  const a = ajusteDe(id);
  const { confirmar, avisar } = useAjustes();
  const [editando, setEditando] = useState<number | 'nueva' | null>(null);
  const [borrador, setBorrador] = useState<PlantillaTexto>({ nombre: '', texto: '' });

  const abrir = (i: number | 'nueva') => {
    setBorrador(i === 'nueva' ? { nombre: '', texto: '' } : valores[i]);
    setEditando(i);
  };
  const guardar = () => {
    const limpia = { nombre: borrador.nombre.trim(), texto: borrador.texto.trim() };
    onCambio(editando === 'nueva' ? [...valores, limpia] : valores.map((p, x) => (x === editando ? limpia : p)));
    setEditando(null);
  };
  const quitar = async () => {
    const ok = await confirmar({ titulo: 'Quitar esta plantilla', texto: `«${borrador.nombre}» deja de estar disponible.`, accion: 'Quitar', peligro: true });
    if (!ok) return;
    onCambio(valores.filter((_, x) => x !== editando));
    setEditando(null);
  };

  return (
    <div data-ajuste={id} className="aj-ancla" style={{ borderBottom: 0 }}>
      <Section
        title={a?.etiqueta ?? id}
        desc={a?.ayuda}
        action={<Btn variant="soft" size="sm" icon="plus" onClick={() => abrir('nueva')}>Añadir</Btn>}
      >
        {a?.pendiente ? <Mensaje tono="aviso">Aún no hace efecto: se guarda, pero la ficha todavía no las ofrece.</Mensaje> : null}
        {valores.length === 0 ? <Mensaje>Todavía no tienes ninguna.</Mensaje> : null}
        {valores.map((p, i) => (
          <FilaIr key={`${p.nombre}-${i}`} titulo={p.nombre} sub={p.texto !== p.nombre ? p.texto : undefined} onClick={() => abrir(i)} />
        ))}
      </Section>

      {editando !== null ? (
        <PanelLateral
          titulo={editando === 'nueva' ? 'Nueva plantilla' : borrador.nombre || 'Plantilla'}
          onCerrar={() => setEditando(null)}
          pie={(
            <>
              {editando === 'nueva' ? <span /> : <Btn variant="danger" onClick={() => { quitar().catch((e) => avisar(mensajeDeError(e, 'No se ha podido quitar.'))); }}>Quitar</Btn>}
              <Btn variant="primary" disabled={!borrador.nombre.trim() || !borrador.texto.trim()} onClick={guardar}>Guardar</Btn>
            </>
          )}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <STextInput value={borrador.nombre} onChange={(v) => setBorrador((b) => ({ ...b, nombre: v }))} placeholder={`Nombre, como «${nombre}»`} />
            <CampoLargo value={borrador.texto} onChange={(v) => setBorrador((b) => ({ ...b, texto: v }))} placeholder={texto} etiqueta="Texto" />
          </div>
        </PanelLateral>
      ) : null}
    </div>
  );
}

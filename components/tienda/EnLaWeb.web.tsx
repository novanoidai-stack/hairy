// Un producto, en la web: si se ensena, con que foto y con que nota. Va dentro de su ficha de Stock. El
// interruptor y la foto se guardan al momento; la nota, con el resto de la ficha.
import './tienda.css';
import { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { cambiarFoto, fraseDeFallo, ponerEnLaWeb, type EnLaWeb as Estado } from '@/lib/tienda/datos';
import { comoSeVe, porQueNoSale } from '@/lib/tienda/enLaWeb';
import { prepararFoto } from '@/lib/tienda/prepararFoto.web';
import type { ProductoStock } from '@/lib/inventario/stock';
import { Area, Boton, Campo, Interruptor } from '@/components/numeros/kit.web';

export const NOTA_MAXIMA = 140;

export function EnLaWeb({ negocioId, producto: p, estado, cuando, apartadas, gestor, nota, onNota, onCambio, avisar }: {
  negocioId: string;
  producto: ProductoStock;
  estado: Estado;
  /** Lo que falta para que la tienda se vea desde la calle, detras de «cuando». Null si ya se ve. */
  cuando: string | null;
  /** Las unidades que ya esperan a alguien. */
  apartadas: number;
  gestor: boolean;
  nota: string;
  onNota: (v: string) => void;
  /** Lo que ya esta guardado. */
  onCambio: (cambio: Partial<Estado>) => void;
  avisar: (texto: string, error?: boolean) => void;
}) {
  const archivo = useRef<HTMLInputElement | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Lo que se acaba de tocar, mientras se guarda: el interruptor no espera a la conexion.
  const [poniendo, setPoniendo] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const foto = estado.foto;
  const publicado = poniendo ?? estado.publicado;
  const no = porQueNoSale(p);

  const alternar = async (valor: boolean) => {
    setError('');
    if (valor && no === 'precio') { setError('Ponle precio antes, en «Datos del producto», y guárdalo. Sin precio no sale en la web.'); return; }
    setPoniendo(valor);
    try {
      await ponerEnLaWeb(negocioId, [p.id], valor);
      onCambio({ publicado: valor });
      avisar(!valor ? `${p.nombre} ya no está en la web.` : cuando ? `${p.nombre} saldrá cuando ${cuando}.` : `${p.nombre} ya está en la web.`);
    } catch (e) {
      setError(fraseDeFallo(e, 'No se ha podido cambiar. Prueba otra vez.'));
    }
    setPoniendo(null);
  };

  const poner = async (nueva: File | null) => {
    setError('');
    if (IS_DEMO_MODE) { avisar('En la demo no se guardan fotos.'); return; }
    setOcupado(true);
    let reducida: Blob | null = null;
    if (nueva) {
      try { reducida = await prepararFoto(nueva); } catch {
        setError('Este navegador no puede abrir esa foto. Guárdala como JPG y elígela otra vez.');
        setOcupado(false);
        return;
      }
    }
    try {
      onCambio({ foto: await cambiarFoto(negocioId, p.id, reducida, foto) });
    } catch (e) {
      setError(fraseDeFallo(e, nueva ? 'No se ha podido subir la foto. Prueba otra vez.' : 'No se ha podido quitar la foto. Prueba otra vez.'));
    }
    setOcupado(false);
  };

  if (!gestor && !publicado && !foto) return null;
  return (
    <div className="td-web">
      <div className="td-web-cabeza">
        <span style={{ minWidth: 0 }}>
          <span className="td-web-titulo">En la web</span>
          <span className="td-web-detalle">{comoSeVe(p, publicado, apartadas, cuando)}</span>
        </span>
        {/* Si se mide en ml o gramos no se puede encender, pero si apagar. */}
        {gestor ? <Interruptor etiqueta={`Enseñar ${p.nombre} en la web`} activo={publicado} disabled={poniendo !== null || (no === 'medida' && !publicado)} onCambio={(v) => void alternar(v)} /> : null}
      </div>
      {error ? <p className="td-foto-nota error" role="alert">{error}</p> : null}
      {foto || gestor ? (
        <div className="td-web-foto">
          <span className={`td-mini${ocupado ? ' espera' : ''}`}>
            {foto ? <img src={foto} alt={`Foto de ${p.nombre}`} /> : <Ionicons name="image-outline" size={22} color="currentColor" />}
          </span>
          {gestor ? (
            <div style={{ minWidth: 0 }}>
              <div className="td-web-botones">
                <Boton disabled={ocupado} onClick={() => archivo.current?.click()}>{ocupado ? 'Guardando…' : foto ? 'Cambiar foto' : 'Poner foto'}</Boton>
                {foto && !ocupado ? <Boton tipo="quieto" onClick={() => void poner(null)}>Quitar</Boton> : null}
              </div>
              {publicado && !foto ? <p className="td-foto-nota">Con foto se ve mejor.</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <input ref={archivo} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void poner(f); }} />
      {gestor && (publicado || nota) ? (
        <Campo etiqueta="Nota para quien lo ve en la web" ayuda={nota.length > NOTA_MAXIMA - 40 ? `Te quedan ${NOTA_MAXIMA - nota.length} letras.` : undefined}>
          <Area value={nota} onChange={(e) => onNota(e.target.value)} rows={2} maxLength={NOTA_MAXIMA} placeholder="Estado, edición, tamaño…" />
        </Campo>
      ) : null}
    </div>
  );
}

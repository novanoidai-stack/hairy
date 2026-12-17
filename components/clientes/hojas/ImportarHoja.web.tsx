// Traer clientas de otro programa. Lo que lee el fichero vive en lib/clientes/importar.ts, con tests.
import { useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import type { ClienteCartera } from '@/lib/clientes/cartera';
import { leerFilas, separarNuevas, type ClientaImportada } from '@/lib/clientes/importar';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { Banda, Boton, Hoja } from '../kit.web';
import { voz } from '@/lib/negocio/voz';

const TANDA = 50;

export function ImportarHoja({ negocioId, cartera, onCerrar, onHecho }: {
  negocioId: string; cartera: ClienteCartera[]; onCerrar: () => void; onHecho: (n: number) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  const [fichero, setFichero] = useState<File | null>(null);
  const [nuevas, setNuevas] = useState<ClientaImportada[]>([]);
  const [yaEstan, setYaEstan] = useState(0);
  const [repetidas, setRepetidas] = useState(0);
  const [progreso, setProgreso] = useState<number | null>(null);
  const [fallidas, setFallidas] = useState(0);
  const [error, setError] = useState('');

  async function leer(f: File) {
    setError('');
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setError('Sube un Excel (.xlsx, .xls) o un CSV.'); return; }
    setFichero(f);
    try {
      const datos = new Uint8Array(await f.arrayBuffer());
      // xlsx pesa varios MB: se trae cuando ya hay un fichero que leer.
      const XLSX = await import('xlsx');
      const libro = XLSX.read(datos, { type: 'array' });
      const filas = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1 }) as (string | number)[][];
      const lectura = leerFilas(filas);
      if (lectura.clientas.length === 0) { setError(voz('No se ha encontrado ninguna clienta en ese fichero.', 'No se ha encontrado ningún cliente en ese fichero.')); setFichero(null); return; }
      const r = separarNuevas(lectura.clientas, cartera);
      setNuevas(r.nuevas);
      setYaEstan(r.yaEstan.length);
      setRepetidas(lectura.repetidas);
    } catch (e) {
      setError(mensajeDeError(e, 'No se ha podido leer ese fichero.'));
      setFichero(null);
    }
  }

  async function importar() {
    setProgreso(0);
    setError('');
    let hechas = 0;
    let mal = 0;
    try {
      for (let i = 0; i < nuevas.length; i += TANDA) {
        const tanda = nuevas.slice(i, i + TANDA).map((c) => ({ ...c, negocio_id: negocioId }));
        const { error: e } = await supabase.from('clientes').insert(tanda);
        if (e) {
          // Una fila mala no tumba las otras cuarenta y nueve.
          for (const fila of tanda) {
            const { error: e2 } = await supabase.from('clientes').insert(fila);
            if (e2) mal++; else hechas++;
          }
        } else {
          hechas += tanda.length;
        }
        setProgreso(Math.min(i + TANDA, nuevas.length));
      }
      if (mal > 0) { setFallidas(mal); setProgreso(null); setNuevas([]); return; }
      onHecho(hechas);
    } catch (e) {
      setError(mensajeDeError(e, 'Se ha cortado la importación.'));
      setProgreso(null);
    }
  }

  const trabajando = progreso !== null;

  return (
    <Hoja
      titulo={voz('Traer tus clientas', 'Traer tus clientes')}
      subtitulo="Desde Booksy, un Excel o un CSV"
      onCerrar={onCerrar}
      bloqueada={trabajando}
      pie={fallidas > 0 ? <Boton tipo="primario" onClick={() => onHecho(0)}>Cerrar</Boton> : (
        <>
          <Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton>
          {nuevas.length > 0 ? <Boton tipo="primario" onClick={() => void importar()} disabled={trabajando}>{trabajando ? `Importando ${progreso} de ${nuevas.length}…` : `Importar ${nuevas.length}`}</Boton> : null}
        </>
      )}
    >
      {fallidas > 0 ? <Banda tipo="aviso">{fallidas} no se han podido importar. Suele ser un teléfono repetido.</Banda> : null}

      {!fichero ? (
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files?.[0]; if (f) void leer(f); }}
          style={{ width: '100%', padding: '40px 16px', marginTop: 12, borderRadius: 18, background: encima ? 'var(--m-superficie-2)' : 'var(--m-superficie)', textAlign: 'center' }}
        >
          <span style={{ display: 'block', fontWeight: 500 }}>Arrastra aquí tu fichero</span>
          <span className="mc-segundo" style={{ fontSize: 13 }}>o pulsa para elegirlo</span>
        </button>
      ) : (
        <div style={{ marginTop: 12 }}>
          <div className="mc-fila">
            <span className="mc-fila-valor">{fichero.name}</span>
            {!trabajando ? <span className="mc-fila-accion"><button type="button" className="mc-enlace" onClick={() => { setFichero(null); setNuevas([]); entrada.current && (entrada.current.value = ''); }}>Cambiar</button></span> : null}
          </div>
          <p style={{ marginTop: 14 }}>
            <span className="mc-cifra">{nuevas.length}</span> <span className="mc-segundo">nuevas</span>
          </p>
          {yaEstan > 0 || repetidas > 0 ? (
            <p className="mc-segundo" style={{ marginTop: 2, fontSize: 13 }}>
              {yaEstan > 0 ? `${yaEstan} ya están en tu lista y no se tocan. ` : ''}
              {repetidas > 0 ? `${repetidas} estaban repetidas en el fichero.` : ''}
            </p>
          ) : null}
          <div style={{ marginTop: 12 }}>
            {nuevas.slice(0, 6).map((c, i) => (
              <div key={i} className="mc-fila">
                <span className="mc-fila-valor">{c.nombre}<small>{[telefonoLegible(c.telefono), c.email].filter(Boolean).join(' · ') || 'Sin contacto'}</small></span>
              </div>
            ))}
            {nuevas.length > 6 ? <p className="mc-segundo" style={{ marginTop: 8, fontSize: 13 }}>Y {nuevas.length - 6} más.</p> : null}
          </div>
        </div>
      )}
      <input ref={entrada} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void leer(f); }} />
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

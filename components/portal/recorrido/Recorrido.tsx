import { useMemo, useRef, useState } from 'react';
import { pasosDe, type DatosRecorrido, type Paso } from '@/lib/portal/recorrido';
import { Boton, BotonEnlace, Icono, Logo } from '../ui';
import { Certificado, Cuota, Estado, Indice } from './vistas';

function PantallaDe({ paso, pasos, datos, ir }: { paso: Paso; pasos: Paso[]; datos: DatosRecorrido; ir: (n: number) => void }) {
  if (paso.marco) return <div className="re-movil"><iframe key={paso.id} src={paso.marco} title={paso.titulo} /></div>;
  if (paso.imagen) return <div className="re-movil"><img key={paso.id} src={paso.imagen.src} alt={paso.imagen.alt} width="780" height="1624" /></div>;
  if (paso.vista === 'certificado' && datos.red) return <Certificado red={datos.red} />;
  if (paso.vista === 'cuota' && datos.red) return <Cuota red={datos.red} />;
  if (paso.vista === 'estado') return <Estado datos={datos} />;
  return <Indice pasos={pasos} ir={ir} />;
}

export function Recorrido({ datos }: { datos: DatosRecorrido }) {
  const pasos = useMemo(() => pasosDe(datos, window.location.hash), [datos]);
  const [id, setId] = useState(() => new URLSearchParams(window.location.search).get('paso') ?? pasos[0].id);
  const n = Math.max(0, pasos.findIndex((p) => p.id === id));
  const paso = pasos[n];
  const titulo = useRef<HTMLHeadingElement>(null);

  // Sin historial: dentro de los marcos hay paginas que si lo usan, y el boton de atras del movil es suyo.
  const ir = (i: number) => {
    const p = pasos[i];
    if (!p) return;
    setId(p.id);
    window.history.replaceState(null, '', `?paso=${p.id}${window.location.hash}`);
    window.scrollTo(0, 0);
    titulo.current?.focus({ preventScroll: true });
  };

  return (
    <div className="re">
      <header className="re-cabecera">
        <Logo src={datos.logo} alt={datos.nombre ?? ''} />
        <p>{n + 1} de {pasos.length}</p>
        <progress max={pasos.length} value={n + 1} aria-hidden="true" />
      </header>
      <main className={paso.marco || paso.imagen ? 're-cuerpo re-con-movil' : 're-cuerpo'}>
        <section className="re-texto" key={paso.id}>
          <h1 ref={titulo} tabIndex={-1}>{paso.titulo}</h1>
          <p>{paso.texto}</p>
          {paso.toca ? <p className="re-toca"><strong>Pruébalo.</strong> {paso.toca}</p> : null}
          {paso.aviso ? <p className="re-aviso"><Icono nombre="candado" /><span>{paso.aviso}</span></p> : null}
          {paso.enlace ? <BotonEnlace href={paso.enlace.href} target="_blank" rel="noopener noreferrer">{paso.enlace.texto}</BotonEnlace> : null}
        </section>
        <PantallaDe paso={paso} pasos={pasos} datos={datos} ir={ir} />
      </main>
      <nav className="re-mandos" aria-label="Pasos del recorrido">
        {n > 0 ? <Boton variante="secundario" onClick={() => ir(n - 1)}>Atrás</Boton> : null}
        {n < pasos.length - 1
          ? <Boton onClick={() => ir(n + 1)}>{n === 0 ? 'Empezar' : 'Siguiente'}</Boton>
          : <Boton onClick={() => ir(0)}>Volver al principio</Boton>}
      </nav>
    </div>
  );
}

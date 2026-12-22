// Barberos que van a casas con el sello de este negocio: codigo postal, quien va y reservar con esa
// persona en su pagina. El recorrido es el de www.mechaa.es/barberos-a-domicilio (web/assets/red.js).

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { fmtCentimos } from '@/lib/portal/cesta';
import { codigosALaVista, cpCompleto, enlaceEntrar, fraseCuota, limpiarCp, type DatosDomicilio } from '@/lib/portal/redDomicilio';
import { textosDomicilio } from '@/lib/portal/textos/domicilio';
import { Boton, BotonEnlace } from '../ui';
import { Avisame } from './Avisame';
import { FilaBarbero } from './FilaBarbero';
import type { Busqueda, useBusqueda } from './useBusqueda';

type Props = { datos: DatosDomicilio } & ReturnType<typeof useBusqueda>;

function Buscador({ cp, noExiste, ocupado, idioma, alBuscar }: { cp: string; noExiste: boolean; ocupado: boolean; idioma: string | null; alBuscar: (cp: string) => void }) {
  const { t } = textosDomicilio(idioma);
  const [texto, setTexto] = useState(cp);
  const [corto, setCorto] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const mal = corto ? t('e_cinco') : noExiste && texto === cp ? t('e_cp') : null;
  // Tocar un codigo de los de abajo lo escribe tambien arriba.
  useEffect(() => {
    if (ocupado) setTexto(cp);
  }, [cp, ocupado]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!cpCompleto(texto)) {
      setCorto(true);
      campo.current?.focus();
      return;
    }
    // En el movil, el teclado taparia lo que sale.
    campo.current?.blur();
    alBuscar(texto);
  }

  return (
    <form className="do-buscador" onSubmit={enviar} noValidate>
      <label htmlFor="do-cp">{t('cp')}</label>
      <input
        ref={campo} id="do-cp" name="cp" inputMode="numeric" autoComplete="postal-code" enterKeyHint="search" placeholder="28001" value={texto}
        aria-invalid={mal ? 'true' : undefined} aria-describedby={mal ? 'do-cp-mal' : undefined}
        onInput={(e) => {
          // «28 021», o pegado con letras detras: se queda lo que es.
          e.currentTarget.value = limpiarCp(e.currentTarget.value);
          setTexto(e.currentTarget.value);
          setCorto(false);
        }}
      />
      <Boton type="submit" cargando={ocupado}>{t(ocupado ? 'buscando' : 'ver')}</Boton>
      {mal ? <p id="do-cp-mal" className="nota nota-error" role="alert">{mal}</p> : null}
    </form>
  );
}

function Resultado({ busqueda, datos, buscar }: Props & { busqueda: Exclude<Busqueda, { fase: 'nada' }> }) {
  const { idioma } = datos;
  const { t } = textosDomicilio(idioma);
  const { cp } = busqueda;
  if (busqueda.fase === 'buscando') return <div className="do-espera" role="status" aria-label={t('buscando')}><i className="esq esq-titulo" /><i className="esq do-cara" /><i className="esq" /><i className="esq" /></div>;
  if (busqueda.fase === 'error') {
    const limite = busqueda.que === 'limite';
    return (
      <>
        <h2 className="do-titulo" tabIndex={-1}>{t(limite ? 'e_limite' : 'e_red')}</h2>
        <p className="do-texto">{t(limite ? 'e_limite_texto' : 'e_red_texto')}</p>
        <Boton variante="secundario" onClick={() => buscar(cp)}>{t('otra_vez')}</Boton>
      </>
    );
  }
  const { barberos } = busqueda;
  if (!barberos.length) return <Avisame key={cp} slug={datos.slug} negocio={datos.nombre ?? ''} cp={cp} idioma={idioma} />;
  return (
    <>
      <h2 className="do-titulo" tabIndex={-1}>{barberos.length === 1 ? t('uno') : t('varios', { n: barberos.length })}</h2>
      {barberos.length > 1 ? <p className="do-texto">{t('orden')}</p> : null}
      <ul className="do-lista">{barberos.map((b) => <FilaBarbero key={b.slug} b={b} cp={cp} idioma={idioma} />)}</ul>
    </>
  );
}

function Condicion({ que, children }: { que: string; children: ReactNode }) {
  return <div><dt>{que}</dt><dd>{children}</dd></div>;
}

export function Domicilio({ datos, busqueda, buscar }: Props) {
  const { idioma, red, codigos, slug } = datos;
  const { t, loc } = textosDomicilio(idioma);
  const negocio = datos.nombre ?? '';
  const resultado = useRef<HTMLElement>(null);
  const pedida = useRef(false);
  const cp = busqueda.fase === 'nada' ? '' : busqueda.cp;
  // Se arregla en el campo, y alli se dice.
  const noExiste = busqueda.fase === 'error' && busqueda.que === 'cp';

  // Lo que ha buscado quien esta mirando se le lleva delante. Si venia en la direccion, no se mueve nada.
  useEffect(() => {
    if (!pedida.current || busqueda.fase === 'buscando' || busqueda.fase === 'nada') return;
    pedida.current = false;
    if (noExiste) {
      document.getElementById('do-cp')?.focus();
      return;
    }
    resultado.current?.querySelector('h2')?.focus({ preventScroll: true });
    resultado.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [busqueda]);

  const alBuscar = (nuevo: string) => {
    pedida.current = true;
    buscar(nuevo);
  };
  const telefono = (datos.telefono ?? '').replace(/[^\d+]/g, '');

  return (
    <div className="do">
      <section className="do-cabecera">
        <h1>{t('titulo')}</h1>
        <p className="do-entradilla">{t('entradilla')}</p>
        <Buscador cp={cp} noExiste={noExiste} ocupado={busqueda.fase === 'buscando'} idioma={idioma} alBuscar={alBuscar} />
        {codigos.length ? (
          <div className="do-codigos">
            <span>{t('van_a')}</span>
            {codigosALaVista(codigos).map((c) => <button key={c} type="button" className="pildora" aria-pressed={c === cp} aria-label={t('ver_en', { cp: c })} onClick={() => alBuscar(c)}>{c}</button>)}
          </div>
        ) : null}
      </section>

      {busqueda.fase === 'nada' || noExiste ? null : (
        <section className="do-resultado" ref={resultado}>
          <Resultado busqueda={busqueda} datos={datos} buscar={alBuscar} />
        </section>
      )}

      <section className="do-antes" aria-labelledby="do-antes">
        <h2 className="do-titulo" id="do-antes">{t('antes')}</h2>
        <dl>
          <Condicion que={t('quien')}>{t('quien_texto', { negocio })}</Condicion>
          <Condicion que={t('cuanto')}>{t('cuanto_texto')}</Condicion>
          <Condicion que={t('menor')}>{t('menor_texto')}</Condicion>
          <Condicion que={t('mal')}>{t('mal_texto', { negocio })}{telefono ? <> <a href={`tel:${telefono}`}>{datos.telefono}</a></> : null}</Condicion>
        </dl>
      </section>

      {red?.admite ? (
        <section className="do-barbero" aria-labelledby="do-barbero">
          <div>
            <h2 className="do-titulo" id="do-barbero">{t('barbero')}</h2>
            <p className="do-texto">{t('barbero_texto')}</p>
            <BotonEnlace href={enlaceEntrar(slug)}>{t('entrar')}</BotonEnlace>
          </div>
          <dl>
            <Condicion que={t('b_prueba')}>{red.prueba_cents > 0 ? t('b_prueba_texto', { precio: fmtCentimos(red.prueba_cents, loc) }) : t('b_prueba_gratis')}</Condicion>
            <Condicion que={t('b_cuota')}>{t(fraseCuota(red), { precio: fmtCentimos(red.cuota_cents, loc), n: red.cuota_desde_cliente })}</Condicion>
            <Condicion que={t('b_corte')}>{t('b_corte_texto')}</Condicion>
            <Condicion que={t('b_programa')}>{t('b_programa_texto')}</Condicion>
            <Condicion que={t('b_falta')}>{t('b_falta_texto')}</Condicion>
          </dl>
        </section>
      ) : null}
    </div>
  );
}

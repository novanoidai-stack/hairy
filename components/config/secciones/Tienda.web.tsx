// La tienda: lo que se vende ademas de los servicios, para verlo y apartarlo desde la web.
//
// No vive en negocio_config: abrirla pide plan y portal encendido, y eso lo comprueba tienda_guardar(). Por
// eso lleva su propio guardado, que se comporta como el del resto de Ajustes: solo y sin boton.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Btn, NumberInput, Section, Segmented, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, CampoLargo, FilaIr, Flotante, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { EnlacePublico } from '@/components/config/EnlacePublico.web';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { contar } from '@/lib/dinero';
import { rutaTienda, urlCorta, urlNegocio } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';
import { cargarTienda, fraseDeFallo, guardarTienda, type AjustesTienda, type PanelTienda } from '@/lib/tienda/datos';
import { ErrorTienda } from '@/lib/tienda/respuesta';

const NOMBRES = ['Tienda', 'Cartas', 'Productos'];
const NOMBRE_MAXIMO = 24;
const NOTA_MAXIMA = 240;
const DIAS = { min: 1, max: 14 };
const POR_PERSONA = { min: 1, max: 10 };
const ESPERA_TEXTO_MS = 600;

const entre = (n: number | '', { min, max }: { min: number; max: number }): n is number => n !== '' && Number.isInteger(n) && n >= min && n <= max;

export function SeccionTienda() {
  const { negocioId, portal, avisar, ir } = useAjustes();
  const router = useRouter();
  const [panel, setPanel] = useState<PanelTienda | null>(null);
  // Lo que hay en pantalla. Mientras se escribe va por delante de lo guardado.
  const [v, setV] = useState<AjustesTienda | null>(null);
  const [otro, setOtro] = useState<string | null>(null);
  const [dias, setDias] = useState<number | ''>('');
  const [porPersona, setPorPersona] = useState<number | ''>('');
  const [error, setError] = useState<{ texto: string; codigo: string } | null>(null);
  const dir = useDireccion(negocioId, portal?.slug);

  const poner = useCallback((a: AjustesTienda) => {
    setV(a);
    setOtro(NOMBRES.includes(a.nombre) ? null : a.nombre);
    setDias(a.dias);
    setPorPersona(a.por_persona);
  }, []);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const p = await cargarTienda(negocioId);
      setPanel(p);
      poner(p.ajustes);
    } catch (e) {
      setError({ texto: fraseDeFallo(e, 'No se ha podido cargar tu tienda.'), codigo: 'carga' });
    }
  }, [negocioId, poner]);
  useEffect(() => { void cargar(); }, [cargar]);

  // --- Guardar: de una en una, y lo que se toca mientras tanto sale en la siguiente.
  const guardado = useRef<AjustesTienda | null>(null);
  guardado.current = panel?.ajustes ?? null;
  const pendiente = useRef<Partial<AjustesTienda>>({});
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enVuelo = useRef(false);

  const enviar = useCallback(async () => {
    clearTimeout(reloj.current);
    while (!enVuelo.current && Object.keys(pendiente.current).length > 0) {
      const cambios = pendiente.current;
      pendiente.current = {};
      enVuelo.current = true;
      try {
        setPanel(await guardarTienda(negocioId, cambios));
        // Un no del servidor se queda a la vista hasta que se toque algo; lo de la red ya se ha arreglado.
        setError((e) => (e?.codigo === 'red' ? null : e));
        avisar('Guardado');
      } catch (e) {
        const texto = fraseDeFallo(e, 'No se ha podido guardar.');
        if (!(e instanceof ErrorTienda)) {
          pendiente.current = { ...cambios, ...pendiente.current };
          setError({ texto, codigo: 'red' });
          enVuelo.current = false;
          return;
        }
        // El servidor ha dicho que no: vuelve a estar lo que hay, salvo lo que se haya tocado despues.
        if (guardado.current) poner({ ...guardado.current, ...pendiente.current });
        setError({ texto, codigo: e.codigo });
      }
      enVuelo.current = false;
    }
  }, [negocioId, avisar, poner]);

  const cambiar = (cambios: Partial<AjustesTienda>, espera = ESPERA_TEXTO_MS) => {
    setV((a) => (a ? { ...a, ...cambios } : a));
    setError(null);
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    pendiente.current = { ...pendiente.current, ...cambios };
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => { void enviar(); }, espera);
  };

  // Al salir de aqui o cerrar la pestana no se pierde lo que estaba esperando.
  useEffect(() => {
    const vaciar = () => { void enviar(); };
    window.addEventListener('pagehide', vaciar);
    return () => { window.removeEventListener('pagehide', vaciar); vaciar(); };
  }, [enviar]);

  if (!portal) {
    return (
      <>
        <Mensaje>Primero crea tu portal de reservas: la tienda usa su misma dirección.</Mensaje>
        <FilaIr titulo="Portal de reservas" onClick={() => ir('reserva')} />
      </>
    );
  }
  if (!panel || !v) {
    return error
      ? <><Mensaje tono="error">{error.texto}</Mensaje><Btn variant="soft" onClick={() => void cargar()}>Reintentar</Btn></>
      : <Mensaje>Cargando tu tienda…</Mensaje>;
  }

  const portalApagado = !portal.portal_activo;
  const nombre = (portal.nombre_publico ?? '').trim();
  const url = dir ? urlNegocio({ ...dir, paginas: { ...dir.paginas, tienda: v.nombre } }, 'tienda') : null;
  const estado = v.abierta
    ? (panel.en_la_web > 0 ? `Hay ${contar(panel.en_la_web, 'producto')} a la vista.` : 'Aún no hay nada a la vista.')
    : (panel.apartados.length > 0 ? 'Lo que ya está apartado se sigue guardando.' : null);

  const efectoNombre = otro !== null && !otro.trim() ? `Escribe un nombre. Mientras tanto se llama ${v.nombre}.`
    : dir?.dominio ? `La dirección acaba en /${rutaTienda(v.nombre)}. Las de antes siguen valiendo.` : null;

  return (
    <>
      {/* En la misma linea flotante que el resto de Ajustes: arriba del todo no lo ve quien toca lo de abajo. */}
      {error ? (
        <Flotante>
          <div className="aj-estado" role="alert">
            <span>{error.texto}</span>
            {error.codigo === 'red' ? <button type="button" onClick={() => void enviar()}>Reintentar</button> : null}
          </div>
        </Flotante>
      ) : null}
      {portalApagado ? (
        <div style={{ marginBottom: 40 }}>
          <Mensaje tono="aviso">Tu portal de reservas está apagado, y con él la tienda.</Mensaje>
          <FilaIr titulo="Encender el portal" onClick={() => ir('reserva', 'portal_activo')} />
        </div>
      ) : null}

      <Section title="Tu tienda">
        <Ajuste id="tienda_abierta" efecto={estado}>
          <Toggle on={v.abierta} onChange={(abierta) => cambiar({ abierta }, 0)} />
        </Ajuste>
        {panel.en_la_web === 0 ? (
          <FilaIr titulo="Añadir productos" sub="En Stock: eliges las fotos y les pones nombre y precio." onClick={() => router.push('/(tabs)/inventario' as never)} />
        ) : null}
        <Ajuste id="tienda_enlace" full>
          {url ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
              <span className="aj-url">{urlCorta(url)}</span>
              <EnlacePublico
                url={url} mensaje={`Mira lo que tenemos${nombre ? ` en ${nombre}` : ''} y apártalo para recogerlo: ${url}`} abrir="Ver la tienda"
                textoQr="Imprímelo o compártelo: lleva directo a tu tienda." archivo={`qr-tienda-${portal.slug}.svg`}
              />
            </div>
          ) : null}
        </Ajuste>
      </Section>

      <Section title="La página">
        <Ajuste id="tienda_nombre" efecto={efectoNombre}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
            <Segmented
              value={otro === null ? v.nombre : 'otro'}
              onChange={(cual) => {
                if (cual === 'otro') { setOtro(''); return; }
                setOtro(null);
                if (cual !== v.nombre) cambiar({ nombre: String(cual) }, 0);
              }}
              options={[...NOMBRES.map((n) => ({ value: n, label: n })), { value: 'otro', label: 'Otro' }]}
            />
            {otro !== null ? (
              <STextInput
                value={otro} placeholder="Vinilos, Libros…"
                onChange={(t) => {
                  const corto = t.slice(0, NOMBRE_MAXIMO);
                  setOtro(corto);
                  // Vacio no se guarda: se queda el que habia.
                  if (corto.trim()) cambiar({ nombre: corto.trim() }); else delete pendiente.current.nombre;
                }}
              />
            ) : null}
          </div>
        </Ajuste>
        <Ajuste id="tienda_nota" full>
          <CampoLargo
            value={v.nota ?? ''} maxLength={NOTA_MAXIMA} etiqueta="Nota para quien la visita" placeholder="Traemos novedades los viernes."
            onChange={(nota) => cambiar({ nota })}
          />
        </Ajuste>
      </Section>

      <Section title="Al apartar">
        <Ajuste id="tienda_dias">
          <NumberInput {...DIAS} unit={dias === 1 ? 'día' : 'días'} value={dias} onChange={(n) => { const x = n as number | ''; setDias(x); if (entre(x, DIAS)) cambiar({ dias: x }); }} />
        </Ajuste>
        <Ajuste id="tienda_por_persona">
          <NumberInput {...POR_PERSONA} value={porPersona} onChange={(n) => { const x = n as number | ''; setPorPersona(x); if (entre(x, POR_PERSONA)) cambiar({ por_persona: x }); }} />
        </Ajuste>
      </Section>
    </>
  );
}

// La tienda: lo que se vende ademas de los servicios, para verlo y apartarlo desde la web. Como se guarda, en
// lib/tienda/useAjustesTienda.ts.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Btn, NumberInput, Section, Segmented, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, CampoLargo, FilaIr, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { EnlacePublico } from '@/components/config/EnlacePublico.web';
import { contar } from '@/lib/dinero';
import { rutaTienda, urlCorta, urlNegocio } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';

const NOMBRES = ['Tienda', 'Cartas', 'Productos'];
const NOMBRE_MAXIMO = 24;
const NOTA_MAXIMA = 240;
const DIAS = { min: 1, max: 14 };
const POR_PERSONA = { min: 1, max: 10 };

const entre = (n: number | '', { min, max }: { min: number; max: number }): n is number => n !== '' && Number.isInteger(n) && n >= min && n <= max;

export function SeccionTienda() {
  const { negocioId, portal, tienda, ir } = useAjustes();
  const { panel, valores: v, error, cargar, cambiar, deshacer } = tienda;
  const router = useRouter();
  // Lo que se esta escribiendo y aun no vale: un numero borrado, u otro nombre por escribir.
  const [otro, setOtro] = useState<string | null>(null);
  const [aMedias, setAMedias] = useState<{ dias?: number | ''; por_persona?: number | '' }>({});
  const dir = useDireccion(negocioId, portal?.slug);
  useEffect(() => { void cargar(); }, [cargar]);

  if (!panel || !v) {
    return error
      ? <><Mensaje tono="error">{error}</Mensaje><Btn variant="soft" onClick={() => void cargar()}>Reintentar</Btn></>
      : <Mensaje>Cargando tu tienda…</Mensaje>;
  }
  // Lo dice la tienda y no `portal`, que tambien viene vacio cuando ha fallado su lectura.
  const { marca } = panel;
  if (!marca) {
    return (
      <>
        <Mensaje>Primero crea tu portal de reservas: la tienda usa su misma dirección.</Mensaje>
        <FilaIr titulo="Portal de reservas" onClick={() => ir('reserva')} />
      </>
    );
  }

  const portalApagado = portal ? !portal.portal_activo : panel.ajustes.abierta && !panel.viva;
  const nombre = (marca.nombre ?? '').trim();
  const url = dir ? urlNegocio({ ...dir, paginas: { ...dir.paginas, tienda: v.nombre } }, 'tienda') : null;
  const estado = v.abierta
    ? portalApagado ? null : (panel.en_la_web > 0 ? `Hay ${contar(panel.en_la_web, 'producto')} a la vista.` : 'Aún no hay nada a la vista.')
    : (panel.apartados.length > 0 ? 'Lo que ya está apartado se sigue guardando.' : null);

  const conOtro = otro !== null || !NOMBRES.includes(v.nombre);
  const efectoNombre = otro !== null && !otro.trim() ? `Escribe un nombre. Mientras tanto se llama ${v.nombre}.`
    : dir?.dominio ? `La dirección acaba en /${rutaTienda(v.nombre)}. Las de antes siguen valiendo.` : null;

  const numero = (clave: 'dias' | 'por_persona', limites: typeof DIAS) => ({
    ...limites,
    value: aMedias[clave] ?? v[clave],
    onChange: (n: number | string) => {
      const x = n as number | '';
      const vale = entre(x, limites);
      setAMedias((a) => ({ ...a, [clave]: vale ? undefined : x }));
      if (vale) cambiar({ [clave]: x });
    },
  });

  return (
    <>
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
                textoQr="Imprímelo o compártelo: lleva directo a tu tienda." archivo={`qr-tienda-${marca.slug}.svg`}
              />
            </div>
          ) : null}
        </Ajuste>
      </Section>

      <Section title="La página">
        <Ajuste id="tienda_nombre" efecto={efectoNombre}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
            <Segmented
              value={conOtro ? 'otro' : v.nombre}
              onChange={(cual) => {
                if (cual === 'otro') { if (!conOtro) setOtro(''); return; }
                setOtro(null);
                if (cual !== v.nombre) cambiar({ nombre: String(cual) }, 0);
              }}
              options={[...NOMBRES.map((n) => ({ value: n, label: n })), { value: 'otro', label: 'Otro' }]}
            />
            {conOtro ? (
              <STextInput
                value={otro ?? v.nombre} placeholder="Vinilos, Libros…"
                onChange={(t) => {
                  const corto = t.slice(0, NOMBRE_MAXIMO);
                  setOtro(corto);
                  // Vacio no se guarda: se queda el que habia.
                  if (corto.trim()) cambiar({ nombre: corto.trim() }); else deshacer('nombre');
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
          <NumberInput {...numero('dias', DIAS)} unit={(aMedias.dias ?? v.dias) === 1 ? 'día' : 'días'} />
        </Ajuste>
        <Ajuste id="tienda_por_persona">
          <NumberInput {...numero('por_persona', POR_PERSONA)} />
        </Ajuste>
      </Section>
    </>
  );
}

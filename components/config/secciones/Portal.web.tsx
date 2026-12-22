// Portal de reservas: si se puede reservar, donde, cuando y como se ve.
//
// Lo que antes era «Reserva online» mezclado con reglas de la pestana Agenda: las reglas de cuando
// se puede reservar solo actuan aqui (`reglas_reserva`), asi que viven aqui.
import { useEffect, useRef, useState } from 'react';
import { Btn, FieldRow, NumberInput, Section, Segmented, SSelect, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, BotonArchivo, Mensaje, Plegable } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { EnlacePublico } from '@/components/config/EnlacePublico.web';
import { RedesDelNegocio } from '@/components/config/RedesDelNegocio.web';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { intervaloEfectivo, slugDe } from '@/lib/ajustes/config';
import { efectoAntelacion, efectoIntervalo } from '@/lib/ajustes/efectos';
import { textoParaCompartir } from '@/lib/inicio/salon';
import { urlCorta, urlNegocio } from '@/lib/negocio/enlaces';
import { refrescarMiNegocio, useDireccion, useMiNegocio } from '@/lib/negocio/miNegocio';
import { tieneRedes } from '@/lib/negocio/redes';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

const MAX_FOTO = 5 * 1024 * 1024;

export function SeccionPortal() {
  const { negocioId, portal, setPortal, ponerPortal, asegurarPortal, cfg, poner, confirmar, avisar, foco } = useAjustes();
  const portalVivo = useRef(portal);
  portalVivo.current = portal;

  const [slug, setSlug] = useState(portal?.slug ?? '');
  const [guardandoSlug, setGuardandoSlug] = useState(false);
  const [errorSlug, setErrorSlug] = useState('');
  const [creando, setCreando] = useState(false);
  useEffect(() => { setSlug(portal?.slug ?? ''); }, [portal?.slug]);

  const dir = useDireccion(negocioId, portal?.slug);
  const marca = useMiNegocio(negocioId);

  const crear = async () => {
    setCreando(true);
    setErrorSlug('');
    try {
      await asegurarPortal();
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setErrorSlug(mensajeDeError(e, 'No se pudo crear tu enlace.'));
    }
    setCreando(false);
  };

  const cambiarActivo = async (activo: boolean) => {
    if (!activo) {
      const ok = await confirmar({
        titulo: 'Apagar las reservas online',
        texto: voz('Tu enlace dirá que no hay reservas. Nadie podrá pedir cita por internet, y tus clientas tampoco podrán cambiar ni cancelar la suya desde el móvil.', 'Tu enlace dirá que no hay reservas. Nadie podrá pedir cita por internet, y tus clientes tampoco podrán cambiar ni cancelar la suya desde el móvil.'),
        accion: 'Apagar reservas',
        peligro: true,
      });
      if (!ok) return;
    }
    ponerPortal({ portal_activo: activo });
  };

  // No se autoguarda: cambiar el enlace rompe los QR impresos y lo ya compartido.
  const cambiarEnlace = async () => {
    setErrorSlug('');
    const nuevo = slugDe(slug);
    if (nuevo.length < 3) { setErrorSlug('El enlace necesita al menos 3 letras, números o guiones.'); return; }
    if (nuevo === portal?.slug) return;
    const ok = await confirmar({
      titulo: 'Cambiar tu enlace',
      texto: `El enlace de ahora y los QR que tengas impresos dejarán de funcionar.\n\nEl nuevo será ${urlNegocio({ slug: nuevo }, 'reservar')}`,
      accion: 'Cambiar enlace',
      peligro: true,
    });
    if (!ok) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setGuardandoSlug(true);
    const { error } = await supabase
      .from('negocio_portal')
      .update({ slug: nuevo, updated_at: new Date().toISOString() })
      .eq('negocio_id', negocioId);
    setGuardandoSlug(false);
    if (error) {
      const ocupado = (error as { code?: string }).code === '23505' || /duplicate|unique/i.test(error.message);
      setErrorSlug(ocupado ? local('Ese enlace ya lo usa otro salón. Elige otro.') : mensajeDeError(error, 'No se pudo cambiar el enlace.'));
      return;
    }
    if (portalVivo.current) setPortal({ ...portalVivo.current, slug: nuevo });
    void refrescarMiNegocio(negocioId);
    avisar('Enlace cambiado');
  };

  // --- Plazo para cancelar. Vive en cada servicio: aqui se ve el comun y se aplica a todos.
  const [plazos, setPlazos] = useState<number[] | null>(null);
  const [horas, setHoras] = useState<number | string>(24);
  const [aplicando, setAplicando] = useState(false);

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    supabase.from('servicios').select('cancelacion_horas').eq('negocio_id', negocioId).then(({ data, error }) => {
      if (!vivo) return;
      if (error) { reportarError(error, { origen: 'app', tipo: 'operativo' }); setPlazos([]); return; }
      // `cancelar_cita_publica` usa 24 h si el servicio no dice nada.
      const lista = (data ?? []).map((s: { cancelacion_horas: number | null }) => s.cancelacion_horas ?? 24);
      setPlazos(lista);
      const veces = new Map<number, number>();
      lista.forEach((h: number) => veces.set(h, (veces.get(h) ?? 0) + 1));
      const masUsado = [...veces.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (masUsado !== undefined) setHoras(masUsado);
    });
    return () => { vivo = false; };
  }, [negocioId]);

  const horasNum = Number(horas) || 0;
  const distintos = plazos ? plazos.filter((h) => h !== horasNum).length : 0;

  const aplicarPlazo = async () => {
    const ok = await confirmar({
      titulo: `Plazo de ${horasNum} h para todos`,
      texto: `Cambia ${distintos} ${distintos === 1 ? 'servicio' : 'servicios'}. Los que tenían un plazo propio lo pierden.`,
      accion: 'Aplicar a todos',
    });
    if (!ok) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setAplicando(true);
    const { error } = await supabase.from('servicios').update({ cancelacion_horas: horasNum }).eq('negocio_id', negocioId);
    setAplicando(false);
    if (error) { avisar(mensajeDeError(error, 'No se pudo aplicar el plazo.')); return; }
    setPlazos((p) => (p ? p.map(() => horasNum) : p));
    avisar('Plazo aplicado');
  };

  // --- Foto de fondo. Se guarda sola, como las fotos del local: subirla y no verla al volver era
  // el fallo de cuando dependia de un boton aparte.
  const [subiendo, setSubiendo] = useState(false);
  const [errorFondo, setErrorFondo] = useState('');
  const fondo: string = portal?.fondo_portal_url ?? '';

  const limpiarFondoDelBucket = async (url: string) => {
    const marca = '/salon-fotos/';
    const i = url.indexOf(marca);
    if (i < 0) return;
    const ruta = url.slice(i + marca.length).split('?')[0];
    // Solo objetos del propio salon: una URL pegada a mano no puede borrar lo de otro.
    if (!ruta.startsWith(`${negocioId}/fondo/`)) return;
    const { error } = await supabase.storage.from('salon-fotos').remove([ruta]);
    if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
  };

  const subirFondo = async (archivos: FileList | null) => {
    const archivo = archivos?.[0];
    if (!archivo || !negocioId) return;
    setErrorFondo('');
    if (!archivo.type.startsWith('image/')) { setErrorFondo('Elige una imagen.'); return; }
    if (archivo.size > MAX_FOTO) { setErrorFondo('La imagen pasa de 5 MB. Usa una más pequeña.'); return; }
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setSubiendo(true);
    const anterior = fondo;
    try {
      const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const ruta = `${negocioId}/fondo/fondo-${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
      const subida = await supabase.storage.from('salon-fotos').upload(ruta, archivo, { contentType: archivo.type || 'image/jpeg', upsert: false });
      if (subida.error) throw subida.error;
      const url = supabase.storage.from('salon-fotos').getPublicUrl(ruta).data.publicUrl;
      const { error } = await supabase
        .from('negocio_portal')
        .update({ fondo_portal_url: url, updated_at: new Date().toISOString() })
        .eq('negocio_id', negocioId);
      if (error) {
        // Sin fila que la apunte, la imagen subida sobra.
        const { error: errorBucket } = await supabase.storage.from('salon-fotos').remove([ruta]);
        if (errorBucket) reportarError(errorBucket, { origen: 'app', tipo: 'operativo' });
        throw error;
      }
      if (portalVivo.current) setPortal({ ...portalVivo.current, fondo_portal_url: url });
      if (anterior) await limpiarFondoDelBucket(anterior);
      avisar('Foto de fondo guardada');
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setErrorFondo(mensajeDeError(e, 'No se pudo subir la foto.'));
    }
    setSubiendo(false);
  };

  const quitarFondo = async () => {
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setErrorFondo('');
    const anterior = fondo;
    const { error } = await supabase
      .from('negocio_portal')
      .update({ fondo_portal_url: null, updated_at: new Date().toISOString() })
      .eq('negocio_id', negocioId);
    if (error) { setErrorFondo(mensajeDeError(error, 'No se pudo quitar la foto.')); return; }
    if (portalVivo.current) setPortal({ ...portalVivo.current, fondo_portal_url: null });
    if (anterior) await limpiarFondoDelBucket(anterior);
    avisar('Foto de fondo quitada');
  };

  if (!portal) {
    return (
      <Section title="Aún no tienes portal" desc={voz('Es la página donde tus clientas reservan solas. Nace apagada: la enciendes cuando la tengas lista.', 'Es la página donde tus clientes reservan solos. Nace apagada: la enciendes cuando la tengas lista.')}>
        {errorSlug ? <Mensaje tono="error">{errorSlug}</Mensaje> : null}
        <Btn variant="primary" onClick={crear} disabled={creando}>{creando ? 'Creando…' : 'Crear mi enlace'}</Btn>
      </Section>
    );
  }

  const analitica = (portal.analytics_config ?? {}) as { enabled?: boolean; measurementId?: string };
  const medicion = analitica.measurementId ?? '';
  const ponerAnalitica = (cambios: { enabled?: boolean; measurementId?: string }) => ponerPortal({
    analytics_config: { enabled: analitica.enabled ?? false, measurementId: medicion, consentGiven: false, ...cambios },
  });
  const manual = cfg.confirmacionModo === 'manual';
  const intervalo = intervaloEfectivo(cfg.slotInterval);
  const slugCambiado = slugDe(slug) !== portal.slug;
  const enlace = dir ? urlNegocio(dir, 'reservar') : null;

  return (
    <>
      <Section title="Tu portal">
        <Ajuste id="portal_activo">
          <Toggle on={!!portal.portal_activo} onChange={cambiarActivo} />
        </Ajuste>
        <Ajuste id="slug" full>
          <div data-demo-config="reserva" style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
            {/* Con direccion propia no se cambia aqui: es la de toda su web. */}
            {dir?.dominio && enlace ? (
              <span>
                <span className="aj-url">{urlCorta(enlace)}</span>
                <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: 'var(--m-tinta-2)' }}>Es la dirección de tu web. Los enlaces y los QR que ya hayas dado siguen valiendo.</span>
              </span>
            ) : dir ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 15, color: 'var(--m-tinta-2)', overflowWrap: 'anywhere' }}>{urlNegocio({ slug: '' }, 'reservar')}</span>
                <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                  <STextInput value={slug} onChange={(v) => { setSlug(slugDe(v)); setErrorSlug(''); }} placeholder="mi-salon" />
                </div>
              </div>
            ) : null}
            {errorSlug ? <Mensaje tono="error">{errorSlug}</Mensaje> : null}
            {slugCambiado ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Btn variant="primary" size="sm" onClick={cambiarEnlace} disabled={guardandoSlug}>{guardandoSlug ? 'Cambiando…' : 'Cambiar enlace'}</Btn>
                <Btn variant="soft" size="sm" onClick={() => { setSlug(portal.slug); setErrorSlug(''); }}>Dejarlo como estaba</Btn>
              </div>
            ) : enlace ? (
              <EnlacePublico
                url={enlace} mensaje={textoParaCompartir(portal.nombre_publico ?? '', enlace)} abrir="Abrir portal"
                textoQr="Imprímelo o compártelo: lleva directo a tu página de reservas." archivo={`qr-reserva-${portal.slug}.svg`}
              />
            ) : null}
          </div>
        </Ajuste>
      </Section>

      <Section title="Cuándo se puede reservar">
        <Ajuste id="slotInterval" efecto={efectoIntervalo(intervalo)}>
          <Segmented
            value={intervalo}
            onChange={(v) => poner('slotInterval', v)}
            options={[{ value: 15, label: '15 min' }, { value: 30, label: '30 min' }]}
          />
        </Ajuste>
        <Ajuste id="antelacionGlobal" efecto={efectoAntelacion(Number(cfg.antelacionGlobal))}>
          <NumberInput value={cfg.antelacionGlobal} onChange={(v) => poner('antelacionGlobal', v as never)} unit="min" step={15} max={2880} />
        </Ajuste>
        <Ajuste id="antelacionMax">
          <NumberInput value={cfg.antelacionMax} onChange={(v) => poner('antelacionMax', v as never)} unit="días" min={1} max={365} />
        </Ajuste>
        <Ajuste id="permitirMismoDia">
          <Toggle on={cfg.permitirMismoDia} onChange={(v) => poner('permitirMismoDia', v)} />
        </Ajuste>
      </Section>

      <Section title="Cuando entra una reserva">
        <Ajuste id="confirmacionModo">
          <Segmented
            value={cfg.confirmacionModo}
            onChange={(v) => poner('confirmacionModo', v)}
            options={[{ value: 'auto', label: 'Confirmadas' }, { value: 'manual', label: 'Pendientes de revisar' }]}
          />
        </Ajuste>
        {manual || foco === 'confirmacionTimeout' ? (
          <Ajuste id="confirmacionTimeout" disabled={!manual}>
            <NumberInput value={cfg.confirmacionTimeout} onChange={(v) => poner('confirmacionTimeout', v as never)} unit="min" min={0} max={1440} step={15} disabled={!manual} />
          </Ajuste>
        ) : null}
        <Ajuste
          id="cancelacion_horas"
          efecto={plazos && plazos.length > 0 && distintos > 0
            ? `${distintos} de tus ${plazos.length} servicios ${distintos === 1 ? 'tiene' : 'tienen'} otro plazo.`
            : null}
          action={distintos > 0 ? <Btn variant="soft" size="sm" onClick={aplicarPlazo} disabled={aplicando}>{aplicando ? 'Aplicando…' : 'Aplicar a todos los servicios'}</Btn> : undefined}
        >
          <NumberInput value={horas} onChange={setHoras} unit="h" max={168} />
        </Ajuste>
      </Section>

      <Section title="Cómo se ve">
        <Ajuste id="mostrar_precios">
          <Segmented
            value={portal.mostrar_precios ?? 'catalogo'}
            onChange={(v) => ponerPortal({ mostrar_precios: v })}
            options={[
              { value: 'catalogo', label: 'En el catálogo' },
              { value: 'tras_seleccion', label: 'Al confirmar' },
              { value: 'nunca', label: 'Nunca' },
            ]}
          />
        </Ajuste>
        <Ajuste id="idioma">
          <SSelect
            width={160}
            value={portal.idioma ?? 'es'}
            onChange={(v) => ponerPortal({ idioma: v })}
            options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]}
          />
        </Ajuste>
        <Ajuste id="fondo_portal_url">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {fondo ? <img src={fondo} alt="" style={{ width: 96, height: 56, borderRadius: 8, objectFit: 'cover', display: 'block' }} /> : null}
            <BotonArchivo onArchivos={subirFondo} disabled={subiendo}>{subiendo ? 'Subiendo…' : fondo ? 'Cambiar' : 'Subir foto'}</BotonArchivo>
            {fondo && !subiendo ? <Btn variant="danger" size="sm" onClick={quitarFondo}>Quitar</Btn> : null}
          </div>
        </Ajuste>
        {errorFondo ? <Mensaje tono="error">{errorFondo}</Mensaje> : null}
      </Section>

      {tieneRedes(marca, portal.redes) ? <RedesDelNegocio /> : null}

      <Plegable titulo="Medir las visitas" foco={foco} ids={['analytics']} abierto={!!analitica.enabled}>
        <Ajuste id="analytics">
          <Toggle on={!!analitica.enabled} onChange={(v) => ponerAnalitica({ enabled: v })} />
        </Ajuste>
        {analitica.enabled ? (
          <FieldRow label="Identificador de medición" hint="Empieza por G-. Lo da Google Analytics.">
            <STextInput width={180} value={medicion} placeholder="G-XXXXXXXXXX" onChange={(v) => ponerAnalitica({ measurementId: v.trim().toUpperCase() })} />
          </FieldRow>
        ) : null}
        {analitica.enabled && medicion && !/^G-[A-Z0-9]+$/.test(medicion) ? (
          <Mensaje tono="aviso">Ese identificador no parece de Google Analytics: tiene que empezar por G-.</Mensaje>
        ) : null}
      </Plegable>
    </>
  );
}

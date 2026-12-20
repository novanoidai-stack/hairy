// Datos del salon. Antes habia tres nombres que no se hablaban: el de negocio_config, el publico del
// portal y el de la cuenta. Aqui se escribe una vez y llega a los tres.
import { useEffect, useRef, useState } from 'react';
import { IconBtn, SSelect, STextInput, Section, Toggle } from '@/components/ui/SettingsAtoms';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Ajuste, BotonArchivo, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { ZONAS_HORARIAS, cambiosDeZona } from '@/lib/ajustes/config';
import { contrasteConBlanco } from '@/lib/ajustes/efectos';
import { BloqueTipoNegocio } from '@/components/config/secciones/TipoNegocio.web';
import { BloqueDomicilio } from '@/components/config/secciones/Domicilio.web';
import { fijarMarca, marcaDesde } from '@/lib/negocio/marca';

const COLORES = ['#D83A00', '#1D1D1F', '#0A7A5C', '#1F5FBF', '#7A3EB1', '#B3246B'];
const COLOR_DEFECTO = '#f4501e';
const MAX_LOGO = 2 * 1024 * 1024;

export function SeccionDatos() {
  const { cfg, poner, ponerVarias, portal, ponerPortal, asegurarPortal, setPortal, negocioId, userId, perfil, confirmar, avisar } = useAjustes();
  const [nombre, setNombre] = useState<string>(portal?.nombre_publico || cfg.nombre || perfil.nombre_negocio || '');
  const [direccion, setDireccion] = useState<string>(portal?.direccion || cfg.direccion || '');
  const [telefono, setTelefono] = useState<string>(portal?.telefono || cfg.telefono || '');
  const [subiendo, setSubiendo] = useState(false);
  const [errorLogo, setErrorLogo] = useState('');
  const nombreGuardado = useRef(perfil.nombre_negocio || '');

  const hayPortal = Boolean(portal);
  const cambiarNombre = (v: string) => {
    setNombre(v);
    poner('nombre', v);
    if (hayPortal) ponerPortal({ nombre_publico: v.trim() || null });
  };
  const cambiarDireccion = (v: string) => {
    setDireccion(v);
    poner('direccion', v);
    if (hayPortal) ponerPortal({ direccion: v.trim() || null });
  };
  const cambiarTelefono = (v: string) => {
    setTelefono(v);
    poner('telefono', v);
    if (hayPortal) ponerPortal({ telefono: v.trim() || null });
  };

  // La cabecera de la app lee el nombre de la cuenta. Solo al salir del campo: no a cada tecla.
  const alSalirDelNombre = async () => {
    const limpio = nombre.trim();
    if (IS_DEMO_MODE || !limpio || limpio === nombreGuardado.current) return;
    nombreGuardado.current = limpio;
    const { error } = await supabase.from('profiles').update({ nombre_negocio: limpio }).eq('id', userId);
    if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
  };

  const cambiarZona = async (zona: string) => {
    if (zona === cfg.timezone) return;
    const ok = await confirmar({
      titulo: 'Cambiar la zona horaria',
      texto: 'Las horas del portal, los recordatorios, los tickets y los fichajes pasan a contarse en esa zona.',
      accion: 'Cambiar',
    });
    if (ok) ponerVarias(cambiosDeZona(zona));
  };

  const limpiarLogo = async (url: string | null | undefined) => {
    const marca = '/salon-fotos/';
    const i = (url ?? '').indexOf(marca);
    if (i < 0) return;
    const ruta = (url as string).slice(i + marca.length).split('?')[0];
    // Solo lo que es del propio salon y de esta carpeta.
    if (!ruta.startsWith(`${negocioId}/logo/`)) return;
    const { error } = await supabase.storage.from('salon-fotos').remove([ruta]);
    if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
  };

  const subirLogo = async (archivos: FileList | null) => {
    const archivo = archivos?.[0];
    if (!archivo) return;
    setErrorLogo('');
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    if (!archivo.type.startsWith('image/')) { setErrorLogo('Elige una imagen.'); return; }
    if (archivo.size > MAX_LOGO) { setErrorLogo('La imagen pasa de 2 MB. Usa una más pequeña.'); return; }
    setSubiendo(true);
    const anterior = portal?.logo_url as string | null | undefined;
    try {
      const fila = await asegurarPortal();
      if (!fila) return;
      const ext = (archivo.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const ruta = `${negocioId}/logo/logo-${Date.now()}.${ext}`;
      const subida = await supabase.storage.from('salon-fotos').upload(ruta, archivo, { contentType: archivo.type, upsert: false });
      if (subida.error) throw subida.error;
      const { data } = supabase.storage.from('salon-fotos').getPublicUrl(ruta);
      const { error } = await supabase.from('negocio_portal')
        .update({ logo_url: data.publicUrl, updated_at: new Date().toISOString() }).eq('negocio_id', negocioId);
      if (error) {
        await supabase.storage.from('salon-fotos').remove([ruta]);
        throw error;
      }
      setPortal({ ...fila, logo_url: data.publicUrl });
      if (cfg.marcaEnPrograma) pintarMarca(true, { ...fila, logo_url: data.publicUrl });
      await limpiarLogo(anterior);
      avisar('Logo guardado');
    } catch (e) {
      setErrorLogo(mensajeDeError(e, 'No se ha podido subir el logo.'));
    } finally {
      setSubiendo(false);
    }
  };

  const quitarLogo = async () => {
    const anterior = portal?.logo_url as string | null | undefined;
    if (!portal || !anterior) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    const { error } = await supabase.from('negocio_portal').update({ logo_url: null }).eq('negocio_id', negocioId);
    if (error) { setErrorLogo(mensajeDeError(error, 'No se ha podido quitar.')); return; }
    setPortal({ ...portal, logo_url: null });
    if (cfg.marcaEnPrograma) pintarMarca(true, { ...portal, logo_url: null });
    await limpiarLogo(anterior);
  };

  // Tu marca en el programa: se pinta al momento con lo que hay en pantalla. En la demo vale
  // para esta visita y no se guarda.
  const pintarMarca = (encendida: boolean, p: object | null) =>
    fijarMarca(marcaDesde({ marcaEnPrograma: encendida }, p), !IS_DEMO_MODE);

  const cambiarMarcaEnPrograma = (v: boolean) => {
    poner('marcaEnPrograma', v);
    pintarMarca(v, portal);
  };

  const cambiarColor = async (color: string) => {
    if (IS_DEMO_MODE) {
      // Para que se pueda probar: el color se ve, aqui y en el programa, pero no se guarda.
      if (portal) setPortal({ ...portal, color_acento: color });
      if (cfg.marcaEnPrograma) pintarMarca(true, { ...portal, color_acento: color });
      avisar('En la demo no se guarda');
      return;
    }
    try {
      await asegurarPortal();
      ponerPortal({ color_acento: color });
      if (cfg.marcaEnPrograma) pintarMarca(true, { ...portal, color_acento: color });
    } catch (e) {
      avisar(mensajeDeError(e, 'No se ha podido guardar.'));
    }
  };

  const color = String(portal?.color_acento || COLOR_DEFECTO);
  const colorValido = /^#[0-9a-f]{6}$/i.test(color);

  return (
    <>
      <div onBlur={alSalirDelNombre}>
      <Section title="Contacto">
        <Ajuste id="nombre"><STextInput value={nombre} onChange={cambiarNombre} width={280} placeholder="Studio Norte" /></Ajuste>
        <Ajuste id="direccion"><STextInput value={direccion} onChange={cambiarDireccion} width={280} placeholder="Calle Mayor 12, Madrid" /></Ajuste>
        <Ajuste id="telefono"><div style={{ width: 240, maxWidth: '100%' }}><PhoneInput compact value={telefono} onChange={cambiarTelefono} /></div></Ajuste>
        <Ajuste id="email"><STextInput value={cfg.email} onChange={(v) => poner('email', v)} width={280} type="email" placeholder="hola@tusalon.com" /></Ajuste>
        {/* La web vive en el portal: sin el no hay donde enlazarla. */}
        {hayPortal ? (
          <Ajuste id="web">
            <STextInput value={portal?.web ?? ''} onChange={(v) => ponerPortal({ web: v.trim() || null })} width={280} placeholder="https://tusalon.com" />
          </Ajuste>
        ) : null}
        <Ajuste id="timezone">
          <SSelect width={240} value={cfg.timezone} onChange={cambiarZona} options={ZONAS_HORARIAS} />
        </Ajuste>
      </Section>
      </div>

      <BloqueTipoNegocio />
      <BloqueDomicilio />

      <Section title="Tu marca">
        <Ajuste id="logo">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {portal?.logo_url
              ? <img src={portal.logo_url} alt="" style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 8, background: '#fff' }} />
              : null}
            <BotonArchivo onArchivos={subirLogo} disabled={subiendo}>
              {subiendo ? 'Subiendo…' : portal?.logo_url ? 'Cambiar' : 'Subir logo'}
            </BotonArchivo>
            {portal?.logo_url ? <IconBtn icon="trash" size={34} title="Quitar el logo" onClick={quitarLogo} /> : null}
          </div>
        </Ajuste>
        {errorLogo ? <Mensaje tono="error">{errorLogo}</Mensaje> : null}
        <Ajuste
          id="color_acento"
          full
          efecto={colorValido && color.toLowerCase() !== COLOR_DEFECTO && contrasteConBlanco(color) < 4.5 ? 'Con este color, el texto blanco de los botones se lee mal. Prueba uno más oscuro.' : null}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', width: '100%' }}>
            <div className="aj-colores">
              {COLORES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="aj-color"
                  aria-label={`Color ${c}`}
                  aria-pressed={c.toLowerCase() === color.toLowerCase()}
                  style={{ background: c }}
                  onClick={() => cambiarColor(c)}
                />
              ))}
              <div style={{ width: 104 }}>
                <ColorLibre valor={color} onCambio={cambiarColor} />
              </div>
            </div>
            {colorValido ? <span className="aj-muestra-boton" style={{ background: color }}>Reservar</span> : null}
          </div>
        </Ajuste>
        <Ajuste
          id="marcaEnPrograma"
          efecto={cfg.marcaEnPrograma && !marcaDesde({ marcaEnPrograma: true }, portal) ? 'Elige un color o sube un logo: sin ellos el programa sigue como está.' : null}
        >
          <Toggle on={cfg.marcaEnPrograma} onChange={cambiarMarcaEnPrograma} />
        </Ajuste>
      </Section>
    </>
  );
}

// Se escribe libre y solo se aplica cuando ya es un color: a medio teclear no hay nada que guardar.
function ColorLibre({ valor, onCambio }: { valor: string; onCambio: (c: string) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => { setTexto(valor); }, [valor]);
  const cambiar = (v: string) => {
    const limpio = v.startsWith('#') ? v : `#${v}`;
    setTexto(limpio);
    if (/^#[0-9a-f]{6}$/i.test(limpio)) onCambio(limpio);
  };
  return <STextInput value={texto} onChange={cambiar} placeholder="#D83A00" mono />;
}


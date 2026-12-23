// Alta y edicion de una ficha. Lo comun a la vista; especialidades, comision y color, plegados en el alta.
import { useEffect, useState, type ChangeEvent } from 'react';
import { Avatar, Boton, Campo, Dialogo, Enlace, Entrada, Pliegue, Segmento, Selector } from '@/components/numeros/kit.web';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { supabase } from '@/lib/supabase';
import { CATEGORIAS_PROFESIONAL } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { avisoDeAcceso, consultarAltaDeAcceso, invitarAcceso, type AltaDeAcceso } from '@/lib/equipoAccesos';
import { mensajeDeFicha, type Persona } from './datosEquipo';
import { local } from '@/lib/negocio/local';

// `Oficial Mayor` y `Estilista Senior` vienen asi de lib/constants, que usan mas pantallas: aqui se
// lee como una etiqueta en espanol, sin mayusculas de mas.
export const etiquetaCategoria = (valor: string | null | undefined): string => {
  const fija: Record<string, string> = { oficial_mayor: 'Oficial mayor', estilista_senior: 'Estilista sénior' };
  if (valor && fija[valor]) return fija[valor];
  return CATEGORIAS_PROFESIONAL.find((c) => c.value === valor)?.label ?? 'Oficial';
};

export const RELACIONES = [
  { valor: 'empleado', etiqueta: 'Empleado' },
  { valor: 'autonomo', etiqueta: 'Autónomo' },
  { valor: 'formacion', etiqueta: 'En formación' },
] as const;

const ESPECIALIDADES = ['Color', 'Mechas y técnicas', 'Decoloración', 'Corte mujer', 'Corte hombre', 'Peinados evento', 'Tratamientos', 'Recogidos y novias', 'Alisados'];
const COLORES = ['#D83A00', '#B53000', '#EC4899', '#F59E0B', '#10B981', '#06B6D4', '#3B82F6', '#EF4444'];

// En BD hay especialidades guardadas sin tilde: al compararlas, se ignoran.
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const mismaEspecialidad = (a: string, b: string) => sinTildes(a) === sinTildes(b);

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Especialidades({ valor, onCambio }: { valor: string[]; onCambio: (v: string[]) => void }) {
  const propias = valor.filter((v) => !ESPECIALIDADES.some((e) => mismaEspecialidad(e, v)));
  return (
    <div className="eq-bloque">
      <span className="eq-etiqueta">Especialidades</span>
      <div className="eq-chips">
        {[...ESPECIALIDADES, ...propias].map((esp) => {
          const activa = valor.some((v) => mismaEspecialidad(v, esp));
          return (
            <button
              key={esp} type="button" className="eq-chip" aria-pressed={activa}
              onClick={() => onCambio(activa ? valor.filter((v) => !mismaEspecialidad(v, esp)) : [...valor, esp])}
            >
              {esp}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Colores({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  // Un color de fuera de la paleta se ensena tambien: guardar no debe cambiarlo sin que nadie lo pida.
  const lista = COLORES.some((c) => c.toLowerCase() === valor.toLowerCase()) ? COLORES : [valor, ...COLORES];
  return (
    <div className="eq-bloque">
      <span className="eq-etiqueta">Color en la agenda</span>
      <div className="eq-chips">
        {lista.map((c) => (
          <button key={c} type="button" className="eq-color" style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={c.toLowerCase() === valor.toLowerCase()} onClick={() => onCambio(c)} />
        ))}
      </div>
    </div>
  );
}

export function AltaPersona({ negocioId, onCreada }: { negocioId: string; onCreada: (texto: string) => void }) {
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('oficial');
  const [especialidades, setEspecialidades] = useState<string[]>([]);
  const [comision, setComision] = useState('');
  const [color, setColor] = useState(COLORES[0]);
  const [darAcceso, setDarAcceso] = useState(false);
  const [correo, setCorreo] = useState('');
  const [alta, setAlta] = useState<AltaDeAcceso | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    consultarAltaDeAcceso().then((a) => { if (vivo) setAlta(a); });
    return () => { vivo = false; };
  }, []);

  const crear = async () => {
    setError('');
    if (!nombre.trim()) { setError('Escribe el nombre.'); return; }
    const mail = correo.trim().toLowerCase();
    if (darAcceso && !CORREO.test(mail)) { setError('Escribe un correo válido para poder invitarla, o quita la marca.'); return; }
    setGuardando(true);
    try {
      const { data: creada, error: e } = await supabase.from('profesionales').insert({
        negocio_id: negocioId, nombre: nombre.trim(), color, categoria,
        especialidades: especialidades.length ? especialidades : null,
        comision_pct: comision.trim() ? parseFloat(comision.replace(',', '.')) : null,
        email: darAcceso ? mail : null,
        activo: true,
      }).select('id').maybeSingle();
      if (e) throw e;
      // La ficha ya existe: si algo falla al invitar se dice, pero no se pierde.
      if (darAcceso && creada?.id) {
        const res = await invitarAcceso({ email: mail, nombre: nombre.trim(), rol: 'employee', profesionalId: creada.id });
        if (!res.ok) { onCreada(`${nombre.trim()} ya está en el equipo, pero no se pudo enviar la invitación: ${res.error} Puedes reintentarlo desde su ficha.`); return; }
        const aviso = avisoDeAcceso(res.data);
        if (aviso) { onCreada(aviso); return; }
      }
      onCreada(`${nombre.trim()} ya está en el equipo.`);
    } catch (e) {
      setError(mensajeDeFicha(e, 'No se pudo crear la ficha.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Campo etiqueta="Nombre"><Entrada autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Por ejemplo, Carla Mendoza" /></Campo>
      <Campo etiqueta="Categoría">
        <Selector value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {CATEGORIAS_PROFESIONAL.map((c) => <option key={c.value} value={c.value}>{etiquetaCategoria(c.value)}</option>)}
        </Selector>
      </Campo>
      {/* Dar acceso al crear es el camino natural: crear la ficha y luego buscar donde se invita era
          un paso que casi nadie encontraba. Si el servidor dice que no se puede, ni se ofrece. */}
      {alta?.ok !== false ? (
        <div className="eq-bloque">
          <label className="eq-casilla">
            <input type="checkbox" checked={darAcceso} onChange={(e) => setDarAcceso(e.target.checked)} />
            <span>Darle acceso al programa<small>Entrará con su correo y verá su agenda y sus cobros.</small></span>
          </label>
          {darAcceso ? <Campo etiqueta="Correo"><Entrada type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="correo@ejemplo.com" /></Campo> : null}
        </div>
      ) : null}
      <Pliegue titulo="Especialidades, comisión y color">
        <Especialidades valor={especialidades} onCambio={setEspecialidades} />
        <Campo etiqueta="Comisión (%)" ayuda={local('Si lo dejas vacío, se usa la del salón.')}><Entrada inputMode="decimal" value={comision} onChange={(e) => setComision(e.target.value)} placeholder="35" /></Campo>
        <Colores valor={color} onCambio={setColor} />
      </Pliegue>
      {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
      <div className="eq-acciones"><Boton tipo="principal" ancho disabled={guardando} onClick={crear}>{guardando ? 'Creando…' : 'Añadir al equipo'}</Boton></div>
    </>
  );
}

export function EditarPersona({ persona, negocioId, onHecho, onEliminada }: {
  persona: Persona;
  negocioId: string;
  onHecho: (texto: string) => void;
  onEliminada: (texto: string) => void;
}) {
  const [nombre, setNombre] = useState(persona.nombre);
  const [categoria, setCategoria] = useState(persona.categoria ?? 'oficial');
  const [relacion, setRelacion] = useState(persona.tipo_relacion ?? 'empleado');
  const [telefono, setTelefono] = useState(persona.telefono ?? '');
  const [email, setEmail] = useState(persona.email ?? '');
  const [especialidades, setEspecialidades] = useState<string[]>(persona.especialidades ?? []);
  const [comision, setComision] = useState(persona.comision_pct != null ? String(persona.comision_pct) : '');
  const [color, setColor] = useState(persona.color);
  const [foto, setFoto] = useState(persona.foto_perfil ?? '');
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [borrar, setBorrar] = useState<null | { citas: number }>(null);
  const [error, setError] = useState('');

  const guardar = async () => {
    setError('');
    if (!nombre.trim()) { setError('Escribe el nombre.'); return; }
    setGuardando(true);
    const { data, error: e } = await supabase.from('profesionales').update({
      nombre: nombre.trim(), color, categoria,
      especialidades: especialidades.length ? especialidades : null,
      comision_pct: comision.trim() ? parseFloat(comision.replace(',', '.')) : null,
      telefono: telefono.trim() || null,
      email: email.trim() || null,
      tipo_relacion: relacion,
      foto_perfil: foto || null,
    }).eq('id', persona.id).select('id');
    setGuardando(false);
    // Sin permiso, RLS no da error: deja 0 filas. Hay que mirarlo o se daria por guardado.
    if (e) { setError(mensajeDeFicha(e, 'No se pudo guardar la ficha.')); return; }
    if (!data?.length) { setError('No se ha guardado: no tienes permiso para cambiar esta ficha.'); return; }
    onHecho('Ficha guardada.');
  };

  const subirFoto = async (ev: ChangeEvent<HTMLInputElement>) => {
    const fichero = ev.target.files?.[0];
    if (!fichero) return;
    setSubiendo(true);
    setError('');
    try {
      // Se comprime aqui: una foto de movil son varios megas para un avatar de 40 px.
      const img = new Image();
      img.src = URL.createObjectURL(fichero);
      await new Promise((ok) => { img.onload = ok; });
      const escala = Math.min(1, 400 / Math.max(img.width, img.height));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(img.width * escala);
      lienzo.height = Math.round(img.height * escala);
      lienzo.getContext('2d')?.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.8));
      if (!blob) throw new Error('No se pudo preparar la imagen.');
      const ruta = `${negocioId}/${persona.id}-${Date.now()}.jpg`;
      const { error: e } = await supabase.storage.from('avatares').upload(ruta, blob, { contentType: 'image/jpeg', upsert: true });
      if (e) throw e;
      setFoto(supabase.storage.from('avatares').getPublicUrl(ruta).data.publicUrl);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo subir la foto.'));
    } finally {
      setSubiendo(false);
    }
  };

  // Con citas no se borra: se perderia de quien fueron. Se comprueba antes de preguntar.
  const pedirBorrado = async () => {
    const { count, error: e } = await supabase.from('citas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId).eq('profesional_id', persona.id);
    if (e) { setError(mensajeDeError(e, 'No se pudo comprobar su historial.')); return; }
    setBorrar({ citas: count ?? 0 });
  };

  const eliminar = async () => {
    setGuardando(true);
    const { data, error: e } = await supabase.from('profesionales').delete().eq('id', persona.id).select('id');
    setGuardando(false);
    setBorrar(null);
    if (e) { setError(mensajeDeError(e, 'No se pudo eliminar. Puede que tenga historial: desactívala en su lugar.')); return; }
    if (!data?.length) { setError('No se ha eliminado: no tienes permiso.'); return; }
    onEliminada(`${persona.nombre} ya no está en el equipo.`);
  };

  return (
    <>
      <div className="eq-ficha-cabeza">
        <Avatar nombre={nombre || '?'} foto={foto} tamano={56} />
        <div className="eq-chips" style={{ alignItems: 'center' }}>
          <label className="n-btn secundario compacto" style={{ cursor: subiendo ? 'default' : 'pointer' }}>
            {subiendo ? 'Subiendo…' : 'Cambiar foto'}
            <input type="file" accept="image/*" onChange={subirFoto} disabled={subiendo} style={{ display: 'none' }} />
          </label>
          {foto ? <Enlace neutro onClick={() => setFoto('')}>Quitar</Enlace> : null}
        </div>
      </div>
      <Campo etiqueta="Nombre"><Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
      <Campo etiqueta="Categoría">
        <Selector value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {CATEGORIAS_PROFESIONAL.map((c) => <option key={c.value} value={c.value}>{etiquetaCategoria(c.value)}</option>)}
        </Selector>
      </Campo>
      <div className="eq-bloque">
        <span className="eq-etiqueta">{local('Relación con el salón')}</span>
        <Segmento ancho etiqueta={local('Relación con el salón')} valor={relacion} onCambio={setRelacion} opciones={RELACIONES.map((r) => ({ valor: r.valor as string, etiqueta: r.etiqueta }))} />
      </div>
      <div className="n-campo">
        <span className="n-campo-etiqueta">Teléfono</span>
        <PhoneInput value={telefono} onChange={(v) => setTelefono(v)} placeholder="600 000 000" />
      </div>
      <Campo etiqueta="Correo"><Entrada type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@salon.com" /></Campo>
      <Especialidades valor={especialidades} onCambio={setEspecialidades} />
      <Campo etiqueta="Comisión (%)" ayuda={local('Si lo dejas vacío, se usa la del salón.')}><Entrada inputMode="decimal" value={comision} onChange={(e) => setComision(e.target.value)} placeholder="35" /></Campo>
      <Colores valor={color} onCambio={setColor} />
      {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
      <div className="eq-acciones">
        <Boton tipo="principal" disabled={guardando || subiendo} onClick={guardar}>{guardando ? 'Guardando…' : subiendo ? 'Subiendo foto…' : 'Guardar cambios'}</Boton>
        <Boton tipo="peligro" disabled={guardando} onClick={pedirBorrado}>Eliminar ficha</Boton>
      </div>
      {borrar ? (
        borrar.citas > 0 ? (
          <Dialogo
            titulo="Tiene historial" texto={`Tiene ${borrar.citas === 1 ? 'una cita' : `${borrar.citas} citas`} en su historial, así que no se borra: desactívala y su historial se queda.`}
            confirmar="Entendido" cancelar="Cerrar" onConfirmar={() => setBorrar(null)} onCancelar={() => setBorrar(null)}
          />
        ) : (
          <Dialogo
            titulo={`Eliminar a ${persona.nombre}`} texto="Es para fichas creadas por error: se borra para siempre, con su horario y sus ausencias."
            confirmar="Eliminar" peligro ocupado={guardando} onConfirmar={eliminar} onCancelar={() => setBorrar(null)}
          />
        )
      ) : null}
    </>
  );
}

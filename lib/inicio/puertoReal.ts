// Inicio contra Supabase. Todo lo que se escribe pasa por aqui, y cada funcion se puede
// repetir sin duplicar nada: un corte a mitad de guardado se arregla pulsando otra vez.

import { extractDocumentContent } from '@/lib/documentExtractor';
import { CATEGORY_COLOR_TOKENS } from '@/lib/categoryColors';
import { mensajeDeError } from '@/lib/errores';
import { aFranjasProfesional, aNegocioHorarios } from './horario';
import { interpretarLectura } from './lectura';
import { normalizarTexto } from './reposo';
import { instanteDeSalon, palabraPropia, patronBusqueda, slugsCandidatos, sugerenciaDesde, zonaHoraria } from './salon';
import { paraElServidor } from './borrador';
import type { Cliente } from './hechos';
import type { PuertoInicio } from './puerto';
import type { CitaParaGuardar, FilaServicio } from './guardar';
import type { Borrador, ClientaBorrador, LecturaDocumento, PersonaBorrador, PropuestaTiempos, SalonBorrador, SemanaHorario, ServicioBorrador, SugerenciaSalon } from './tipos';

const PALETA = ['#D83A00', '#1E7F4F', '#0891B2', '#4F46E5', '#B25000', '#E11D6B', '#0D9488', '#64748B'];

const LIMITE_LECTURA_MS = 110_000;
const TROZO_CLIENTAS = 400;

export interface OpcionesPuerto {
  cliente: Cliente;
  negocioId: string;
  usuarioId: string;
  // Quien da de alta el salon puede ser un admin: su ficha no debe decir propietario.
  rol?: string;
  nombreSalonActual?: string;
  alCambiarPerfil?: () => void;
  // Zona del navegador. Se inyecta para que el modulo no dependa de Intl en los tests.
  zonaNavegador?: string | null;
  enLinea?: () => boolean;
  hoy?: () => string;
}

const fechaDeHoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Una foto de movil pesa 5 o 10 MB y viaja en base64 por un 4G de salon. Reducida a lo
// que un modelo puede leer de verdad, sale por unos cientos de KB y tarda segundos.
async function reducirImagen(archivo: File): Promise<File> {
  if (!archivo.type.startsWith('image/') || typeof createImageBitmap !== 'function') return archivo;
  if (archivo.size < 900_000) return archivo;
  try {
    const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const lado = 2200;
    const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(bitmap.width * escala);
    lienzo.height = Math.round(bitmap.height * escala);
    lienzo.getContext('2d')?.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.85));
    return blob ? new File([blob], archivo.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : archivo;
  } catch {
    // Formato que el navegador no sabe abrir (HEIC fuera de Safari): que lo intente la edge.
    return archivo;
  }
}

function lecturaFallida(estado: LecturaDocumento['estado'], mensaje: string): LecturaDocumento {
  return { estado, mensaje, resumen: '', avisos: [], servicios: [], personas: [], clientas: [], citas: [] };
}

// Las edge contestan los errores en JSON; supabase-js los deja en error.context.
async function detalleDeError(error: unknown): Promise<{ codigo?: string; mensaje?: string }> {
  try {
    const r = (error as { context?: Response }).context;
    if (r && typeof r.clone === 'function') {
      const j = await r.clone().json();
      return { codigo: j?.codigo, mensaje: j?.error };
    }
  } catch {
    /* Cuerpo que no es JSON: se queda el mensaje generico. */
  }
  return {};
}

function mensajeDeLectura(codigo?: string): string {
  if (codigo === 'documento_grande' || codigo === 'entrada_demasiado_grande') return 'Ese archivo es demasiado grande. Sube menos páginas o una foto.';
  if (codigo === 'limite_horario') return 'Has subido muchos archivos seguidos. Prueba dentro de un rato o usa una plantilla.';
  return 'No he podido leerlo ahora mismo. Prueba otra vez o usa una plantilla.';
}

export function crearPuertoReal(o: OpcionesPuerto): PuertoInicio {
  const { cliente: c, negocioId } = o;
  const enLinea = o.enLinea ?? (() => true);
  const hoy = o.hoy ?? fechaDeHoy;
  // La zona del salon, que fija guardarSalon. Las citas se escriben en ella.
  let zonaSalon = 'Europe/Madrid';

  // Lee y mezcla: nunca se pisa el jsonb entero, que borraria lo guardado en Ajustes.
  async function mezclarConfig(cambio: (actual: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
    const { data, error: errLeer } = await c.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
    if (errLeer) throw errLeer;
    const actual = (data?.config ?? {}) as Record<string, unknown>;
    const { error } = await c.from('negocio_config').upsert(
      { negocio_id: negocioId, config: cambio(actual) as never, updated_at: new Date().toISOString() },
      { onConflict: 'negocio_id' },
    );
    if (error) throw error;
  }

  const mezclarInicio = (parcial: Record<string, unknown>) => mezclarConfig((cfg) => ({
    ...cfg,
    inicio: { ...((cfg.inicio ?? {}) as Record<string, unknown>), ...parcial },
  }));

  async function categorias(filas: FilaServicio[]): Promise<Map<string, string>> {
    const { data, error } = await c.from('categorias_servicio').select('id, nombre').eq('negocio_id', negocioId);
    if (error) throw error;
    const mapa = new Map((data ?? []).map((k) => [normalizarTexto(k.nombre), k.id]));
    const nuevas = [...new Set(filas.map((f) => f.categoria))].filter((n) => !mapa.has(normalizarTexto(n)));
    if (nuevas.length === 0) return mapa;
    const { data: creadas, error: errCrear } = await c.from('categorias_servicio')
      .insert(nuevas.map((nombre, i) => ({
        negocio_id: negocioId,
        nombre,
        orden: mapa.size + i + 1,
        // El CHECK solo admite tokens, nunca un hex.
        color: CATEGORY_COLOR_TOKENS[(mapa.size + i) % CATEGORY_COLOR_TOKENS.length],
        icono: 'general',
      })))
      .select('id, nombre');
    if (errCrear) throw errCrear;
    for (const k of creadas ?? []) mapa.set(normalizarTexto(k.nombre), k.id);
    return mapa;
  }

  return {
    modo: 'real',

    async buscarSalon(texto: string): Promise<SugerenciaSalon[]> {
      const buscar = async (t: string) => {
        const { data, error } = await c.rpc('salones_externos_publico', {
          p_texto: patronBusqueda(t), p_ciudad: undefined, p_limit: 6, p_offset: 0,
        });
        if (error) throw error;
        const salones = ((data as { salones?: Record<string, unknown>[] } | null)?.salones ?? []);
        return salones.map(sugerenciaDesde).filter((s): s is SugerenciaSalon => !!s);
      };
      const directo = await buscar(texto);
      if (directo.length > 0) return directo;
      const propia = palabraPropia(texto);
      return propia && normalizarTexto(propia) !== normalizarTexto(texto) ? buscar(propia) : [];
    },

    async leerDocumento(original: File): Promise<LecturaDocumento> {
      if (!enLinea()) return lecturaFallida('sin_conexion', 'Sin conexión no puedo leerlo. Usa una plantilla o sigue y súbelo luego.');
      let doc: Awaited<ReturnType<typeof extractDocumentContent>>;
      try {
        doc = await extractDocumentContent(await reducirImagen(original));
      } catch (e) {
        return lecturaFallida('fallo', mensajeDeError(e, 'No he podido abrir ese archivo. Prueba con una foto.'));
      }

      const limite = new Promise<'tarde'>((ok) => setTimeout(() => ok('tarde'), LIMITE_LECTURA_MS));
      const llamada = c.functions.invoke('migracion-magica', {
        body: { mimeType: doc.mimeType, content: doc.content, filename: original.name },
      });
      const r = await Promise.race([llamada, limite]);

      if (r !== 'tarde' && !r.error && r.data?.ok) {
        return interpretarLectura(r.data.data, hoy());
      }

      // Lo que ya es texto se puede leer sin IA. Una foto, no: fingir un resultado vacio
      // seria peor que decir que no ha podido ser.
      if (doc.type === 'text') {
        const { parsearMigracionLocal } = await import('@/lib/migracionParserLocal');
        const local = interpretarLectura(parsearMigracionLocal(doc.content, original.name) as unknown as Record<string, unknown>, hoy());
        if (local.estado === 'bien') return { ...local, avisos: ['Lo he leído sin ayuda de la IA: revísalo con más calma.', ...local.avisos] };
      }
      if (r === 'tarde') return lecturaFallida('fallo', 'Está tardando demasiado. Prueba otra vez o usa una plantilla.');
      if (!enLinea()) return lecturaFallida('sin_conexion', 'Se ha ido la conexión. Vuelve a intentarlo cuando regrese.');
      const { codigo } = await detalleDeError(r.error);
      return lecturaFallida('fallo', mensajeDeLectura(codigo));
    },

    async afinarReposos(servicios: ServicioBorrador[]): Promise<PropuestaTiempos[]> {
      if (!enLinea() || servicios.length === 0) return [];
      try {
        const { data, error } = await c.functions.invoke('tecnificar-catalogo', {
          body: {
            servicios: servicios.slice(0, 50).map((s) => ({
              id: s.id, nombre: s.nombre, categoria: s.categoria, duracion_activa_min: s.minutos,
            })),
          },
        });
        if (error) return [];
        return Array.isArray(data?.propuestas) ? data.propuestas as PropuestaTiempos[] : [];
      } catch {
        return [];
      }
    },

    async guardarProgreso(b: Borrador): Promise<void> {
      await mezclarInicio({ estado: 'en_curso', paso: b.paso, borrador: paraElServidor(b) });
    },

    async terminar(): Promise<void> {
      await mezclarConfig((cfg) => {
        const { borrador: _b, paso: _p, ...resto } = (cfg.inicio ?? {}) as Record<string, unknown>;
        return { ...cfg, bienvenidaVista: true, inicio: { ...resto, estado: 'terminado', terminadoEn: new Date().toISOString() } };
      });
    },

    marcarEnlaceCompartido: () => mezclarInicio({ enlaceCompartido: true }),
    cerrarLista: () => mezclarInicio({ listaCerrada: true }),

    async guardarSalon(s: SalonBorrador): Promise<void> {
      const nombre = s.nombre.trim();
      await mezclarConfig((cfg) => {
        zonaSalon = typeof cfg.timezone === 'string' && cfg.timezone
          ? cfg.timezone
          : zonaHoraria(s.codigoPostal, s.provincia, o.zonaNavegador ?? null);
        return {
          ...cfg,
          nombre,
          // Vacio no pisa: quien vuelve a pasar por aqui no pierde lo que puso en Ajustes.
          ...(s.direccion.trim() ? { direccion: s.direccion.trim() } : {}),
          ...(s.telefono.trim() ? { telefono: s.telefono.trim() } : {}),
          ...(s.tipo ? { tipoSalon: s.tipo } : {}),
          timezone: zonaSalon,
        };
      });
      // El menu de la persona y el directorio leen el nombre de aqui.
      if (nombre && nombre !== o.nombreSalonActual) {
        const { error } = await c.from('profiles').update({ nombre_negocio: nombre }).eq('id', o.usuarioId);
        if (error) throw error;
        o.alCambiarPerfil?.();
      }
    },

    async guardarServicios(filas: FilaServicio[], quitados: string[]): Promise<Record<string, string>> {
      if (quitados.length > 0) {
        // Se apagan, no se borran: pueden tener citas detras.
        const { error } = await c.from('servicios').update({ activo: false }).in('id', quitados).eq('negocio_id', negocioId);
        if (error) throw error;
      }
      if (filas.length === 0) return {};
      const cats = await categorias(filas);
      const { data: actuales, error: errLeer } = await c.from('servicios')
        .select('id, nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, categoria_id, activo')
        .eq('negocio_id', negocioId);
      if (errLeer) throw errLeer;

      const porId = new Map((actuales ?? []).map((a) => [a.id, a]));
      const porNombre = new Map((actuales ?? []).map((a) => [a.nombre, a]));
      const ids: Record<string, string> = {};
      const nuevas: Record<string, unknown>[] = [];

      for (const f of filas) {
        const columnas = {
          nombre: f.nombre,
          precio: f.precio,
          duracion_activa_min: f.duracion_activa_min,
          duracion_espera_min: f.duracion_espera_min,
          duracion_activa_extra_min: f.duracion_activa_extra_min,
          categoria: f.categoria,
          categoria_id: cats.get(normalizarTexto(f.categoria)) ?? null,
          activo: true,
        };
        const previa = (f.dbId && porId.get(f.dbId)) || porNombre.get(f.nombre);
        if (!previa) {
          nuevas.push({ negocio_id: negocioId, ...columnas });
          continue;
        }
        ids[f.nombre] = previa.id;
        const igual = previa.nombre === f.nombre && Number(previa.precio) === f.precio && previa.activo
          && previa.duracion_activa_min === f.duracion_activa_min
          && previa.duracion_espera_min === f.duracion_espera_min
          && previa.duracion_activa_extra_min === f.duracion_activa_extra_min
          && previa.categoria_id === columnas.categoria_id;
        if (igual) continue;
        const { error } = await c.from('servicios').update(columnas).eq('id', previa.id).eq('negocio_id', negocioId);
        if (error) throw error;
      }

      if (nuevas.length > 0) {
        const { data, error } = await c.from('servicios')
          .upsert(nuevas as never, { onConflict: 'negocio_id,nombre' })
          .select('id, nombre');
        if (error) throw error;
        for (const n of data ?? []) ids[n.nombre] = n.id;
      }
      return ids;
    },

    async guardarEquipo(personas: PersonaBorrador[], quitados: string[]) {
      if (quitados.length > 0) {
        const { error } = await c.from('profesionales').update({ activo: false }).in('id', quitados).eq('negocio_id', negocioId);
        if (error) throw error;
      }
      const { data: actuales, error: errLeer } = await c.from('profesionales')
        .select('id, nombre, profile_id, activo').eq('negocio_id', negocioId);
      if (errLeer) throw errLeer;

      const ids: Record<string, string> = {};
      const altas: PersonaBorrador[] = [];
      for (const p of personas) {
        const previa = (actuales ?? []).find((a) => a.id === p.dbId)
          ?? (actuales ?? []).find((a) => a.activo !== false && normalizarTexto(a.nombre) === normalizarTexto(p.nombre));
        if (!previa) {
          altas.push(p);
          continue;
        }
        ids[p.id] = previa.id;
        if (previa.nombre !== p.nombre.trim()) {
          const { error } = await c.from('profesionales').update({ nombre: p.nombre.trim() }).eq('id', previa.id).eq('negocio_id', negocioId);
          if (error) throw error;
        }
      }

      if (altas.length === 0) return { ids, nuevas: [] };
      const base = (actuales ?? []).length;
      const { data, error } = await c.from('profesionales').insert(altas.map((p, i) => ({
        negocio_id: negocioId,
        nombre: p.nombre.trim(),
        color: PALETA[(base + i) % PALETA.length],
        activo: true,
        // La ficha del dueno se une a su cuenta: sin esto no se reconoce en su propia
        // agenda y en el modo compartido aparece como una persona mas del equipo.
        ...(p.esTitular
          ? { profile_id: o.usuarioId, rol_acceso: o.rol === 'admin' ? 'admin' : 'owner', categoria: 'direccion' }
          : { categoria: 'oficial' }),
      }))).select('id, nombre');
      if (error) throw error;
      const nuevas: string[] = [];
      for (const fila of data ?? []) {
        const p = altas.find((a) => a.nombre.trim() === fila.nombre);
        if (p) {
          ids[p.id] = fila.id;
          nuevas.push(p.id);
        }
      }
      return { ids, nuevas };
    },

    async guardarHorario(semana: SemanaHorario, profesionales: { id: string; reemplazar: boolean }[]): Promise<void> {
      const filas = aNegocioHorarios(semana).map((f) => ({ ...f, negocio_id: negocioId }));
      const { error } = await c.from('negocio_horarios').upsert(filas, { onConflict: 'negocio_id,dia_semana' });
      if (error) throw error;
      if (profesionales.length === 0) return;

      const ids = profesionales.map((p) => p.id);
      const { data: conFranjas, error: errLeer } = await c.from('horarios_profesional').select('profesional_id').in('profesional_id', ids);
      if (errLeer) throw errLeer;
      const yaTienen = new Set((conFranjas ?? []).map((h) => h.profesional_id));

      // A quien tenia su horario puesto a mano no se le toca. Quien lo recibio de aqui,
      // sigue al salon.
      const reemplazar = profesionales.filter((p) => p.reemplazar && yaTienen.has(p.id)).map((p) => p.id);
      const destino = profesionales.filter((p) => p.reemplazar || !yaTienen.has(p.id)).map((p) => p.id);
      if (reemplazar.length > 0) {
        const { error: errBorrar } = await c.from('horarios_profesional').delete().in('profesional_id', reemplazar);
        if (errBorrar) throw errBorrar;
      }
      const franjas = aFranjasProfesional(semana);
      if (destino.length === 0 || franjas.length === 0) return;
      const { error: errCrear } = await c.from('horarios_profesional').insert(
        destino.flatMap((profesional_id) => franjas.map((f) => ({ ...f, profesional_id }))),
      );
      if (errCrear) throw errCrear;
    },

    async guardarClientas(clientas: ClientaBorrador[]): Promise<Record<string, string>> {
      const fila = (x: ClientaBorrador) => ({
        negocio_id: negocioId,
        nombre: x.nombre.trim(),
        telefono: x.telefono || null,
        email: x.email || null,
        notas: x.notas || null,
      });

      const { data: previas, error: errLeer } = await c.from('clientes').select('id, nombre, telefono').eq('negocio_id', negocioId).limit(5000);
      if (errLeer) throw errLeer;
      const yaNombres = new Set((previas ?? []).map((p) => normalizarTexto(p.nombre)));

      const conTelefono = clientas.filter((x) => x.telefono);
      const sinTelefono = clientas.filter((x) => !x.telefono && !yaNombres.has(normalizarTexto(x.nombre)));

      for (let i = 0; i < conTelefono.length; i += TROZO_CLIENTAS) {
        const { error } = await c.from('clientes')
          // Si la clienta ya estaba, se queda como estaba: su ficha vale mas que una foto.
          .upsert(conTelefono.slice(i, i + TROZO_CLIENTAS).map(fila), { onConflict: 'negocio_id,telefono', ignoreDuplicates: true });
        if (error) throw error;
      }
      for (let i = 0; i < sinTelefono.length; i += TROZO_CLIENTAS) {
        const { error } = await c.from('clientes').insert(sinTelefono.slice(i, i + TROZO_CLIENTAS).map(fila));
        if (error) throw error;
      }

      const { data: todas, error: errFin } = await c.from('clientes').select('id, nombre, telefono').eq('negocio_id', negocioId).limit(5000);
      if (errFin) throw errFin;
      const porTelefono = new Map((todas ?? []).filter((t) => t.telefono).map((t) => [t.telefono as string, t.id]));
      const porNombre = new Map((todas ?? []).map((t) => [normalizarTexto(t.nombre), t.id]));
      const ids: Record<string, string> = {};
      for (const x of clientas) {
        const id = (x.telefono && porTelefono.get(x.telefono)) || porNombre.get(normalizarTexto(x.nombre));
        if (id) ids[x.id] = id;
      }
      return ids;
    },

    async guardarCitas(citas: CitaParaGuardar[]) {
      const creadas: Record<string, string> = {};
      let descartadas = 0;
      // Una a una: una agenda de papel tiene solapes, y el candado de la tabla rechazaria
      // el lote entero por una sola. La que choca se cuenta y las demas entran.
      for (const x of citas) {
        const inicio = instanteDeSalon(x.cita.fecha, x.cita.hora, zonaSalon);
        const fin = new Date(inicio.getTime() + x.minutos * 60_000);
        const { data, error } = await c.from('citas').insert({
          negocio_id: negocioId,
          cliente_id: x.clientaId,
          servicio_id: x.servicioId,
          profesional_id: x.profesionalId,
          inicio: inicio.toISOString(),
          fin: fin.toISOString(),
          estado: 'confirmada',
          canal: 'manual',
          // Son citas que la clienta ya conoce: traerlas no debe mandarle una
          // confirmacion por cada una. El recordatorio de la vispera si sale.
          confirmacion_enviada: true,
        }).select('id').single();
        if (error || !data) descartadas++;
        else creadas[x.cita.id] = data.id;
      }
      return { creadas, descartadas };
    },

    async activarEnlace(s: SalonBorrador): Promise<{ slug: string }> {
      const { data: previo, error: errLeer } = await c.from('negocio_portal').select('slug').eq('negocio_id', negocioId).maybeSingle();
      if (errLeer) throw errLeer;
      // El enlace se fija una vez. Reescribirlo dejaria sin valor los QR ya repartidos.
      if (previo?.slug) return { slug: previo.slug };

      const azar = Math.random().toString(36).slice(2, 6);
      for (const slug of slugsCandidatos(s.nombre, s.ciudad, azar)) {
        const { error } = await c.from('negocio_portal').insert({
          negocio_id: negocioId,
          slug,
          nombre_publico: s.nombre.trim(),
          direccion: s.direccion.trim() || null,
          telefono: s.telefono.trim() || null,
          ciudad: s.ciudad || null,
          provincia: s.provincia || null,
          codigo_postal: s.codigoPostal || null,
          web: s.web || null,
          lat: s.lat,
          lng: s.lng,
          portal_activo: true,
          idioma: 'es',
          mostrar_precios: 'catalogo',
        });
        if (!error) return { slug };
        // 23505 aqui solo puede ser el slug: el negocio_id no existia hace un momento.
        if ((error as { code?: string }).code !== '23505') throw error;
      }
      throw new Error('No he encontrado un enlace libre. Elige uno en Ajustes.');
    },
  };
}

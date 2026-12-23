// Mensajes de error humanos y CONTEXTUALES para todo el software.
// Convierte los errores crudos de Supabase/Postgres (codigos en ingles, jerga
// tecnica) en frases claras en español, indicando -cuando se puede- QUE campo
// falla. Asi, en vez de "Error al guardar" o "null value in column ...", la
// persona ve "Falta rellenar el telefono".
//
// Uso tipico en un form:
//   import { mensajeDeError, primerCampoVacio } from '@/lib/errores';
//   const falta = primerCampoVacio([{ valor: nombre, mensaje: 'Indica el nombre.' }]);
//   if (falta) { setError(falta); return; }
//   const { error } = await supabase.from('clientes').insert(row);
//   if (error) { setError(mensajeDeError(error)); return; }

import { reportarError } from './reportarError';
import { voz } from './negocio/voz';
import { local } from './negocio/local';

interface ErrLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

// Columna de BD -> etiqueta legible para la clienta/usuaria.
const CAMPOS: Record<string, string> = {
  nombre: 'el nombre',
  nombre_publico: 'el nombre público',
  apellidos: 'los apellidos',
  email: 'el email',
  correo: 'el email',
  telefono: 'el teléfono',
  precio: 'el precio',
  duracion: 'la duración',
  duracion_activa_min: 'la duración',
  duracion_espera_min: 'el tiempo de reposo',
  categoria: 'la categoría',
  color: 'el color',
  slug: 'el enlace',
  fecha: 'la fecha',
  hora: 'la hora',
  inicio: 'la hora de inicio',
  fin: 'la hora de fin',
  servicio_id: 'el servicio',
  profesional_id: 'el profesional',
  cliente_id: voz('la clienta', 'el cliente'),
  negocio_id: 'el negocio',
  puntuacion: 'la puntuación',
  rol: 'el rol',
};

function etiqueta(col?: string): string {
  if (!col) return 'ese campo';
  return CAMPOS[col] || `el campo «${col}»`;
}

// Intenta extraer el nombre de columna/constraint del detalle de Postgres.
function columnaDe(e: ErrLike): string | undefined {
  const txt = `${e.details || ''} ${e.message || ''}`;
  // not-null: null value in column "telefono"
  let m = /column "([^"]+)"/i.exec(txt);
  if (m) return m[1];
  // unique: Key (email)=(x) already exists. En una clave de varias, el negocio es de quien es y no lo que se repite.
  m = /Key \(([^)]+)\)=/i.exec(txt);
  if (!m) return undefined;
  const columnas = m[1].split(',').map((c) => c.trim());
  return columnas.find((c) => c !== 'negocio_id') ?? columnas[0];
}

// Codigos tecnicos snake_case que lanzan las RPC/edges (raise exception '...') -> frase
// legible. Lo no listado se humaniza igualmente (ver humanizarCodigo), asi que ningun codigo
// crudo con guiones bajos llega a la UI.
const CODIGOS: Record<string, string> = {
  cita_ya_cobrada: 'Esta cita ya está cobrada.',
  cita_no_cobrable: 'No se puede cobrar una cita cancelada o con no-show. Cambia el estado de la cita para poder cobrarla.',
  motivo_requerido: 'Escribe el motivo: queda registrado junto a la operación.',
  split_no_cuadra: 'Lo que va en efectivo y lo que va con tarjeta no suman el total.',
  bono_agotado: 'A ese bono no le quedan sesiones.',
  bono_no_encontrado: 'Ese bono ya no existe.',
  bono_cliente_distinto: 'Ese bono es de otra persona.',
  bono_servicio_distinto: 'Ese bono es de otro servicio.',
  tarjeta_no_encontrada: 'No se encuentra esa tarjeta regalo.',
  tarjeta_caducada: 'La tarjeta regalo ha caducado.',
  saldo_insuficiente: 'En la tarjeta regalo ya no queda saldo para esto.',
  tarjeta_regalo_ya_usada: 'Esa tarjeta regalo ya se ha usado. Para anular su venta, anula antes lo que se pagó con ella.',
  presupuesto_ya_cobrado: 'Ese presupuesto ya está cobrado.',
  presupuesto_no_encontrado: 'Ese presupuesto ya no existe.',
  presupuesto_sin_lineas: 'Ese presupuesto no tiene nada que cobrar.',
  cita_no_encontrada: 'No se encuentra la cita.',
  cita_not_found: 'No se encuentra la cita.',
  cita_futura: 'La cita aún no ha pasado.',
  estado_no_valido: 'La cita no está en un estado válido para esto.',
  no_autorizado: 'No tienes permiso para hacer esto.',
  solo_gestor: 'Esto lo hace quien lleva el negocio.',
  plan_insuficiente: 'Esto es del plan Estudio. Puedes cambiar de plan en Ajustes > Suscripción.',
  baja_salon_requerida: local('Este salón tiene datos: su baja se tramita desde Soporte.'),
  cannot_delete_demo: 'La cuenta de la demo no se puede eliminar.',
  cannot_delete_staff: 'Las cuentas del equipo de Mecha no se eliminan desde aquí.',
  limite_profesionales: 'Ya tienes 15 profesionales activos en la agenda. Desactiva a alguien que ya no trabaje contigo para hacer sitio: su historial de citas no se pierde.',
  cross_tenant: 'No tienes permiso para hacer esto.',
  sin_perfil: 'Tu usuario no tiene un negocio asignado.',
  no_es_pago_online: 'Ese cobro no es online; no se puede reembolsar desde aquí.',
  sin_pago_stripe: 'No hay un pago con tarjeta asociado a este cobro.',
  sin_payment_intent: 'No hay un pago con tarjeta asociado.',
  cobro_no_reembolsable: 'Este cobro no se puede reembolsar.',
  cobro_no_encontrado: 'No se encuentra el cobro.',
  no_reembolsable: 'Este cobro no se puede reembolsar.',
  hold_no_encontrado: 'No hay ninguna retención (fianza) para esta cita.',
  no_es_hold: 'Este pago no es una retención.',
  no_capturable: 'No se puede capturar la retención.',
  no_liberable: 'No se puede liberar la retención.',
  importe_invalido: 'El importe no es válido.',
  // Codigos de la edge signup-free (registro de cuenta)
  leaked_password: 'Esa contraseña ha aparecido en filtraciones públicas. Elige otra más segura.',
  invalid_email_domain: 'El dominio de ese correo no existe. Comprueba que esté bien escrito.',
  demasiados_intentos: 'Demasiados intentos. Espera un rato antes de volver a intentarlo.',
  phone_limit_reached: 'Ese teléfono ya está asociado a demasiadas cuentas.',
};

// Convierte un codigo snake_case ("cita_ya_cobrada") en texto legible ("Cita ya cobrada.").
// Solo actua sobre identificadores en minusculas con guiones bajos; un texto normal (con
// espacios o mayusculas) no coincide y se deja intacto.
function humanizarCodigo(s: string): string | null {
  if (!/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(s)) return null;
  const txt = s.replace(/_/g, ' ').trim();
  return txt.charAt(0).toUpperCase() + txt.slice(1) + '.';
}

// Traduce un posible codigo tecnico a frase legible: mapa conocido primero, si no, humanizado.
// Devuelve null si no parece un codigo (es un texto normal que hay que respetar).
function textoDeCodigo(msg: string): string | null {
  const key = msg.trim();
  if (CODIGOS[key]) return CODIGOS[key];
  return humanizarCodigo(key);
}

/**
 * Devuelve un mensaje claro en español para un error de Supabase/Postgres/JS.
 * @param fallback mensaje si no se reconoce el error (personalizalo por contexto,
 *   p. ej. 'No se pudo guardar el servicio.').
 */
export function mensajeDeError(error: unknown, fallback = 'No se pudo completar la accion. Intentalo de nuevo.'): string {
  if (!error) return fallback;
  const e = error as ErrLike;
  const resultado = resolverMensaje(e, fallback);
  const pila = `${e.code || ''} ${e.message || ''} ${e.details || ''}`.trim();
  const lower = `${resultado} ${pila}`.toLowerCase();
  let tipo: 'operativo' | 'ia' | 'creditos' | 'red' = 'operativo';
  if (/key limit|\b40[23]\b|quota|credits?|insufficient_quota|balance|payment required|billing/i.test(lower)) {
    tipo = 'creditos';
  } else if (/openrouter|chispa|model_not_found|edge function|tokens|completions/i.test(lower)) {
    tipo = 'ia';
  } else if (/failed to fetch|networkerror|fetch failed|err_network|timeout|connection/i.test(lower)) {
    tipo = 'red';
  }

  reportarError(
    { message: resultado },
    { tipo, pila },
  );
  return resultado;
}

function resolverMensaje(e: ErrLike, fallback: string): string {
  const code = (e.code || '').toString();
  const msg = (e.message || '').toString();

  // Sin conexion / red
  if (/Failed to fetch|NetworkError|network request failed|fetch failed|ERR_NETWORK|Load failed/i.test(msg)) {
    return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.';
  }

  // Errores de autenticacion (Supabase Auth): vienen en ingles, los pasamos a español.
  const authMap: [RegExp, string][] = [
    [/invalid login credentials/i, 'Email o contraseña incorrectos.'],
    [/email not confirmed/i, 'Confirma tu email antes de entrar (revisa tu correo).'],
    [/user already registered|already been registered|already exists/i, 'Ya existe una cuenta con ese email.'],
    [/password should be at least (\d+)/i, 'La contraseña debe tener al menos $1 caracteres.'],
    [/weak.?password|password.*weak/i, 'La contraseña es demasiado débil.'],
    [/for security purposes|rate limit|too many requests|over_request_rate/i, 'Demasiados intentos. Espera un momento e inténtalo de nuevo.'],
    [/unable to validate email|invalid email|email.*invalid/i, 'El email no es válido.'],
    [/signups? not allowed|signup is disabled/i, 'El registro no está disponible ahora mismo.'],
    [/token has expired|otp.*expired/i, 'El enlace o código ha caducado. Pide uno nuevo.'],
  ];
  for (const [re, txt] of authMap) {
    const m = re.exec(msg);
    if (m) return txt.replace('$1', m[1] || '');
  }

  switch (code) {
    case '23505': {
      const col = columnaDe(e);
      if (col === 'cita_id' || col === 'cobros_cita_id_key') return 'Esta cita ya ha sido cobrada.';
      return `Ya existe un registro con ${etiqueta(col)}. Usa uno distinto.`;
    }
    case '23503': return 'No se puede: este dato está vinculado a otros (por ejemplo, citas). Quita primero esa relación.';
    case '23502': return `Falta rellenar ${etiqueta(columnaDe(e))}.`;
    case '23514': return `El valor de ${etiqueta(columnaDe(e))} no es válido.`;
    case '22001': return `El texto de ${etiqueta(columnaDe(e))} es demasiado largo.`;
    case '22P02': return 'Hay un valor con formato incorrecto. Revisa los campos.';
    case '42501': return CODIGOS[msg.trim()] ?? 'No tienes permisos para hacer esto.';
    case 'P0001': return textoDeCodigo(msg) ?? (msg || fallback); // raise_exception: RPC en español, o codigo snake_case humanizado
    case '23P01': return 'Ese horario se solapa con otra reserva. Elige otro hueco.';
  }

  // Por texto (cuando no llega code fiable)
  if (/permission denied|row-level security|violates row-level/i.test(msg)) return 'No tienes permisos para hacer esto.';
  if (/duplicate key|already exists/i.test(msg)) {
    const col = columnaDe(e);
    if (col === 'cita_id' || col === 'cobros_cita_id_key') return 'Esta cita ya ha sido cobrada.';
    return `Ya existe un registro con ${etiqueta(col)}.`;
  }
  if (/violates not-null|null value in column/i.test(msg)) return `Falta rellenar ${etiqueta(columnaDe(e))}.`;
  if (/violates check constraint/i.test(msg)) return `El valor de ${etiqueta(columnaDe(e))} no es válido.`;
  if (/violates foreign key/i.test(msg)) return 'No se puede: este dato está vinculado a otros (por ejemplo, citas).';

  // Codigo tecnico snake_case sin traducir (p.ej. 'cita_ya_cobrada' de una RPC/edge): humanizar.
  const porCodigo = textoDeCodigo(msg);
  if (porCodigo) return porCodigo;

  // Si el mensaje ya viene en español legible (tipico de RPC con raise), usarlo.
  if (msg && msg.length < 180 && /[áéíóúñ¿¡]| no | el | la | ya /i.test(msg)) return msg;

  // Nunca el error crudo: mensajeDeError lo ve quien usa el salon. El detalle tecnico ya
  // va a errores_cliente por reportarError.
  return fallback;
}

/**
 * Valida una lista de campos obligatorios en orden y devuelve el primer
 * mensaje cuyo valor este vacio, o null si todos estan rellenos.
 */
export function primerCampoVacio(campos: { valor: unknown; mensaje: string }[]): string | null {
  for (const c of campos) {
    const v = typeof c.valor === 'string' ? c.valor.trim() : c.valor;
    if (v === '' || v === null || v === undefined) return c.mensaje;
  }
  return null;
}

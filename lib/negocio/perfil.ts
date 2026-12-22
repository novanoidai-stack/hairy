// El perfil del negocio: que clase de local es, como llama a su gente y que partes del
// programa usa. Una barberia no habla de «clientas» ni necesita formulas de color.
//
// Este fichero no importa NADA, a proposito:
//  - lo cargan librerias que tambien corren en las edge functions (Deno sin config);
//  - `voz()` se usa en textos escritos a nivel de modulo (ajustes, ayuda, buscador), asi
//    que el perfil tiene que estar leido ANTES de que se evalue ninguno. Por eso arranca
//    solo, de forma sincrona, con lo ultimo que se guardo en este navegador.
//
// La fuente de verdad es `negocio_config.config` (`tipoSalon`, `tratamiento`, `modulos`).
// Lo de aqui es una copia para no pintar nada antes de tener sesion: `app/_layout`
// la compara con la cuenta al entrar y, si el vocabulario ha cambiado, recarga una vez.

export type TipoNegocio = 'peluqueria' | 'barberia' | 'estetica' | 'unas';
export type Tratamiento = 'clientas' | 'clientes';

export const TIPOS_NEGOCIO: readonly TipoNegocio[] = ['peluqueria', 'barberia', 'estetica', 'unas'];

// Partes del programa que un negocio puede no usar. Apagar una NO borra nada: solo deja
// de ensenarse. Lo que ya estaba guardado sigue ahi y vuelve al encenderla.
export const MODULOS = ['color', 'fases', 'presupuestos', 'domicilio'] as const;
export type Modulo = (typeof MODULOS)[number];

export interface PerfilNegocio {
  tipo: TipoNegocio;
  tratamiento: Tratamiento;
  modulos: Record<Modulo, boolean>;
}

// Solo la barberia cambia algo de partida. Estetica y unas siguen como estaban: quien ya
// usaba el programa no pierde de vista nada por haber dicho en el alta que tipo de local es.
// Las citas a domicilio nacen apagadas en todos: son de pocos salones y se encienden a mano.
const TODO: Record<Modulo, boolean> = { color: true, fases: true, presupuestos: true, domicilio: false };
const POR_TIPO: Record<TipoNegocio, { tratamiento: Tratamiento; modulos: Record<Modulo, boolean> }> = {
  peluqueria: { tratamiento: 'clientas', modulos: TODO },
  barberia: { tratamiento: 'clientes', modulos: { color: false, fases: false, presupuestos: false, domicilio: false } },
  estetica: { tratamiento: 'clientas', modulos: TODO },
  unas: { tratamiento: 'clientas', modulos: TODO },
};

export function esTipoNegocio(v: unknown): v is TipoNegocio {
  return typeof v === 'string' && (TIPOS_NEGOCIO as readonly string[]).includes(v);
}

export function esTratamiento(v: unknown): v is Tratamiento {
  return v === 'clientas' || v === 'clientes';
}

export function perfilPorDefecto(tipo: TipoNegocio = 'peluqueria'): PerfilNegocio {
  const base = POR_TIPO[tipo];
  return { tipo, tratamiento: base.tratamiento, modulos: { ...base.modulos } };
}

// De lo guardado en la cuenta al perfil. Lo que falta o no se entiende cae al valor del
// tipo: un `modulos` a medias o un tratamiento raro no pueden dejar el programa sin voz.
export function perfilDesdeConfig(config: Record<string, unknown> | null | undefined): PerfilNegocio {
  const c = config ?? {};
  const perfil = perfilPorDefecto(esTipoNegocio(c.tipoSalon) ? c.tipoSalon : 'peluqueria');
  if (esTratamiento(c.tratamiento)) perfil.tratamiento = c.tratamiento;
  const m = c.modulos;
  if (m && typeof m === 'object' && !Array.isArray(m)) {
    for (const clave of MODULOS) {
      const v = (m as Record<string, unknown>)[clave];
      if (typeof v === 'boolean') perfil.modulos[clave] = v;
    }
  }
  return perfil;
}

export function mismaVoz(a: PerfilNegocio, b: PerfilNegocio): boolean {
  return a.tipo === b.tipo && a.tratamiento === b.tratamiento;
}

export function mismoPerfil(a: PerfilNegocio, b: PerfilNegocio): boolean {
  return mismaVoz(a, b) && MODULOS.every((m) => a.modulos[m] === b.modulos[m]);
}

// --- Lo que hay en este navegador -------------------------------------------

const CLAVE = 'mecha:negocio-perfil';
// Solo para esta pestana: la demo ensenando otro tipo de negocio (`?tipo=barberia`).
const CLAVE_FORZADO = 'mecha:negocio-perfil-forzado';
// El `?tipo=` de la direccion que ya se aplico en esta pestana.
const CLAVE_PEDIDO = 'mecha:negocio-perfil-pedido';

interface Almacen { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

// Lo poco del navegador que hace falta, descrito aqui: este fichero tambien lo compila Deno para
// las edge functions (llegan por lib/retrasos.ts y compania), y alli no hay tipos del DOM.
interface Ventana {
  top?: Ventana | null;
  self?: unknown;
  location: { search: string };
  localStorage?: Almacen;
  sessionStorage?: Almacen;
}

function ventana(): Ventana | null {
  const g = globalThis as unknown as { window?: Ventana; document?: unknown };
  return g.window && g.document ? g.window : null;
}

function almacen(cual: 'localStorage' | 'sessionStorage'): Almacen | null {
  try { return ventana()?.[cual] ?? null; } catch { return null; }
}

// La app solo va dentro de un marco en la demo. Alli se guarda aparte: quien mira la demo
// con su propia cuenta abierta en otra pestana no debe ver cambiar su programa.
function embebida(): boolean {
  const w = ventana();
  if (!w) return false;
  try { return w.top !== w.self; } catch { return true; }
}

const claveLocal = () => (embebida() ? `${CLAVE}:demo` : CLAVE);

function leer(a: Almacen | null, clave: string): PerfilNegocio | null {
  try {
    const crudo = a?.getItem(clave);
    if (!crudo) return null;
    const o = JSON.parse(crudo) as Record<string, unknown>;
    return perfilDesdeConfig({ tipoSalon: o.tipo, tratamiento: o.tratamiento, modulos: o.modulos });
  } catch { return null; }
}

// `?tipo=barberia` en la demo (en la pagina que la embebe o en la propia app).
function tipoDeLaDireccion(): TipoNegocio | null {
  const w = ventana();
  if (!w || !embebida()) return null;
  const busquedas: string[] = [];
  try { busquedas.push(w.location.search); } catch { /* sin acceso */ }
  try { if (w.top) busquedas.push(w.top.location.search); } catch { /* otro origen */ }
  for (const b of busquedas) {
    const tipo = new URLSearchParams(b).get('tipo');
    if (esTipoNegocio(tipo)) return tipo;
  }
  return null;
}

let forzado = false;

function arrancar(): PerfilNegocio {
  const pedido = tipoDeLaDireccion();
  const sesion = almacen('sessionStorage');
  // La direccion manda UNA vez. Si quien mira la demo cambia luego el tipo en Ajustes, la pagina
  // se recarga con la misma direccion: sin apuntar que ese `?tipo=` ya se aplico, volveria a
  // imponerse y pisaria lo que acaba de elegir.
  let yaAplicado: string | null = null;
  try { yaAplicado = sesion?.getItem(CLAVE_PEDIDO) ?? null; } catch { /* sin almacen */ }
  if (pedido && pedido !== yaAplicado) {
    const p = perfilPorDefecto(pedido);
    try {
      sesion?.setItem(CLAVE_FORZADO, JSON.stringify(p));
      sesion?.setItem(CLAVE_PEDIDO, pedido);
    } catch { /* sin almacen */ }
    forzado = true;
    return p;
  }
  const deLaPestana = embebida() ? leer(sesion, CLAVE_FORZADO) : null;
  if (deLaPestana) { forzado = true; return deLaPestana; }
  return leer(almacen('localStorage'), claveLocal()) ?? perfilPorDefecto();
}

let actual: PerfilNegocio = arrancar();
const oyentes = new Set<() => void>();

export function perfilActual(): PerfilNegocio {
  return actual;
}

// Forzado = lo ha elegido quien mira la demo. La cuenta no lo corrige al entrar.
export function perfilForzado(): boolean {
  return forzado;
}

export function suscribirPerfil(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => { oyentes.delete(oyente); };
}

// Solo en memoria. Para pruebas y para cuando el navegador no deja guardar.
export function fijarPerfil(p: PerfilNegocio): void {
  if (mismoPerfil(actual, p)) return;
  actual = { tipo: p.tipo, tratamiento: p.tratamiento, modulos: { ...p.modulos } };
  for (const o of oyentes) o();
}

// En memoria y en este navegador. Devuelve si quedo guardado: sin eso no se debe recargar,
// porque la pagina volveria a arrancar con lo de antes y recargaria otra vez.
export function guardarPerfil(p: PerfilNegocio): boolean {
  fijarPerfil(p);
  try {
    const a = almacen('localStorage');
    if (!a) return false;
    a.setItem(claveLocal(), JSON.stringify(actual));
    return true;
  } catch { return false; }
}

// Al entrar: lo guardado en la cuenta manda sobre lo que recordaba este navegador.
//   'igual'   no habia nada que cambiar (o el perfil esta forzado por la demo)
//   'modulos' cambia lo que se ensena; ya esta aplicado, sin recargar
//   'voz'     cambia el vocabulario y HAY QUE RECARGAR: cientos de textos se leyeron al cargar
// Si el navegador no deja guardar devuelve 'modulos' aunque cambie la voz: recargar sin haber
// guardado arrancaria otra vez con lo viejo y volveria a recargar, sin fin.
export function reconciliarPerfil(config: Record<string, unknown> | null | undefined): 'igual' | 'modulos' | 'voz' {
  if (forzado) return 'igual';
  const p = perfilDesdeConfig(config);
  if (mismoPerfil(actual, p)) return 'igual';
  const cambiaVoz = !mismaVoz(actual, p);
  const guardado = guardarPerfil(p);
  return cambiaVoz && guardado ? 'voz' : 'modulos';
}

// La demo: vale para esta pestana y no toca lo guardado. `null` lo quita.
export function forzarPerfil(p: PerfilNegocio | null): boolean {
  try {
    const a = almacen('sessionStorage');
    if (!a) return false;
    if (!p) { a.removeItem(CLAVE_FORZADO); forzado = false; return true; }
    a.setItem(CLAVE_FORZADO, JSON.stringify(p));
    forzado = true;
    fijarPerfil(p);
    return true;
  } catch { return false; }
}

export function tratamientoActual(): Tratamiento {
  return actual.tratamiento;
}

export function tipoActual(): TipoNegocio {
  return actual.tipo;
}

export function usaModulo(m: Modulo): boolean {
  return actual.modulos[m];
}

// Para lo que se apunta en un catalogo (un ajuste, una pantalla, una entrada del buscador):
// sin `modulo` vale para todos; con el, solo para el negocio que lo usa.
export function enUso(x: { modulo?: Modulo } | null | undefined): boolean {
  return !x?.modulo || actual.modulos[x.modulo];
}

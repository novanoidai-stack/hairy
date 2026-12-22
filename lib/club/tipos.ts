// Lo que devuelven las funciones del club (supabase/migrations/20261222200000_club_de_fichas.sql). Los
// nombres son los de la base de datos: aqui no se traduce nada.

export type TipoPremio = 'servicio' | 'descuento' | 'producto' | 'otro';
export type TipoCarta = 'fichas' | 'premio' | 'coleccion';
export type JuegoClub = 'ruleta' | 'cartas';

export interface AjustesClub {
  abierto: boolean;
  por_euro: number;
  por_euro_tienda: number;
  por_reservar: number;
  bienvenida: number;
  por_amigo: number;
  amigo_nuevo: number;
  caduca_meses: number;
  vale_dias: number;
  mesa: boolean;
  /** Los que Mecha ha dejado abrir a los clientes, con un si legal por escrito. No se cambia desde aqui. */
  juegos: JuegoClub[];
  tope_tirada: number;
  tope_numero: number;
  tope_dia: number;
  sobres: boolean;
  sobre_dias: number;
  coleccion_premio_id: string | null;
}

export interface PremioClub {
  id: string;
  nombre: string;
  detalle: string | null;
  tipo: TipoPremio;
  servicio_id: string | null;
  producto_id: string | null;
  importe_cents: number | null;
  fichas: number;
  /** Cuantos salen al mes entre todos. Null: sin tope. */
  al_mes: number | null;
  por_persona: number;
  coste_cents: number;
  activo: boolean;
  orden: number;
  /** Los que han salido este mes. */
  dados: number;
}

export interface CartaClub {
  id: string;
  nombre: string;
  detalle: string | null;
  tipo: TipoCarta;
  fichas: number | null;
  premio_id: string | null;
  imagen_url: string | null;
  peso: number;
  al_mes: number | null;
  activo: boolean;
  orden: number;
}

export interface CodigoClub {
  id: string;
  codigo: string;
  fichas: number;
  hasta: string;
  max_usos: number | null;
  usos: number;
}

export interface MesClub {
  personas: number;
  /** Las que han abierto su enlace alguna vez. */
  dentro: number;
  dadas: number;
  en_la_calle: number;
  vales: number;
  por_dar: number;
  coste_cents: number;
  /** Lo cobrado en el mes a todo el mundo, este o no en el club. */
  /** Null para quien no lleva el negocio: lo facturado no es cosa suya. */
  facturado_cents: number | null;
  jugadas: number;
  apostado: number;
  devuelto: number;
  amigos: number;
}

export interface PanelClub {
  ajustes: AjustesClub;
  /** Null si el portal del negocio esta apagado: sin el no hay pagina del club. */
  slug: string | null;
  premios: PremioClub[];
  cartas: CartaClub[];
  codigos: CodigoClub[];
  mes: MesClub;
}

export interface ValeClub {
  id: string;
  nombre: string;
  codigo: string;
  tipo: TipoPremio;
  servicio_id: string | null;
  producto_id: string | null;
  /** Lo que descuenta en un cobro. Cero: no descuenta, se entrega. */
  valor_cents: number;
  caduca: string;
}

/** Un vale de la lista del negocio: dice ademas de quien es. */
export interface ValePorDar extends ValeClub {
  fichas: number;
  creado: string;
  cliente_id: string | null;
  cliente: string | null;
}

export interface MovimientoClub {
  fichas: number;
  motivo: string;
  cuando: string;
  nota: string | null;
}

export interface SocioClub {
  id: string;
  saldo: number;
  llave: string;
  codigo: string;
  /** Null: nadie lo ha comprobado. */
  mayor_edad: boolean | null;
  de_la_casa: boolean;
  bloqueado: boolean;
  entro_en: string | null;
  abierto: boolean;
  mesa: boolean;
  slug: string | null;
  caducan: string | null;
  sobres: number;
  vales: ValeClub[];
  movimientos: MovimientoClub[];
}

/** Lo que ha dado un cobro. */
export interface DeCobro {
  socio: SocioClub | null;
  dadas: number;
  sobre: boolean;
}

export interface PersonaClub {
  cliente_id: string;
  nombre: string;
  saldo: number;
  mayor_edad: boolean | null;
  de_la_casa: boolean;
  bloqueado: boolean;
  entro_en: string | null;
  ultima_visita: string | null;
}

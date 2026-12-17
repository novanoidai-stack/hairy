/**
 * Motor de proyeccion de compras: cuando se acaba un producto y cuanto hay que pedir.
 *
 * Trabaja solo con lo que se ha medido. Sin consumo registrado no hay fecha: antes se inventaba una
 * tasa de 0,01 al dia y el producto parecia tener autonomia para años.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

export interface ConsumoHistoricoProducto {
  productoId: string;
  nombreProducto: string;
  stockActual: number;
  unidadesConsumidasUltimos30Dias: number;
  diasDemoraProveedor: number; // Días que tarda el proveedor en entregar el pedido
}

export interface ProyeccionCompraCalculada {
  productoId: string;
  nombreProducto: string;
  consumoDiarioPromedio: number;
  /** null si no hay consumo: no se puede saber cuando se acaba. */
  diasAutonomiaRestantes: number | null;
  fechaProyectadaAgotamientoISO: string | null;
  fechaLimiteEmitirPedidoISO: string | null;
  requierePedidoInmediato: boolean;
}

export function proyectarComprasStock(p: ConsumoHistoricoProducto, ahoraMs: number = Date.now()): ProyeccionCompraCalculada {
  // Sin redondear: un producto que se gasta una vez al trimestre son 0,011 al dia, y a dos decimales
  // se quedaba en 0,01 o en cero.
  const consumoDiarioPromedio = p.unidadesConsumidasUltimos30Dias / 30;

  if (consumoDiarioPromedio <= 0) {
    return {
      productoId: p.productoId,
      nombreProducto: p.nombreProducto,
      consumoDiarioPromedio: 0,
      diasAutonomiaRestantes: null,
      fechaProyectadaAgotamientoISO: null,
      fechaLimiteEmitirPedidoISO: null,
      requierePedidoInmediato: false,
    };
  }

  const diasAutonomiaRestantes = Math.max(0, Math.floor(p.stockActual / consumoDiarioPromedio));
  const fechaProyectadaAgotamientoISO = new Date(ahoraMs + diasAutonomiaRestantes * DIA_MS).toISOString();

  // Fecha limite = fecha agotamiento - dias de demora del proveedor
  const diasHastaPedido = Math.max(diasAutonomiaRestantes - p.diasDemoraProveedor, 0);
  const fechaLimiteEmitirPedidoISO = new Date(ahoraMs + diasHastaPedido * DIA_MS).toISOString();

  return {
    productoId: p.productoId,
    nombreProducto: p.nombreProducto,
    consumoDiarioPromedio,
    diasAutonomiaRestantes,
    fechaProyectadaAgotamientoISO,
    fechaLimiteEmitirPedidoISO,
    requierePedidoInmediato: diasAutonomiaRestantes <= p.diasDemoraProveedor,
  };
}

export interface EntradaReposicion {
  /** En la unidad base del producto: unidades, gramos o mililitros. */
  stockActual: number;
  stockMinimo: number;
  /** Lo que trae un envase en unidad base. 1 si el producto se cuenta por unidades. */
  capacidadEnvase: number;
  /** Consumo medido al dia. null si no hay historial fiable. */
  consumoDiario: number | null;
  /** Dias que tiene que aguantar el pedido una vez en la estanteria. */
  diasCobertura: number;
  diasDemoraProveedor: number;
}

export interface ReposicionSugerida {
  /** Lo que se pide: envases cerrados, porque no se compra medio bote. */
  envases: number;
  /** Lo mismo en unidad base: es lo que entra al stock al recibirlo. */
  cantidadBase: number;
  /** true si sale del consumo medido; false si solo se repone hasta el minimo. */
  porConsumo: boolean;
}

/**
 * Cuanto pedir. Sin consumo medido solo se sube hasta el minimo: es lo unico que el salon ha dicho.
 * Con consumo, lo que se gastara hasta que llegue el pedido y durante los dias de cobertura, sin
 * bajar nunca del minimo.
 */
export function cantidadAReponer(e: EntradaReposicion): ReposicionSugerida {
  const capacidad = e.capacidadEnvase > 0 ? e.capacidadEnvase : 1;
  const stock = Math.max(0, e.stockActual);
  const porConsumo = e.consumoDiario != null && e.consumoDiario > 0;
  const necesarioPorConsumo = porConsumo
    ? Math.ceil((e.consumoDiario as number) * (e.diasCobertura + e.diasDemoraProveedor))
    : 0;
  const objetivo = Math.max(e.stockMinimo, necesarioPorConsumo);
  const falta = Math.max(0, objetivo - stock);
  const envases = Math.ceil(falta / capacidad);
  return { envases, cantidadBase: envases * capacidad, porConsumo };
}

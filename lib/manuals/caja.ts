import type { ManualContent } from './types';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export const manualCaja: ManualContent = {
  pageKey: 'caja',
  tituloPagina: 'Caja',
  avisoTexto: local('En Hoy cobras y controlas el cajón. En Gastos apuntas los costes del salón. En Cierres ves cada arqueo.'),
  secciones: [
    {
      titulo: 'Cobrar una cita',
      texto: voz('Pulsa la clienta en "Por cobrar", elige el método y pulsa el botón de cobrar: el importe ya descuenta la señal pagada por adelantado. Lo de otros días está en una línea, "De días anteriores", donde puedes elegir varias. Cobrar desde Caja está reservado al propietario y a dirección.', 'Pulsa el cliente en "Por cobrar", elige el método y pulsa el botón de cobrar: el importe ya descuenta la señal pagada por adelantado. Lo de otros días está en una línea, "De días anteriores", donde puedes elegir varias. Cobrar desde Caja está reservado al propietario y a dirección.'),
      captura: '/manuals/caja/cobrar.png',
    },
    {
      titulo: 'Cobros que no vienen de una cita',
      texto: voz('Arriba a la derecha: "Nueva venta" (una clienta sin reserva, un producto o lo que sea), "Vender bono" y "Tarjeta regalo".', 'Arriba a la derecha: "Nueva venta" (un cliente sin reserva, un producto o lo que sea), "Vender bono" y "Tarjeta regalo".'),
      captura: '/manuals/caja/cobro-rapido.png',
      highlight: { top: '10%', left: '74%', width: '25%', height: '6%' },
    },
    {
      titulo: 'Arqueo del día',
      texto: 'Arriba ves lo cobrado hoy y por dónde ha entrado. Con la caja abierta, la línea del cajón dice lo que debería haber: cambio, más lo cobrado en efectivo, menos lo gastado de ahí. Lo que se paga con una tarjeta regalo va aparte: ese dinero entró al venderla. Al cerrar cuentas el dinero, y el resultado queda en Cierres.',
      captura: '/manuals/caja/arqueo.png',
      highlight: { top: '21%', left: '36%', width: '47%', height: '13%' },
    },
    {
      titulo: 'Presupuestos y cobros online',
      texto: 'Los presupuestos aceptados salen en "Por cobrar". Pulsa cualquier cobro de "Cobrado hoy" para ver lo que se cobró y anularlo o, si se pagó por enlace, reembolsarlo.',
    },
    {
      titulo: local('Gastos del salón'),
      texto: 'La pestaña "Gastos" es el lugar para apuntar alquiler, compras y otros costes. Los que marcas como fijos se te proponen el mes siguiente. Lo pagado en efectivo se resta del cajón en el arqueo, y Números usa estos datos para decirte cuánto has ganado.',
    },
    {
      titulo: 'Registros descargables',
      texto: '"Descargar", junto a "Cobrado hoy", baja los cobros del día, listos para gestoría. La caja día a día y los tickets están en Números, en Registros.',
    },
  ],
};

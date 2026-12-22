import type { ManualContent } from './types';

export const manualInventario: ManualContent = {
  pageKey: 'inventario',
  tituloPagina: 'Stock',
  avisoTexto: 'Aquí ves lo que falta, lo que hay que pedir y lo que se gasta. Debajo está tu catálogo entero. Si vendes por la web, lo que te han apartado sale lo primero.',
  secciones: [
    {
      titulo: 'Vender en tu web',
      texto: 'Pulsa "Añadir a la tienda", elige todas las fotos de una vez y ponles nombre y precio: salen juntas. Si algo ya está en tu catálogo, ábrelo y enciende "En la web". La tienda se abre y se cierra en Ajustes, donde están también su enlace y su código QR.',
    },
    {
      titulo: 'Apartados',
      texto: 'Lo que la gente ha reservado en tu web sale lo primero, con lo que caduca antes arriba. No está pagado: se cobra aquí, cuando vienen a por ello. Busca el código de cuatro letras que te enseñan y pulsa "Cobrar". También puedes guardarlo un día más o soltarlo, y vuelve a estar a la venta.',
    },
    {
      titulo: 'Lo que falta',
      texto: 'Arriba salen los productos agotados, los que están por debajo de su mínimo y los que se acabarán en menos de dos semanas. La fecha solo aparece si hay salidas suficientes para calcularla. Si casi todo sale bajo mínimo, normalmente el mínimo es alto: puedes cambiarlo de una vez desde el aviso.',
    },
    {
      titulo: 'Hay que pedir',
      texto: 'Un pedido por proveedor, con la cantidad sugerida: la que cubre 30 días si conocemos el consumo y, si no, la que falta hasta el mínimo. Retoca las cantidades, cópialo para mandarlo por WhatsApp o correo, descárgalo para abrirlo en Excel y, cuando llegue, pulsa "Recibido": la entrada de stock se apunta sola.',
    },
    {
      titulo: 'Lo que se gasta',
      texto: 'Cuánto ha salido este mes, comparado con los mismos días del mes pasado, en unidades y en euros de coste. Lo que no tiene coste puesto no se cuenta como cero: se dice cuántos productos faltan. El coste se pone en cada producto, en "Cómo se mide y qué cuesta".',
    },
    {
      titulo: 'Abrir un producto',
      texto: 'Pulsa un producto para ver cuánto queda, sumar o restar con + y −, apuntar una entrada, una salida o un recuento, cambiar sus datos y ver sus movimientos. En el ordenador, los botones + y − también aparecen en la fila al pasar el ratón. Dar de baja lo saca del catálogo y conserva sus movimientos.',
    },
    {
      titulo: 'Código de barras',
      texto: 'Pasa el lector en esta pantalla y se abre el producto. Con el producto abierto, cada lectura suma una unidad: así entra una caja entera. Si el código no está en tu catálogo, se abre el alta con el código puesto.',
    },
    {
      titulo: 'Buscar, filtrar y cambiar varios',
      texto: 'Busca por nombre, código o proveedor. En "Filtros" eliges categoría, proveedor o qué mostrar (agotados, sin coste, sin proveedor...). Desde ahí puedes cambiar proveedor, categoría o mínimo de todos los productos de esa vista a la vez.',
    },
  ],
};

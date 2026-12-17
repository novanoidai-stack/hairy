// La lista de pedido: lo que antes el dueño tenia que calcular a mano. Un pedido por proveedor, con
// la cantidad que sale del consumo medido y que se puede retocar; se copia, se descarga o se da por
// recibido, y eso ultimo es una entrada de stock de un gesto.
import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { contar, formatEUR } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { moverStock } from '@/lib/inventario/datos';
import {
  agruparPorProveedor, costePedido, csvPedido, DIAS_COBERTURA, textoPedido, type GrupoPedido, type LineaPedido,
} from '@/lib/inventario/stock';
import { Boton, Dialogo, Paso, Pliegue, Seccion, Vacio } from '@/components/numeros/kit.web';

function descargarTexto(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob(['﻿', contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

const totalTexto = (lineas: LineaPedido[]) => {
  const { cents, sinCoste } = costePedido(lineas);
  if (cents === 0) return null;
  return `${sinCoste ? 'más de ' : ''}${formatEUR(cents)} aprox.`;
};

export function HayQuePedir({ lineas, salon, verDinero, onRecibido, avisar }: {
  lineas: LineaPedido[];
  salon: string;
  verDinero: boolean;
  onRecibido: () => void;
  avisar: (texto: string, error?: boolean) => void;
}) {
  // Lo que el dueño retoca a mano se queda aunque la lista se recalcule por debajo.
  const [retocadas, setRetocadas] = useState<Record<string, number>>({});
  const [recibiendo, setRecibiendo] = useState<GrupoPedido | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const grupos = useMemo(
    () => agruparPorProveedor(lineas.map((l) => ({ ...l, envases: retocadas[l.productoId] ?? l.envases }))),
    [lineas, retocadas],
  );
  const pendientes = grupos.flatMap((g) => g.lineas).filter((l) => l.envases > 0);
  const hoy = format(new Date(), "d 'de' MMMM 'de' yyyy", { locale: es });

  const copiar = async (g: GrupoPedido) => {
    try {
      await navigator.clipboard.writeText(textoPedido(g, salon, hoy));
      avisar('Pedido copiado. Pégalo en un WhatsApp o un correo.');
    } catch {
      avisar('No se ha podido copiar. Prueba a descargarlo.', true);
    }
  };

  const descargar = (g: GrupoPedido) => {
    const nombre = (g.proveedor ?? 'sin-proveedor').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    descargarTexto(`pedido-${nombre}-${format(new Date(), 'yyyy-MM-dd')}.csv`, csvPedido(g), 'text/csv;charset=utf-8');
  };

  const recibir = async () => {
    if (!recibiendo) return;
    setOcupado(true);
    const lista = recibiendo.lineas.filter((l) => l.envases > 0);
    let hechas = 0;
    try {
      // Uno a uno y parando en el primer fallo, para poder decir exactamente que ha entrado.
      for (const l of lista) {
        await moverStock({
          productoId: l.productoId, tipo: 'entrada', unidades: l.envases * l.capacidad,
          motivo: 'Pedido a proveedor', notas: recibiendo.proveedor,
        });
        hechas += 1;
      }
      avisar(`Entrada apuntada: ${contar(hechas, 'producto')}.`);
    } catch (e) {
      avisar(`Han entrado ${hechas} de ${lista.length}. ${mensajeDeError(e)}`, true);
    }
    // Solo las de este proveedor: lo retocado en los otros pedidos sigue pendiente.
    setRetocadas((r) => Object.fromEntries(Object.entries(r).filter(([id]) => !lista.some((l) => l.productoId === id))));
    setRecibiendo(null);
    setOcupado(false);
    onRecibido();
  };

  const nota = pendientes.length ? [contar(pendientes.length, 'producto'), verDinero ? totalTexto(pendientes) : null].filter(Boolean).join(' · ') : undefined;

  return (
    <Seccion
      titulo="Hay que pedir" nota={nota}
      texto={pendientes.length ? `Lo que falta para cubrir ${DIAS_COBERTURA} días si conocemos el consumo y, si no, hasta el mínimo. Retoca lo que quieras.` : undefined}
    >
      {pendientes.length === 0 ? <Vacio>Nada que pedir ahora mismo.</Vacio> : grupos.map((g) => {
        const activas = g.lineas.filter((l) => l.envases > 0);
        const total = verDinero ? totalTexto(activas) : null;
        return (
          <Pliegue
            key={g.proveedor ?? '-'} abierto={g.lineas.length <= 8}
            titulo={g.proveedor ?? 'Sin proveedor'}
            nota={[contar(activas.length, 'producto'), total].filter(Boolean).join(' · ')}
          >
            <div className="s-acciones">
              <Boton compacto icono="copy-outline" onClick={() => copiar(g)}>Copiar</Boton>
              <Boton compacto icono="download-outline" onClick={() => descargar(g)}>Descargar</Boton>
              <Boton compacto tipo="tinta" disabled={activas.length === 0} onClick={() => setRecibiendo(g)}>Recibido</Boton>
            </div>
            {g.lineas.map((l) => (
              <div className="s-linea-pedido" key={l.productoId}>
                <span className="n-fila-principal">
                  <span className="n-fila-titulo">{l.nombre}</span>
                  <span className="n-fila-detalle">
                    {l.unidad === 'unidades' ? '' : `Envases de ${l.capacidad}. `}{l.porConsumo ? 'Según lo que gastas' : 'Hasta el mínimo'}
                  </span>
                </span>
                <Paso
                  etiqueta={l.nombre} valor={l.envases}
                  onCambio={(v) => setRetocadas((r) => ({ ...r, [l.productoId]: v }))}
                />
                {verDinero ? (
                  <span className="s-coste">{l.costeEnvaseCents != null ? formatEUR(l.costeEnvaseCents * l.envases) : <span className="n-suave n-t13">Sin coste</span>}</span>
                ) : null}
              </div>
            ))}
          </Pliegue>
        );
      })}

      {recibiendo ? (
        <Dialogo
          titulo={recibiendo.proveedor ? `Recibido de ${recibiendo.proveedor}` : 'Pedido recibido'}
          texto={`Se apunta la entrada de ${contar(recibiendo.lineas.filter((l) => l.envases > 0).length, 'producto')} con las cantidades de la lista.`}
          confirmar="Apuntar entrada" ocupado={ocupado} onConfirmar={recibir} onCancelar={() => setRecibiendo(null)}
        />
      ) : null}
    </Seccion>
  );
}

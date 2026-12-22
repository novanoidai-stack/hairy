// El mes en claro. Solo lo ve quien lleva el negocio: aqui hay facturacion.
import { parteEnPremios } from '@/lib/club/cuentas';
import type { MesClub } from '@/lib/club/tipos';
import { contar, formatEUR, formatNumero, formatPct } from '@/lib/dinero';
import { Cifra, Cifras, Seccion } from '@/components/numeros/kit.web';

export function Mes({ mes }: { mes: MesClub }) {
  // El servidor da lo cobrado a todo el mundo, este o no en el club, y asi se dice.
  const cobrado = mes.facturado_cents;
  const parte = parteEnPremios(mes.coste_cents, cobrado);
  return (
    <Seccion titulo="Este mes">
      <div className="cl-mes"><Cifras>
        <Cifra etiqueta="Personas en el club" valor={formatNumero(mes.personas)} nota={mes.dentro === 1 ? '1 ha abierto su enlace' : `${formatNumero(mes.dentro)} han abierto su enlace`} />
        <Cifra etiqueta="Fichas dadas" valor={formatNumero(mes.dadas)} nota={`Hay ${formatNumero(mes.en_la_calle)} sin gastar`} />
        <Cifra
          etiqueta="Coste de los premios" valor={formatEUR(mes.coste_cents, { decimales: 'auto' })}
          nota={parte === null || cobrado === null ? contar(mes.vales, 'vale entregado', 'vales entregados') : `${formatPct(parte, 1)} de todo lo cobrado, ${formatEUR(cobrado, { decimales: 'nunca' })}`}
        />
        <Cifra etiqueta="Amigos traídos" valor={formatNumero(mes.amigos)} nota="Con su primera visita pagada" />
      </Cifras></div>
    </Seccion>
  );
}

// La red vista por quien quiere el sello o ya lo tiene: que le piden, que le falta para salir en la
// pagina, cuanta gente le ha traido y como va su cuota. Siempre con lo que tiene que hacer arriba.
import { useState } from 'react';
import { formatEUR } from '@/lib/dinero';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { voz } from '@/lib/negocio/voz';
import {
  cuandoSePaga, cuotaParaBarbero, dia, enlaceDePago, precioCuota,
  type Condiciones, type PanelBarbero, type PanelFuera, type ReservaDeLaRed,
} from '@/lib/red/red';
import { Aviso, Boton, Cifra, Cifras, Dialogo, Fila, Interruptor, Lista, Marca, Pliegue, Seccion, Vacio } from '@/components/numeros/kit.web';
import { LoQueFalta, type Acciones } from './comun.web';

function LasCondiciones({ c }: { c: Condiciones }) {
  return (
    <>
      <Lista entera>
        <Fila titulo="Prueba" detalle="La haces y la pagas en la barbería." valor={c.prueba_cents > 0 ? formatEUR(c.prueba_cents, { decimales: 'auto' }) : 'Gratis'} />
        <Fila titulo="Cuota" detalle={cuandoSePaga(c)} valor={precioCuota(c.cuota_cents)} />
        <Fila titulo="Cada corte" detalle="Tú pones el precio y lo cobras tú." valor="Todo tuyo" />
        <Fila titulo="Este programa" detalle="Agenda, página de reservas, recordatorios y caja." valor="Incluido" />
      </Lista>
      {c.normas ? <Pliegue titulo="Normas de la red"><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{c.normas}</p></Pliegue> : null}
    </>
  );
}

export function CaraFuera({ panel, acciones }: { panel: PanelFuera; acciones: Acciones }) {
  if (panel.redes.length === 0) {
    return <Vacio titulo="Ahora mismo no hay ninguna red abierta">Cuando una barbería admita gente nueva, saldrá aquí.</Vacio>;
  }
  return (
    <>
      {panel.redes.map((r) => (
        <Seccion
          key={r.id} titulo={r.nombre ? `La red de ${r.nombre}` : 'Una red de barberos'}
          texto="Te hacen una prueba, te dan su sello y sales en la página cuando alguien busca en tu zona."
        >
          <LasCondiciones c={r} />
          <p className="n-seccion-texto" style={{ marginTop: 16 }}>
            Para trabajar en casas hace falta estar de alta como autónomo y tener seguro de responsabilidad civil. Al pedirlo, {r.nombre || 'la barbería'} verá tu nombre, tu teléfono y tu correo.
          </p>
          <Boton tipo="principal" disabled={acciones.ocupado} onClick={() => void acciones.hacer('red_barbero', { p_accion: 'pedir', p_red: r.id }, 'Pedido')}>Quiero entrar</Boton>
        </Seccion>
      ))}
    </>
  );
}

const ESTADO_CITA: Record<string, string> = {
  pendiente: 'Pendiente', confirmada: 'Confirmada', completada: 'Hecha', cancelada: 'Cancelada', no_presentada: 'No fue nadie',
};

function Reserva({ r }: { r: ReservaDeLaRed }) {
  const cuando = new Date(r.inicio).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <Fila
      titulo={r.cliente || voz('Sin clienta', 'Sin cliente')}
      detalle={[cuando, r.cp, r.de_la_red ? null : 'ya venía contigo'].filter(Boolean).join(' · ')}
      accion={<Marca tono={r.estado === 'cancelada' || r.estado === 'no_presentada' ? 'aviso' : undefined}>{ESTADO_CITA[r.estado] ?? r.estado}</Marca>}
    />
  );
}

export function CaraBarbero({ panel, negocioId, correo, acciones }: {
  panel: PanelBarbero; negocioId: string; correo: string | null; acciones: Acciones;
}) {
  const [saliendo, setSaliendo] = useState(false);
  const { red, cuota, falta } = panel;
  const nombre = red.nombre || 'la barbería';
  const hacer = (accion: string, hecho?: string) => acciones.hacer('red_barbero', { p_accion: accion }, hecho);
  const escribir = red.telefono
    ? <Boton compacto icono="logo-whatsapp" onClick={() => acciones.abrir(enlaceWhatsapp(red.telefono, 'Hola, soy de la red a domicilio.'))}>Escribir</Boton>
    : null;
  const pago = enlaceDePago(red.enlace_pago, correo);
  const tocaPagar = cuota.estado === 'toca' || cuota.estado === 'sin_pagar';

  const faltas = falta.length > 0 ? (
    <Seccion titulo={panel.estado === 'con_sello' ? 'Te falta para salir' : 'Prepara tu página'} texto={panel.estado === 'con_sello' ? undefined : 'Así, el día que tengas el sello, sales sin esperar.'}>
      <LoQueFalta falta={falta} negocioId={negocioId} acciones={acciones} />
    </Seccion>
  ) : null;

  return (
    <>
      {panel.estado === 'pedido' ? (
        <Aviso titulo={`Has pedido entrar en la red de ${nombre}`} texto="Te contestan ellos. Lo verás aquí." acciones={escribir} />
      ) : null}

      {panel.estado === 'formacion' ? (
        panel.prueba_pedida_en
          ? <Aviso titulo={`Pediste la prueba el ${dia(panel.prueba_pedida_en)}`} texto={`${nombre} te dirá el día. Lleva tu DNI, tu alta de autónomo y tu seguro.`} acciones={escribir} />
          : (
            <Aviso
              titulo={`Ya estás en la red de ${nombre}`} texto="Cuando te veas con mano, pide la prueba. Si la pasas, te dan el sello."
              acciones={<Boton compacto tipo="principal" disabled={acciones.ocupado} onClick={() => void hacer('prueba', 'Prueba pedida')}>Pedir la prueba</Boton>}
            />
          )
      ) : null}

      {panel.estado === 'retirado' ? (
        <Aviso
          tono="error" titulo={`${nombre} te ha quitado el sello`} texto={panel.motivo ? `Motivo: ${panel.motivo}` : undefined}
          acciones={escribir}
        >
          <small>{voz('Tu agenda, tus citas y tus clientas siguen aquí.', 'Tu agenda, tus citas y tus clientes siguen aquí.')} Si Mecha te venía con la red, desde ese día tienes 30 días para decidir si sigues.</small>
        </Aviso>
      ) : null}

      {panel.estado === 'con_sello' ? (
        <>
          {tocaPagar ? (
            <Aviso
              tono="aviso" titulo="Toca pagar la cuota" texto={cuotaParaBarbero(cuota, cuota.clientes, red)}
              acciones={pago ? <Boton compacto tipo="principal" onClick={() => acciones.abrir(pago)}>Pagar</Boton> : escribir}
            />
          ) : null}
          <div style={{ marginTop: tocaPagar ? 28 : 0 }}>
            <Cifras>
              <Cifra grande etiqueta={voz('Clientas que te ha traído', 'Clientes que te ha traído')} valor={cuota.clientes} />
              <Cifra grande etiqueta="Cuota" valor={cuota.estado === 'gratis' ? 'Gratis' : cuota.estado === 'paga' ? 'Al día' : cuota.estado === 'sin_cuota' ? 'Sin cuota' : 'Por pagar'} nota={tocaPagar ? undefined : cuotaParaBarbero(cuota, cuota.clientes, red)} />
            </Cifras>
          </div>
          {faltas}
          <Seccion>
            <Lista entera>
              <Fila
                titulo="Salir en la página" detalle={panel.sale ? 'Te ven en los códigos postales a los que vas.' : panel.visible ? 'Aún no sales: mira qué falta.' : 'No sales. Úsalo en vacaciones o si vas a tope.'}
                accion={<Interruptor etiqueta="Salir en la página" activo={panel.visible} disabled={acciones.ocupado} onCambio={(v) => void hacer(v ? 'mostrar' : 'ocultar')} />}
              />
            </Lista>
          </Seccion>
          <Seccion titulo="Lo que ha llegado de la red">
            {panel.reservas.length > 0
              ? <Lista entera>{panel.reservas.map((r) => <Reserva key={r.cita} r={r} />)}</Lista>
              : <Vacio titulo="Aún no ha llegado nada">Cada cita que pidan desde la página saldrá aquí y en tu agenda.</Vacio>}
          </Seccion>
        </>
      ) : faltas}

      <Seccion titulo="Condiciones"><LasCondiciones c={red} /></Seccion>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 20 }}>
        {panel.estado === 'con_sello' || panel.estado === 'formacion' ? escribir : null}
        <Boton tipo="peligro" compacto onClick={() => setSaliendo(true)}>{panel.estado === 'pedido' ? 'Retirar la petición' : panel.estado === 'retirado' ? 'Quitar esto de mi programa' : 'Dejar la red'}</Boton>
      </div>

      {saliendo ? (
        <Dialogo
          titulo={panel.estado === 'pedido' ? '¿Retirar la petición?' : panel.estado === 'retirado' ? '¿Quitarlo?' : `¿Dejar la red de ${nombre}?`}
          texto={panel.estado === 'pedido' || panel.estado === 'retirado' ? 'Podrás volver a pedir entrar cuando quieras.'
            : voz('Pierdes el sello y dejas de salir en la página. Tu agenda y tus clientas se quedan contigo. Si Mecha te venía con la red, pasa a 30 días de prueba.', 'Pierdes el sello y dejas de salir en la página. Tu agenda y tus clientes se quedan contigo. Si Mecha te venía con la red, pasa a 30 días de prueba.')}
          confirmar={panel.estado === 'pedido' ? 'Retirarla' : panel.estado === 'retirado' ? 'Quitarlo' : 'Dejar la red'} peligro ocupado={acciones.ocupado}
          onCancelar={() => setSaliendo(false)}
          onConfirmar={() => { void hacer('salir', 'Hecho').then((ok) => { if (ok) setSaliendo(false); }); }}
        />
      ) : null}
    </>
  );
}

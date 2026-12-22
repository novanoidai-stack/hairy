// Las decisiones de la agenda: lo unico que merece interrumpir.
import { useState } from 'react';
import { Dialogo } from '../ui/Dialogo.web';
import { calcularEstrategiasRetraso, type EstrategiaRetraso } from '@/lib/retrasos';
import { sigueViva } from '@/lib/constants';
import { horaDe } from '@/lib/agenda/tiempo';
import type { DialogoMover } from '../hooks/useMoverCita';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

const primerNombre = (n?: string | null) => (n || '').split(' ')[0] || voz('la clienta', 'el cliente');

export function DialogoMoverCita({
  dialogo,
  aplicando,
  onAceptar,
  onCerrar,
}: {
  dialogo: DialogoMover;
  aplicando: boolean;
  onAceptar: (opcion?: 'principal' | 'alternativa' | 'solo_esta') => void;
  onCerrar: () => void;
}) {
  const cerrar = aplicando ? undefined : onCerrar;
  const Cancelar = (
    <button type="button" className="ag-accion" onClick={onCerrar} disabled={aplicando}>Cancelar</button>
  );
  switch (dialogo.tipo) {
    case 'alternativa':
      return (
        <Dialogo titulo="Ahí no cabe" onCerrar={cerrar}>
          <p>
            {dialogo.overflowMin ? `Se pasa ${dialogo.overflowMin} min del reposo. ` : 'Esa hora choca con otra cita. '}
            El hueco más cercano es a las <strong>{dialogo.horaTxt}</strong>.
          </p>
          <div className="ag-dialogo-acciones">
            {Cancelar}
            <button type="button" className="ag-accion" data-principal="si" disabled={aplicando} onClick={() => onAceptar()}>
              Mover a las {dialogo.horaTxt}
            </button>
          </div>
        </Dialogo>
      );
    case 'aviso_franja':
      return (
        <Dialogo titulo="¿La pones ahí?" onCerrar={cerrar}>
          <p>A las <strong>{dialogo.horaTxt}</strong>: {dialogo.motivo}.</p>
          <div className="ag-dialogo-acciones">
            {Cancelar}
            <button type="button" className="ag-accion" data-principal="si" disabled={aplicando} onClick={() => onAceptar()}>Mover igualmente</button>
          </div>
        </Dialogo>
      );
    case 'aviso_reposo':
      return (
        <Dialogo titulo="No cabe del todo" onCerrar={cerrar}>
          <p>
            A las <strong>{dialogo.horaTxt}</strong> aprovecha el reposo de {primerNombre(dialogo.hostNombre)}, pero se pasa{' '}
            <strong>{dialogo.overflowMin} min</strong>{voz('. Si la pones, irás justa con ella.', '. Si la pones, irás justo con él.')}
          </p>
          <div className="ag-dialogo-acciones">
            {Cancelar}
            <button type="button" className="ag-accion" data-principal="si" disabled={aplicando} onClick={() => onAceptar()}>Ponerla igualmente</button>
          </div>
        </Dialogo>
      );
    case 'aviso_solape':
      return (
        <Dialogo titulo="Ahí ya hay otra cita" onCerrar={cerrar}>
          <p>
            A las <strong>{dialogo.horaTxt}</strong> está {primerNombre(dialogo.conNombre)}. Puedes ponerla encima: quedará marcada como solape a propósito.
          </p>
          <div className="ag-dialogo-acciones">
            {Cancelar}
            {dialogo.alternativa ? (
              <button type="button" className="ag-accion" disabled={aplicando} onClick={() => onAceptar('alternativa')}>Mover a las {dialogo.alternativa.horaTxt}</button>
            ) : null}
            <button type="button" className="ag-accion" data-principal="si" disabled={aplicando} onClick={() => onAceptar()}>Ponerla encima</button>
          </div>
        </Dialogo>
      );
    case 'cadena':
      return (
        <Dialogo titulo="Esta cita va encadenada" onCerrar={cerrar}>
          <p>
            {voz('Movida sola, la clienta estaría en dos sillas a la vez.', 'Movida sola, el cliente estaría en dos sillas a la vez.')}
            {dialogo.choca ? ' Toda la cadena tampoco cabe a esa hora.' : ' Puedes mover toda la cadena el mismo tiempo.'}
          </p>
          <div className="ag-dialogo-acciones">
            {Cancelar}
            <button type="button" className="ag-accion" disabled={aplicando} onClick={() => onAceptar('solo_esta')}>Solo esta</button>
            {!dialogo.choca ? (
              <button type="button" className="ag-accion" data-principal="si" disabled={aplicando} onClick={() => onAceptar()}>Mover la cadena</button>
            ) : null}
          </div>
        </Dialogo>
      );
    case 'estirar':
      return (
        <Dialogo titulo="¿La alargas igualmente?" onCerrar={cerrar}>
          <p>{dialogo.motivo}</p>
          <div className="ag-dialogo-acciones">
            {Cancelar}
            <button type="button" className="ag-accion" data-principal="si" disabled={aplicando} onClick={() => onAceptar()}>Alargarla</button>
          </div>
        </Dialogo>
      );
  }
}

export function DialogoCierreSalon({ dia, citas, clienteMap, servicioMap, cargando, onCancelar, onConfirmar }: any) {
  const n = citas.length;
  const fecha = dia.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Dialogo titulo={local('Cerrar el salón hoy')} onCerrar={cargando ? undefined : onCancelar}>
      <p>
        {n > 0
          ? <>Se cancelarán <strong>{n} {n === 1 ? 'cita confirmada' : 'citas confirmadas'}</strong> del {fecha}. No se puede deshacer.</>
          : <>El {fecha} no hay citas confirmadas que cancelar.</>}
      </p>
      {n > 0 ? (
        <div className="ag-lista-dialogo">
          {citas.map((c: any) => (
            <div key={c.id} className="ag-fila">
              <b>{clienteMap.get(c.cliente_id)?.nombre ?? voz('Clienta', 'Cliente')}</b>
              <span>{horaDe(c.inicio)} · {servicioMap.get(c.servicio_id)?.nombre ?? ''}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div className="ag-dialogo-acciones">
        <button type="button" className="ag-accion" disabled={cargando} onClick={onCancelar}>Volver</button>
        {n > 0 ? (
          <button type="button" className="ag-accion" data-peligro="si" disabled={cargando} onClick={onConfirmar}>
            {cargando ? 'Cancelando…' : `Cancelar ${n} ${n === 1 ? 'cita' : 'citas'}`}
          </button>
        ) : null}
      </div>
    </Dialogo>
  );
}

// Lo que se decide con una cita que no llega. Nada de esto se hace solo.
export function DialogoLlegada({ cita, nombre, servicio, minutos, onHaLlegado, onEsperar, onNoVino, onCerrar }: any) {
  const [ocupado, setOcupado] = useState(false);
  // Los errores los cuenta quien hace la accion: aqui solo se bloquean los botones.
  const hacer = (fn: () => Promise<unknown> | void) => {
    setOcupado(true);
    Promise.resolve()
      .then(fn)
      .catch(() => {})
      .finally(() => setOcupado(false));
  };
  return (
    <Dialogo titulo={`¿Ha llegado ${primerNombre(nombre)}?`} onCerrar={ocupado ? undefined : onCerrar}>
      <p>
        {servicio ? `${servicio}, ` : ''}a las {horaDe(cita.inicio)}.
        {minutos > 0 ? ` Hace ${minutos} min de su hora.` : ''}
      </p>
      <span className="ag-etiqueta-campo">Si va tarde, muévela</span>
      <div className="ag-minutos">
        {[5, 10, 15, 30].map((m) => (
          <button key={m} type="button" disabled={ocupado} onClick={() => hacer(() => onEsperar(m))}>+{m} min</button>
        ))}
      </div>
      <div className="ag-dialogo-acciones">
        <button type="button" className="ag-accion" data-peligro="si" disabled={ocupado} onClick={() => hacer(onNoVino)}>No vino</button>
        <button type="button" className="ag-accion" data-principal="si" disabled={ocupado} onClick={() => hacer(onHaLlegado)}>Ha llegado</button>
      </div>
    </Dialogo>
  );
}

export function DialogoRetrasoProfesional({ prof, citas, clienteMap, onCerrar, onEstrategias }: any) {
  const pendientes = citas.filter((c: any) => c.profesional_id === prof.id && sigueViva(c.estado));
  const retrasar = (minutos: number) => {
    const mapeadas = pendientes.map((c: any) => ({
      id: c.id,
      inicio: c.inicio,
      fin: c.fin,
      fin_activa: c.fin_activa,
      fin_espera: c.fin_espera,
      cliente: clienteMap.get(c.cliente_id)?.nombre ?? null,
      servicio: null,
    }));
    const ahora = Date.now();
    const primera = mapeadas
      .filter((c: any) => +new Date(c.fin) > ahora)
      .sort((a: any, b: any) => +new Date(a.inicio) - +new Date(b.inicio))[0];
    if (!primera) {
      onCerrar();
      return;
    }
    const estrategias: EstrategiaRetraso[] = calcularEstrategiasRetraso(mapeadas as any, primera.id, minutos);
    onEstrategias(minutos, estrategias);
  };
  return (
    <Dialogo titulo={`${primerNombre(prof.nombre)} va con retraso`} onCerrar={onCerrar}>
      <p>
        {pendientes.length === 0
          ? 'No le quedan citas por atender hoy.'
          : `Le ${pendientes.length === 1 ? 'queda 1 cita' : `quedan ${pendientes.length} citas`}. Recolocamos su día aprovechando los huecos.`}
      </p>
      {pendientes.length > 0 ? (
        <div className="ag-minutos">
          {[10, 15, 20, 30].map((m) => (
            <button key={m} type="button" onClick={() => retrasar(m)}>+{m} min</button>
          ))}
        </div>
      ) : null}
      <div className="ag-dialogo-acciones">
        <button type="button" className="ag-accion" onClick={onCerrar}>Cerrar</button>
      </div>
    </Dialogo>
  );
}

export function DialogoListaCitas({ titulo, citas, clienteMap, servicioMap, onAbrir, onCerrar }: any) {
  return (
    <Dialogo titulo={titulo} onCerrar={onCerrar} ancho={440}>
      {citas.length === 0 ? (
        <p>No hay citas aquí.</p>
      ) : (
        <div className="ag-lista-dialogo" style={{ maxHeight: 420 }}>
          {citas.map((c: any) => {
            const ini = new Date(c.inicio);
            return (
              <div key={c.id} className="ag-fila" style={{ cursor: 'pointer' }} onClick={() => onAbrir(c)}>
                <b>{clienteMap.get(c.cliente_id)?.nombre || voz('Clienta', 'Cliente')}</b>
                <span>
                  {ini.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · {horaDe(ini)} · {servicioMap.get(c.servicio_id)?.nombre || ''}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <div className="ag-dialogo-acciones">
        <button type="button" className="ag-accion" onClick={onCerrar}>Cerrar</button>
      </div>
    </Dialogo>
  );
}

// Para hoy: a quien escribir. Quien le toca, quien se esta yendo, quien vino una vez y quien cumple.
// Cada fila trae su hueco si lo hay, para ofrecerlo de un toque.
import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mensajeDeError } from '@/lib/errores';
import { huecoTexto, type TipoMensaje } from '@/lib/clientes/mensajes';
import { MOTIVOS, paraHoy, POR_MOTIVO, resultadoContactos, type MotivoRecordatorio, type Recordatorio } from '@/lib/clientes/recordatorios';
import type { FiltroId } from '@/lib/clientes/cartera';
import { borrarContacto, registrarContacto, type Contacto } from '@/lib/datos/contactos';
import { useHueco } from '@/lib/datos/huecos';
import type { PropuestaEscribir } from './hojas/EscribirHoja.web';
import { Boton, Icono, Seccion, useTostada } from './kit.web';
import { voz } from '@/lib/negocio/voz';

const FILTRO: Partial<Record<MotivoRecordatorio, FiltroId>> = { le_toca: 'les_toca', se_va: 'se_van', cumple: 'cumple' };
const TIPO: Record<MotivoRecordatorio, TipoMensaje> = { le_toca: 'le_toca', se_va: 'se_va', nueva: 'nueva', cumple: 'cumple' };

function Fila({ r, negocioId, slug, servicio, profesional, onAbrir, onEscribir }: {
  r: Recordatorio; negocioId: string; slug: string | null | undefined;
  servicio: (id: string | null) => string | null; profesional: (id: string | null) => string | null;
  onAbrir: (id: string) => void; onEscribir: (p: PropuestaEscribir) => void;
}) {
  const c = r.cliente;
  const servicioId = c.servicio_habitual_id ?? c.ultimo_servicio_id;
  const profId = c.profesional_habitual_id ?? c.ultimo_profesional_id;
  const conHueco = r.motivo === 'le_toca' || r.motivo === 'se_va' || r.motivo === 'nueva';
  const hueco = useHueco(conHueco ? slug : null, negocioId, servicioId, profId);
  const qc = useQueryClient();
  const avisar = useTostada();

  const base = { clienteId: c.id, nombre: c.nombre, telefono: c.telefono, email: c.email, servicio: servicio(servicioId), profesional: profesional(profId), servicioId, profesionalId: profId };

  async function posponer() {
    const hasta = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    try {
      const contacto = await registrarContacto(negocioId, { clienteId: c.id, motivo: r.motivo, canal: 'ninguno', posponerHasta: hasta });
      await qc.invalidateQueries({ queryKey: ['cliente_contactos', negocioId] });
      avisar({
        texto: `${c.nombre.split(' ')[0]} vuelve dentro de un mes`,
        deshacer: () => { void borrarContacto(negocioId, contacto.id).then(() => qc.invalidateQueries({ queryKey: ['cliente_contactos', negocioId] })); },
      });
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido posponer.') });
    }
  }

  return (
    <div className="mc-recordar">
      <button type="button" className="mc-recordar-texto" onClick={() => onAbrir(c.id)}>
        <strong>{c.nombre}</strong>
        <span>{[r.detalle, base.servicio].filter(Boolean).join(' · ')}</span>
      </button>
      <div className="mc-recordar-acciones">
        <Boton tipo="texto" pequeno onClick={() => void posponer()}>Ahora no</Boton>
        {hueco.data ? (
          <Boton pequeno onClick={() => onEscribir({ ...base, tipo: 'hueco', hueco: { inicio: hueco.data!.slot, profesional: hueco.data!.profesional_nombre } })}>
            Ofrecer {huecoTexto(hueco.data.slot, new Date()).replace(' a las ', ', ')}
          </Boton>
        ) : (
          <Boton pequeno onClick={() => onEscribir({ ...base, tipo: TIPO[r.motivo] })}>Escribir</Boton>
        )}
      </div>
    </div>
  );
}

export function PanelHoy({ cola, contactos, cartera, negocioId, slug, servicio, profesional, onAbrir, onEscribir, onFiltro, onVolver }: {
  cola: Record<MotivoRecordatorio, Recordatorio[]>;
  contactos: Contacto[];
  cartera: Parameters<typeof resultadoContactos>[1];
  negocioId: string;
  slug: string | null | undefined;
  servicio: (id: string | null) => string | null;
  profesional: (id: string | null) => string | null;
  onAbrir: (id: string) => void;
  onEscribir: (p: PropuestaEscribir) => void;
  onFiltro: (f: FiltroId) => void;
  onVolver?: () => void;
}) {
  const total = paraHoy(cola);
  const hoy = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const resultado = useMemo(() => resultadoContactos(contactos.filter((c) => c.canal !== 'ninguno'), cartera), [contactos, cartera]);
  return (
    <div className="mc-contenido" style={{ maxWidth: 760 }}>
      {onVolver ? <button type="button" className="mc-volver" onClick={onVolver}><Icono nombre="atras" /> {voz('Clientas', 'Clientes')}</button> : null}
      <h1 className="mc-hoy-titulo">Para hoy</h1>
      <p className="mc-hoy-sub">{total > 0 ? `${total} ${total === 1 ? voz('clienta a la que escribir', 'cliente al que escribir') : voz('clientas a las que escribir', 'clientes a los que escribir')} · ${hoy}` : `Nadie pendiente · ${hoy}`}</p>
      {resultado.escritas > 0 ? <p className="mc-segundo" style={{ marginTop: 6, fontSize: 13 }}>Has escrito a {resultado.escritas} y han vuelto {resultado.volvieron}.</p> : null}

      {MOTIVOS.map((m) => {
        const lista = cola[m.id];
        if (lista.length === 0) return null;
        const filtro = FILTRO[m.id];
        return (
          <Seccion
            key={m.id}
            titulo={m.titulo}
            nota={lista.length}
            acciones={filtro && lista.length > POR_MOTIVO ? <button type="button" className="mc-enlace" onClick={() => onFiltro(filtro)}>{voz('Ver todas', 'Ver todos')}</button> : null}
          >
            {lista.slice(0, POR_MOTIVO).map((r) => (
              <Fila key={r.cliente.id} r={r} negocioId={negocioId} slug={slug} servicio={servicio} profesional={profesional} onAbrir={onAbrir} onEscribir={onEscribir} />
            ))}
          </Seccion>
        );
      })}
    </div>
  );
}

// Los vales que alguien lleva en el movil y aun no ha usado. Lo que se busca es el codigo que ensena.
//
// Uno de servicio o de dinero se gasta al cobrar (sale solo en el ticket de esa persona); una bebida se
// entrega desde aqui. Un vale entregado no tiene vuelta atras: por eso se pregunta.
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { nombreDePila } from '@/lib/clientes/mensajes';
import { cuando, fichas } from '@/lib/club/textos';
import type { ValePorDar } from '@/lib/club/tipos';
import { cambiar, claveClub, pedir } from '@/lib/club/useClub';
import { limpiarCodigo, porQueNoSeDa } from '@/lib/club/vales';
import { normalizar } from '@/lib/buscador/texto';
import { contar, formatEUR, formatNumero } from '@/lib/dinero';
import { voz } from '@/lib/negocio/voz';
import { Boton, Buscador, Dialogo, Fila, Hoja, Lista, Seccion } from '@/components/numeros/kit.web';
import type { Acciones } from './comun.web';

const A_LA_VISTA = 5;

/** Se gasta en el ticket, no en la mano. */
const seCobra = (v: ValePorDar) => v.tipo === 'servicio' || v.tipo === 'descuento';
const deQuien = (v: ValePorDar) => v.cliente ?? 'Sin nombre';

export function Vales({ negocioId, gestiona, acciones }: { negocioId: string; gestiona: boolean; acciones: Acciones }) {
  const [busca, setBusca] = useState('');
  const [todos, setTodos] = useState(false);
  const [visto, setVisto] = useState<ValePorDar | null>(null);
  const [dar, setDar] = useState<ValePorDar | null>(null);

  const lista = useQuery({
    queryKey: claveClub(negocioId, 'vales'), queryFn: () => pedir<ValePorDar[]>('club_vales_por_dar'),
    enabled: !!negocioId, refetchOnWindowFocus: 'always',
  });
  // Quien acaba de cambiar sus fichas ensena un codigo que esta lista aun no tiene: se pregunta por el.
  const codigo = limpiarCodigo(busca);
  const suelto = useQuery({
    queryKey: claveClub(negocioId, 'vales', codigo), queryFn: () => pedir<ValePorDar[]>('club_vales_por_dar', { p_codigo: codigo }),
    enabled: !!negocioId && codigo.length === 4,
  });

  const vales = lista.data ?? [];
  const texto = normalizar(busca);
  const casan = texto ? vales.filter((v) => v.codigo === codigo || normalizar(`${v.cliente ?? ''} ${v.nombre}`).includes(texto)) : vales;
  const vistos = suelto.data?.length ? suelto.data : casan;
  const cortados = todos || texto ? vistos : vistos.slice(0, A_LA_VISTA);

  const entregar = (v: ValePorDar) => {
    void acciones.hacer(() => cambiar('club_dar_vale', { p_vale_id: v.id, p_cobro_id: null }, porQueNoSeDa), seCobra(v) ? 'Vale usado' : 'Entregado')
      .then((bien) => { setDar(null); if (bien) { setVisto(null); setBusca(''); } });
  };

  return (
    <Seccion titulo={vales.length > 0 ? contar(vales.length, 'vale por entregar', 'vales por entregar') : 'Vales por entregar'}>
      {lista.isError ? (
        <Fila titulo="No se han podido cargar" detalle="Revisa tu internet." accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} />
      ) : (
        <>
          <div style={{ marginBottom: 12 }}>
            <Buscador valor={busca} onCambio={setBusca} placeholder="Código, persona o premio" etiqueta="Buscar un vale" />
          </div>
          {cortados.length > 0 ? (
            <Lista entera>
              {cortados.map((v) => (
                <Fila
                  key={v.id} data-vale={v.codigo} titulo={v.nombre} onPress={() => setVisto(v)}
                  inicio={<span className="cl-codigo">{v.codigo}</span>}
                  detalle={`${deQuien(v)}. ${seCobra(v) ? 'Se usa al cobrar' : 'Caduca'} ${seCobra(v) ? `y caduca ${cuando(v.caduca)}` : cuando(v.caduca)}.`}
                  flecha={seCobra(v)}
                  accion={seCobra(v) ? undefined : (
                    <Boton aria-label={`Entregar ${v.nombre} a ${deQuien(v)}`} onClick={(e) => { e.stopPropagation(); setDar(v); }}>Entregar</Boton>
                  )}
                />
              ))}
            </Lista>
          ) : (
            <p className="n-suave" role="status" style={{ margin: '4px 2px' }}>
              {lista.isPending || (texto && suelto.isLoading) ? 'Buscando…'
                : texto ? 'No hay ningún vale así por usar. Puede estar ya usado o caducado.'
                  : 'Ahora mismo no hay ninguno.'}
            </p>
          )}
          {!texto && vistos.length > A_LA_VISTA ? (
            <Boton tipo="quieto" onClick={() => setTodos((t) => !t)}>{todos ? 'Ver menos' : `Ver los ${formatNumero(vistos.length)}`}</Boton>
          ) : null}
        </>
      )}

      {visto ? (
        <DetalleVale
          vale={visto} gestiona={gestiona} acciones={acciones} onDar={() => setDar(visto)} preguntando={dar !== null}
          onCerrar={() => { if (dar) setDar(null); else setVisto(null); }}
        />
      ) : null}
      {dar ? (
        <Dialogo
          titulo={seCobra(dar) ? `¿Das por usado «${dar.nombre}»?` : `¿Entregas «${dar.nombre}»?`}
          texto={`${deQuien(dar)}, vale ${dar.codigo}. ${seCobra(dar) ? 'Hazlo solo si ya se lo has hecho sin cobrarlo aquí. ' : ''}Queda usado y no se puede deshacer.`}
          confirmar={seCobra(dar) ? 'Dar por usado' : 'Entregar'} ocupado={acciones.ocupado}
          onConfirmar={() => entregar(dar)} onCancelar={() => setDar(null)}
        />
      ) : null}
    </Seccion>
  );
}

function comoSeUsa(v: ValePorDar): string {
  if (v.tipo === 'descuento') return `Quita ${formatEUR(v.valor_cents, { decimales: 'auto' })} al cobrar. Al elegir a esta persona, sale en su ticket: tócalo y se descuenta.`;
  if (v.tipo === 'servicio') return 'Se usa al cobrar ese servicio. Al elegir a esta persona, sale en su ticket: tócalo y se descuenta.';
  if (v.tipo === 'producto') return 'Dáselo y márcalo como entregado. Se quita uno de tu stock.';
  return 'Dáselo y márcalo como entregado.';
}

function DetalleVale({ vale: v, gestiona, acciones, onDar, preguntando, onCerrar }: {
  vale: ValePorDar; gestiona: boolean; acciones: Acciones; onDar: () => void; preguntando: boolean; onCerrar: () => void;
}) {
  const router = useRouter();
  const [anular, setAnular] = useState(false);

  const anularlo = () => {
    void acciones.hacer(() => cambiar('club_anular_vale', { p_vale_id: v.id }, porQueNoSeDa), 'Vale anulado')
      .then((bien) => { setAnular(false); if (bien) onCerrar(); });
  };

  return (
    <>
      <Hoja
        titulo={v.nombre} detalle={`Vale de ${deQuien(v)}`} onCerrar={() => { if (anular && !preguntando) setAnular(false); else onCerrar(); }}
        pie={<Boton tipo={seCobra(v) ? 'secundario' : 'principal'} ancho disabled={acciones.ocupado} onClick={onDar}>{seCobra(v) ? 'Dar por usado sin cobrar' : 'Entregar'}</Boton>}
      >
        <p className="n-parrafo" style={{ marginBottom: 14 }}>{comoSeUsa(v)}</p>
        <Lista entera>
          <Fila titulo="Código" valor={v.codigo} />
          <Fila titulo="Caduca" valor={cuando(v.caduca)} />
          <Fila titulo="Le costó" valor={v.fichas > 0 ? fichas(v.fichas) : 'Nada: le tocó'} />
          {v.cliente_id ? <Fila titulo={`Ver la ficha de ${nombreDePila(v.cliente)}`} flecha onPress={() => router.push(`/(tabs)/clientes?clienteId=${v.cliente_id}` as never)} /> : null}
        </Lista>
        {gestiona ? <div style={{ marginTop: 8 }}><Boton tipo="peligro" onClick={() => setAnular(true)}>Anular el vale</Boton></div> : null}
      </Hoja>
      {anular ? (
        <Dialogo
          titulo="¿Anulas este vale?" confirmar="Anular" cancelar="Dejarlo" peligro ocupado={acciones.ocupado}
          texto={v.fichas > 0 ? `Deja de valer y ${nombreDePila(v.cliente) || voz('la clienta', 'el cliente')} recupera sus ${fichas(v.fichas)}.` : 'Deja de valer. No le costó fichas, así que no se le devuelve nada.'}
          onConfirmar={anularlo} onCancelar={() => setAnular(false)}
        />
      ) : null}
    </>
  );
}

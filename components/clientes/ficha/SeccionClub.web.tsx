// El club, en la ficha: cuantas fichas tiene, que vales lleva y su enlace.
//
// Solo sale si el negocio tiene club. Quien atiende ensena el enlace, entrega vales y confirma la edad; dar
// fichas a mano, marcar «de la casa» y bloquear es de quien lleva el negocio, y el servidor lo exige igual.
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Qr } from '@/components/club/Qr.web';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { contarSobres, cuando, fichas, fraseDeError, mensajeDelEnlace, textoMovimiento } from '@/lib/club/textos';
import type { SocioClub, ValeClub } from '@/lib/club/tipos';
import { cambiar, consultaSocio, FalloClub, olvidarClub, useClub } from '@/lib/club/useClub';
import { porQueNoSeDa } from '@/lib/club/vales';
import { nuevaClave } from '@/lib/clave';
import { formatNumero } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { urlNegocio } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';
import { voz } from '@/lib/negocio/voz';
import { Banda, Boton, Campo, Fila, Hoja, Interruptor, Opciones, Seccion, useTostada } from '../kit.web';

const fraseSocio = (codigo: string) => fraseDeError('socio', codigo);
const seCobra = (v: ValeClub) => v.tipo === 'servicio' || v.tipo === 'descuento';
const dia = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

/** Una fila sin columna de etiqueta: esta columna mide 300 px y, con un boton al lado, el texto no cabia. */
function Renglon({ titulo, detalle, accion }: { titulo: ReactNode; detalle?: ReactNode; accion?: ReactNode }) {
  return (
    <div className="mc-fila">
      <span className="mc-fila-valor" style={{ alignSelf: 'center' }}>{titulo}{detalle ? <small>{detalle}</small> : null}</span>
      {accion ? <span className="mc-fila-accion">{accion}</span> : null}
    </div>
  );
}

export function SeccionClub({ negocioId, cliente, gestiona }: {
  negocioId: string; cliente: { id: string; nombre: string; telefono: string | null }; gestiona: boolean;
}) {
  const qc = useQueryClient();
  const avisar = useTostada();
  const club = useClub();
  const { data: socio, isError, refetch } = useQuery({ ...consultaSocio(negocioId, cliente.id), enabled: !!club && !!negocioId });
  const dir = useDireccion(club ? negocioId : null, socio?.slug);
  const [hoja, setHoja] = useState<null | 'enlace' | 'fichas' | ValeClub>(null);
  const [ocupado, setOcupado] = useState(false);
  const enMarcha = useRef(false);
  const aMano = useRef({ que: '', clave: '' });

  if (!club || socio === null) return null;
  if (isError && !socio) {
    return (
      <Seccion id="ficha-club" titulo="Club">
        <Renglon titulo="No se han podido cargar sus fichas" accion={<Boton onClick={() => void refetch()}>Reintentar</Boton>} />
      </Seccion>
    );
  }
  if (!socio) return null;

  // Dos toques seguidos son uno: aqui se dan fichas y se gastan vales.
  const hacer = async (que: () => Promise<unknown>, hecho: string, siSeCorta?: string): Promise<boolean> => {
    if (enMarcha.current) return false;
    enMarcha.current = true;
    setOcupado(true);
    try {
      await que();
      avisar({ texto: hecho });
      return true;
    } catch (e) {
      avisar({ texto: !(e instanceof FalloClub) ? mensajeDeError(e, 'No se ha podido guardar.') : (e.sinRespuesta && siSeCorta) || e.message });
      return false;
    } finally {
      enMarcha.current = false;
      setOcupado(false);
      void olvidarClub(qc);
    }
  };
  const poner = (cambios: Record<string, unknown>, hecho: string, siSeCorta?: string) =>
    hacer(() => cambiar<SocioClub>('club_cambiar_socio', { p_cliente_id: cliente.id, p_cambios: cambios }, fraseSocio), hecho, siSeCorta);
  // Lo mismo otra vez va con la misma clave: si se cortó y sí habían llegado, no se dan dos veces.
  const darFichas = async (n: number, nota: string) => {
    const que = `${n} ${nota}`;
    if (aMano.current.que !== que) aMano.current = { que, clave: nuevaClave() };
    const hecho = n > 0 ? `${fichas(n)} dadas` : `${fichas(-n)} quitadas`;
    if (await poner({ fichas: n, nota, clave: aMano.current.clave }, hecho, 'No ha llegado respuesta. Dale otra vez: no se cuentan dos veces.')) {
      aMano.current = { que: '', clave: '' };
      setHoja(null);
    }
  };
  const entregar = async (v: ValeClub) => {
    if (await hacer(() => cambiar('club_dar_vale', { p_vale_id: v.id, p_cobro_id: null }, porQueNoSeDa), 'Entregado')) setHoja(null);
  };

  const enlace = dir && socio.slug ? urlNegocio(dir, 'club', `#${socio.llave}`) : null;
  const conMesa = club.ajustes.juegos.length > 0 || socio.de_la_casa || socio.mayor_edad !== null;

  return (
    <Seccion id="ficha-club" titulo="Club">
      {socio.bloqueado ? <Banda tipo="aviso">No puede entrar en el club</Banda> : null}
      <Renglon
        titulo={<b style={{ fontWeight: 600 }}>{fichas(socio.saldo)}</b>}
        detalle={socio.caducan ? `Caducan ${cuando(socio.caducan)} si no vuelve.` : null}
        accion={gestiona ? <Boton onClick={() => setHoja('fichas')}>Dar o quitar</Boton> : undefined}
      />
      {socio.vales.length === 0 ? <Renglon titulo={<span className="mc-apagado">Sin vales</span>} /> : null}
      {socio.vales.map((v) => (
        <Renglon
          key={v.id} titulo={v.nombre}
          detalle={`Vale ${v.codigo}. ${seCobra(v) ? 'Sale en su ticket al cobrar. ' : ''}Caduca ${cuando(v.caduca)}.`}
          accion={seCobra(v) ? undefined : <Boton aria-label={`Entregar ${v.nombre}`} onClick={() => setHoja(v)}>Entregar</Boton>}
        />
      ))}
      {socio.sobres > 0 ? <Renglon titulo={`${contarSobres(socio.sobres)} por abrir`} /> : null}
      <Renglon
        titulo="Su enlace del club"
        detalle={!socio.slug ? 'Hace falta encender las reservas por internet.' : socio.entro_en ? 'Ya lo ha abierto.' : 'Todavía no lo ha abierto.'}
        accion={enlace ? <Boton aria-label="Enseñar su enlace" onClick={() => setHoja('enlace')}>Enseñar</Boton> : undefined}
      />
      {conMesa ? (
        <Renglon
          titulo={socio.mayor_edad ? 'Mayor de edad' : socio.mayor_edad === false ? 'Menor de edad' : 'Edad sin confirmar'}
          detalle={socio.mayor_edad ? null : 'La mesa es solo para adultos.'}
          accion={socio.mayor_edad
            ? <Boton tipo="texto" aria-label="Quitar que es mayor de edad" disabled={ocupado} onClick={() => void poner({ mayor_edad: null }, 'Edad sin confirmar')}>Quitar</Boton>
            : <Boton disabled={ocupado} onClick={() => void poner({ mayor_edad: true }, 'Mayor de edad')}>He visto su DNI</Boton>}
        />
      ) : null}

      {socio.movimientos.length > 0 ? (
        <details className="mc-pliegue">
          <summary>Últimos movimientos</summary>
          {socio.movimientos.map((m, i) => (
            <Fila key={`${m.cuando}-${i}`} etiqueta={dia(m.cuando)} accion={<span style={{ fontVariantNumeric: 'tabular-nums' }}>{m.fichas > 0 ? '+' : '−'}{formatNumero(Math.abs(m.fichas))}</span>}>
              {textoMovimiento(m)}
            </Fila>
          ))}
        </details>
      ) : null}
      {gestiona ? (
        <details className="mc-pliegue">
          <summary>Permisos en el club</summary>
          <Renglon
            titulo="De la casa" detalle="Prueba el club, la mesa y los sobres aunque estén cerrados."
            accion={<Interruptor etiqueta="De la casa" activo={socio.de_la_casa} disabled={ocupado} onCambio={() => void poner({ de_la_casa: !socio.de_la_casa }, socio.de_la_casa ? 'Ya no es de la casa' : 'De la casa')} />}
          />
          <Renglon
            titulo="Bloquear" detalle="No entra ni cambia fichas. Las que tiene no se pierden."
            accion={<Interruptor etiqueta="Bloquear en el club" activo={socio.bloqueado} disabled={ocupado} onCambio={() => void poner({ bloqueado: !socio.bloqueado }, socio.bloqueado ? 'Ya puede entrar en el club' : 'No puede entrar en el club')} />}
          />
        </details>
      ) : null}

      {hoja === 'enlace' && enlace ? (
        <HojaEnlace
          enlace={enlace} nombre={cliente.nombre} telefono={cliente.telefono} ocupado={ocupado} onCerrar={() => setHoja(null)}
          onNuevo={() => poner({ llave_nueva: true }, 'Enlace nuevo. El de antes ya no vale.')}
        />
      ) : null}
      {hoja === 'fichas' ? (
        <HojaFichas
          saldo={socio.saldo} nombre={cliente.nombre} ocupado={ocupado} onCerrar={() => setHoja(null)}
          onDar={darFichas}
        />
      ) : null}
      {hoja && typeof hoja === 'object' ? (
        <Hoja
          titulo={`¿Entregas «${hoja.nombre}»?`} subtitulo={`${cliente.nombre}, vale ${hoja.codigo}`} onCerrar={() => setHoja(null)}
          pie={<><Boton tipo="texto" onClick={() => setHoja(null)}>Cancelar</Boton><Boton tipo="primario" disabled={ocupado} onClick={() => void entregar(hoja)}>Entregar</Boton></>}
        >
          <p className="mc-segundo">Queda usado y no se puede deshacer.{hoja.tipo === 'producto' ? ' Se quita uno de tu stock.' : ''}</p>
        </Hoja>
      ) : null}
    </Seccion>
  );
}

function HojaEnlace({ enlace, nombre, telefono, ocupado, onNuevo, onCerrar }: {
  enlace: string; nombre: string; telefono: string | null; ocupado: boolean; onNuevo: () => Promise<boolean>; onCerrar: () => void;
}) {
  const [cambiando, setCambiando] = useState(false);
  const [copiado, setCopiado] = useState('');
  const texto = mensajeDelEnlace(enlace);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(enlace); setCopiado(enlace); } catch { /* sin permiso: queda el QR */ }
  };

  if (cambiando) {
    return (
      <Hoja
        titulo="Hacer un enlace nuevo" subtitulo={nombre} onCerrar={() => setCambiando(false)}
        pie={<><Boton tipo="texto" onClick={() => setCambiando(false)}>Dejarlo</Boton><Boton tipo="primario" disabled={ocupado} onClick={() => { void onNuevo().then((bien) => { if (bien) setCambiando(false); }); }}>Hacer uno nuevo</Boton></>}
      >
        <p className="mc-segundo">El de antes deja de valer ahora mismo. Hazlo si lo ha perdido o lo tiene otra persona. Sus fichas y sus vales se quedan como están.</p>
      </Hoja>
    );
  }
  return (
    <Hoja
      titulo="Su enlace del club" subtitulo={nombre} onCerrar={onCerrar}
      pie={<Boton tipo="texto" onClick={() => setCambiando(true)}>Hacer uno nuevo</Boton>}
    >
      <Qr texto={enlace} etiqueta={`Código QR del club de ${nombre}`} />
      <p style={{ marginTop: 14, textAlign: 'center', fontSize: 17, fontWeight: 600 }}>Que lo lea con la cámara del móvil</p>
      <p className="mc-segundo" style={{ marginTop: 2, textAlign: 'center' }}>Quien tenga este enlace entra en su club sin contraseña.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 16 }}>
        <Boton onClick={() => void copiar()}>{copiado === enlace ? 'Copiado' : 'Copiar enlace'}</Boton>
        <a className="mc-btn mc-btn-secundario" target="_blank" rel="noopener noreferrer" href={enlaceWhatsapp(telefono, texto) ?? `https://wa.me/?text=${encodeURIComponent(texto)}`}>Mandar por WhatsApp</a>
      </div>
    </Hoja>
  );
}

const TOPE_A_MANO = 5000;

function HojaFichas({ saldo, nombre, ocupado, onDar, onCerrar }: {
  saldo: number; nombre: string; ocupado: boolean; onDar: (n: number, nota: string) => Promise<void>; onCerrar: () => void;
}) {
  const [que, setQue] = useState<'dar' | 'quitar'>('dar');
  const [cuantas, setCuantas] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');

  const guardar = () => {
    const n = /^\d{1,4}$/.test(cuantas.replace(/[.\s]/g, '')) ? Number(cuantas.replace(/[.\s]/g, '')) : 0;
    if (n < 1 || n > TOPE_A_MANO) { setError(fraseSocio('fichas')); return; }
    if (que === 'quitar' && n > saldo) { setError(`Solo tiene ${fichas(saldo)}.`); return; }
    if (nota.trim().length < 3) { setError('Escribe el motivo: queda apuntado y lo ve en su club.'); return; }
    setError('');
    void onDar(que === 'dar' ? n : -n, nota.trim());
  };

  return (
    <Hoja
      titulo="Dar o quitar fichas" subtitulo={`${nombre} tiene ${formatNumero(saldo)}`} onCerrar={onCerrar} bloqueada={ocupado}
      pie={<><Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton><Boton tipo="primario" disabled={ocupado} onClick={guardar}>{que === 'dar' ? 'Dar fichas' : 'Quitar fichas'}</Boton></>}
    >
      <Opciones etiqueta="Qué haces" valor={que} onCambio={(v) => { if (v) setQue(v); }} opciones={[{ id: 'dar', etiqueta: 'Dar' }, { id: 'quitar', etiqueta: 'Quitar' }]} />
      <Campo etiqueta="Cuántas"><input className="mc-entrada" inputMode="numeric" value={cuantas} onChange={(e) => { setCuantas(e.target.value); setError(''); }} /></Campo>
      <Campo etiqueta="Motivo" ayuda={voz('Lo ve la clienta en su club.', 'Lo ve el cliente en su club.')}>
        <input className="mc-entrada" value={nota} maxLength={120} placeholder={que === 'dar' ? 'Por la espera del sábado' : 'Se dieron por error'} onChange={(e) => { setNota(e.target.value); setError(''); }} />
      </Campo>
      {error ? <p className="mc-texto-error" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

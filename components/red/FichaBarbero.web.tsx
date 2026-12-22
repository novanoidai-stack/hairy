// Un barbero de la red, para quien da el sello. Cada estado tiene una sola decision a la vista; quitar el
// sello pide motivo, porque es lo que va a leer la otra persona.
import { useState } from 'react';
import { contar, formatNumero } from '@/lib/dinero';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { telefonoLegible } from '@/lib/inicio/salon';
import { urlNegocio } from '@/lib/negocio/enlaces';
import { voz } from '@/lib/negocio/voz';
import { comoVa, cuotaParaBarberia, dia, type BarberoDeLaRed, type PanelBarberia } from '@/lib/red/red';
import { Area, Boton, Campo, Dialogo, Fila, Hoja, Lista } from '@/components/numeros/kit.web';
import type { Acciones } from './comun.web';

const DOS = { display: 'flex', gap: 8, justifyContent: 'flex-end' } as const;

const COMPROBAR = [
  'He visto su DNI',
  'Está de alta como autónomo',
  'Tiene seguro de responsabilidad civil',
  'Ha pasado nuestra prueba',
];

export function FichaBarbero({ b, red, acciones, onCerrar }: {
  b: BarberoDeLaRed; red: PanelBarberia['red']; acciones: Acciones; onCerrar: () => void;
}) {
  const [visto, setVisto] = useState<boolean[]>(COMPROBAR.map(() => false));
  const [dandoSello, setDandoSello] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const nombre = b.nombre || b.persona || 'Sin nombre';
  const con = (accion: string, hecho: string, resto: Record<string, unknown> = {}) =>
    acciones.hacer('red_barberia', { p_accion: accion, p_barbero: b.id, ...resto }, hecho);

  const puedeSello = b.estado === 'formacion' || b.estado === 'retirado';
  let pie = null;
  if (b.estado === 'pedido') {
    pie = (
      <div style={DOS}>
        <Boton tipo="quieto" disabled={acciones.ocupado} onClick={() => { void con('rechazar', 'Petición rechazada').then((ok) => { if (ok) onCerrar(); }); }}>Rechazar</Boton>
        <Boton tipo="principal" disabled={acciones.ocupado} onClick={() => void con('aceptar', `${nombre} ya está en tu red`)}>Aceptar</Boton>
      </div>
    );
  } else if (puedeSello && !dandoSello) {
    pie = <Boton tipo="principal" ancho onClick={() => setDandoSello(true)}>Dar el sello</Boton>;
  } else if (puedeSello) {
    pie = (
      <Boton
        tipo="principal" ancho disabled={acciones.ocupado || visto.includes(false)}
        onClick={() => { void con('sello', `${nombre} ya tiene tu sello`, { p_comprobado: true }).then((ok) => { if (ok) setDandoSello(false); }); }}
      >
        Dar el sello
      </Boton>
    );
  } else if (b.cuota.estado === 'toca' || b.cuota.estado === 'sin_pagar') {
    pie = (
      <div style={DOS}>
        {b.cuota.estado === 'toca' ? <Boton tipo="quieto" disabled={acciones.ocupado} onClick={() => void con('no_paga', 'Apuntado. Se lo decimos en su página.')}>No ha pagado</Boton> : null}
        <Boton tipo="principal" disabled={acciones.ocupado} onClick={() => void con('paga', 'Apuntado')}>Ya paga</Boton>
      </div>
    );
  }

  return (
    <Hoja titulo={nombre} detalle={comoVa(b)} onCerrar={onCerrar} pie={pie}>
      {dandoSello ? (
        <fieldset style={{ border: 0, padding: 0, margin: '0 0 24px' }}>
          <legend className="n-seccion-texto" style={{ padding: 0 }}>Va a entrar en casas con tu nombre. Marca lo que has comprobado:</legend>
          <Lista entera>
            {COMPROBAR.map((texto, i) => (
              <label key={texto} className="n-fila" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox" className="n-casilla" checked={visto[i]}
                  onChange={(e) => { const si = e.target.checked; setVisto((v) => v.map((x, j) => (j === i ? si : x))); }}
                />
                <span className="n-fila-principal"><span className="n-fila-titulo">{texto}</span></span>
              </label>
            ))}
          </Lista>
        </fieldset>
      ) : null}

      <Lista entera>
        {b.telefono ? (
          <Fila
            titulo={telefonoLegible(b.telefono)} detalle="Teléfono"
            accion={<Boton compacto icono="logo-whatsapp" onClick={() => acciones.abrir(enlaceWhatsapp(b.telefono, `Hola${b.persona ? `, ${b.persona.split(' ')[0]}` : ''}.`))}>WhatsApp</Boton>}
          />
        ) : null}
        {b.correo ? <Fila titulo={b.correo} detalle="Correo" /> : null}
        {b.slug ? <Fila titulo="Su página de reservas" detalle="Precios, horario y reseñas" flecha onPress={() => acciones.abrir(urlNegocio({ slug: b.slug ?? '' }, 'reservar'))} /> : null}
        {b.estado === 'con_sello' ? (
          <>
            <Fila
              titulo={voz('Clientas que le ha traído la red', 'Clientes que le ha traído la red')} valor={b.clientes}
              detalle={b.fallidas > 0 ? `${contar(b.fallidas, 'cita')} sin hacer: cancelada o no fue nadie` : undefined}
            />
            <Fila titulo="Cuota" detalle={cuotaParaBarberia(b.cuota, b.clientes, red)} />
            <Fila titulo="Reseñas" valor={b.valoracion != null ? `${formatNumero(b.valoracion, 1)} de 5` : 'Ninguna'} detalle={b.resenas > 0 ? contar(b.resenas, 'reseña') : undefined} />
            <Fila titulo="Tiene tu sello" valor={`Desde el ${dia(b.sello_en)}`} />
          </>
        ) : null}
        {b.estado === 'retirado' && b.motivo ? <Fila titulo="Motivo" detalle={b.motivo} /> : null}
      </Lista>

      {b.cuota.estado === 'paga' || b.estado === 'con_sello' || b.estado === 'formacion' ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 20 }}>
          {b.cuota.estado === 'paga' ? <Boton tipo="quieto" compacto disabled={acciones.ocupado} onClick={() => void con('no_paga', 'Apuntado. Se lo decimos en su página.')}>Ha dejado de pagar</Boton> : null}
          <Boton tipo="peligro" compacto onClick={() => setQuitando(true)}>{b.estado === 'con_sello' ? 'Quitar el sello' : 'Sacar de la red'}</Boton>
        </div>
      ) : null}

      {quitando ? (
        <Dialogo
          titulo={b.estado === 'con_sello' ? `¿Quitar el sello a ${nombre}?` : `¿Sacar a ${nombre} de tu red?`}
          texto={voz('Deja de salir en la página. Su agenda, sus citas y sus clientas siguen siendo suyas.', 'Deja de salir en la página. Su agenda, sus citas y sus clientes siguen siendo suyos.')}
          confirmar={b.estado === 'con_sello' ? 'Quitar el sello' : 'Sacar'} peligro ocupado={acciones.ocupado || motivo.trim().length < 5}
          onCancelar={() => setQuitando(false)}
          onConfirmar={() => { void con('quitar', 'Hecho', { p_motivo: motivo }).then((ok) => { if (ok) onCerrar(); }); }}
        >
          <Campo etiqueta="Motivo" ayuda="Lo va a leer tal cual.">
            <Area rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
        </Dialogo>
      ) : null}
    </Hoja>
  );
}

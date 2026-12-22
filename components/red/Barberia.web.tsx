// La red vista por quien da el sello: a quien hay que contestar, como va cada barbero, donde falta gente
// y las condiciones. De los clientes de cada uno solo sabe cuantos: su agenda es suya.
import { useState } from 'react';
import { aCentimos, centimosATexto, contar, formatEUR } from '@/lib/dinero';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { telefonoLegible } from '@/lib/inicio/salon';
import { useMiNegocio } from '@/lib/negocio/miNegocio';
import { voz } from '@/lib/negocio/voz';
import {
  comoVa, cuandoSePaga, enlaceParaBarberos, enlaceParaPedir, espera, porZona, precioCuota,
  type BarberoDeLaRed, type PanelBarberia,
} from '@/lib/red/red';
import {
  Area, Avatar, Boton, Campo, Cifra, Cifras, Enlace, Entrada, Fila, Hoja, Interruptor, Lista, Pliegue, Seccion, Vacio,
} from '@/components/numeros/kit.web';
import { EnlaceParaMandar, LoQueFalta, type Acciones } from './comun.web';
import { FichaBarbero } from './FichaBarbero.web';

export function CaraBarberia({ panel, negocioId, acciones }: { panel: PanelBarberia; negocioId: string; acciones: Acciones }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [zona, setZona] = useState<string | null>(null);
  const [condiciones, setCondiciones] = useState(false);
  const { red, barberos } = panel;
  const elegido = barberos.find((b) => b.id === abierto) ?? null;
  const esperan = barberos.filter(espera);
  const dentro = barberos.filter((b) => !espera(b) && b.estado !== 'retirado');
  const retirados = barberos.filter((b) => b.estado === 'retirado');
  const zonas = porZona(panel.avisos);
  const zonaAbierta = zonas.find((z) => z.cp === zona) ?? null;
  const origen = window.location.origin;
  const marca = useMiNegocio(negocioId);

  const fila = (b: BarberoDeLaRed) => {
    const nombre = b.nombre || b.persona || 'Sin nombre';
    const avisa = b.cuota.estado === 'toca' || b.cuota.estado === 'sin_pagar';
    return (
      <Fila
        key={b.id} titulo={nombre} detalle={comoVa(b)} inicio={<Avatar nombre={nombre} />} flecha onPress={() => setAbierto(b.id)}
        cifra={b.estado === 'con_sello' ? (avisa ? 'Cuota' : b.clientes) : undefined}
        nota={b.estado === 'con_sello' ? (avisa ? 'por cobrar' : voz('clientas', 'clientes')) : undefined}
        tono={avisa ? 'aviso' : undefined}
      />
    );
  };

  return (
    <>
      <Cifras>
        <Cifra grande etiqueta="Con tu sello" valor={barberos.filter((b) => b.estado === 'con_sello').length} nota={`${barberos.filter((b) => b.sale).length} en la página`} />
        <Cifra
          grande etiqueta="Pagan la cuota" valor={red.pagan}
          nota={red.pagan > 0 ? `${formatEUR(red.pagan_cents, { decimales: 'auto' })} al mes + IVA` : cuandoSePaga(red)}
        />
      </Cifras>

      {esperan.length > 0 ? <Seccion titulo="Te esperan"><Lista entera>{esperan.map(fila)}</Lista></Seccion> : null}

      <Seccion titulo="Barberos">
        {dentro.length > 0 ? <Lista entera>{dentro.map(fila)}</Lista> : (
          <Vacio titulo="Aún no hay nadie">Manda el enlace de abajo a quien quieras en tu red. Cuando pida entrar, saldrá aquí.</Vacio>
        )}
        {retirados.length > 0 ? <Pliegue titulo="Sin sello" nota={contar(retirados.length, 'persona')}><Lista entera>{retirados.map(fila)}</Lista></Pliegue> : null}
      </Seccion>

      {zonas.length > 0 ? (
        <Seccion titulo="Piden barbero" texto="Nadie iba a su casa y han dejado su teléfono para que les avises.">
          <Lista entera>
            {zonas.map((z) => (
              <Fila key={z.cp} titulo={z.cp} cifra={z.pendientes} nota="sin avisar" flecha onPress={() => setZona(z.cp)} />
            ))}
          </Lista>
        </Seccion>
      ) : null}

      <Seccion titulo="Enlaces">
        <Lista entera>
          <EnlaceParaMandar
            acciones={acciones} titulo="Para que entren barberos" detalle="Abren su cuenta y te piden entrar."
            enlace={enlaceParaBarberos(origen)} mensaje="Entra en nuestra red de barberos a domicilio. Abre tu cuenta aquí:"
          />
          <EnlaceParaMandar
            acciones={acciones} titulo="Para pedir un barbero" detalle="Ponen su código postal y ven quién va."
            enlace={enlaceParaPedir(origen, marca)} mensaje="Te cortamos el pelo en casa. Mira quién va a la tuya:"
          />
        </Lista>
      </Seccion>

      <Seccion titulo="Tu red" accion={<Enlace neutro onClick={() => setCondiciones(true)}>Cambiar</Enlace>}>
        <Lista entera>
          <Fila titulo="Cuota" detalle={cuandoSePaga(red)} valor={precioCuota(red.cuota_cents)} />
          <Fila titulo="Prueba" detalle="La cobras tú, en la barbería." valor={red.prueba_cents > 0 ? formatEUR(red.prueba_cents, { decimales: 'auto' }) : 'Gratis'} />
          <Fila titulo="Enlace de pago" detalle={red.enlace_pago ?? 'Sin él, cada uno te paga como acordéis.'} valor={red.enlace_pago ? 'Puesto' : 'Sin poner'} />
          <Fila
            titulo="Admitir barberos nuevos" detalle="Apagado, nadie más puede pedir entrar."
            accion={<Interruptor etiqueta="Admitir barberos nuevos" activo={red.admite} disabled={acciones.ocupado} onCambio={(v) => void acciones.hacer('red_ajustes', { p_cambios: { admite: v } })} />}
          />
          <Fila
            titulo="Salir también vosotros" detalle="Tu barbería aparece en la página con su equipo."
            accion={<Interruptor etiqueta="Salir también vosotros" activo={red.propia} disabled={acciones.ocupado} onCambio={(v) => void acciones.hacer('red_barberia', { p_accion: v ? 'salir_yo' : 'quitarme' })} />}
          />
        </Lista>
        {red.propia && red.propia_falta.length > 0 ? (
          <div style={{ marginTop: 20 }}>
            <p className="n-seccion-texto">Para que salga tu barbería falta:</p>
            <LoQueFalta falta={red.propia_falta} negocioId={negocioId} acciones={acciones} />
          </div>
        ) : null}
      </Seccion>

      {elegido ? <FichaBarbero key={elegido.id} b={elegido} red={red} acciones={acciones} onCerrar={() => setAbierto(null)} /> : null}
      {condiciones ? <HojaCondiciones red={red} acciones={acciones} onCerrar={() => setCondiciones(false)} /> : null}
      {zonaAbierta ? (
        <Hoja titulo={zonaAbierta.cp} detalle={contar(zonaAbierta.avisos.length, 'persona')} onCerrar={() => setZona(null)}>
          <p className="n-seccion-texto">Dieron permiso solo para este aviso. Los teléfonos se borran solos a los seis meses.</p>
          <Lista entera>
            {zonaAbierta.avisos.map((a) => (
              <Fila
                key={a.id} titulo={telefonoLegible(a.telefono)} detalle={a.avisado ? 'Avisado' : 'Sin avisar'}
                accion={(
                  <span style={{ display: 'inline-flex', gap: 8 }}>
                    <Boton
                      compacto disabled={acciones.ocupado} onClick={() => {
                        acciones.abrir(enlaceWhatsapp(a.telefono, `Hola. Nos pediste que te avisáramos: ya hay barbero a domicilio en ${a.cp}. Mira quién va: ${enlaceParaPedir(origen, marca, a.cp)}`));
                        void acciones.hacer('red_aviso', { p_id: a.id, p_accion: 'avisado' });
                      }}
                    >
                      Avisar
                    </Boton>
                    <Boton compacto tipo="quieto" disabled={acciones.ocupado} onClick={() => void acciones.hacer('red_aviso', { p_id: a.id, p_accion: 'borrar' }, 'Borrado')}>Borrar</Boton>
                  </span>
                )}
              />
            ))}
          </Lista>
        </Hoja>
      ) : null}
    </>
  );
}

function HojaCondiciones({ red, acciones, onCerrar }: { red: PanelBarberia['red']; acciones: Acciones; onCerrar: () => void }) {
  const [cuota, setCuota] = useState(centimosATexto(red.cuota_cents));
  const [desde, setDesde] = useState(String(red.cuota_desde_cliente));
  const [prueba, setPrueba] = useState(centimosATexto(red.prueba_cents));
  const [enlace, setEnlace] = useState(red.enlace_pago ?? '');
  const [normas, setNormas] = useState(red.normas ?? '');

  // hacer() no lanza: avisa ella misma y devuelve si ha ido bien.
  const guardar = () => {
    void acciones.hacer('red_ajustes', {
      p_cambios: {
        cuota_cents: aCentimos(cuota) ?? 0, cuota_desde_cliente: parseInt(desde, 10) || 0, prueba_cents: aCentimos(prueba) ?? 0,
        enlace_pago: enlace.trim(), normas: normas.trim(),
      },
    }, 'Guardado').then((bien) => { if (bien) onCerrar(); });
  };

  return (
    <Hoja
      titulo="Condiciones de tu red" detalle="Las ve quien quiere entrar, antes de pedirlo." onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho disabled={acciones.ocupado} onClick={guardar}>Guardar</Boton>}
    >
      <Campo etiqueta="Cuota al mes, sin IVA"><Entrada importe value={cuota} onChange={(e) => setCuota(e.target.value)} /></Campo>
      <Campo etiqueta="Se paga desde" ayuda={voz('Cuántas clientas nuevas tiene que haberle traído la red. 0: desde el primer día.', 'Cuántos clientes nuevos tiene que haberle traído la red. 0: desde el primer día.')}>
        <Entrada inputMode="numeric" value={desde} onChange={(e) => setDesde(e.target.value.replace(/\D/g, '').slice(0, 2))} />
      </Campo>
      <Campo etiqueta="Precio de la prueba, con IVA"><Entrada importe value={prueba} onChange={(e) => setPrueba(e.target.value)} /></Campo>
      <Campo etiqueta="Enlace para pagar la cuota" ayuda="El de tu banco o tu pasarela. Quien tenga que pagar verá un botón que lo abre.">
        <Entrada type="url" value={enlace} placeholder="https://" onChange={(e) => setEnlace(e.target.value)} />
      </Campo>
      <Campo etiqueta="Normas"><Area rows={5} maxLength={2000} value={normas} placeholder="Puntualidad, higiene, qué pasa si hay una queja" onChange={(e) => setNormas(e.target.value)} /></Campo>
    </Hoja>
  );
}

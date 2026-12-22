// Las reglas del club y lo que esta abierto. Solo lo ve quien lleva el negocio.
//
// Abrir el club o la mesa pregunta antes: hay premios al azar y juegos para adultos, y eso no lo decide un
// programa. Que juegos se pueden abrir lo dice Mecha (ajustes.juegos), con un si por escrito de un abogado.
import { useState } from 'react';
import { LIMITES } from '@/lib/club/textos';
import type { AjustesClub, JuegoClub, PanelClub } from '@/lib/club/tipos';
import { contar, formatNumero } from '@/lib/dinero';
import { voz } from '@/lib/negocio/voz';
import { Dialogo, Fila, Interruptor, Lista, Seccion } from '@/components/numeros/kit.web';
import { HojaSobres } from './Cartas.web';
import { guardarAjustes, HojaNumeros, type Acciones, type CampoNumero } from './comun.web';

const SE_JUEGA: Record<JuegoClub, string> = { ruleta: 'a la ruleta', cartas: 'al mayor o menor' };

const GANAR: CampoNumero[] = [
  { clave: 'por_euro', etiqueta: 'Por cada euro en servicios' },
  { clave: 'por_euro_tienda', etiqueta: 'Por cada euro en productos' },
  { clave: 'por_reservar', etiqueta: 'Por reservar por internet', ayuda: 'Se dan al cobrar esa visita.' },
  { clave: 'bienvenida', etiqueta: 'Por abrir su enlace la primera vez' },
  { clave: 'por_amigo', etiqueta: 'A quien invita a alguien', ayuda: 'Cuando esa persona paga su primera visita.' },
  { clave: 'amigo_nuevo', etiqueta: 'A quien viene invitado' },
];
const CADUCAR: CampoNumero[] = [
  { clave: 'caduca_meses', etiqueta: 'Las fichas, en meses sin venir' },
  { clave: 'vale_dias', etiqueta: 'Los vales, en días' },
  { clave: 'sobre_dias', etiqueta: 'Los sobres sin abrir, en días' },
];
const TOPES: CampoNumero[] = [
  { clave: 'tope_tirada', etiqueta: 'Lo más que se apuesta de una vez' },
  { clave: 'tope_numero', etiqueta: 'Lo más a un solo número de la ruleta', hasta: 'tope_tirada' },
  { clave: 'tope_dia', etiqueta: 'Lo más que gana una persona en un día' },
];

type Hoja = 'ganar' | 'caducar' | 'topes' | 'cartas';
type Encender = 'abierto' | 'mesa';

/** Lo que tiene que saber antes de abrirlo a la gente. Solo lo que de verdad hay encendido. */
function avisoAntes(cual: Encender, a: AjustesClub): string {
  const trozos = [
    cual === 'mesa' || a.mesa ? 'La mesa es solo para adultos: antes de que alguien juegue, mira su DNI y confírmalo en su ficha.' : '',
    cual === 'abierto' && a.sobres ? 'Los sobres dan premios al azar.' : '',
    'Las fichas no se venden ni se cambian por dinero.',
    `Que tu gestoría o un abogado ${cual === 'mesa' ? 'la revise antes de abrirla' : 'lo revise antes de abrirlo'}.`,
  ];
  return trozos.filter(Boolean).join(' ');
}

export function Ajustes({ negocioId, panel, acciones }: { negocioId: string; panel: PanelClub; acciones: Acciones }) {
  const a = panel.ajustes;
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [encender, setEncender] = useState<Encender | null>(null);
  const cerrar = () => setHoja(null);
  const puestas = panel.cartas.filter((c) => c.activo).length;

  const poner = (clave: 'abierto' | 'mesa' | 'sobres', valor: boolean) => {
    const hecho = {
      abierto: valor ? 'El club está abierto' : 'El club está cerrado',
      mesa: valor ? 'La mesa está abierta' : 'La mesa está cerrada',
      sobres: valor ? 'Los sobres están encendidos' : 'Los sobres están apagados',
    }[clave];
    return acciones.hacer(() => guardarAjustes({ [clave]: valor }), hecho);
  };
  const cambiar = (clave: Encender) => (valor: boolean) => { if (valor) setEncender(clave); else void poner(clave, false); };

  return (
    <Seccion titulo="Ajustes del club" id="club-ajustes">
      <div className="cl-ajustes">
        <Lista entera>
          <Fila
            titulo="Club abierto"
            detalle={a.abierto ? 'Cada persona entra con su enlace.' : 'Las fichas ya se suman con cada cobro. Solo puede entrar quien marques «de la casa» en su ficha.'}
            accion={<Interruptor etiqueta="Club abierto" activo={a.abierto} disabled={acciones.ocupado} onCambio={cambiar('abierto')} />}
          />
          {a.juegos.length > 0 ? (
            <Fila
              titulo="La mesa"
              detalle={`Se juega ${a.juegos.map((j) => SE_JUEGA[j]).join(' y ')}. Solo adultos: hay que confirmar la edad en la ficha de cada persona.`}
              accion={<Interruptor etiqueta="La mesa" activo={a.mesa} disabled={acciones.ocupado} onCambio={cambiar('mesa')} />}
            />
          ) : (
            <Fila
              titulo="La mesa"
              detalle={`${voz('Está cerrada a las clientas.', 'Está cerrada a los clientes.')} En varias comunidades la ruleta solo la pueden ofrecer los casinos, aunque las fichas sean de regalo. Para abrirla hace falta el sí por escrito de un abogado: envíanoslo y la abrimos. Mientras tanto la puede probar tu equipo, marcado «de la casa».`}
            />
          )}
          <Fila
            titulo="Los sobres"
            detalle="Quien paga un servicio se lleva un sobre con tres cartas, uno al día como mucho. Con premio al azar es un sorteo: en algunas comunidades, como Madrid, hay que comunicarlo antes y puede llevar una tasa. Pregunta en tu gestoría antes de encenderlos."
            accion={<Interruptor etiqueta="Los sobres" activo={a.sobres} disabled={acciones.ocupado} onCambio={(v) => void poner('sobres', v)} />}
          />
          <Fila titulo="Las cartas de los sobres" detalle={puestas === 0 ? 'Aún no hay ninguna, y sin cartas no se dan sobres.' : `${contar(puestas, 'carta')}. Cada cuánto sale cada una y lo que cuesta.`} flecha onPress={() => setHoja('cartas')} />
          <Fila titulo="Cómo se ganan las fichas" detalle={`${formatNumero(a.por_euro)} por euro en servicios y ${formatNumero(a.por_euro_tienda)} en productos.`} flecha onPress={() => setHoja('ganar')} />
          <Fila titulo="Cuándo caducan" detalle={`Las fichas, a los ${contar(a.caduca_meses, 'mes', 'meses')} sin venir. Los vales, a los ${contar(a.vale_dias, 'día')}.`} flecha onPress={() => setHoja('caducar')} />
          {a.juegos.length > 0 ? <Fila titulo="Topes de la mesa" detalle={`${formatNumero(a.tope_tirada)} por apuesta y ${formatNumero(a.tope_dia)} al día.`} flecha onPress={() => setHoja('topes')} /> : null}
        </Lista>
      </div>

      {hoja === 'cartas' ? <HojaSobres negocioId={negocioId} panel={panel} acciones={acciones} onCerrar={cerrar} /> : null}
      {hoja === 'ganar' ? <HojaNumeros titulo="Cómo se ganan las fichas" detalle="Con un cero, por eso no se dan." campos={GANAR} ajustes={a} acciones={acciones} onCerrar={cerrar} /> : null}
      {hoja === 'caducar' ? <HojaNumeros titulo="Cuándo caducan" detalle={`Las fichas, de ${LIMITES.caduca_meses?.join(' a ')} meses.`} campos={CADUCAR} ajustes={a} acciones={acciones} onCerrar={cerrar} /> : null}
      {hoja === 'topes' ? <HojaNumeros titulo="Topes de la mesa" detalle="En fichas." campos={TOPES} ajustes={a} acciones={acciones} onCerrar={cerrar} /> : null}
      {encender ? (
        <Dialogo
          titulo={encender === 'mesa' ? 'Antes de abrir la mesa' : 'Antes de abrir el club'} texto={avisoAntes(encender, a)}
          confirmar={encender === 'mesa' ? 'Abrir la mesa' : 'Abrir el club'} cancelar="Todavía no" ocupado={acciones.ocupado}
          onConfirmar={() => { void poner(encender, true).then(() => setEncender(null)); }} onCancelar={() => setEncender(null)}
        />
      ) : null}
    </Seccion>
  );
}

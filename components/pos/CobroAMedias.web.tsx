// Un cobro que no ha salido redondo: que esta cobrado, que falta y el boton que lo termina. Ocupa el sitio del ticket,
// que ya no se puede tocar porque parte de el esta apuntado. Que se dice y que se hace lo decide lib/caja/intentoCobro.
import { loQuePasa, poneLaTarjeta, quedaPorMandar, type EstadoParte, type Intento, type TarjetaDelCobro } from '@/lib/caja/intentoCobro';
import { formatEUR } from '@/lib/dinero';
import { Aviso, Boton, Fila, Lista, Marca } from '@/components/numeros/kit.web';

type Tono = 'bien' | 'aviso' | 'error';

const PARTE: Record<EstadoParte, [string, Tono]> = {
  cobrada: ['Cobrado', 'bien'],
  de_otro: ['Ya estaba cobrado', 'bien'],
  sin_respuesta: ['Sin confirmar', 'aviso'],
  rechazada: ['Sin cobrar', 'error'],
  por_cobrar: ['Sin cobrar', 'error'],
};
const tarjeta = ({ estado: como, aplicadoCents }: TarjetaDelCobro): [string, Tono] => ({
  aplicada: ['Descontada', 'bien'],
  sin_respuesta: ['Sin confirmar', 'aviso'],
  rechazada: [aplicadoCents > 0 ? 'No da para más' : 'No ha valido', 'error'],
  pendiente: [aplicadoCents > 0 ? `Descontados ${formatEUR(aplicadoCents)}, el resto al terminar` : 'Se descuenta al terminar', 'aviso'],
} satisfies Record<TarjetaDelCobro['estado'], [string, Tono]>)[como];

const estado = ([texto, tono]: [string, Tono]) => <Marca tono={tono}>{texto}</Marca>;

export function CuerpoAMedias({ intento, metodo }: { intento: Intento; metodo: string }) {
  const { titulo, texto } = loQuePasa(intento, metodo);
  const pone = poneLaTarjeta(intento);
  return (
    <div data-cobro-a-medias="">
      <div style={{ marginBottom: 14 }}><Aviso tono="aviso" titulo={titulo} texto={texto} /></div>
      <Lista>
        {intento.partes.map((p, i) => (
          <Fila key={i} titulo={p.nombre} detalle={estado(PARTE[p.estado])} valor={p.cents === null ? undefined : formatEUR(p.cents)} />
        ))}
        {intento.tarjeta ? <Fila titulo="Tarjeta regalo" detalle={estado(tarjeta(intento.tarjeta))} valor={pone > 0 ? `−${formatEUR(pone)}` : undefined} /> : null}
      </Lista>
    </div>
  );
}

export function PieAMedias({ intento, metodo, enviando, onSeguir, onSalir }: {
  intento: Intento;
  metodo: string;
  enviando: boolean;
  onSeguir: () => void;
  onSalir: () => void;
}) {
  const { boton, salida } = loQuePasa(intento, metodo);
  return (
    <>
      <Boton tipo="principal" grande ancho autoFocus onClick={quedaPorMandar(intento) ? onSeguir : onSalir} disabled={enviando}>
        {enviando ? 'Registrando…' : boton}
      </Boton>
      {salida ? (
        <div style={{ marginTop: 6, textAlign: 'center' }}>
          <Boton tipo="quieto" compacto onClick={onSalir} disabled={enviando}>{salida}</Boton>
        </div>
      ) : null}
    </>
  );
}

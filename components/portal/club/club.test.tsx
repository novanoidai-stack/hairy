// Lo que cuesta fichas si falla: que un canje sin respuesta no se cobre dos veces, que un sobre cuente cada carta una vez
// y que no se juegue contra una carta que no es la que se ve. La logica suelta se prueba en lib/portal/club.test.ts; aqui,
// que los botones la usan.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EstadoClub, EstadoMesa, Vale } from '@/lib/portal/club';
import { ErrorPortal } from '@/lib/portal/red';
import { textosClub } from '@/lib/portal/textos/club';
import { AbrirSobre } from './AbrirSobre';
import { ContextoClub, useClub, type Club } from './contexto';
import { abrirSobre, canjear, jugarCarta } from './llamadas';
import { MayorMenor } from './MayorMenor';
import { Premios } from './Premios';

vi.mock('./llamadas', async (real) => ({ ...(await real<typeof import('./llamadas')>()), canjear: vi.fn(), abrirSobre: vi.fn(), jugarCarta: vi.fn() }));
vi.mock('./confeti', () => ({ lanzarConfeti: vi.fn(), delNegocio: () => [], DEL_JUEGO: [] }));

const { t, loc } = textosClub('es');
const vale: Vale = { id: 'v1', nombre: 'Una bebida', codigo: 'AB12', tipo: 'servicio', origen: 'mostrador', caduca: '2027-01-20T12:00:00Z' };
const premio = (id: string, nombre: string) => ({ id, nombre, detalle: null, tipo: 'servicio', fichas: 100, por_persona: 3, llevas: 0, al_mes: null, quedan: null });
const DE_ENTRADA = {
  negocio: { slug: 'ejemplo', nombre: 'Ejemplo', logo: null, color: null, tema: 'claro', paginas: {} },
  persona: 'Prueba', codigo: 'ABCDE', saldo: 500, abierto: true, caducan: null, bienvenida: 0,
  gana: { sobres: true, vale_dias: 30 }, premios: [premio('p1', 'Una bebida'), premio('p2', 'Un peine')],
  vales: [], sobres: [{ id: 's1', caduca: '2027-01-20T12:00:00Z' }], coleccion: null, movimientos: [], mesa: null, sin_mesa: null,
} as unknown as EstadoClub;

/** El club que hay alrededor, en lo que usan estas partes. `visto.saldo` es lo que pone arriba. */
const visto = { saldo: 0, jugando: false };
/** Lo que diria el servidor al volver a mirar la mesa, cuando importa. */
let mesaDeVerdad: () => Promise<EstadoMesa | null> = async () => null;
function DentroDelClub({ mesa = null, children }: { mesa?: EstadoMesa | null; children: React.ReactNode }) {
  const [estado, setEstado] = useState({ ...DE_ENTRADA, mesa });
  visto.saldo = estado.saldo;
  const club = {
    slug: 'ejemplo', propio: true, llave: 'llave', marca: estado.negocio, estado, saldo: estado.saldo, t, loc, n: String, quieto: false, reanudar: 0,
    cambiar: (c) => setEstado((e) => ({ ...e, ...c })),
    empezar: () => !visto.jugando && (visto.jugando = true),
    acabar: () => {
      visto.jugando = false;
    },
    refrescar: async () => {
      const hay = await mesaDeVerdad();
      if (hay) setEstado((e) => ({ ...e, mesa: hay }));
    },
    retener: () => undefined, avisar: () => undefined, ir: () => undefined, salir: () => undefined, compartir: () => undefined,
  } as Club;
  return <ContextoClub.Provider value={club}>{children}</ContextoClub.Provider>;
}

const tocar = (nombre: string, cual = 0) => fireEvent.click(screen.getAllByRole('button', { name: nombre })[cual]);
const pasan = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  visto.jugando = false;
  mesaDeVerdad = async () => null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Premios', () => {
  const sinRed = () => Promise.reject(new ErrorPortal('red', undefined, true));
  const claves = () => vi.mocked(canjear).mock.calls.map((c) => c[2]);

  it('un canje sin respuesta se repite con su misma clave, se pulse lo que se pulse', async () => {
    vi.mocked(canjear).mockImplementation(sinRed);
    render(<DentroDelClub><Premios /></DentroDelClub>);
    tocar(t('p_canjear_por', { premio: 'Una bebida', n: 100 }));
    tocar(t('p_si', { n: 100 }));
    await pasan(12_000);
    expect(canjear).toHaveBeenCalledTimes(4);

    // Se cierra la hoja y se toca otro premio: lo que se abre es lo que quedo a medias.
    vi.mocked(canjear).mockResolvedValue({ vale, saldo: 400, premios: DE_ENTRADA.premios });
    tocar(t('cerrar'), 1);
    tocar(t('p_canjear_por', { premio: 'Un peine', n: 100 }));
    expect(screen.getByRole('heading', { name: t('p_seguro', { n: 100, premio: 'Una bebida' }) })).toBeInTheDocument();
    tocar(t('reintentar'));
    await pasan(100);
    expect(new Set(claves()).size).toBe(1);
    expect(screen.getByText(t('p_vale'))).toBeInTheDocument();
    expect(visto).toEqual({ saldo: 400, jugando: false });
  });

  it('mientras se insiste, cerrar la hoja y tocar otro premio lleva al que esta en el aire', async () => {
    vi.mocked(canjear).mockImplementation(sinRed);
    render(<DentroDelClub><Premios /></DentroDelClub>);
    tocar(t('p_canjear_por', { premio: 'Una bebida', n: 100 }));
    tocar(t('p_si', { n: 100 }));
    tocar(t('cerrar'));
    await pasan(1500);
    expect(screen.getByRole('alert')).toHaveTextContent(t('sin_respuesta'));
    tocar(t('p_canjear_por', { premio: 'Un peine', n: 100 }));
    expect(screen.getByRole('heading', { name: t('p_seguro', { n: 100, premio: 'Una bebida' }) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t('p_si', { n: 100 }) })).toBeDisabled();
  });

  it('cuando ya se sabe que ha pasado, el siguiente canje lleva otra clave', async () => {
    vi.mocked(canjear).mockResolvedValue({ vale, saldo: 400, premios: DE_ENTRADA.premios });
    render(<DentroDelClub><Premios /></DentroDelClub>);
    for (let i = 0; i < 2; i++) {
      tocar(t('p_canjear_por', { premio: 'Una bebida', n: 100 }));
      tocar(t('p_si', { n: 100 }));
      await pasan(100);
      tocar(t('p_listo'));
    }
    expect(new Set(claves()).size).toBe(2);
  });
});

describe('AbrirSobre', () => {
  const carta = (id: string, tipo: 'fichas' | 'coleccion', fichas: number | null) => ({ id, tipo, nombre: id, detalle: null, fichas, imagen: null });
  const abrir = async () => {
    vi.mocked(abrirSobre).mockResolvedValue({ cartas: [carta('a', 'fichas', 10), carta('b', 'coleccion', null), carta('c', 'fichas', 40)], saldo: 550, vales: [] });
    render(<DentroDelClub><AbrirSobre sobre="s1" retoma alSeguir={() => undefined} alCerrar={() => undefined} /></DentroDelClub>);
    await pasan(1500);
  };
  const cartas = () => [...document.querySelectorAll<HTMLElement>('.mano button')];

  it('el saldo sube segun se descubren', async () => {
    await abrir();
    expect(visto.saldo).toBe(500);
    fireEvent.click(cartas()[0]);
    expect(visto.saldo).toBe(510);
  });

  it('tocar dos veces «todas», o una carta mientras se vuelven, no cuenta ninguna dos veces', async () => {
    await abrir();
    tocar(t('s_todas'));
    await pasan(150);
    fireEvent.click(screen.getByRole('button', { name: t('s_todas') }));
    fireEvent.click(cartas()[1]);
    // En dos veces: React no pinta hasta que acaba cada una, y el resumen sale despues de pintar la ultima carta.
    await pasan(2000);
    await pasan(2000);
    expect(visto.saldo).toBe(550);
    expect(screen.getByText(t('s_te_ha_tocado'))).toBeInTheDocument();
  });
});

describe('MayorMenor', () => {
  const MESA: EstadoMesa = { juegos: ['cartas'], en_pruebas: false, tope_tirada: 100, tope_numero: 50, tope_dia: 1000, ganado_hoy: 0, ultimos: [], carta: 5, bote: null, racha: 0, inicial: null };
  const Cartas = () => <MayorMenor mesa={useClub().estado.mesa as EstadoMesa} />;
  const elegir = (cual: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${cual}`) }));

  it('si la mesa ya no es la que se ve, no se juega: ensena lo que hay y espera a saber lo que se puso', async () => {
    let contesta: (m: EstadoMesa) => void = () => undefined;
    mesaDeVerdad = () => new Promise((listo) => {
      contesta = listo;
    });
    vi.mocked(jugarCarta).mockResolvedValueOnce({ error: 'cambio', carta: 9, bote: 15, racha: 1, saldo: 490 });
    render(<DentroDelClub mesa={MESA}><Cartas /></DentroDelClub>);
    elegir(t('mm_mayor'));
    await pasan(100);
    expect(vi.mocked(jugarCarta).mock.calls[0][1]).toMatchObject({ accion: 'mayor', apuesta: 10, carta: 5, bote: null });
    expect(screen.getByRole('status')).toHaveTextContent(`15${t('mm_cambio')}`);
    expect(visto.saldo).toBe(490);

    // Se pusieron 10 en otro movil, y aqui aun no se sabe.
    const plantarse = () => screen.getByRole('button', { name: t('mm_plantarse', { n: 15 }) });
    expect(plantarse()).toBeDisabled();
    contesta({ ...MESA, carta: 9, bote: 15, racha: 1, inicial: 10, ganado_hoy: -10 });
    await pasan(100);
    vi.mocked(jugarCarta).mockResolvedValueOnce({ antes: 9, carta: 9, bote: null, racha: 0, cobra: 15, aciertos: 1, saldo: 505, ganado_hoy: 5 });
    fireEvent.click(plantarse());
    await pasan(100);
    expect(vi.mocked(jugarCarta).mock.calls[1][1]).toMatchObject({ accion: 'plantar', carta: 9, bote: 15 });
    expect(screen.getByRole('status')).toHaveTextContent(`${t('ganas', { n: 5 })}${t('mm_cobras_det', { n: 15, m: 10 })}`);
    expect(visto).toEqual({ saldo: 505, jugando: false });
  });
});

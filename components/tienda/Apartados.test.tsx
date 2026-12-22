// Los apartados, al volver de la hoja de cobro. El dinero ya esta en caja: lo que se diga aqui decide si a la misma
// persona se le cobra dos veces. La base de datos y la hoja son falsas; lo que se prueba es que se hace con lo que contestan.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bd = vi.hoisted(() => ({
  lineas: [] as { ref_id: string; cantidad: number }[],
  cierre: null as { data: unknown; error: unknown } | null,
  cierres: [] as Record<string, unknown>[],
  aceptada: true,
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return { useFocusEffect: (f: () => void) => useEffect(f, [f]) };
});
vi.mock('@/lib/supabase', () => ({
  IS_DEMO_MODE: false,
  supabase: {
    from: () => ({ select: () => ({ eq: async () => ({ data: bd.lineas, error: null }) }) }),
    rpc: async (_: string, args: Record<string, unknown>) => { bd.cierres.push(args); return bd.cierre ?? { data: { id: args.p_id }, error: null }; },
  },
}));
vi.mock('@/lib/reportarError', () => ({ reportarError: vi.fn() }));
vi.mock('@/lib/hooks/useAvisos', () => ({ verApartados: vi.fn() }));
vi.mock('@/lib/privacyConsentContext', () => ({ usePrivacyConsent: () => ({ accepted: bd.aceptada, loading: false, isDemo: false, openGate: vi.fn() }) }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
vi.mock('@/components/pos/CobroSheet', () => ({
  CobroSheet: ({ onClose, onSuccess }: { onClose: (dudoso?: boolean) => void; onSuccess: (cobros: string[], citas: string[]) => void }) => (
    <>
      <button onClick={() => onSuccess(['cobro-1'], [])}>hoja: cobrado</button>
      <button onClick={() => onSuccess([], [])}>hoja: solo un vale</button>
      <button onClick={() => onClose(true)}>hoja: cerrar sin respuesta</button>
      <button onClick={() => onClose()}>hoja: cerrar</button>
    </>
  ),
}));

import { Apartados } from './Apartados.web';

const dos = {
  id: 'a1', codigo: 'K7QM', producto_id: 'p1', producto: 'Dragón de brasas', unidades: 2, precio_cents: 1200, cliente_id: null,
  nombre: 'Dani Prueba', telefono: '600111222', estado: 'apartado', hasta: new Date(Date.now() + 86_400_000).toISOString(),
  cuando: new Date().toISOString(), en_stock: 2, libres: 0, a_la_venta: true,
};

function montar() {
  const p = { mostrar: vi.fn(), recargar: vi.fn(async () => null), onVendido: vi.fn() };
  const pantalla = () => (
    <Apartados
      tienda={{
        panel: { ajustes: { abierta: true, nombre: 'Tienda', nota: null, dias: 1, por_persona: 3 }, viva: true, marca: null, en_la_web: 1, apartados: [dos], ultimos: [] } as never,
        web: new Map(), error: '', recargar: p.recargar, ponerPanel: vi.fn(), cambiarWeb: vi.fn(),
      }}
      negocioId="n1" gestor agotadosEnLaWeb={[]} pedido={null} onPedido={vi.fn()} onOcupado={vi.fn()} onVendido={p.onVendido}
      onAjustes={vi.fn()} onPortal={vi.fn()} onCaja={vi.fn()} onVerTienda={null} mostrar={p.mostrar}
    />
  );
  const { rerender } = render(pantalla());
  return { ...p, repintar: () => rerender(pantalla()) };
}

/** Abre el apartado, va a cobrarlo y la hoja contesta. */
async function cobrar(contesta: string) {
  fireEvent.click(screen.getByText('K7QM'));
  fireEvent.click(screen.getByRole('button', { name: /^Cobrar / }));
  await act(async () => { fireEvent.click(screen.getByText(`hoja: ${contesta}`)); });
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(bd, { lineas: [{ ref_id: 'p1', cantidad: 2 }], cierre: null, cierres: [], aceptada: true });
});

describe('al volver de cobrar un apartado', () => {
  it('se cierra con su cobro', async () => {
    const { mostrar } = montar();
    await cobrar('cobrado');
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('Cobrado: 2 × Dragón de brasas, de Dani Prueba.'));
    expect(bd.cierres).toEqual([{ p_id: 'a1', p_como: 'vendido', p_cobro_id: 'cobro-1' }]);
  });

  it('si en el cobro no esta lo que aparto, sigue esperando', async () => {
    bd.lineas = [{ ref_id: 'otro', cantidad: 1 }];
    const { mostrar } = montar();
    await cobrar('cobrado');
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('Cobrado, pero sin Dragón de brasas: sigue apartado.'));
    expect(bd.cierres).toEqual([]);
  });

  it('sin red para cerrarlo, se recuerda y no se ofrece cobrarlo otra vez', async () => {
    bd.cierre = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
    const { mostrar, repintar } = montar();
    await cobrar('cobrado');
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('Cobrado. Se apuntará como recogido en cuanto vuelva la conexión.', { error: false }));
    repintar();
    fireEvent.click(screen.getByText('K7QM'));
    expect(screen.queryByRole('button', { name: /^Cobrar / })).toBeNull();
    expect(screen.getByRole('button', { name: 'Apuntarlo como recogido' })).toBeTruthy();
  });

  it('si ya lo habia cobrado otra caja, el aviso de los dos cobros se queda', async () => {
    bd.cierre = { data: { error: 'cerrado', estado: 'vendido' }, error: null };
    const { mostrar, repintar } = montar();
    await cobrar('cobrado');
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith(expect.stringMatching(/^Cobrado, pero .* Hay dos cobros/), { error: true }));
    repintar();
    expect(screen.getByText(/se ha cobrado dos veces/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByText(/se ha cobrado dos veces/)).toBeNull();
  });

  it('cerrado sin saber si se ha cobrado: se dice, y se vuelve a mirar', async () => {
    const { mostrar, recargar, onVendido } = montar();
    await cobrar('cerrar sin respuesta');
    expect(mostrar).toHaveBeenCalledWith('Puede que ya esté cobrado. Mira en Caja antes de repetirlo.', expect.objectContaining({ error: true }));
    expect(onVendido).toHaveBeenCalled();
    expect(recargar).toHaveBeenCalled();
    expect(bd.cierres).toEqual([]);
  });

  it('cerrar sin cobrar, o entregar solo un vale, no lo da por recogido', async () => {
    const { mostrar } = montar();
    await cobrar('cerrar');
    expect(mostrar).not.toHaveBeenCalled();
    await cobrar('solo un vale');
    expect(mostrar).toHaveBeenCalledWith('Hecho. 2 × Dragón de brasas sigue sin cobrar.');
    expect(bd.cierres).toEqual([]);
  });
});

it('sin aceptar la privacidad no se ve de quien es cada uno', () => {
  bd.aceptada = false;
  montar();
  expect(screen.queryByText('Dani Prueba')).toBeNull();
  expect(screen.queryByText('K7QM')).toBeNull();
  expect(screen.getByRole('button', { name: 'Aceptar y continuar' })).toBeTruthy();
});

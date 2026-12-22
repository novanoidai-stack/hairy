// El proveedor de Ajustes con su guardado real y la base de datos falsa. Hace falta aqui porque en
// la demo el guardado no se ejecuta, y contra produccion no se prueba: sin este test, nadie veria
// que se manda de verdad al tocar un ajuste.
import { useEffect, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bd = vi.hoisted(() => ({
  config: {} as Record<string, unknown> | null,
  upserts: [] as { negocio_id: string; config: Record<string, unknown> }[],
  updates: [] as Record<string, unknown>[],
  inserts: [] as Record<string, unknown>[],
  fallarUpsert: false,
  tienda: { abierta: true, nombre: 'Tienda', nota: null as string | null, dias: 1, por_persona: 3 },
  tiendaGuardada: [] as Record<string, unknown>[],
  tiendaDice: null as { error: string } | 'sin red' | null,
}));

vi.mock('@/lib/supabase', () => {
  const rpc = async (nombre: string, args?: { p_cambios?: Record<string, unknown> }) => {
    if (nombre === 'tienda_guardar') {
      if (bd.tiendaDice === 'sin red') return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
      if (bd.tiendaDice) return { data: bd.tiendaDice, error: null };
      bd.tiendaGuardada.push(args?.p_cambios ?? {});
      bd.tienda = { ...bd.tienda, ...args?.p_cambios };
    }
    return { data: { ajustes: { ...bd.tienda }, viva: true, marca: null, en_la_web: 0, apartados: [], ultimos: [] }, error: null };
  };
  const tabla = (nombre: string) => {
    const b: Record<string, unknown> = {};
    const encadenar = () => b;
    b.select = encadenar;
    b.eq = encadenar;
    b.order = encadenar;
    b.maybeSingle = async () => ({ data: nombre === 'negocio_config' ? { config: bd.config } : null, error: null });
    b.upsert = async (fila: { negocio_id: string; config: Record<string, unknown> }) => {
      if (bd.fallarUpsert) return { error: { message: 'sin red' } };
      bd.upserts.push(fila);
      bd.config = fila.config;
      return { error: null };
    };
    b.update = (cambios: Record<string, unknown>) => {
      bd.updates.push(cambios);
      return { eq: async () => ({ error: null }) };
    };
    b.insert = (fila: Record<string, unknown>) => {
      bd.inserts.push(fila);
      return { select: () => ({ single: async () => ({ data: { ...fila }, error: null }) }) };
    };
    return b;
  };
  return { supabase: { from: tabla, rpc }, IS_DEMO_MODE: false };
});
vi.mock('@/lib/reportarError', () => ({ reportarError: vi.fn() }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { AjustesProvider, useAjustes } from './AjustesContexto.web';

const perfil = { id: 'u1', negocio_id: 'n1', role: 'owner', nombre_negocio: 'Studio Norte', plan: 'estudio' } as never;

function Probador() {
  const a = useAjustes();
  return (
    <>
      <button onClick={() => a.poner('notifResenaActiva', false)}>interruptor</button>
      <button onClick={() => a.poner('email', '')}>vaciar correo</button>
      <button onClick={() => a.poner('notifRecordatorioHoras', '')}>borrar numero</button>
      <button onClick={() => a.ponerPortal({ color_acento: '#000000' })}>color</button>
      <span>modo:{a.cfg.confirmacionModo}</span>
      <span>solape:{a.cfg.solapamiento}</span>
    </>
  );
}

const montar = (portal: Record<string, unknown> | null = { negocio_id: 'n1', slug: 'norte' }) => render(
  <AjustesProvider perfil={perfil} configInicial={bd.config} portalInicial={portal as never} profesionalesIniciales={[]} ir={vi.fn()} foco={null}>
    <Probador />
  </AjustesProvider>,
);

function SeccionDeLaTienda() {
  const { cargar, cambiar, valores } = useAjustes().tienda;
  useEffect(() => { void cargar(); }, [cargar]);
  return valores ? <button onClick={() => cambiar({ abierta: false }, 0)}>tienda:{valores.abierta ? 'abierta' : 'cerrada'}</button> : null;
}

const enAjustes = (seccion: ReactNode) => (
  <AjustesProvider perfil={perfil} configInicial={bd.config} portalInicial={null} profesionalesIniciales={[]} ir={vi.fn()} foco={null}>{seccion}</AjustesProvider>
);

describe('AjustesProvider', () => {
  beforeEach(() => {
    bd.config = { presupuesto_reply_to: 'salon' };
    bd.upserts = [];
    bd.updates = [];
    bd.inserts = [];
    bd.fallarUpsert = false;
    bd.tienda = { abierta: true, nombre: 'Tienda', nota: null, dias: 1, por_persona: 3 };
    bd.tiendaGuardada = [];
    bd.tiendaDice = null;
  });

  it('enseña los defectos sin escribirlos', async () => {
    montar();
    expect(screen.getByText('modo:auto')).toBeTruthy();
    expect(screen.getByText('solape:siempre')).toBeTruthy();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(bd.upserts).toHaveLength(0);
  });

  it('tocar un interruptor escribe esa clave y conserva lo demas, sin defectos', async () => {
    montar();
    fireEvent.click(screen.getByText('interruptor'));
    await waitFor(() => expect(bd.upserts).toHaveLength(1));
    expect(bd.upserts[0].config).toEqual({ presupuesto_reply_to: 'salon', notifResenaActiva: false });
    expect(bd.upserts[0].negocio_id).toBe('n1');
    await waitFor(() => expect(screen.getByText('Guardado')).toBeTruthy());
  });

  it('un texto vacio se guarda', async () => {
    montar();
    fireEvent.click(screen.getByText('vaciar correo'));
    await waitFor(() => expect(bd.upserts).toHaveLength(1), { timeout: 1500 });
    expect(bd.upserts[0].config.email).toBe('');
  });

  it('un numero a medio escribir no se guarda', async () => {
    montar();
    fireEvent.click(screen.getByText('borrar numero'));
    await act(async () => { await new Promise((r) => setTimeout(r, 750)); });
    expect(bd.upserts).toHaveLength(0);
  });

  it('si falla lo dice y reintentar lo manda', async () => {
    bd.fallarUpsert = true;
    montar();
    fireEvent.click(screen.getByText('interruptor'));
    await waitFor(() => expect(screen.getByText('Reintentar')).toBeTruthy());
    bd.fallarUpsert = false;
    fireEvent.click(screen.getByText('Reintentar'));
    await waitFor(() => expect(bd.upserts).toHaveLength(1));
    expect(bd.upserts[0].config.notifResenaActiva).toBe(false);
  });

  it('el portal se escribe por columnas', async () => {
    montar();
    fireEvent.click(screen.getByText('color'));
    await waitFor(() => expect(bd.updates).toHaveLength(1), { timeout: 1500 });
    expect(bd.updates[0].color_acento).toBe('#000000');
    expect(bd.upserts).toHaveLength(0);
  });

  it('sin portal lo crea apagado antes de escribir', async () => {
    montar(null);
    fireEvent.click(screen.getByText('color'));
    await waitFor(() => expect(bd.updates).toHaveLength(1), { timeout: 1500 });
    expect(bd.inserts[0]).toMatchObject({ negocio_id: 'n1', slug: 'studio-norte', portal_activo: false });
  });

  it('al desmontar manda lo que estaba esperando', async () => {
    const { unmount } = montar();
    fireEvent.click(screen.getByText('color'));
    unmount();
    await waitFor(() => expect(bd.updates).toHaveLength(1));
  });

  it('la tienda: lo que falla al salir de su seccion se dice, y se guarda al volver la red', async () => {
    const { rerender } = render(enAjustes(<SeccionDeLaTienda />));
    bd.tiendaDice = 'sin red';
    fireEvent.click(await screen.findByText('tienda:abierta'));
    rerender(enAjustes(null));
    expect(await screen.findByText('Reintentar')).toBeTruthy();
    expect(bd.tiendaGuardada).toHaveLength(0);
    bd.tiendaDice = null;
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(bd.tiendaGuardada).toEqual([{ abierta: false }]));
    await waitFor(() => expect(screen.queryByText('Reintentar')).toBeNull());
  });

  it('la tienda: al volver a su seccion, lo que fallo se guarda antes de leer', async () => {
    const { rerender } = render(enAjustes(<SeccionDeLaTienda />));
    bd.tiendaDice = 'sin red';
    fireEvent.click(await screen.findByText('tienda:abierta'));
    rerender(enAjustes(null));
    await screen.findByText('Reintentar');
    bd.tiendaDice = null;
    rerender(enAjustes(<SeccionDeLaTienda />));
    await waitFor(() => expect(bd.tienda.abierta).toBe(false));
    expect(await screen.findByText('tienda:cerrada')).toBeTruthy();
  });

  it('la tienda: con un no del servidor vuelve lo que habia, y no hay nada que reintentar', async () => {
    render(enAjustes(<SeccionDeLaTienda />));
    bd.tiendaDice = { error: 'plan' };
    fireEvent.click(await screen.findByText('tienda:abierta'));
    expect(await screen.findByText('La tienda va con el plan Estudio.')).toBeTruthy();
    expect(screen.getByText('tienda:abierta')).toBeTruthy();
    expect(screen.queryByText('Reintentar')).toBeNull();
  });
});

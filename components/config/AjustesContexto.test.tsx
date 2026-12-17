// El proveedor de Ajustes con su guardado real y la base de datos falsa. Hace falta aqui porque en
// la demo el guardado no se ejecuta, y contra produccion no se prueba: sin este test, nadie veria
// que se manda de verdad al tocar un ajuste.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bd = vi.hoisted(() => ({
  config: {} as Record<string, unknown> | null,
  upserts: [] as { negocio_id: string; config: Record<string, unknown> }[],
  updates: [] as Record<string, unknown>[],
  inserts: [] as Record<string, unknown>[],
  fallarUpsert: false,
}));

vi.mock('@/lib/supabase', () => {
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
  return { supabase: { from: tabla }, IS_DEMO_MODE: false };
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

describe('AjustesProvider', () => {
  beforeEach(() => {
    bd.config = { presupuesto_reply_to: 'salon' };
    bd.upserts = [];
    bd.updates = [];
    bd.inserts = [];
    bd.fallarUpsert = false;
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
});

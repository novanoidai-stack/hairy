import { test, expect } from '@playwright/test';

// E2E del portal publico de reservas.
//
// Contexto: en agosto de 2026 el portal estaba roto de tres formas a la vez:
// no se podia elegir dia ni hora (los efectos de carga seguian atados al step
// machine de un asistente que ya no existia, asi que disponibilidad_publica no
// se llamaba nunca), 82 elementos se recortaban en movil, y el bloque de
// resenas era un mock con numeros inventados.
//
// Esta suite valida:
//   - Tier 1: Carga de servicios, RPCs de disponibilidad, horas reservables, resenas reales.
//   - Tier 2: Vistas moviles compactas (360px, 375px, 390px) sin overflow horizontal ni squashing.
//   - Tier 3: Huecos de exposicion quimica (en_reposo, reposo_disponible_min).
//   - Tier 4: Cloudflare Turnstile captcha y flujo completo de reserva.
//   - Tier 5: los finales que no son «confirmada» y los casos que rompen una reserva: sin huecos,
//     salon cerrado, enlace roto, hora que se ocupa, sin red, telefono mal escrito, senal.
//
// Desde noviembre el portal es una pagina propia en web/portal, una pregunta cada vez, y no carga
// el JavaScript de la app: el test 20 lo vigila.

const SLUG = 'demo';
const RUTA = `/app/r/${SLUG}`;

const mockPortalInfo = {
  negocio: {
    slug: 'demo',
    nombre: 'Salon Mecha Studio Demo',
    logo_url: null,
    direccion: 'Calle Mayor 10',
    telefono: '690792975',
    web: null,
    ciudad: 'Madrid',
    idioma: 'es',
    mostrar_precios: 'catalogo',
    color_acento: '#f4501e',
    fondo_portal_url: null,
  },
  servicios: [
    {
      // UUID valido a proposito: el portal manda este id tal cual a
      // portal_dias_disponibles(p_servicio_id uuid). Con 's1' la RPC reventaba
      // con 22P02 y el flujo se paraba antes de pedir disponibilidad_publica.
      id: '11111111-1111-1111-1111-111111111111',
      nombre: 'Corte caballero',
      descripcion: 'Corte clásico o degradado',
      precio: 20,
      duracion: 30,
      categoria_id: 'c1',
      categoria_nombre: 'Peluquería',
      categoria_color: '#f4501e',
      prepago: false,
      foto_url: null,
    },
  ],
  profesionales: [
    {
      id: '00000000-0000-0000-0000-000000000001',
      nombre: 'Laura Martinez',
      color: '#f4501e',
    },
  ],
};

const PRO = '00000000-0000-0000-0000-000000000001';

function hueco(slot: string, extra: Record<string, unknown> = {}) {
  return { profesional_id: PRO, profesional_nombre: 'Laura Martinez', slot, en_reposo: false, reposo_disponible_min: null, ...extra };
}

async function json(page: any, patron: string, cuerpo: unknown, status = 200) {
  await page.route(patron, (route: any) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) }));
}

// Dia y horas de mentira: lo que se comprueba aqui es el portal, no la agenda de la demo.
async function conHoras(page: any, horas?: unknown[]) {
  const hoy = new Date().toISOString().split('T')[0];
  await json(page, '**/rest/v1/rpc/portal_dias_disponibles*', [{ dia: hoy }]);
  await json(page, '**/rest/v1/rpc/disponibilidad_publica*', horas ?? [hueco(`${hoy}T10:00:00.000Z`), hueco(`${hoy}T10:30:00.000Z`), hueco(`${hoy}T11:00:00.000Z`)]);
  await json(page, '**/rest/v1/rpc/sugerencias_portal*', []);
  return hoy;
}

async function abrirYElegirServicio(page: any, servicio: RegExp = /Corte caballero|Corte/i) {
  await page.goto(RUTA, { waitUntil: 'domcontentloaded' });
  const boton = page.locator('button').filter({ hasText: servicio }).first();
  await boton.waitFor({ timeout: 15000 });
  await boton.click();
}

async function hastaDatos(page: any) {
  await abrirYElegirServicio(page);
  await page.locator('.hora').first().click();
  await page.getByRole('heading', { name: /A nombre/ }).waitFor();
}

async function rellenar(page: any, telefono = '612345678') {
  await page.getByLabel('Nombre y apellidos').fill('Laura Gómez');
  await page.getByLabel('Móvil').fill(telefono);
  await page.locator('.rp-consent input').check({ force: true });
}

const confirmar = (page: any) => page.getByRole('button', { name: 'Confirmar cita' }).click();

const citaCreada = (extra: Record<string, unknown> = {}) => ({
  cita_id: '00000000-0000-0000-0000-000000000099',
  cliente_id: '00000000-0000-0000-0000-000000000088',
  estado: 'confirmada',
  deposito_requerido: false,
  deposito_importe: 0,
  inicio: '2026-12-01T11:00:00.000Z',
  fin: '2026-12-01T11:30:00.000Z',
  ...extra,
});

test.describe('Portal de reservas — Public Booking E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    await json(page, '**/rest/v1/rpc/portal_info*', mockPortalInfo);
    await page.route('**/challenges.cloudflare.com/**', (route: any) => route.abort());
  });

  // --- Tier 1: Feature Coverage ---
  test('1. Al elegir servicio se piden dias y horas al servidor', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await conHoras(page);
    const rpc: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('/rest/v1/rpc/')) rpc.push(u.split('/rpc/')[1].split('?')[0]);
    });

    await abrirYElegirServicio(page, /Corte caballero|Corte/i);

    await expect
      .poll(() => rpc.filter((c) => c.startsWith('disponibilidad_publica')).length, { timeout: 20000 })
      .toBeGreaterThan(0);
    expect(rpc.some((c) => c.startsWith('portal_dias_disponibles'))).toBe(true);
  });

  test('2. Se pintan horas reservables', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await conHoras(page);
    await abrirYElegirServicio(page, /Corte caballero|Corte/i);
    // El dia se autoselecciona al primero con disponibilidad real.
    const horas = page.locator('button').filter({ hasText: /^\d{1,2}:\d{2}/ });
    await expect(horas.first()).toBeVisible({ timeout: 20000 });
    expect(await horas.count()).toBe(3);
  });

  test('3. Sin mojibake y sin tipografia serif', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(RUTA, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Qué te hacemos/ }).waitFor();

    const texto = await page.locator('body').innerText();
    expect(texto).not.toMatch(/â€|Ã¡|Â¡|â‚¬|Ã©/);

    const conSerif = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll('*')).filter((e) =>
          getComputedStyle(e).fontFamily.includes('Instrument Serif')
        ).length
    );
    expect(conSerif).toBe(0);
  });

  test('4. Las resenas son las reales, no un mock inventado', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(RUTA, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Qué te hacemos/ }).waitFor();

    const texto = await page.locator('body').innerText();
    expect(texto).not.toContain('Cliente feliz');
    expect(texto).not.toContain('Servicio x');
    expect(texto).not.toContain('182');
    expect(texto).not.toContain('4.9');
  });

  test('5. Ningun campo mecha_ viaja al portal publico', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/rpc/resenas_publicas'),
      { timeout: 20000 }
    );
    await page.goto(RUTA, { waitUntil: 'domcontentloaded' });
    const res = await responsePromise;
    const cuerpo = await res.text();
    expect(cuerpo).not.toContain('mecha_');
  });

  test('6. Sin resenas no se inventa una nota ni un total', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route('**/rest/v1/rpc/resenas_publicas', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
    );
    await page.goto(RUTA, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Qué te hacemos/ }).waitFor();

    const texto = await page.locator('body').innerText();
    expect(texto).not.toContain('182');
    expect(texto).not.toContain('4.9');
    expect(texto).not.toContain('opiniones');
  });

  // --- Tier 2: Boundary & Corner Cases (360px, 375px, 390px Viewports) ---
  const mobileDevices = [
    { name: 'Galaxy S8 (360x740)', width: 360, height: 740 },
    { name: 'iPhone SE (375x812)', width: 375, height: 812 },
    { name: 'iPhone 14 Pro (390x844)', width: 390, height: 844 },
  ];

  for (const dev of mobileDevices) {
    test(`7. Mobile Viewport Zero Clipping & Step 4 Stacked Layout — ${dev.name}`, async ({ page }) => {
      await page.setViewportSize({ width: dev.width, height: dev.height });
      await conHoras(page);
      await abrirYElegirServicio(page, /Corte caballero|Corte/i);
      await page.locator('.hora').first().waitFor();

      // Verify no clipped elements
      const recortados = await page.evaluate(() => {
        const malos: string[] = [];
        document.querySelectorAll('*').forEach((e) => {
          const el = e as HTMLElement;
          if (el.scrollWidth <= el.clientWidth + 2) return;
          const ox = getComputedStyle(el).overflowX;
          if (ox === 'auto' || ox === 'scroll') return; // carruseles legitimos
          malos.push(
            `${el.tagName} cw=${el.clientWidth} sw=${el.scrollWidth} :: ${(el.innerText || '')
              .slice(0, 40)
              .replace(/\n/g, '|')}`
          );
        });
        return malos;
      });

      expect(recortados, `Elementos recortados en ${dev.name}:\n${recortados.join('\n')}`).toHaveLength(0);

      const doc = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ]);
      expect(doc[0]).toBeLessThanOrEqual(doc[1] + 2);
    });
  }

  test('7b. A 360x740 se ve el primer servicio sin hacer scroll (H-6.3)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(RUTA, { waitUntil: 'domcontentloaded' });
    const fila = page.locator('.fila').first();
    await fila.waitFor();
    const caja = await fila.boundingBox();
    expect(caja!.y + caja!.height).toBeLessThanOrEqual(740);
  });

  // --- Tier 3: Chemical Rest Breakdown (Huecos de exposicion quimica) ---
  test('8. Un hueco de reposo se marca y explica los minutos libres', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const today = new Date().toISOString().split('T')[0];
    await conHoras(page, [hueco(`${today}T11:00:00.000Z`, { en_reposo: true, reposo_disponible_min: 30 })]);

    await abrirYElegirServicio(page, /Corte caballero|Corte/i);
    const boton = page.getByTitle(/hueco entre servicios.*30 min libres/i).first();
    await expect(boton).toBeVisible({ timeout: 20000 });
    await expect(boton).toHaveAttribute('title', /Hueco Express/);
    await expect(page.getByText(/Hueco Express: una hora libre entre dos citas/)).toBeVisible();
  });

  test('8b. A la misma hora gana quien esta libre, no el reposo', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const today = new Date().toISOString().split('T')[0];
    await conHoras(page, [
      hueco(`${today}T11:00:00.000Z`, { en_reposo: true, reposo_disponible_min: 30, profesional_nombre: 'Ana' }),
      hueco(`${today}T11:00:00.000Z`, { profesional_nombre: 'Bea' }),
    ]);
    await abrirYElegirServicio(page);
    await expect(page.locator('.hora')).toHaveCount(1);
    await expect(page.locator('.hora-express')).toHaveCount(0);
  });

  // --- Tier 4: Cloudflare Turnstile Captcha & Complete Booking Flow ---
  test('9. El token del captcha llega a la reserva', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      let cb: (t: string) => void = () => {};
      (window as any).turnstile = {
        render: (_c: unknown, params: { callback: (t: string) => void }) => {
          cb = params.callback;
          return 'widget-id-mock-1';
        },
        execute: () => setTimeout(() => cb('mock-turnstile-token-12345'), 10),
        reset: () => {},
        remove: () => {},
      };
    });
    await conHoras(page);
    await json(page, '**/functions/v1/validate-captcha', { ok: true, captcha_token: 'token-de-un-solo-uso' });
    let enviado: Record<string, unknown> | null = null;
    await page.route('**/rest/v1/rpc/crear_cita_publica*', async (route: any) => {
      enviado = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(citaCreada()) });
    });

    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await page.getByRole('heading', { name: 'Reserva confirmada' }).waitFor({ timeout: 15000 });
    expect(enviado!.p_captcha_token).toBe('token-de-un-solo-uso');
    expect(enviado!.p_telefono).toBe('+34612345678');
  });

  test('10. Pantalla de éxito incluye Google/Apple Calendar, aviso WhatsApp y enlace a gestión de cita', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const today = new Date().toISOString().split('T')[0];
    await conHoras(page, [hueco(`${today}T11:00:00.000Z`, { en_reposo: true, reposo_disponible_min: 30 })]);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada());

    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);

    await expect(page.getByRole('heading', { name: 'Reserva confirmada' })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('text=Te enviamos la confirmación por WhatsApp')).toBeVisible();
    await expect(page.locator('text=Añadir a Google Calendar')).toBeVisible();
    await expect(page.locator('text=Añadir a Apple Calendar')).toBeVisible();
    const gestion = page.locator('text=Gestionar o cancelar mi cita');
    await expect(gestion).toBeVisible();
    // El telefono no viaja en la URL: acaba en logs y en el historial.
    expect(await gestion.getAttribute('href')).not.toContain('612345678');
  });

  // --- Tier 5: Lo que no es «confirmada» y lo que rompe una reserva ---
  test('11. Sin senal y con confirmacion manual, no se dice «confirmada»', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada({ estado: 'pendiente' }));
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByRole('heading', { name: 'Solicitud enviada' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/El salón te la confirma por WhatsApp/)).toBeVisible();
    await expect(page.locator('body')).not.toContainText('confirmada');
  });

  test('11b. Una solicitud sin confirmar no se apunta aun en el calendario', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada({ estado: 'pendiente' }));
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByRole('heading', { name: 'Solicitud enviada' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Añadir a Google Calendar')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Gestionar o cancelar mi cita' })).toBeVisible();
  });

  test('12. Con senal pendiente se paga desde aqui y no se dice «confirmada»', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada({ estado: 'pendiente', deposito_requerido: true, deposito_importe: 10, pago_token: 'tok123' }));
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByRole('heading', { name: 'Falta la señal' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('link', { name: /Pagar 10/ })).toHaveAttribute('href', '/app/pago/tok123');
    await expect(page.getByText(/Tienes 15 minutos/)).toBeVisible();
  });

  test('13. Con senal y sin enlace de pago se avisa de que llega por WhatsApp', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada({ estado: 'pendiente', deposito_requerido: true, deposito_importe: 10 }));
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByText(/enlace de pago por WhatsApp/)).toBeVisible({ timeout: 15000 });
  });

  test('14. Un salon que no cobra senal dice que se paga alli', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await hastaDatos(page);
    await expect(page.getByText('Pagas en el salón el día de la cita.')).toBeVisible();
  });

  test('15. Un servicio con senal lo avisa antes de confirmar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const conSenal = JSON.parse(JSON.stringify(mockPortalInfo));
    conSenal.servicios[0].prepago = true;
    await json(page, '**/rest/v1/rpc/portal_info*', conSenal);
    await conHoras(page);
    await hastaDatos(page);
    await expect(page.getByText(/pide una señal/)).toBeVisible();
  });

  test('16. Sin huecos se ofrece la lista de espera y llamar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await json(page, '**/rest/v1/rpc/portal_dias_disponibles*', []);
    await json(page, '**/rest/v1/rpc/sugerencias_portal*', []);
    await abrirYElegirServicio(page);
    await expect(page.getByText('No hay horas libres')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Llamar al salón' })).toBeVisible();
    await page.getByRole('button', { name: 'Avisarme' }).click();
    await expect(page.getByRole('heading', { name: /Te avisamos/ })).toBeVisible();

    let enviado: Record<string, unknown> | null = null;
    await page.route('**/rest/v1/rpc/lista_espera_unirse_publica', async (route: any) => {
      enviado = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    await page.getByLabel('Nombre y apellidos').fill('Laura Gómez');
    await page.getByLabel('Móvil').fill('612345678');
    await page.locator('.casilla input').check({ force: true });
    await page.getByRole('button', { name: 'Avisarme' }).click();
    await expect(page.getByRole('heading', { name: 'Estás en la lista' })).toBeVisible();
    expect(enviado!.p_telefono).toBe('+34612345678');
    expect(enviado!.p_consentimiento_datos).toBe(true);
  });

  test('17. Salon cerrado: lo dice y deja llamar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const cerrado = JSON.parse(JSON.stringify(mockPortalInfo));
    cerrado.negocio.suscripcion_activa = false;
    cerrado.servicios = [];
    cerrado.profesionales = [];
    await json(page, '**/rest/v1/rpc/portal_info*', cerrado);
    await page.goto(RUTA);
    await expect(page.getByRole('heading', { name: /reservas online están cerradas/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Llamar al salón' })).toHaveAttribute('href', 'tel:690792975');
  });

  test('18. Enlace roto: no se queda en blanco', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/rest/v1/rpc/portal_info*', (route: any) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
    await page.goto('/app/r/no-existe-este-salon');
    await expect(page.getByRole('heading', { name: 'Este enlace no funciona' })).toBeVisible();
  });

  test('18b. Sin red al abrir: se dice y se puede reintentar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.unroute('**/rest/v1/rpc/portal_info*');
    let cortar = true;
    await page.route('**/rest/v1/rpc/portal_info*', (route: any) => (cortar ? route.abort() : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockPortalInfo) })));
    await page.goto(RUTA);
    await expect(page.getByRole('heading', { name: /No hemos podido cargar/ })).toBeVisible();
    cortar = false;
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('heading', { name: /Qué te hacemos/ })).toBeVisible();
  });

  test('19. La hora se ocupa al confirmar: se vuelve a elegir sin perder lo escrito', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', { code: 'P0001', message: 'El hueco ya esta ocupado' }, 400);
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByRole('heading', { name: /Cuándo/ })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Alguien acaba de reservar esa hora/)).toBeVisible();
    await expect(page.getByText('Las más cercanas')).toBeVisible();

    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada());
    await page.locator('.hora').first().click();
    await expect(page.getByLabel('Nombre y apellidos')).toHaveValue('Laura Gómez');
    await expect(page.getByLabel('Móvil')).toHaveValue('612 345 678');
  });

  test('19a. Si una hora desaparece mientras mira otra app, al volver ya no se ofrece', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hoy = await conHoras(page);
    await abrirYElegirServicio(page);
    await expect(page.locator('.hora')).toHaveCount(3);
    await page.unroute('**/rest/v1/rpc/disponibilidad_publica*');
    await json(page, '**/rest/v1/rpc/disponibilidad_publica*', [hueco(`${hoy}T10:30:00.000Z`)]);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('.hora')).toHaveCount(1);
  });

  test('19a2. Se ve la fecha entera del dia elegido', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hoy = await conHoras(page);
    await abrirYElegirServicio(page);
    const fecha = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${hoy}T12:00:00Z`)).replace(',', '');
    await expect(page.locator('.dia-elegido')).toHaveText(fecha.charAt(0).toUpperCase() + fecha.slice(1));
  });

  test('19b. Doble pulsacion: solo sale una reserva', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    let llamadas = 0;
    await page.route('**/rest/v1/rpc/crear_cita_publica*', async (route: any) => {
      llamadas += 1;
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(citaCreada()) });
    });
    await hastaDatos(page);
    await rellenar(page);
    const boton = page.getByRole('button', { name: 'Confirmar cita' });
    await boton.dblclick();
    await page.getByRole('heading', { name: 'Reserva confirmada' }).waitFor({ timeout: 15000 });
    expect(llamadas).toBe(1);
  });

  test('19c. Se corta la red al guardar: si luego dice ocupado, puede ser su propia cita', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await page.route('**/rest/v1/rpc/crear_cita_publica*', (route: any) => route.abort());
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByText(/Se ha cortado la conexión/)).toBeVisible({ timeout: 15000 });

    await page.unroute('**/rest/v1/rpc/crear_cita_publica*');
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', { code: 'P0001', message: 'El hueco ya esta ocupado' }, 400);
    await confirmar(page);
    await expect(page.getByText(/Puede que tu reserva ya esté hecha/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: /A nombre/ })).toBeVisible();
  });

  test('19d. Un error de SQL nunca llega a la clienta', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', { code: '23P01', message: 'conflicting key value violates exclusion constraint' }, 409);
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByText(/No hemos podido completar la reserva/)).toBeVisible({ timeout: 15000 });
    await expect(page.locator('body')).not.toContainText('exclusion');
  });

  test('19e. Telefono mal escrito: lo dice y no reserva', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    let llamadas = 0;
    await page.route('**/rest/v1/rpc/crear_cita_publica*', async (route: any) => {
      llamadas += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(citaCreada()) });
    });
    await hastaDatos(page);
    await rellenar(page, '6123');
    await confirmar(page);
    await expect(page.getByText(/Revisa el móvil/)).toBeVisible();
    expect(llamadas).toBe(0);
  });

  test('19f. Sin aceptar la privacidad no se reserva, y el enlace a la politica existe', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await hastaDatos(page);
    await page.getByLabel('Nombre y apellidos').fill('Laura Gómez');
    await page.getByLabel('Móvil').fill('612345678');
    await confirmar(page);
    await expect(page.getByText(/Acepta la política de privacidad/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'política de privacidad' })).toHaveAttribute('href', '/privacidad.html');
  });

  test('19g. Una nota pide su permiso de datos de salud (H-10.5)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    let llamadas = 0;
    await page.route('**/rest/v1/rpc/crear_cita_publica*', async (route: any) => {
      llamadas += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(citaCreada()) });
    });
    await hastaDatos(page);
    await rellenar(page);
    await page.getByText('Añadir correo o una nota').click();
    await page.getByLabel('Nota para el salón (opcional)').fill('Alergia a la PPD');
    await confirmar(page);
    await expect(page.getByText(/Marca la casilla o borra la nota/)).toBeVisible();
    expect(llamadas).toBe(0);
  });

  // --- Tier 6: que siga siendo ligero y del salon ---
  test('20. El portal no carga el JavaScript de la app', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const peticiones: string[] = [];
    page.on('request', (r) => peticiones.push(r.url()));
    await page.goto(RUTA, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Qué te hacemos/ }).waitFor();
    expect(peticiones.filter((u) => u.includes('/_expo/'))).toHaveLength(0);
    const html = await (await page.request.get(RUTA)).text();
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/); // sin scripts en linea
  });

  test('21. Manda el color del salon, y sin color propio va en tinta', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const color = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acento').trim());
    await page.goto(RUTA);
    await page.getByRole('heading', { name: /Qué te hacemos/ }).waitFor();
    expect((await color()).toLowerCase()).toBe('#1d1d1f');

    const conColor = JSON.parse(JSON.stringify(mockPortalInfo));
    conColor.negocio.color_acento = '#7a1f3d';
    await json(page, '**/rest/v1/rpc/portal_info*', conColor);
    await page.reload();
    await expect.poll(color).toBe('#7a1f3d');
  });

  test('22. Mecha no aparece en lo que ve la clienta', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const salon = JSON.parse(JSON.stringify(mockPortalInfo));
    salon.negocio.nombre = 'Peluquería Ana';
    await json(page, '**/rest/v1/rpc/portal_info*', salon);
    await conHoras(page);
    await page.goto(RUTA);
    await page.getByRole('heading', { name: /Qué te hacemos/ }).waitFor();
    await expect(page.locator('body')).not.toContainText('Mecha');
    expect(await page.title()).toBe('Peluquería Ana');
  });

  test('23. Atras del movil recorre los pasos sin perder la eleccion', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await hastaDatos(page);
    await page.goBack();
    await expect(page.getByRole('heading', { name: /Cuándo/ })).toBeVisible();
    await expect(page.locator('.hora[aria-pressed="true"]')).toHaveCount(1);
  });

  test('23b. En escritorio tambien hay un boton para volver', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await conHoras(page);
    await hastaDatos(page);
    await page.getByRole('button', { name: 'Atrás' }).filter({ visible: true }).click();
    await expect(page.getByRole('heading', { name: /Cuándo/ })).toBeVisible();
  });

  test('23c. Si Cloudflare pide la casilla se explica que hacer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      (window as any).turnstile = {
        render: (_c: unknown, params: Record<string, () => void>) => {
          (window as any).__retoTurnstile = params['before-interactive-callback'];
          return 'widget';
        },
        execute: () => setTimeout(() => (window as any).__retoTurnstile(), 10),
        reset: () => {},
      };
    });
    await conHoras(page);
    await hastaDatos(page);
    await rellenar(page);
    await confirmar(page);
    await expect(page.getByText(/marca la casilla de abajo/)).toBeVisible();
  });

  test('24. Recargar a medias no pierde lo elegido', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await hastaDatos(page);
    await page.getByLabel('Nombre y apellidos').fill('Laura Gómez');
    await page.reload();
    await expect(page.getByRole('heading', { name: /A nombre/ })).toBeVisible();
    await expect(page.getByLabel('Nombre y apellidos')).toHaveValue('Laura Gómez');
  });

  test('25. Anadir un extra no borra la hora elegida (H-14.2)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/sugerencias_portal*', [{ id: '22222222-2222-2222-2222-222222222222', nombre: 'Secado', descripcion: null, precio: 12, duracion_min: 30, prepago: false, motivo: 'manual' }]);
    await abrirYElegirServicio(page);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.locator('.hora').first().click();
    await page.getByRole('heading', { name: /A nombre/ }).waitFor();
    await page.goBack();
    await page.goBack();
    await page.getByRole('button', { name: /Añadir Secado/ }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('.hora[aria-pressed="true"]')).toHaveCount(1);
  });

  test('26. Los enlaces viejos de resena siguen funcionando', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${RUTA}?action=review`);
    await expect(page).toHaveURL(/\/app\/resena\/demo/);
    await expect(page.getByRole('heading', { name: /Qué tal tu visita/ })).toBeVisible();
  });

  test('27. Gestion de la cita: pendiente del salon no se vende como confirmada', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await json(page, '**/rest/v1/rpc/negocio_contacto_publico', { ok: true, nombre: 'Peluquería Ana', slug: 'demo' });
    await json(page, '**/rest/v1/rpc/cita_publica', {
      ok: true, cita_id: 'x', estado: 'pendiente', servicio: 'Corte', servicio_id: 'a', profesional: 'Ana', inicio: '2030-01-01T10:00:00Z', fin: '2030-01-01T10:30:00Z',
      salon: 'Peluquería Ana', slug: 'demo', es_oferta_espera: false, deposito_requerido: false, deposito_pagado: false, cancelable: true, cancelacion_horas: 24, fuera_de_plazo: false,
    });
    await page.goto('/app/cita/00000000-0000-0000-0000-000000000099?s=demo');
    await page.getByLabel('Móvil').fill('612345678');
    await page.getByRole('button', { name: 'Ver mi cita' }).click();
    await expect(page.getByRole('heading', { name: /Pendiente de confirmar por el salón/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelar cita' })).toBeVisible();
  });

  test('28. Pago: dice hasta cuando cancelar (H-10.6) y avisa si el salon no tiene pasarela', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await json(page, '**/rest/v1/rpc/pago_info_publica', {
      ok: true, tipo: 'senal', salon: 'Peluquería Ana', logo_url: null, servicio: 'Corte', inicio: '2030-01-10T10:00:00Z', importe_cents: 1000,
      estado: 'pendiente', cobrada: false, senal_pagada: false, fianza: false, cancelacion_horas: 24,
    });
    await json(page, '**/functions/v1/crear-checkout-senal', { error: 'pasarela_no_configurada' }, 409);
    await page.goto('/app/pago/token-de-prueba');
    await expect(page.getByText(/Puedes cancelar hasta el/)).toBeVisible();
    await page.getByRole('button', { name: /Pagar 10/ }).click();
    await expect(page.getByText(/no tiene activado el pago online/)).toBeVisible();
  });

  test('28b. En ingles, todo el flujo va en ingles', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const ingles = JSON.parse(JSON.stringify(mockPortalInfo));
    ingles.negocio.idioma = 'en';
    await json(page, '**/rest/v1/rpc/portal_info*', ingles);
    await conHoras(page);
    await json(page, '**/rest/v1/rpc/crear_cita_publica*', citaCreada());
    await page.goto(RUTA);
    await expect(page.getByRole('heading', { name: 'What can we do for you?' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    await page.locator('.fila').first().click();
    await expect(page.getByRole('heading', { name: 'When?' })).toBeVisible();
    await page.locator('.hora').first().click();
    await page.getByLabel('Full name').fill('Jane Smith');
    await page.getByLabel('Mobile').fill('+447911123456');
    await page.locator('.rp-consent input').check({ force: true });
    await page.getByRole('button', { name: 'Confirm appointment' }).click();
    await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('body')).not.toContainText('Reserva');
  });

  test('29. Grupo: cada persona con su profesional y una hora comun', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const dos = JSON.parse(JSON.stringify(mockPortalInfo));
    dos.profesionales.push({ id: '00000000-0000-0000-0000-000000000002', nombre: 'Marta', color: '#000000' });
    await json(page, '**/rest/v1/rpc/portal_info*', dos);
    const hoy = new Date().toISOString().split('T')[0];
    await json(page, '**/rest/v1/rpc/portal_dias_disponibles*', [{ dia: hoy }]);
    await json(page, '**/rest/v1/rpc/disponibilidad_publica*', [
      hueco(`${hoy}T11:00:00.000Z`),
      hueco(`${hoy}T11:00:00.000Z`, { profesional_id: '00000000-0000-0000-0000-000000000002', profesional_nombre: 'Marta' }),
    ]);
    let enviado: { p_asistentes: { profesional_id: string }[] } | null = null;
    await page.route('**/rest/v1/rpc/crear_cita_publica_grupo', async (route: any) => {
      enviado = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, grupo_id: 'g', cliente_id: 'c', total: 2, citas: [], inicio: `${hoy}T11:00:00.000Z` }) });
    });
    await page.goto(RUTA);
    await page.getByRole('button', { name: /Venís varias/ }).click();
    await page.getByLabel('Nombre', { exact: true }).nth(0).fill('Ana');
    await page.getByLabel('Nombre', { exact: true }).nth(1).fill('Bea');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.locator('.hora').first().click();
    await page.getByLabel('Nombre y apellidos').fill('Ana López');
    await page.getByLabel('Móvil').fill('612345678');
    await page.locator('.casilla input').check({ force: true });
    await page.getByRole('button', { name: 'Confirmar grupo' }).click();
    await expect(page.getByRole('heading', { name: 'Reserva de grupo confirmada' })).toBeVisible({ timeout: 15000 });
    const profs = enviado!.p_asistentes.map((a) => a.profesional_id);
    expect(new Set(profs).size).toBe(2);
  });

  // Los enlaces ya repartidos van a www. Con direccion propia se sigue alli, y al limpiar la barra antes
  // de saltar se perdia el servicio que traian.
  test('30. Un enlace de siempre sigue en la direccion del negocio sin perder lo que traia', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const conWeb = JSON.parse(JSON.stringify(mockPortalInfo));
    conWeb.negocio.marca = { slug: 'demo', nombre: conWeb.negocio.nombre, dominio: 'ejemplo.mechaa.es', paginas: {} };
    await json(page, '**/rest/v1/rpc/portal_info*', conWeb);
    await conHoras(page);
    // Las dos direcciones las sirve el servidor de aqui.
    await page.route(/^https:\/\/(www|ejemplo)\.mechaa\.es\//, async (route: any) => {
      const { pathname } = new URL(route.request().url());
      await route.fulfill({ response: await page.request.get(`${baseURL}${pathname === '/reservar' ? RUTA : pathname}`, { headers: { 'accept-encoding': 'identity' } }) });
    });
    await page.goto(`https://www.mechaa.es${RUTA}?servicio=${conWeb.servicios[0].id}&amigo=AB12`);
    await expect(page).toHaveURL('https://ejemplo.mechaa.es/reservar?amigo=AB12');
    await expect(page.locator('.hora').first()).toBeVisible();
  });
});

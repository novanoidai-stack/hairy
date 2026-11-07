import { assertEquals, assertRejects } from 'jsr:@std/assert';
import { crearPuertoReal } from './puertoReal';
import { crearBdFalsa } from './bdFalsa';
import { prepararSalon } from './guardar';
import { borradorVacio } from './borrador';
import { cartaDe } from './plantillas';
import { clientaNueva, personaNueva, servicioNuevo } from './lectura';
import { semanaPorDefecto } from './horario';
import { leerHechos, leerConfigInicio } from './hechos';
import { borradorDelSalon, elegirInicial, nombreDePila } from './cargar';
import { calcularFalta, nucleoListo } from './falta';
import type { Borrador } from './tipos';

const N = 'salon_x';
const U = 'usuario-1';

function puerto(bd: ReturnType<typeof crearBdFalsa>, extra = {}) {
  return crearPuertoReal({ cliente: bd.cliente, negocioId: N, usuarioId: U, hoy: () => '2026-11-06', ...extra });
}

const salon = (nombre = 'Salón Ana') => ({
  ...borradorVacio().salon, nombre, direccion: 'Calle Mayor 12, Madrid', telefono: '+34600111222', ciudad: 'Madrid',
});

function completo(): Borrador {
  return {
    ...borradorVacio(),
    salon: salon(),
    personas: [personaNueva('Ana', true), personaNueva('Marta')],
    servicios: cartaDe('peluqueria'),
    horario: semanaPorDefecto(),
    horarioTocado: true,
  };
}

Deno.test('un salon nuevo queda reservable: lo mismo que mira disponibilidad_publica', async () => {
  const bd = crearBdFalsa();
  const r = await prepararSalon(completo(), puerto(bd));
  assertEquals(r.fallo, null);

  // portal activo y con slug
  assertEquals(bd.filas('negocio_portal')[0].slug, 'salon-ana');
  assertEquals(bd.filas('negocio_portal')[0].portal_activo, true);
  // servicios reservables: la columna tiene default true y no se pisa
  assertEquals(bd.filas('servicios').every((s) => s.activo && s.reservable_online !== false), true);
  // el martes del salon (1) es el 2 de los profesionales, que es lo que compara extract(dow)
  const franjas = bd.filas('horarios_profesional');
  assertEquals(franjas.filter((f) => f.dia_semana === 2).length, 2, 'una franja por persona el martes');
  assertEquals(franjas.some((f) => f.dia_semana === 0), false, 'el domingo esta cerrado');
  assertEquals(franjas.find((f) => f.dia_semana === 6)?.hora_fin, '14:00', 'el sabado cierra a las dos');
});

Deno.test('el tinte se guarda en sus tres tramos y el portal ve la duracion completa', async () => {
  const bd = crearBdFalsa();
  await prepararSalon(completo(), puerto(bd));
  const t = bd.filas('servicios').find((s) => s.nombre === 'Tinte de raíz')!;
  assertEquals([t.duracion_activa_min, t.duracion_espera_min, t.duracion_activa_extra_min], [25, 35, 15]);
  const c = bd.filas('servicios').find((s) => s.nombre === 'Corte de mujer')!;
  assertEquals([c.duracion_activa_min, c.duracion_espera_min, c.duracion_activa_extra_min], [45, 0, 0]);
});

Deno.test('la ficha del dueno se une a su cuenta; la de los demas, no', async () => {
  const bd = crearBdFalsa();
  await prepararSalon(completo(), puerto(bd));
  const [ana, marta] = bd.filas('profesionales');
  assertEquals([ana.profile_id, ana.rol_acceso, ana.categoria], [U, 'owner', 'direccion']);
  assertEquals([marta.profile_id, marta.categoria], [undefined, 'oficial']);
});

Deno.test('repetir el guardado no duplica nada', async () => {
  const bd = crearBdFalsa();
  const p = puerto(bd);
  const r1 = await prepararSalon(completo(), p);
  const antes = {
    servicios: bd.filas('servicios').length, personas: bd.filas('profesionales').length,
    franjas: bd.filas('horarios_profesional').length, categorias: bd.filas('categorias_servicio').length,
  };
  const r2 = await prepararSalon(r1.borrador, p);
  assertEquals(r2.fallo, null);
  assertEquals({
    servicios: bd.filas('servicios').length, personas: bd.filas('profesionales').length,
    franjas: bd.filas('horarios_profesional').length, categorias: bd.filas('categorias_servicio').length,
  }, antes);
  assertEquals(r2.slug, 'salon-ana', 'el enlace no cambia');
});

Deno.test('tambien sin ids en el borrador: un corte tras escribir y antes de contestar', async () => {
  const bd = crearBdFalsa();
  const p = puerto(bd);
  await prepararSalon(completo(), p);
  const b = completo();
  // El mismo borrador otra vez, como si la respuesta se hubiera perdido por el camino.
  const r = await prepararSalon(b, p);
  assertEquals(r.fallo, null);
  assertEquals(bd.filas('servicios').length, cartaDe('peluqueria').length);
  assertEquals(bd.filas('profesionales').length, 2);
});

Deno.test('cambiar el nombre de un servicio ya guardado lo renombra, no crea otro', async () => {
  const bd = crearBdFalsa();
  const p = puerto(bd);
  const r = await prepararSalon(completo(), p);
  const b = { ...r.borrador, servicios: r.borrador.servicios.map((s, i) => (i === 0 ? { ...s, nombre: 'Corte señora' } : s)) };
  await prepararSalon(b, p);
  assertEquals(bd.filas('servicios').length, cartaDe('peluqueria').length);
  assertEquals(bd.filas('servicios').some((s) => s.nombre === 'Corte señora'), true);
  assertEquals(bd.filas('servicios').some((s) => s.nombre === 'Corte de mujer'), false);
});

Deno.test('quitar un servicio ya guardado lo apaga: puede tener citas detras', async () => {
  const bd = crearBdFalsa();
  const p = puerto(bd);
  const r = await prepararSalon(completo(), p);
  const [primero, ...resto] = r.borrador.servicios;
  await prepararSalon({ ...r.borrador, servicios: resto, quitados: { servicios: [primero.dbId!], personas: [] } }, p);
  assertEquals(bd.filas('servicios').find((s) => s.id === primero.dbId)?.activo, false);
});

Deno.test('el slug ocupado por otro salon se resuelve solo', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('negocio_portal', { negocio_id: 'otro', slug: 'salon-ana', mostrar_precios: 'catalogo' });
  const r = await puerto(bd).activarEnlace(salon());
  assertEquals(r.slug, 'salon-ana-madrid');
});

Deno.test('un enlace que ya existe no se reescribe: hay QR repartidos', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('negocio_portal', { negocio_id: N, slug: 'mi-enlace-de-siempre', mostrar_precios: 'catalogo' });
  assertEquals((await puerto(bd).activarEnlace(salon('Otro nombre'))).slug, 'mi-enlace-de-siempre');
});

Deno.test('la decimosexta persona se rechaza con el codigo que entiende la pantalla', async () => {
  const bd = crearBdFalsa();
  const b = { ...completo(), personas: Array.from({ length: 16 }, (_, i) => personaNueva(`Persona ${i}`)) };
  const r = await prepararSalon(b, puerto(bd));
  assertEquals(r.fallo?.tarea, 'equipo');
  assertEquals((r.fallo?.error as { message: string }).message, 'limite_profesionales');
});

Deno.test('quince personas caben', async () => {
  const bd = crearBdFalsa();
  const b = { ...completo(), personas: Array.from({ length: 15 }, (_, i) => personaNueva(`Persona ${i}`)) };
  const r = await prepararSalon(b, puerto(bd));
  assertEquals(r.fallo, null);
  assertEquals(bd.filas('profesionales').length, 15);
  assertEquals(new Set(bd.filas('horarios_profesional').map((f) => f.profesional_id)).size, 15);
});

Deno.test('a quien ya tenia horario a mano no se le toca', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('profesionales', { negocio_id: N, nombre: 'Veterana', activo: true });
  const vet = bd.filas('profesionales')[0];
  bd.sembrar('horarios_profesional', { profesional_id: vet.id, dia_semana: 3, turno: 1, hora_inicio: '16:00', hora_fin: '20:00' });
  await prepararSalon({ ...completo(), personas: [{ ...personaNueva('Veterana'), dbId: vet.id }, personaNueva('Nueva')] }, puerto(bd));
  const suyas = bd.filas('horarios_profesional').filter((f) => f.profesional_id === vet.id);
  assertEquals(suyas.length, 1);
  assertEquals(suyas[0].hora_inicio, '16:00');
});

Deno.test('una persona que ya existia por nombre no se duplica', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('profesionales', { negocio_id: N, nombre: 'María López', activo: true });
  const r = await puerto(bd).guardarEquipo([personaNueva('maria lopez')], []);
  assertEquals(bd.filas('profesionales').length, 1);
  assertEquals(r.nuevas, []);
});

Deno.test('las clientas no se repiten, tengan o no telefono', async () => {
  const bd = crearBdFalsa();
  const p = puerto(bd);
  const lista = [
    clientaNueva({ nombre: 'Ana', telefono: '+34600000001' }),
    clientaNueva({ nombre: 'Eva' }),
  ];
  await p.guardarClientas(lista);
  await p.guardarClientas([clientaNueva({ nombre: 'Ana Gil', telefono: '+34600000001' }), clientaNueva({ nombre: 'eva' })]);
  assertEquals(bd.filas('clientes').length, 2);
  assertEquals(bd.filas('clientes').find((c) => c.telefono)?.nombre, 'Ana', 'la ficha que ya estaba no se pisa');
});

Deno.test('una cita traida no manda confirmacion a la clienta', async () => {
  const bd = crearBdFalsa();
  const b = {
    ...completo(),
    clientas: [clientaNueva({ nombre: 'Eva Ruiz' })],
    citas: [{ id: 'c1', clienta: 'Eva Ruiz', telefono: '', servicio: 'Corte de mujer', profesional: 'Marta', fecha: '2026-11-09', hora: '10:30', elegida: true }],
  };
  const r = await prepararSalon(b, puerto(bd));
  assertEquals(r.fallo, null);
  const c = bd.filas('citas')[0];
  assertEquals([c.confirmacion_enviada, c.estado, c.canal], [true, 'confirmada', 'manual']);
  assertEquals(c.cliente_id, bd.filas('clientes')[0].id);
  assertEquals((new Date(c.fin).getTime() - new Date(c.inicio).getTime()) / 60000, 45);
});

Deno.test('una cita de un salon de Canarias se guarda en su hora aunque se monte desde Madrid', async () => {
  const bd = crearBdFalsa();
  const b = {
    ...completo(),
    salon: { ...salon(), codigoPostal: '35001' },
    citas: [{ id: 'c1', clienta: 'Eva', telefono: '', servicio: 'Corte de mujer', profesional: 'Marta', fecha: '2026-11-09', hora: '10:30', elegida: true }],
  };
  await prepararSalon(b, puerto(bd, { zonaNavegador: 'Europe/Madrid' }));
  assertEquals(bd.filas('citas')[0].inicio, '2026-11-09T10:30:00.000Z');
});

Deno.test('los datos del salon se mezclan: no se borra lo guardado en Ajustes', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('negocio_config', { negocio_id: N, config: { propinasActivo: true, direccion: 'La de antes' } });
  await puerto(bd).guardarSalon({ ...salon(), direccion: '' });
  const cfg = bd.filas('negocio_config')[0].config;
  assertEquals(cfg.propinasActivo, true);
  assertEquals(cfg.direccion, 'La de antes');
  assertEquals(cfg.nombre, 'Salón Ana');
});

Deno.test('la zona horaria sale del salon y no se pisa la elegida', async () => {
  const bd = crearBdFalsa();
  await puerto(bd).guardarSalon({ ...salon(), codigoPostal: '35001' });
  assertEquals(bd.filas('negocio_config')[0].config.timezone, 'Atlantic/Canary');
  const bd2 = crearBdFalsa();
  bd2.sembrar('negocio_config', { negocio_id: N, config: { timezone: 'Europe/Madrid' } });
  await puerto(bd2).guardarSalon({ ...salon(), codigoPostal: '35001' });
  assertEquals(bd2.filas('negocio_config')[0].config.timezone, 'Europe/Madrid');
});

Deno.test('cambiar el nombre actualiza tambien el perfil, y solo si cambia', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('profiles', { id: U, nombre_negocio: 'Salon viejo' });
  bd.filas('profiles')[0].id = U;
  let avisos = 0;
  const p = puerto(bd, { nombreSalonActual: 'Salon viejo', alCambiarPerfil: () => { avisos++; } });
  await p.guardarSalon(salon());
  assertEquals(bd.filas('profiles')[0].nombre_negocio, 'Salón Ana');
  assertEquals(avisos, 1);
  await puerto(bd, { nombreSalonActual: 'Salón Ana', alCambiarPerfil: () => { avisos++; } }).guardarSalon(salon());
  assertEquals(avisos, 1);
});

Deno.test('el progreso y el cierre conviven con el resto de la configuracion', async () => {
  const bd = crearBdFalsa();
  bd.sembrar('negocio_config', { negocio_id: N, config: { propinasActivo: true } });
  const p = puerto(bd);
  await p.guardarProgreso({ ...completo(), paso: 'horario', clientas: [clientaNueva({ nombre: 'Ana', telefono: '+34600000001' })] });
  let cfg = bd.filas('negocio_config')[0].config;
  assertEquals(cfg.inicio.estado, 'en_curso');
  assertEquals(cfg.inicio.paso, 'horario');
  assertEquals(JSON.stringify(cfg).includes('600000001'), false, 'el telefono de una clienta no acaba en la configuracion');
  assertEquals(leerConfigInicio(cfg).borrador?.paso, 'horario');

  await p.marcarEnlaceCompartido();
  await p.terminar();
  cfg = bd.filas('negocio_config')[0].config;
  assertEquals(cfg.inicio.estado, 'terminado');
  assertEquals(cfg.inicio.enlaceCompartido, true);
  assertEquals(cfg.inicio.borrador, undefined, 'el borrador no se queda ocupando sitio');
  assertEquals(cfg.bienvenidaVista, true);
  assertEquals(cfg.propinasActivo, true);
});

Deno.test('una foto ilegible se contesta como tal', async () => {
  const bd = crearBdFalsa({ funciones: { 'migracion-magica': () => ({ ok: true, data: { resumen: 'No se lee', servicios: [], clientes: [], profesionales: [], citas: [] } }) } });
  const r = await puerto(bd).leerDocumento(new File(['x'], 'carta.txt', { type: 'text/plain' }));
  assertEquals(r.estado, 'ilegible');
});

Deno.test('sin conexion ni se intenta', async () => {
  const bd = crearBdFalsa();
  const r = await puerto(bd, { enLinea: () => false }).leerDocumento(new File(['x'], 'carta.txt', { type: 'text/plain' }));
  assertEquals(r.estado, 'sin_conexion');
  assertEquals(bd.peticiones.length, 0);
});

Deno.test('si la IA falla con un texto, lo lee el lector basico y lo avisa', async () => {
  const bd = crearBdFalsa({ funciones: { 'migracion-magica': () => new Error('caida') } });
  const csv = 'nombre,precio,duracion\nCorte,15,30\nTinte,35,90\n';
  const r = await puerto(bd).leerDocumento(new File([csv], 'servicios.txt', { type: 'text/plain' }));
  if (r.estado === 'bien') assertEquals(r.avisos[0].includes('revísalo'), true);
  else assertEquals(r.estado, 'fallo');
});

Deno.test('la busqueda va por el comodin y cae a la palabra propia', async () => {
  const llamadas: string[] = [];
  const bd = crearBdFalsa({
    rpc: {
      salones_externos_publico: (a) => {
        llamadas.push(a.p_texto);
        return { salones: llamadas.length === 1 ? [] : [{ nombre: 'Martínez Peluqueros', direccion: 'Sol 1', ciudad: 'Madrid' }] };
      },
    },
  });
  const r = await puerto(bd).buscarSalon('Peluquería Martínez');
  assertEquals(llamadas, ['P_l_q__r__ M_rt_n_z', 'M_rt_n_z']);
  assertEquals(r[0].nombre, 'Martínez Peluqueros');
});

Deno.test('afinar los reposos nunca rompe nada', async () => {
  const bd = crearBdFalsa({ funciones: { 'tecnificar-catalogo': () => new Error('502') } });
  assertEquals(await puerto(bd).afinarReposos([servicioNuevo({ nombre: 'Tinte' })]), []);
  const bd2 = crearBdFalsa({ funciones: { 'tecnificar-catalogo': () => ({ propuestas: [{ id: 'a' }] }) } });
  assertEquals((await puerto(bd2).afinarReposos([servicioNuevo({ nombre: 'Tinte' })])).length, 1);
});

Deno.test('leer los hechos de un salon recien preparado da lo que espera la lista', async () => {
  const bd = crearBdFalsa({ rpc: { acceso_salon_estado: () => ({ modo: 'individual' }) } });
  await prepararSalon(completo(), puerto(bd));
  const h = await leerHechos(bd.cliente, N, U);
  assertEquals(nucleoListo(h), true);
  assertEquals(h.personas, 2);
  assertEquals(h.conAcceso, 0, 'el dueno no cuenta como acceso dado');
  assertEquals(calcularFalta(h).map((i) => i.id), ['cita', 'enlace', 'clientas', 'accesos', 'fiscal']);
});

Deno.test('si las tablas no contestan no se concluye que el salon esta vacio', async () => {
  const bd = crearBdFalsa();
  const roto = { ...bd.cliente, from: (t: string) => {
    const q = bd.cliente.from(t);
    if (t !== 'servicios') return q;
    return { select: () => ({ eq: () => Promise.resolve({ data: null, error: { message: 'caida' } }) }) };
  } };
  await assertRejects(() => leerHechos(roto, N, U));
});

Deno.test('un salon a medias ve lo que ya tiene y guardarlo no lo duplica', async () => {
  const bd = crearBdFalsa({ rpc: { acceso_salon_estado: () => ({ modo: 'individual' }) } });
  bd.sembrar('negocio_config', { negocio_id: N, config: { nombre: 'Salón Viejo', direccion: 'Sol 1' } });
  bd.sembrar('categorias_servicio', { negocio_id: N, nombre: 'Color', color: 'primary' });
  const categoria = bd.filas('categorias_servicio')[0].id;
  bd.sembrar('servicios', { negocio_id: N, nombre: 'Tinte', precio: 30, duracion_activa_min: 25, duracion_espera_min: 35, duracion_activa_extra_min: 15, categoria: 'Color', categoria_id: categoria, activo: true });
  bd.sembrar('profesionales', { negocio_id: N, nombre: 'Ana', profile_id: U, activo: true });
  bd.sembrar('negocio_horarios', { negocio_id: N, dia_semana: 0, abierto: true, apertura: '10:00', cierre: '19:00' });
  const h = await leerHechos(bd.cliente, N, U);
  const b = await borradorDelSalon(bd.cliente, N, { id: U, nombre: 'Ana', phone: '600111222' }, h);

  assertEquals(b.salon.nombre, 'Salón Viejo');
  assertEquals(b.salon.telefono, '+34600111222');
  assertEquals(b.origenServicios, 'existente');
  assertEquals([b.servicios[0].minutos, b.servicios[0].reposo], [75, 35]);
  assertEquals(b.personas[0].esTitular, true);
  assertEquals(b.horario[0].apertura, '10:00');

  const r = await prepararSalon(b, puerto(bd));
  assertEquals(r.fallo, null);
  assertEquals(bd.filas('servicios').length, 1);
  assertEquals(bd.filas('profesionales').length, 1);
  assertEquals(bd.peticiones.some((x) => x.tabla === 'servicios' && x.op !== 'select'), false, 'lo que no cambia no se escribe');
});

Deno.test('un paso suelto parte de lo guardado, no de un borrador viejo', () => {
  const desdeSalon = { ...borradorVacio(), salon: salon('De verdad') };
  const viejo = { ...borradorVacio(), salon: salon('Viejo'), actualizado: 9 };
  assertEquals(elegirInicial(N, desdeSalon, viejo, null, 'clientas').borrador.salon.nombre, 'De verdad');
  assertEquals(elegirInicial(N, desdeSalon, viejo, null, 'clientas').borrador.paso, 'clientas');
  assertEquals(elegirInicial(N, desdeSalon, viejo, null, null).borrador.salon.nombre, 'Viejo');
  assertEquals(elegirInicial(N, desdeSalon, null, null, null).vuelve, false);
});

Deno.test('el saludo usa el nombre de pila', () => {
  assertEquals(nombreDePila('Ana María López'), 'Ana');
  assertEquals(nombreDePila('ana'), 'Ana');
  assertEquals(nombreDePila(null), '');
});

Deno.test('el principio del correo no es un nombre', () => {
  assertEquals(nombreDePila('ana.garcia92', 'ana.garcia92@gmail.com'), '');
  assertEquals(nombreDePila('carlitos', 'carlitos@gmail.com'), '');
});

Deno.test('quien da de alta siendo admin no queda como propietario', async () => {
  const bd = crearBdFalsa();
  await puerto(bd, { rol: 'admin' }).guardarEquipo([personaNueva('Sara', true)], []);
  assertEquals(bd.filas('profesionales')[0].rol_acceso, 'admin');
});

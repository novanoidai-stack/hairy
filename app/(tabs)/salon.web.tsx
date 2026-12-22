// Salon: todo lo que mira el dueno y no hace falta a cada minuto. Antes eran nueve entradas sueltas
// en el menu. Aqui estan juntas, y cada linea dice ya como va eso: si hay que entrar o no.
//
// Arriba lo que tiene una cifra, y la cifra es lo primero que se lee: si todo va bien no hace falta
// entrar en ningun sitio. Debajo, separado, lo que es ir a hacer algo.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { getUserProfile, can, type UserProfile, type Capability } from '@/lib/auth';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';
import { ingresosRealesCents } from '@/lib/metricasNegocio';
import { contar, formatEUR, formatNumero } from '@/lib/dinero';
import { diaProfesional, aFecha } from '@/lib/equipo/fechas';
import { Cabecera, Fila, Lista, Pagina } from '@/components/numeros/kit.web';
import { EnlaceReservas } from '@/components/salon/EnlaceReservas.web';
import { voz } from '@/lib/negocio/voz';
import { contarEsperan, vistaAlgunaVez, type ResumenRed } from '@/lib/red/claves';
import { useClub } from '@/lib/club/useClub';
import { local } from '@/lib/negocio/local';

type Apartado = { clave: string; titulo: string; texto: string; href: string; cap?: Capability; plan?: FuncionPlan };

type Estado = { cifra?: string; nota?: string; detalle?: string; tono?: 'aviso' };

const APARTADOS: Apartado[] = [
  { clave: 'numeros', titulo: 'Números', texto: 'Cuánto facturas, por qué y qué hacer.', href: '/(tabs)/informes', cap: 'informes.ver' },
  { clave: 'equipo', titulo: 'Equipo', texto: 'Personas, turnos, comisiones y accesos.', href: '/(tabs)/equipo', cap: 'equipo.ver' },
  { clave: 'jornada', titulo: 'Mi jornada', texto: 'Tus fichajes y tus horas.', href: '/(tabs)/mi-jornada' },
  { clave: 'stock', titulo: 'Stock', texto: 'Lo que tienes, lo que gastas y lo que falta.', href: '/(tabs)/inventario', plan: 'inventario' },
  { clave: 'campanas', titulo: 'Campañas', texto: voz('Mensajes a tus clientas, cuando toca.', 'Mensajes a tus clientes, cuando toca.'), href: '/(tabs)/campanas', cap: 'informes.ver', plan: 'recordatorios' },
  { clave: 'resenas', titulo: 'Reseñas', texto: 'Lo que dicen de ti y qué contestar.', href: '/(tabs)/resenas', plan: 'resenas' },
  { clave: 'red', titulo: 'Red a domicilio', texto: 'Barberos que van a casas con el sello de una barbería.', href: '/(tabs)/red', cap: 'config.ver' },
  { clave: 'club', titulo: 'Club', texto: 'Fichas, premios y vales de quien vuelve.', href: '/(tabs)/club' },
  { clave: 'ajustes', titulo: 'Ajustes', texto: 'Horarios, servicios, reservas, pagos y mensajes.', href: '/(tabs)/configuracion' },
];

const CON_CIFRA = new Set(['numeros', 'equipo', 'stock', 'resenas']);

export default function SalonWeb() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);
  const [estado, setEstado] = useState<Record<string, Estado>>({});
  // La red solo sale a quien esta en una, o a quien ha abierto su enlace: al resto no le dice nada.
  const [conRed, setConRed] = useState(false);
  // El club solo sale a quien lo tiene encendido.
  const club = useClub();

  useEffect(() => {
    getUserProfile().then(setProfile).catch(() => setProfile(null));
  }, []);

  const permitido = (a: Apartado) =>
    (a.clave !== 'red' || conRed) &&
    (a.clave !== 'club' || !!club) &&
    (!a.cap || !profile || can(profile, a.cap)) &&
    (!a.plan || IS_DEMO_MODE || !profile || incluyePlan(profile, a.plan));

  // Una linea de estado por apartado. Si una consulta falla se queda el texto fijo: esto informa,
  // no es la pantalla de verdad.
  useEffect(() => {
    if (!profile?.negocio_id) return;
    let vivo = true;
    const negocio = profile.negocio_id;
    const poner = (clave: string, valor: Estado) => { if (vivo) setEstado((e) => ({ ...e, [clave]: valor })); };
    const hoy = new Date();

    if (can(profile, 'informes.ver')) {
      const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString();
      void supabase.from('cobros').select('total_cents, propina_cents')
        .eq('negocio_id', negocio).eq('estado', 'completado').gte('cobrado_at', inicio).limit(1000)
        .then(({ data, error }) => {
          if (error || !data) return;
          // Con mil cobros esto va cortado: mejor el texto fijo que una cifra que no es.
          if (data.length < 1000) poner('numeros', { cifra: formatEUR(ingresosRealesCents(data), { decimales: 'nunca' }), nota: 'este mes' });
        });
    }
    if (can(profile, 'equipo.ver')) {
      void supabase.from('profesionales').select('id').eq('negocio_id', negocio).eq('activo', true)
        .then(async ({ data, error }) => {
          if (error || !data?.length) return;
          const dia = diaProfesional(aFecha(hoy));
          const { data: horarios } = await supabase.from('horarios_profesional')
            .select('profesional_id').eq('dia_semana', dia).in('profesional_id', data.map((p) => p.id));
          const trabajan = new Set((horarios ?? []).map((h) => h.profesional_id)).size;
          poner('equipo', { cifra: `${trabajan} de ${data.length}`, nota: 'trabajan hoy' });
        });
    }
    if (!IS_DEMO_MODE && can(profile, 'config.ver')) {
      void supabase.rpc('red_resumen').then(({ data, error }) => {
        const red = data as ResumenRed | null;
        if (!vivo || error) return;
        setConRed(!!red?.papel || vistaAlgunaVez());
        const esperan = contarEsperan(red);
        if (esperan) poner('red', { detalle: esperan });
      });
    }
    if (IS_DEMO_MODE || incluyePlan(profile, 'inventario')) {
      void supabase.rpc('productos_stock_bajo').then(({ data, error }) => {
        const total = (data as { ok?: boolean; total?: number } | null);
        if (error || !total?.ok) return;
        poner('stock', !total.total
          ? { detalle: 'Nada por debajo del mínimo.' }
          : { cifra: formatNumero(total.total), nota: 'bajo mínimo', tono: 'aviso' });
      });
    }
    if (IS_DEMO_MODE || incluyePlan(profile, 'resenas')) {
      void supabase.from('resenas').select('puntuacion, created_at').eq('negocio_id', negocio)
        .order('created_at', { ascending: false }).limit(500)
        .then(({ data, error }) => {
          if (error || !data?.length) return;
          const media = data.reduce((s, r) => s + r.puntuacion, 0) / data.length;
          const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString();
          const esteMes = data.filter((r) => r.created_at >= inicioMes).length;
          poner('resenas', { cifra: media.toFixed(1).replace('.', ','), nota: esteMes ? `${contar(esteMes, 'reseña')} este mes` : contar(data.length, 'reseña') });
        });
    }
    return () => { vivo = false; };
  }, [profile]);

  const porDar = club?.mes.por_dar ?? 0;
  const visibles = APARTADOS.filter(permitido);
  const conCifra = visibles.filter((a) => CON_CIFRA.has(a.clave));
  const resto = visibles.filter((a) => !CON_CIFRA.has(a.clave));

  const fila = (a: Apartado) => {
    const e = a.clave === 'club' && porDar > 0 ? { detalle: contar(porDar, 'vale por entregar', 'vales por entregar') } : estado[a.clave];
    return (
      <Fila
        key={a.href} grande titulo={a.titulo} detalle={e?.detalle ?? a.texto} cifra={e?.cifra} nota={e?.nota} tono={e?.tono}
        flecha onPress={() => router.push(a.href as never)}
      />
    );
  };

  return (
    <Pagina ancho="estrecho">
      <Cabecera titulo={(profile?.nombre_negocio || '').trim() || local('Tu salón')} />
      <Lista>{conCifra.map(fila)}</Lista>
      {profile?.negocio_id ? (
        <EnlaceReservas
          negocioId={profile.negocio_id} gestiona={can(profile, 'config.ver')}
          onAjustes={() => router.push('/(tabs)/configuracion?tab=reserva&ajuste=portal_activo' as never)}
        />
      ) : null}
      {resto.length > 0 ? <div className="n-seccion"><Lista>{resto.map(fila)}</Lista></div> : null}
    </Pagina>
  );
}

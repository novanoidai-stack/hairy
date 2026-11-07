// Salon: todo lo que mira el dueno y no hace falta a cada minuto. Antes eran nueve entradas sueltas
// en el menu. Aqui estan juntas, y cada linea dice ya como va eso: si hay que entrar o no.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { getUserProfile, can, type UserProfile, type Capability } from '@/lib/auth';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';
import { ingresosRealesCents } from '@/lib/metricasNegocio';
import { contar, formatEUR } from '@/lib/dinero';
import { diaProfesional, aFecha } from '@/lib/equipo/fechas';
import { Cabecera, Fila, Lista, Pagina } from '@/components/numeros/kit.web';

type Apartado = { clave: string; titulo: string; texto: string; href: string; cap?: Capability; plan?: FuncionPlan };

const APARTADOS: Apartado[] = [
  { clave: 'numeros', titulo: 'Números', texto: 'Cuánto facturas, por qué y qué hacer.', href: '/(tabs)/informes', cap: 'informes.ver' },
  { clave: 'equipo', titulo: 'Equipo', texto: 'Personas, turnos, comisiones y accesos.', href: '/(tabs)/equipo', cap: 'equipo.ver' },
  { clave: 'jornada', titulo: 'Mi jornada', texto: 'Tus fichajes y tus horas.', href: '/(tabs)/mi-jornada' },
  { clave: 'stock', titulo: 'Stock', texto: 'Lo que tienes, lo que gastas y lo que falta.', href: '/(tabs)/inventario', plan: 'inventario' },
  { clave: 'campanas', titulo: 'Campañas', texto: 'Mensajes a tus clientas, cuando toca.', href: '/(tabs)/campanas', cap: 'informes.ver', plan: 'recordatorios' },
  { clave: 'resenas', titulo: 'Reseñas', texto: 'Lo que dicen de ti y qué contestar.', href: '/(tabs)/resenas', plan: 'resenas' },
  { clave: 'ajustes', titulo: 'Ajustes', texto: 'Horarios, servicios, reservas, pagos y mensajes.', href: '/(tabs)/configuracion' },
];

export default function SalonWeb() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);
  const [estado, setEstado] = useState<Record<string, string>>({});

  useEffect(() => {
    getUserProfile().then(setProfile).catch(() => setProfile(null));
  }, []);

  const permitido = (a: Apartado) =>
    (!a.cap || !profile || can(profile, a.cap)) &&
    (!a.plan || IS_DEMO_MODE || !profile || incluyePlan(profile, a.plan));

  // Una linea de estado por apartado. Si una consulta falla se queda el texto fijo: esto informa,
  // no es la pantalla de verdad.
  useEffect(() => {
    if (!profile?.negocio_id) return;
    let vivo = true;
    const negocio = profile.negocio_id;
    const poner = (clave: string, texto: string) => { if (vivo) setEstado((e) => ({ ...e, [clave]: texto })); };
    const hoy = new Date();

    if (can(profile, 'informes.ver')) {
      const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString();
      void supabase.from('cobros').select('total_cents, propina_cents')
        .eq('negocio_id', negocio).eq('estado', 'completado').gte('cobrado_at', inicio).limit(1000)
        .then(({ data, error }) => {
          if (error || !data) return;
          // Con mil cobros esto va cortado: mejor el texto fijo que una cifra que no es.
          if (data.length < 1000) poner('numeros', `Llevas ${formatEUR(ingresosRealesCents(data), { decimales: 'nunca' })} este mes.`);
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
          poner('equipo', `Hoy trabajan ${trabajan} de ${data.length}.`);
        });
    }
    if (IS_DEMO_MODE || incluyePlan(profile, 'inventario')) {
      void supabase.rpc('productos_stock_bajo').then(({ data, error }) => {
        const total = (data as { ok?: boolean; total?: number } | null);
        if (error || !total?.ok) return;
        poner('stock', !total.total ? 'Nada por debajo del mínimo.' : `${contar(total.total, 'producto')} por debajo del mínimo.`);
      });
    }
    if (IS_DEMO_MODE || incluyePlan(profile, 'resenas')) {
      void supabase.from('resenas').select('puntuacion').eq('negocio_id', negocio)
        .gte('created_at', new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString()).limit(500)
        .then(({ data, error }) => {
          if (error || !data?.length) return;
          const media = data.reduce((s, r) => s + r.puntuacion, 0) / data.length;
          poner('resenas', `${contar(data.length, 'reseña')} este mes, ${media.toFixed(1).replace('.', ',')} de media.`);
        });
    }
    return () => { vivo = false; };
  }, [profile]);

  const visibles = APARTADOS.filter(permitido);

  return (
    <Pagina ancho="estrecho">
      <Cabecera titulo={(profile?.nombre_negocio || '').trim() || 'Tu salón'} />
      <Lista>
        {visibles.map((a) => (
          <Fila key={a.href} titulo={a.titulo} detalle={estado[a.clave] ?? a.texto} flecha onPress={() => router.push(a.href as never)} />
        ))}
      </Lista>
    </Pagina>
  );
}

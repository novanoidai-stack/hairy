// Salon: todo lo que mira el dueno y no hace falta a cada minuto. Antes eran nueve entradas sueltas
// en el menu. Aqui estan juntas, una por linea.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getUserProfile, can, type UserProfile, type Capability } from '@/lib/auth';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';

type Apartado = { titulo: string; texto: string; href: string; cap?: Capability; plan?: FuncionPlan };

const APARTADOS: Apartado[] = [
  { titulo: 'Números', texto: 'Cuánto facturas, quién rinde y qué se vende.', href: '/(tabs)/informes', cap: 'informes.ver' },
  { titulo: 'Equipo', texto: 'Personas, turnos, comisiones y accesos.', href: '/(tabs)/equipo', cap: 'equipo.ver' },
  { titulo: 'Mi jornada', texto: 'Tus fichajes y tus horas.', href: '/(tabs)/mi-jornada' },
  { titulo: 'Stock', texto: 'Lo que tienes, lo que gastas y lo que falta.', href: '/(tabs)/inventario', plan: 'inventario' },
  { titulo: 'Campañas', texto: 'Mensajes a tus clientas, cuando toca.', href: '/(tabs)/campanas', cap: 'informes.ver', plan: 'recordatorios' },
  { titulo: 'Reseñas', texto: 'Lo que dicen de ti y qué contestar.', href: '/(tabs)/resenas', plan: 'resenas' },
  { titulo: 'Ajustes', texto: 'Horarios, servicios, reservas, pagos y mensajes.', href: '/(tabs)/configuracion' },
];

export default function SalonWeb() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);

  useEffect(() => {
    getUserProfile().then(setProfile).catch(() => setProfile(null));
  }, []);

  const visibles = APARTADOS.filter((a) =>
    (!a.cap || !profile || can(profile, a.cap)) &&
    (!a.plan || IS_DEMO_MODE || !profile || incluyePlan(profile, a.plan)));

  return (
    <main className="m-hub">
      <h1>{(profile?.nombre_negocio || '').trim() || 'Tu salón'}</h1>
      <div className="m-hub-lista">
        {visibles.map((a) => (
          <button key={a.href} type="button" className="m-hub-fila" onClick={() => router.push(a.href as any)}>
            <span>
              <strong>{a.titulo}</strong>
              <small>{a.texto}</small>
            </span>
            <Ionicons name="chevron-forward" size={18} color="#C7C7CC" />
          </button>
        ))}
      </div>
    </main>
  );
}

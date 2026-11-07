// Aviso de que no se ha podido cobrar la suscripcion (H-11.4). El correo ya sale desde el webhook;
// faltaba verlo dentro. Una linea fina bajo la barra, sin bloquear nada: Stripe reintenta varios dias
// y el salon sigue trabajando. Solo lo ve quien puede arreglarlo, y se puede posponer hasta manana.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { getUserProfile, can } from '@/lib/auth';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import '@/components/numeros/numeros.css';

const CLAVE = 'mecha.aviso-cobro.pospuesto';
const hoy = () => format(new Date(), 'yyyy-MM-dd');

function pospuestoHoy(): boolean {
  try { return window.localStorage.getItem(CLAVE) === hoy(); } catch { return false; }
}

export function AvisoCobroFallido() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [hasta, setHasta] = useState<string | null>(null);

  useEffect(() => {
    if (IS_DEMO_MODE || pospuestoHoy()) return;
    let vivo = true;
    (async () => {
      const perfil = await getUserProfile();
      if (!perfil || !can(perfil, 'plan.cambiar')) return;
      // El estado del salon, no el de esta fila: lo decide el titular.
      const { data } = await supabase.from('profiles').select('suscripcion_estado, periodo_fin').eq('id', perfil.id).maybeSingle();
      if (!vivo || data?.suscripcion_estado !== 'pago_pendiente') return;
      setHasta(data.periodo_fin ?? null);
      setVisible(true);
    })().catch(() => { /* un aviso que no se puede leer no debe romper la app */ });
    return () => { vivo = false; };
  }, []);

  if (!visible) return null;

  const posponer = () => {
    try { window.localStorage.setItem(CLAVE, hoy()); } catch { /* sin almacenamiento vuelve a salir */ }
    setVisible(false);
  };

  return (
    <div className="n-franja" role="status">
      <span className="n-franja-texto">
        No hemos podido cobrar tu suscripción.
        {hasta ? ` Tu acceso sigue hasta el ${format(parseISO(hasta), "d 'de' MMMM", { locale: es })}.` : ' Tu acceso sigue activo.'}
      </span>
      <button type="button" className="n-franja-accion" onClick={() => router.push('/(tabs)/configuracion?tab=cuenta' as never)}>Revisar el pago</button>
      <button type="button" className="n-franja-accion quieta" onClick={posponer}>Mañana</button>
    </div>
  );
}

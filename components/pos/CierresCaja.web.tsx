// Historial de cierres. El dueno preguntaba "cuanto se ha descuadrado este mes" y la respuesta no
// estaba en ningun sitio: cada Z se veia una vez, al cerrar, y se perdia.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, isSameMonth, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { contar, formatEUR } from '@/lib/dinero';
import { textoDescuadre } from '@/lib/caja/sesionCaja';
import { Aviso, Cargando, Cifra, Cifras, Fila, Hoja, Lista, Marca, Seccion, Vacio } from '@/components/numeros/kit.web';

type Cierre = {
  id: string;
  numero_z: number | null;
  ejercicio: number | null;
  abierta_at: string;
  cerrada_at: string | null;
  fondo_inicial_cents: number | null;
  contado_efectivo_cents: number | null;
  teorico_efectivo_cents: number | null;
  descuadre_cents: number | null;
  notas: string | null;
};

type InformeZ = {
  ok: boolean;
  error?: string;
  totales?: { cobros: number; total_cents: number; efectivo_cents: number; datafono_cents: number; online_cents: number; bizum_cents: number; regalo_cents: number; propinas_cents: number; descuentos_cents: number };
  por_profesional?: Array<{ profesional_id: string | null; nombre: string | null; cobros: number; total_cents: number }>;
};

export function CierresCaja() {
  const [cierres, setCierres] = useState<Cierre[] | null>(null);
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState<Cierre | null>(null);
  const [informe, setInforme] = useState<InformeZ | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error: err } = await supabase
        .from('sesiones_caja')
        .select('id, numero_z, ejercicio, abierta_at, cerrada_at, fondo_inicial_cents, contado_efectivo_cents, teorico_efectivo_cents, descuadre_cents, notas')
        .eq('estado', 'cerrada')
        .order('cerrada_at', { ascending: false })
        .limit(120);
      if (!vivo) return;
      if (err) setError(mensajeDeError(err));
      setCierres((data ?? []) as Cierre[]);
    })();
    return () => { vivo = false; };
  }, []);

  const abrir = useCallback(async (c: Cierre) => {
    setAbierto(c);
    setInforme(null);
    const { data, error: err } = await supabase.rpc('informe_z', { p_sesion_id: c.id });
    setInforme(err ? { ok: false, error: mensajeDeError(err) } : (data as InformeZ));
  }, []);

  const mes = useMemo(() => {
    const hoy = new Date();
    const delMes = (cierres ?? []).filter((c) => c.cerrada_at && isSameMonth(parseISO(c.cerrada_at), hoy));
    return {
      cierres: delMes.length,
      descuadrados: delMes.filter((c) => (c.descuadre_cents ?? 0) !== 0).length,
      neto: delMes.reduce((s, c) => s + (c.descuadre_cents ?? 0), 0),
    };
  }, [cierres]);

  if (cierres === null) return <Cargando />;
  if (error) return <Aviso tono="error" titulo={error} />;
  if (cierres.length === 0) return <Vacio titulo="Todavía no has cerrado ninguna caja">Cuando cierres, cada arqueo queda aquí con lo contado y lo que debía haber.</Vacio>;

  return (
    <>
      <Cifras>
        <Cifra grande etiqueta="Descuadre este mes" valor={formatEUR(mes.neto, { signo: true })} nota={contar(mes.descuadrados, 'cierre descuadrado', 'cierres descuadrados')} />
        <Cifra grande etiqueta="Cierres este mes" valor={mes.cierres} />
      </Cifras>

      <Seccion titulo="Cierres">
        <Lista>
          {cierres.map((c) => (
            <Fila
              key={c.id}
              titulo={`${c.cerrada_at ? format(parseISO(c.cerrada_at), "EEEE d 'de' MMMM", { locale: es }) : ''}`}
              detalle={`Z ${c.numero_z ?? '—'}${c.notas ? ` · ${c.notas}` : ''}`}
              cifra={c.descuadre_cents ? formatEUR(c.descuadre_cents, { signo: true }) : undefined}
              tono="aviso"
              valor={c.descuadre_cents ? undefined : <Marca tono="bien">Cuadra</Marca>}
              flecha
              onPress={() => abrir(c)}
            />
          ))}
        </Lista>
      </Seccion>

      {abierto ? (
        <Hoja
          titulo={`Cierre Z ${abierto.numero_z ?? '—'}`}
          detalle={abierto.cerrada_at ? format(parseISO(abierto.cerrada_at), "EEEE d 'de' MMMM 'a las' H:mm", { locale: es }) : undefined}
          onCerrar={() => setAbierto(null)}
        >
          <div className="n-resultado"><strong>{textoDescuadre(abierto.descuadre_cents ?? 0)}</strong></div>
          <Lista>
            <Fila titulo="Cambio inicial" valor={formatEUR(abierto.fondo_inicial_cents)} />
            <Fila titulo="Debería haber" valor={formatEUR(abierto.teorico_efectivo_cents)} />
            <Fila titulo="Se contó" valor={formatEUR(abierto.contado_efectivo_cents)} />
            {informe?.totales ? (
              <>
                <Fila titulo="Cobros" valor={informe.totales.cobros} />
                <Fila titulo="Efectivo" valor={formatEUR(informe.totales.efectivo_cents)} />
                <Fila titulo="Tarjeta" valor={formatEUR(informe.totales.datafono_cents)} />
                {informe.totales.bizum_cents ? <Fila titulo="Bizum" valor={formatEUR(informe.totales.bizum_cents)} /> : null}
                {informe.totales.online_cents ? <Fila titulo="Online" valor={formatEUR(informe.totales.online_cents)} /> : null}
                {informe.totales.regalo_cents ? <Fila titulo="Tarjeta regalo" valor={formatEUR(informe.totales.regalo_cents)} /> : null}
                {informe.totales.propinas_cents ? <Fila titulo="Propinas" valor={formatEUR(informe.totales.propinas_cents)} /> : null}
                {informe.totales.descuentos_cents ? <Fila titulo="Descuentos" valor={formatEUR(informe.totales.descuentos_cents)} /> : null}
              </>
            ) : null}
          </Lista>
          {informe?.por_profesional?.length ? (
            <Seccion titulo="Por profesional">
              <Lista>
                {informe.por_profesional.map((p, i) => (
                  <Fila key={p.profesional_id ?? i} titulo={p.nombre || 'Sin asignar'} detalle={contar(p.cobros, 'cobro')} valor={formatEUR(p.total_cents)} />
                ))}
              </Lista>
            </Seccion>
          ) : null}
          {informe && !informe.ok ? <p className="n-error-texto">{informe.error}</p> : null}
        </Hoja>
      ) : null}
    </>
  );
}

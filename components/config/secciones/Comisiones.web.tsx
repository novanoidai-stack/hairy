// Comisiones. Solo lo que calcula `comision_de_fichas`: los bonus que habia aqui nunca se pagaron, y
// el periodo de liquidacion tampoco lo leia nadie. El bonus por objetivo de verdad va por persona,
// en Equipo.
import { useEffect, useRef, useState } from 'react';
import { IconBtn, NumberInput, Section, Segmented, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes, type Profesional } from '@/components/config/AjustesContexto.web';
import { ajusteDe } from '@/lib/ajustes/registro';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { efectoComision } from '@/lib/ajustes/efectos';

export function SeccionComisiones() {
  const { cfg, poner, profesionales, negocioId } = useAjustes();
  const ayuda = ajusteDe('comision_pct');
  const [iva, setIva] = useState(21);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.from('config_fiscal').select('tipo_iva_defecto').eq('negocio_id', negocioId).maybeSingle();
      if (error) { reportarError(error, { origen: 'app', tipo: 'operativo' }); return; }
      if (vivo && data?.tipo_iva_defecto != null) setIva(Number(data.tipo_iva_defecto));
    })();
    return () => { vivo = false; };
  }, [negocioId]);

  return (
    <>
      <Section title="Para todo el equipo">
        <Ajuste id="comisionBase" efecto={efectoComision(Number(cfg.comisionBase), cfg.comisionBaseImporte, iva)}>
          <NumberInput value={cfg.comisionBase} onChange={(v) => poner('comisionBase', v as number)} unit="%" min={0} max={100} />
        </Ajuste>
        <Ajuste id="comisionBaseImporte">
          <Segmented value={cfg.comisionBaseImporte} onChange={(v) => poner('comisionBaseImporte', v)} options={[
            { value: 'neto', label: 'Sin IVA' }, { value: 'bruto', label: 'Con IVA' },
          ]} />
        </Ajuste>
        <Ajuste id="comisionAddons"><Toggle on={cfg.comisionAddons} onChange={(v) => poner('comisionAddons', v)} /></Ajuste>
        <Ajuste id="comisionPropinas"><Toggle on={cfg.comisionPropinas} onChange={(v) => poner('comisionPropinas', v)} /></Ajuste>
      </Section>
      <div data-ajuste="comision_pct" className="aj-ancla" style={{ borderBottom: 0 }}>
        <Section title={ayuda?.etiqueta ?? 'Por persona'} desc={ayuda?.ayuda}>
          {profesionales.length === 0
            ? <Mensaje>Aún no hay nadie en el equipo.</Mensaje>
            : profesionales.map((p) => <FilaComision key={p.id} p={p} base={Number(cfg.comisionBase) || 0} />)}
        </Section>
      </div>
    </>
  );
}

function FilaComision({ p, base }: { p: Profesional; base: number }) {
  const { avisar, recargarProfesionales } = useAjustes();
  const [valor, setValor] = useState<number | string>(p.comision_pct ?? base);
  const [propia, setPropia] = useState(p.comision_pct != null);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sin porcentaje propio sigue al general: si el general cambia, aqui tambien.
  useEffect(() => { if (!propia) setValor(base); }, [base, propia]);

  const guardar = (nuevo: number | null) => {
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = setTimeout(async () => {
      if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
      const { error } = await supabase.from('profesionales').update({ comision_pct: nuevo }).eq('id', p.id);
      if (error) { avisar(mensajeDeError(error, 'No se ha podido guardar.')); return; }
      avisar('Guardado');
      void recargarProfesionales();
    }, 600);
  };

  return (
    <div className="sa-fila aj-ancla" data-ajuste={`persona:${p.id}`}>
      <div style={{ minWidth: 0 }}>
        <span className="sa-fila-etiqueta">{p.nombre}</span>
        <p className="sa-fila-ayuda">{propia ? 'Porcentaje propio' : 'Usa el general'}</p>
      </div>
      <div className="sa-fila-control">
        {propia ? <IconBtn icon="x" size={34} title="Volver al general" onClick={() => { setPropia(false); setValor(base); guardar(null); }} /> : null}
        <NumberInput
          value={valor}
          unit="%"
          min={0}
          max={100}
          onChange={(v) => {
            setValor(v);
            if (v === '') return;
            setPropia(true);
            guardar(Number(v));
          }}
        />
      </div>
    </div>
  );
}

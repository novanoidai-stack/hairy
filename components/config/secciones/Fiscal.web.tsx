// Tickets y facturas: quien emite y con que datos.
//
// Los datos del emisor viven en dos sitios y esta pantalla escribe los dos. `config_fiscal` lo usan
// los tickets; `negocio_portal` lo lee Informes para el PDF. Antes solo se escribia el primero: el
// aviso de Informes «faltan los datos fiscales» no se iba nunca, aunque estuvieran puestos.
//
// Regla de textos: nada de prometer VeriFactu como hecho mientras ENVIO_AEAT_DISPONIBLE sea false.
import { useEffect, useState } from 'react';
import { Btn, FieldRow, NumberInput, Section, Segmented, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje, Plegable } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';

export function SeccionFiscal() {
  const { negocioId, portal, setPortal, asegurarPortal, confirmar, avisar, foco } = useAjustes();
  const [nif, setNif] = useState('');
  const [razon, setRazon] = useState('');
  const [domicilio, setDomicilio] = useState('');
  const [cp, setCp] = useState('');
  const [poblacion, setPoblacion] = useState('');
  const [serie, setSerie] = useState('A');
  const [iva, setIva] = useState<number | string>(21);
  const [territorio, setTerritorio] = useState('comun');
  // No se ensena: nadie la lee. Se conserva para que guardar no cambie lo que hubiera.
  const [modalidad, setModalidad] = useState('verifactu');
  const [aplica, setAplica] = useState(true);
  const [guardado, setGuardado] = useState({ nif: '', serie: 'A' });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    supabase
      .from('config_fiscal')
      .select('nif, razon_social, domicilio_fiscal, serie_defecto, tipo_iva_defecto, territorio, modalidad, aplica_verifactu')
      .eq('negocio_id', negocioId)
      .maybeSingle()
      .then(({ data, error: errorLeer }) => {
        if (!vivo) return;
        if (errorLeer) { reportarError(errorLeer, { origen: 'app', tipo: 'operativo' }); return; }
        if (!data) return;
        setNif(data.nif || '');
        setRazon(data.razon_social || '');
        setDomicilio(data.domicilio_fiscal || '');
        setSerie(data.serie_defecto || 'A');
        setIva(Number(data.tipo_iva_defecto ?? 21));
        setTerritorio(data.territorio || 'comun');
        setModalidad(data.modalidad || 'verifactu');
        setAplica(data.aplica_verifactu !== false);
        setGuardado({ nif: data.nif || '', serie: data.serie_defecto || 'A' });
      });
    return () => { vivo = false; };
  }, [negocioId]);

  // Solo al entrar: despues manda lo que se escribe aqui.
  useEffect(() => {
    setCp((c) => c || portal?.cp_fiscal || '');
    setPoblacion((p) => p || portal?.poblacion_fiscal || '');
  }, [portal?.cp_fiscal, portal?.poblacion_fiscal]);

  const foral = territorio !== 'comun';

  const guardar = async () => {
    setError('');
    const nifLimpio = nif.trim().toUpperCase();
    if (nifLimpio.length < 8) { setError('Escribe un NIF válido.'); return; }
    const serieLimpia = serie.trim() || 'A';
    const cambiaEmisor = (guardado.nif && guardado.nif !== nifLimpio) || (guardado.nif && guardado.serie !== serieLimpia);
    if (cambiaEmisor) {
      const ok = await confirmar({
        titulo: 'Cambiar los datos del emisor',
        texto: 'Los tickets nuevos saldrán con estos datos. Los ya emitidos no cambian.',
        accion: 'Guardar',
      });
      if (!ok) return;
    }
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setGuardando(true);
    try {
      const { error: errorFiscal } = await supabase.rpc('upsert_config_fiscal', {
        p_negocio_id: negocioId,
        p_nif: nifLimpio,
        p_razon_social: razon.trim() || null,
        p_domicilio_fiscal: domicilio.trim() || null,
        p_tipo_iva_defecto: Number(iva) || 0,
        p_territorio: territorio,
        p_serie_defecto: serieLimpia,
        p_modalidad: modalidad,
        p_aplica_verifactu: foral ? false : aplica,
      });
      if (errorFiscal) throw errorFiscal;

      const fila = await asegurarPortal();
      const emisor = {
        nif: nifLimpio,
        razon_social: razon.trim() || null,
        direccion_fiscal: domicilio.trim() || null,
        cp_fiscal: cp.trim() || null,
        poblacion_fiscal: poblacion.trim() || null,
      };
      const { error: errorPortal } = await supabase
        .from('negocio_portal')
        .update({ ...emisor, updated_at: new Date().toISOString() })
        .eq('negocio_id', negocioId);
      if (errorPortal) throw errorPortal;
      if (fila) setPortal({ ...fila, ...emisor });

      setNif(nifLimpio);
      setSerie(serieLimpia);
      setGuardado({ nif: nifLimpio, serie: serieLimpia });
      avisar('Datos fiscales guardados');
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(e, 'No se pudo guardar. Revisa los datos.'));
    }
    setGuardando(false);
  };

  return (
    <>
      <Section title="Quién emite">
        <Ajuste id="nif">
          <STextInput width={200} value={nif} onChange={setNif} placeholder="B12345678" />
        </Ajuste>
        <Ajuste id="razon_social">
          <STextInput width={280} value={razon} onChange={setRazon} placeholder="Peluquería Ejemplo S.L." />
        </Ajuste>
        <Ajuste id="domicilio_fiscal">
          <STextInput width={280} value={domicilio} onChange={setDomicilio} placeholder="Calle y número" />
        </Ajuste>
        <FieldRow label="Código postal y población">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <STextInput width={100} value={cp} onChange={setCp} placeholder="15004" />
            <STextInput width={172} value={poblacion} onChange={setPoblacion} placeholder="A Coruña" />
          </div>
        </FieldRow>
      </Section>

      <Section title="Cómo salen">
        <Ajuste id="serie_defecto">
          <STextInput width={90} value={serie} onChange={setSerie} placeholder="A" />
        </Ajuste>
        <Ajuste id="tipo_iva_defecto">
          <NumberInput value={iva} onChange={setIva} unit="%" min={0} max={21} />
        </Ajuste>
        <Ajuste id="territorio">
          <Segmented
            value={territorio}
            onChange={setTerritorio}
            options={[
              { value: 'comun', label: 'Común' },
              { value: 'foral_pv', label: 'País Vasco' },
              { value: 'foral_navarra', label: 'Navarra' },
            ]}
          />
        </Ajuste>
      </Section>

      {foral ? <Mensaje tono="aviso">En País Vasco y Navarra, Mecha todavía no genera TicketBAI. Consúltalo con tu asesor.</Mensaje> : null}

      <Plegable titulo="Libro de tickets" foco={foco} ids={['aplica_verifactu']}>
        <Ajuste id="aplica_verifactu" disabled={foral}>
          <Toggle on={foral ? false : aplica} onChange={setAplica} disabled={foral} />
        </Ajuste>
      </Plegable>

      {error ? <Mensaje tono="error">{error}</Mensaje> : null}
      <Btn variant="primary" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar datos fiscales'}</Btn>
    </>
  );
}

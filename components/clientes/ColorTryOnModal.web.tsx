// Probar un color sobre una foto de la clienta, antes de decidir. Usa un proveedor externo.
import { useRef, useState } from 'react';
import { supabase, SUPABASE_ANON_KEY } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { Boton, Hoja } from './kit.web';
import { voz } from '@/lib/negocio/voz';

const TONES = [
  { name: 'Rubio Platino', value: 'rubio_platino', hex: '#E6D3A8' },
  { name: 'Castaño Claro', value: 'castano_claro', hex: '#8B5A2B' },
  { name: 'Caoba', value: 'caoba', hex: '#8C3224' },
  { name: 'Cobre', value: 'cobre', hex: '#B84E14' },
  { name: 'Negro Azabache', value: 'negro', hex: '#1C1C1C' },
  { name: 'Fantasía Rosa', value: 'rosa', hex: '#FF69B4' },
];

export function ColorTryOnModal({ cliente, negocioId, onClose, onSaved }: { cliente: { id: string, consiente_ia?: boolean }, negocioId: string, onClose: () => void, onSaved: () => Promise<void> }) {
    const [step, setStep] = useState<'consent' | 'upload' | 'select' | 'processing' | 'result'>(
    cliente.consiente_ia ? 'upload' : 'consent'
  );
  
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string>(TONES[0].value);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleConsent = async () => {
    setLoading(true);
    setError(null);
    try {
      const { error: dbErr } = await supabase
        .from('clientes')
        .update({ consiente_ia: true, consiente_ia_origen: 'modal_tryon', consiente_ia_fecha: new Date().toISOString() })
        .eq('id', cliente.id);
      
      if (dbErr) throw dbErr;
      setStep('upload');
    } catch (err) {
      setError(mensajeDeError(err, 'No se ha podido guardar el consentimiento.'));
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
      setStep('select');
    }
  };

  const processTryOn = async () => {
    if (!photoFile) return;
    setLoading(true);
    setError(null);
    setStep('processing');

    try {
      // 1. Upload to private bucket
      const ext = photoFile.name.split('.').pop();
      // Las politicas del bucket van por carpeta de negocio: sin ella la subida falla.
      const fileName = `${negocioId}/${cliente.id}/tryon_${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage.from('cliente-fotos').upload(fileName, photoFile);
      if (uploadErr) throw new Error('Error al subir la imagen: ' + uploadErr.message);

      // 2. Get signed url
      const { data: signedData, error: signedErr } = await supabase.storage.from('cliente-fotos').createSignedUrl(fileName, 900);
      if (signedErr || !signedData?.signedUrl) throw new Error('Error al generar enlace seguro: ' + (signedErr?.message || ''));

      // 3. Call Edge Function
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      
      const r = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/try-on-color`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          imageUrl: signedData.signedUrl,
          targetColor: selectedColor,
        }),
      });

      const res = await r.json();
      if (!r.ok) {
        throw new Error(res.error || 'Fallo en la API de simulación');
      }

      setResultUrl(res.resultUrl);
      setStep('result');
    } catch (err) {
      setError(mensajeDeError(err, 'No se ha podido probar el color. Vuelve a intentarlo.'));
      setStep('select');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAndBook = async () => {
    setLoading(true);
    try {
      const tonoObj = TONES.find(t => t.value === selectedColor);
      const { error: dbErr } = await supabase.from('fichas_tecnicas_color').insert({
        negocio_id: negocioId,
        cliente_id: cliente.id,
        tipo_servicio: 'otro', // NOT NULL en la tabla; simulacion no encaja en un tipo concreto
        marca_producto: 'Simulación',
        formula: [{ numero: tonoObj?.name || selectedColor, gramos: null }],
        resultado_notas: `Tono virtual generado a partir de foto. \nColor objetivo: ${tonoObj?.name}`,
      });
      if (dbErr) throw dbErr;
      
      await onSaved();
      onClose();
    } catch (err) {
      setError(mensajeDeError(err, 'No se ha podido guardar.'));
      setLoading(false);
    }
  };

  return (
    <Hoja
      titulo="Probar un color"
      onCerrar={onClose}
      bloqueada={step === 'processing'}
      pie={(
        <>
          {step !== 'processing' ? <Boton tipo="texto" onClick={onClose}>Cancelar</Boton> : null}
          {step === 'consent' ? <Boton tipo="primario" onClick={() => void handleConsent()} disabled={loading}>{loading ? 'Guardando…' : 'Lo ha aceptado'}</Boton> : null}
          {step === 'select' ? <Boton tipo="primario" onClick={() => void processTryOn()} disabled={loading}>Probar este color</Boton> : null}
          {step === 'result' ? <Boton tipo="primario" onClick={() => void handleSaveAndBook()} disabled={loading}>Guardar en su ficha</Boton> : null}
        </>
      )}
    >
      {error ? <p className="mc-texto-error" style={{ marginBottom: 12 }}>{error}</p> : null}

      {step === 'consent' ? (
        <p className="mc-segundo">{voz('La foto se procesa con un proveedor externo (LightX), que la borra de sus servidores en 24 horas. Necesitas que la clienta lo acepte.', 'La foto se procesa con un proveedor externo (LightX), que la borra de sus servidores en 24 horas. Necesitas que el cliente lo acepte.')}</p>
      ) : null}

      {step === 'upload' ? (
        <button type="button" onClick={() => fileInputRef.current?.click()} style={{ width: '100%', padding: '40px 16px', borderRadius: 18, background: 'var(--m-superficie)', textAlign: 'center' }}>
          <span style={{ display: 'block', fontWeight: 500 }}>{voz('Sube una foto de la clienta', 'Sube una foto del cliente')}</span>
          <span className="mc-segundo" style={{ fontSize: 13 }}>JPEG o PNG</span>
        </button>
      ) : null}
      <input type="file" accept="image/jpeg,image/png" ref={fileInputRef} onChange={handleFileChange} style={{ display: 'none' }} />

      {step === 'select' && photoPreview ? (
        <>
          <img src={photoPreview} alt={voz('Foto de la clienta', 'Foto del cliente')} style={{ display: 'block', maxWidth: '100%', maxHeight: 220, margin: '0 auto 16px', borderRadius: 12 }} />
          <div className="mc-opciones" role="group" aria-label="Color a probar">
            {TONES.map((t) => (
              <button key={t.value} type="button" className="mc-opcion" aria-pressed={selectedColor === t.value} onClick={() => setSelectedColor(t.value)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 14, height: 14, borderRadius: 7, background: t.hex, boxShadow: '0 0 0 1px var(--m-linea-2)' }} />
                {t.name}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {step === 'processing' ? <p className="mc-segundo" style={{ padding: '40px 0', textAlign: 'center' }}>Aplicando el color a la foto…</p> : null}

      {step === 'result' && resultUrl ? (
        <>
          <img src={resultUrl} alt="Cómo le quedaría" style={{ display: 'block', maxWidth: '100%', maxHeight: 280, margin: '0 auto 12px', borderRadius: 12 }} />
          <p style={{ textAlign: 'center' }}>{TONES.find((t) => t.value === selectedColor)?.name}</p>
        </>
      ) : null}
    </Hoja>
  );
}

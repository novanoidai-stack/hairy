// La cita que enseña el inspector, siempre al dia.
//
// La agenda le pasa una foto (`selectedCitaEdit`) que no cambia aunque cambie la
// cita, y `onSaved` cierra el panel. Para poder confirmar, marcar la llegada o
// cobrar sin cerrarlo, aqui se mezclan por orden de frescura: la foto, la fila que
// la agenda mantiene al dia, los extras que se piden al abrir y lo que acaba de
// hacer esta persona.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { cacheado } from '@/lib/datos/cacheado';
import { FRESCURA } from '@/lib/datos/queryClient';
import { clavesConfig, leerNegocioConfig } from '@/lib/datos/configuracionSalon';
import { bloqueaSolape } from '@/lib/constants';
import { reportarError } from '@/lib/reportarError';
import { citasACobrar, aCents, estadoSenal, resumenCobro, senalPagadaCents, type EstadoSenal, type ResumenCobro } from '@/lib/agenda/dineroCita';
import { tramosDeLaCadena } from '@/lib/agenda/cadenaOperaciones';
import { esReservaGrupo } from '@/lib/agenda/cadena';
import { faseDeCita, type FaseCita } from '@/lib/agenda/estadoCita';
import { modoSolapamiento, type ModoSolapamiento } from '@/lib/agenda/solapamiento';
import { defectosDomicilio, reglasEquipo, type DefectosDomicilio, type ReglasEquipo } from '@/lib/portal/domicilio';
import { useModulo } from '@/lib/negocio/usePerfil';
import { cargarExtras, type ExtrasCita } from '@/lib/agenda/operacionesCita';
import { mismoValor, type CitaDia } from '@/lib/agenda/reglasCita';

export interface PropsInspector {
  onClose: () => void;
  onSaved?: (campos?: any) => void;
  onDuplicate?: () => void;
  /** Abrir el alta de la siguiente cita de esta persona, ya rellena (volver a reservar al cobrar). */
  onReservarProxima?: (d: { clienteId: string; servicioId: string | null; profId: string | null; fecha: Date; hora: string }) => void;
  onAbrirCita?: (c: any) => void;
  cita: any;
  servicios: any[];
  categorias: any[];
  clientes: any[];
  profesionales: any[];
  citasHoy?: any[];
  allCitas?: any[];
  retrasosActivo?: boolean;
  avisarRetrasoActivo?: boolean;
  bloqueos?: any[];
}

export type ModoCobro = 'auto' | 'solo_esta' | 'todas';

export interface CitaViva {
  cita: any;
  fase: FaseCita;
  ahora: number;
  cliente: any | null;
  servicio: any | null;
  profesional: any | null;
  extras: ExtrasCita | null;
  negocioId: string;
  modo: ModoSolapamiento;
  /** Trayecto y tarifa que propone el salon al marcar una cita a domicilio (Ajustes). */
  domicilioDefecto: DefectosDomicilio;
  /** Donde trabaja cada uno y que no se hace en casa (Ajustes > A domicilio). */
  domicilioReglas: ReglasEquipo;
  /** Lo que ocupa hueco el dia de la cita. */
  delDia: CitaDia[];
  tramos: any[];
  esGrupo: boolean;
  senal: EstadoSenal;
  citasCobro: any[];
  resumen: ResumenCobro | null;
  modoCobro: ModoCobro;
  setModoCobro: (m: ModoCobro) => void;
  parchear: (p: Record<string, unknown>) => void;
  recargarExtras: () => Promise<void>;
}

export function useCitaViva(p: PropsInspector): CitaViva {
  const { cita: foto, allCitas, citasHoy, clientes, servicios, profesionales } = p;
  const conDomicilio = useModulo('domicilio');
  const qc = useQueryClient();
  const [parche, setParche] = useState<Record<string, unknown>>({});
  const [extrasLista, setExtrasLista] = useState<ExtrasCita[] | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [modoCobro, setModoCobro] = useState<ModoCobro>('auto');

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const fila = useMemo(() => (allCitas ?? []).find((c: any) => c.id === foto.id), [allCitas, foto.id]);
  const extras = useMemo(() => extrasLista?.find((e) => e.id === foto.id) ?? null, [extrasLista, foto.id]);

  const cita = useMemo(
    () => ({
      ...foto,
      ...fila,
      ...(extras?.cita_fases ? { cita_fases: extras.cita_fases } : {}),
      ...parche,
    }),
    [foto, fila, extras, parche],
  );

  const tramos = useMemo(() => tramosDeLaCadena(cita, allCitas), [cita, allCitas]);
  const idsCadena = tramos.map((t: any) => t.id).join(',');

  const recargarExtras = useCallback(async () => {
    try {
      setExtrasLista(await cargarExtras(idsCadena.split(',').filter(Boolean)));
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setExtrasLista((prev) => prev ?? []);
    }
  }, [idsCadena]);

  // Las fases cambian tambien desde fuera (otra persona, la agenda): se vuelven a pedir.
  const huellaFases = JSON.stringify(fila?.cita_fases ?? null);
  useEffect(() => {
    recargarExtras();
  }, [recargarExtras, huellaFases]);

  // Lo que hizo esta persona vale hasta que la agenda se pone al dia. Despues manda la
  // agenda: si no, un cambio posterior (arrastrar la cita) quedaria tapado.
  useEffect(() => {
    if (!fila) return;
    setParche((prev) => {
      const vivas = Object.keys(prev).filter((k) => !mismoValor(fila[k], prev[k]));
      if (vivas.length === Object.keys(prev).length) return prev;
      return Object.fromEntries(vivas.map((k) => [k, prev[k]]));
    });
  }, [fila]);

  const negocioId = extras?.negocio_id ?? cita.negocio_id ?? '';

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    cacheado(qc, clavesConfig.negocioConfig(negocioId), () => leerNegocioConfig(negocioId), FRESCURA.referencia).then(
      ({ data }) => {
        if (vivo) setConfig(data as Record<string, unknown>);
      },
    );
    return () => {
      vivo = false;
    };
  }, [negocioId, qc]);

  const delDia = useMemo(() => {
    const dia = new Date(cita.inicio).toDateString();
    const lista = (allCitas?.length ? allCitas : (citasHoy ?? [])) as any[];
    return lista.filter((c) => bloqueaSolape(c.estado) && new Date(c.inicio).toDateString() === dia);
  }, [allCitas, citasHoy, cita.inicio]);

  const citasCobro = useMemo(() => citasACobrar(cita, allCitas, modoCobro), [cita, allCitas, modoCobro]);

  const resumen = useMemo(() => {
    if (!extrasLista) return null;
    return resumenCobro(
      citasCobro.map((c: any) => {
        const e = extrasLista.find((x) => x.id === c.id);
        const srv = servicios.find((s: any) => s.id === c.servicio_id);
        return {
          servicioCents: aCents(srv?.precio),
          extrasCents: (e?.cita_addons ?? []).reduce((s, a) => s + aCents(a.service_addons?.precio), 0),
          productosCents: (e?.cita_productos ?? []).reduce((s, x) => s + x.precio_cents * x.cantidad, 0),
          desplazamientoCents: c.domicilio ? aCents(c.domicilio_tarifa) : 0,
          senalCents: senalPagadaCents(e?.pagos),
        };
      }),
    );
  }, [extrasLista, citasCobro, servicios]);

  const parchear = useCallback((c: Record<string, unknown>) => setParche((prev) => ({ ...prev, ...c })), []);

  return {
    cita,
    fase: faseDeCita(cita, ahora),
    ahora,
    cliente: clientes.find((c: any) => c.id === cita.cliente_id) ?? null,
    servicio: servicios.find((s: any) => s.id === cita.servicio_id) ?? null,
    profesional: profesionales.find((x: any) => x.id === cita.profesional_id) ?? null,
    extras,
    negocioId,
    modo: modoSolapamiento(config),
    domicilioDefecto: defectosDomicilio(config),
    domicilioReglas: reglasEquipo(config, conDomicilio),
    delDia,
    tramos,
    esGrupo: esReservaGrupo(cita.grupo_id, allCitas),
    senal: estadoSenal(extras ?? {}),
    citasCobro,
    resumen,
    modoCobro,
    setModoCobro,
    parchear,
    recargarExtras,
  };
}

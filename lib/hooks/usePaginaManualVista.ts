// El aviso de primera visita ya no existe (ver components/manuals/AvisoPrimeraVisita.web.tsx).
// Se queda con esta forma porque lo llaman quince pantallas de otros frentes; asi no leen
// ni escriben el perfil al abrirse. Al rehacerlas, se quita y se borra.

export interface PaginaManualVista {
  loading: boolean;
  visto: boolean;
  marcarVisto: () => void;
}

const SIN_AVISO: PaginaManualVista = { loading: false, visto: true, marcarVisto: () => {} };

export function usePaginaManualVista(_pageKey: string): PaginaManualVista {
  return SIN_AVISO;
}

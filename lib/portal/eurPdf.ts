// Lo unico que el PDF de presupuestos necesita de lib/presupuestos.ts, que trae supabase-js y React
// Native. scripts/build-portal.mjs lo sustituye al compilar: el portal no carga nada de la app.
export const eur = (cents: number): string => `${((cents || 0) / 100).toFixed(2)} €`;

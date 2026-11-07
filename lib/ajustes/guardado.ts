// Cola de guardado de Ajustes. Separada de React para poder probarla sin navegador: en la demo el
// guardado no se ejecuta nunca, asi que ningun recorrido de pantalla llegaria a ejercitar esto.
//
// Tres promesas que tiene que cumplir:
//   1. Solo se escribe lo tocado: nunca un defecto que el salon no ha elegido.
//   2. Dos cambios seguidos no se pisan: van en fila, y cada uno relee la fila antes de fusionar.
//   3. Si falla, no se pierde nada: lo no guardado vuelve a la cola para reintentarlo.

import { fusionarCambios } from './config';

export interface DestinosGuardado {
  leerConfig: () => Promise<Record<string, unknown> | null>;
  escribirConfig: (config: Record<string, unknown>) => Promise<void>;
  escribirPortal: (cambios: Record<string, unknown>) => Promise<void>;
}

export interface OyentesGuardado {
  alEmpezar?: () => void;
  alTerminar?: () => void;
  alFallar?: (error: unknown) => void;
}

export class ColaDeGuardado {
  private config: Record<string, unknown> = {};
  private portal: Record<string, unknown> = {};
  private fila: Promise<void> = Promise.resolve();

  constructor(private destinos: DestinosGuardado, private oyentes: OyentesGuardado = {}) {}

  anotarConfig(cambios: Record<string, unknown>): void { Object.assign(this.config, cambios); }
  anotarPortal(cambios: Record<string, unknown>): void { Object.assign(this.portal, cambios); }

  hayPendientes(): boolean {
    return Object.keys(this.config).length > 0 || Object.keys(this.portal).length > 0;
  }

  // Lo que iba a escribirse y se descarta: en la demo no hay nada que guardar.
  descartar(): void { this.config = {}; this.portal = {}; }

  vaciar(): Promise<void> {
    if (!this.hayPendientes()) return this.fila;
    const config = this.config;
    const portal = this.portal;
    this.config = {};
    this.portal = {};
    this.oyentes.alEmpezar?.();
    this.fila = this.fila.then(async () => {
      try {
        if (Object.keys(config).length) {
          const actual = await this.destinos.leerConfig();
          await this.destinos.escribirConfig(fusionarCambios(actual, config));
        }
        if (Object.keys(portal).length) await this.destinos.escribirPortal(portal);
        this.oyentes.alTerminar?.();
      } catch (e) {
        // Lo mas nuevo manda: si se ha vuelto a tocar la misma clave mientras fallaba, gana eso.
        this.config = { ...config, ...this.config };
        this.portal = { ...portal, ...this.portal };
        this.oyentes.alFallar?.(e);
      }
    });
    return this.fila;
  }
}

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { generacionesVacias, normalizarGeneraciones } from '../../src/core/generador/generaciones';
import type { CatalogoGeneraciones } from '../../src/core/generador/generaciones';
import type { RegistroIpc } from './as400/ipc';

/**
 * Cómo se generó cada programa (archivos, modos, relaciones), guardado en un JSON en los datos de la
 * aplicación. Todo lo que entra o sale pasa por `normalizarGeneraciones`.
 */
export class AlmacenGeneraciones {
  /** Las escrituras van una detrás de otra: dos guardados seguidos no se pisan. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(private readonly rutaArchivo: string) {}

  async leer(): Promise<CatalogoGeneraciones> {
    try {
      return normalizarGeneraciones(JSON.parse(await readFile(this.rutaArchivo, 'utf-8')));
    } catch {
      // Sin archivo o dañado: se parte de cero.
      return generacionesVacias();
    }
  }

  guardar(valor: unknown): Promise<CatalogoGeneraciones> {
    const catalogo = normalizarGeneraciones(valor);
    const trabajo = this.cola.then(async () => {
      await mkdir(dirname(this.rutaArchivo), { recursive: true });
      const temporal = `${this.rutaArchivo}.tmp`;
      await writeFile(temporal, JSON.stringify(catalogo, null, 2), 'utf-8');
      await rename(temporal, this.rutaArchivo);
      return catalogo;
    });
    this.cola = trabajo.catch(() => undefined);
    return trabajo;
  }
}

export interface RespuestaGeneraciones {
  catalogo: CatalogoGeneraciones;
  error: string | null;
}

export function registrarIpcGeneraciones(ipc: RegistroIpc, almacen: AlmacenGeneraciones): void {
  const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
  ipc.handle('generaciones:leer', async (): Promise<RespuestaGeneraciones> => {
    try {
      return { catalogo: await almacen.leer(), error: null };
    } catch (e) {
      return { catalogo: generacionesVacias(), error: mensaje(e) };
    }
  });
  ipc.handle('generaciones:guardar', async (_e, valor): Promise<RespuestaGeneraciones> => {
    try {
      return { catalogo: await almacen.guardar(valor), error: null };
    } catch (e) {
      return { catalogo: generacionesVacias(), error: mensaje(e) };
    }
  });
}

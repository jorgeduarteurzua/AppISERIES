import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { catalogoRelacionesVacio, normalizarCatalogoRelaciones } from '../../src/core/relaciones/guardadas';
import type { CatalogoRelaciones } from '../../src/core/relaciones/guardadas';
import type { RegistroIpc } from './as400/ipc';

/**
 * Catálogo de relaciones entre archivos, guardado en un JSON en los datos de la aplicación (uno solo para
 * todas las carpetas). Todo lo que entra o sale pasa por `normalizarCatalogoRelaciones`.
 */
export class AlmacenRelaciones {
  /** Las escrituras van una detrás de otra: dos guardados seguidos no se pisan. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(private readonly rutaArchivo: string) {}

  async leer(): Promise<CatalogoRelaciones> {
    try {
      return normalizarCatalogoRelaciones(JSON.parse(await readFile(this.rutaArchivo, 'utf-8')));
    } catch {
      // Sin archivo o dañado: se parte de cero.
      return catalogoRelacionesVacio();
    }
  }

  /** Guarda el catálogo (ya normalizado) y lo devuelve. */
  guardar(valor: unknown): Promise<CatalogoRelaciones> {
    const catalogo = normalizarCatalogoRelaciones(valor);
    const trabajo = this.cola.then(async () => {
      await mkdir(dirname(this.rutaArchivo), { recursive: true });
      // Se escribe aparte y se renombra: un corte a mitad no deja el archivo a medias.
      const temporal = `${this.rutaArchivo}.tmp`;
      await writeFile(temporal, JSON.stringify(catalogo, null, 2), 'utf-8');
      await rename(temporal, this.rutaArchivo);
      return catalogo;
    });
    this.cola = trabajo.catch(() => undefined);
    return trabajo;
  }
}

export interface RespuestaRelaciones {
  catalogo: CatalogoRelaciones;
  error: string | null;
}

export function registrarIpcRelaciones(ipc: RegistroIpc, almacen: AlmacenRelaciones): void {
  const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
  ipc.handle('relaciones:leer', async (): Promise<RespuestaRelaciones> => {
    try {
      return { catalogo: await almacen.leer(), error: null };
    } catch (e) {
      return { catalogo: catalogoRelacionesVacio(), error: mensaje(e) };
    }
  });
  ipc.handle('relaciones:guardar', async (_e, valor): Promise<RespuestaRelaciones> => {
    try {
      return { catalogo: await almacen.guardar(valor), error: null };
    } catch (e) {
      return { catalogo: catalogoRelacionesVacio(), error: mensaje(e) };
    }
  });
}

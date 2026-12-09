/**
 * Cómo se generó cada programa nuevo con archivos: el tipo, los archivos con su modo, la biblioteca, el
 * autor y las relaciones que se usaron. Sirve para volver a ver las relaciones, agregar archivos y
 * regenerar el programa. Se guarda en los datos de la aplicación, por miembro (un programa por nombre).
 * Son funciones puras: la fecha se recibe como texto ISO.
 */
import { normalizarCatalogoRelaciones } from '../relaciones/guardadas';
import { RE_NOMBRE_ARCHIVO } from '../relaciones/modelo';
import type { Relacion } from '../relaciones/modelo';
import type { ModoArchivo } from './accesoArchivos';

export interface GeneracionPrograma {
  miembro: string;
  tipo: string;
  autor: string;
  bibliotecaDatos: string;
  archivos: Array<{ nombre: string; modo: ModoArchivo }>;
  /** Las relaciones con las que se generó la lectura relacionada (copias: no cambian si luego se editan las guardadas). */
  relaciones: Relacion[];
  actualizada: string;
}

export interface CatalogoGeneraciones {
  version: 1;
  programas: GeneracionPrograma[];
}

export const MAX_GENERACIONES = 500;
const MAX_ARCHIVOS = 60;

export const generacionesVacias = (): CatalogoGeneraciones => ({ version: 1, programas: [] });

const texto = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '');
const nombreValido = (x: unknown): x is string => typeof x === 'string' && RE_NOMBRE_ARCHIVO.test(x.trim().toUpperCase());

/** Lo que se lee de un archivo de configuración, con la forma correcta (descarta lo que no sirve). */
export function normalizarGeneraciones(valor: unknown): CatalogoGeneraciones {
  const lista = (valor as Partial<CatalogoGeneraciones> | null)?.programas;
  if (!Array.isArray(lista)) return generacionesVacias();
  const porMiembro = new Map<string, GeneracionPrograma>();
  for (const x of lista as Array<Partial<GeneracionPrograma> | null>) {
    if (!x || typeof x !== 'object' || !nombreValido(x.miembro) || !Array.isArray(x.archivos)) continue;
    const vistos = new Set<string>();
    const archivos: GeneracionPrograma['archivos'] = [];
    for (const a of x.archivos.slice(0, MAX_ARCHIVOS) as Array<{ nombre?: unknown; modo?: unknown } | null>) {
      if (!a || !nombreValido(a.nombre)) continue;
      const nombre = a.nombre.trim().toUpperCase();
      if (vistos.has(nombre)) continue;
      vistos.add(nombre);
      archivos.push({ nombre, modo: a.modo === 'nativo' ? 'nativo' : 'sql' });
    }
    if (archivos.length === 0) continue;
    const miembro = x.miembro.trim().toUpperCase();
    porMiembro.set(miembro, {
      miembro,
      tipo: texto(x.tipo, 12),
      autor: texto(x.autor, 60),
      bibliotecaDatos: texto(x.bibliotecaDatos, 10),
      archivos,
      relaciones: normalizarCatalogoRelaciones({ relaciones: x.relaciones }).relaciones.map(({ id, origen, destino, pares, fuente, filtros, lectura }) => ({
        id,
        origen,
        destino,
        pares,
        fuente,
        ...(filtros ? { filtros } : {}),
        ...(lectura ? { lectura } : {}),
      })),
      actualizada: texto(x.actualizada, 40),
    });
  }
  return { version: 1, programas: [...porMiembro.values()].slice(-MAX_GENERACIONES) };
}

/** Agrega o reemplaza la generación de un programa. */
export function guardarGeneracion(cat: CatalogoGeneraciones, g: Omit<GeneracionPrograma, 'actualizada'>, ahora: string): CatalogoGeneraciones {
  const miembro = g.miembro.trim().toUpperCase();
  const otras = cat.programas.filter((p) => p.miembro !== miembro);
  return normalizarGeneraciones({ version: 1, programas: [...otras, { ...g, miembro, actualizada: ahora }] });
}

export function quitarGeneracion(cat: CatalogoGeneraciones, miembro: string): CatalogoGeneraciones {
  const m = miembro.trim().toUpperCase();
  return { version: 1, programas: cat.programas.filter((p) => p.miembro !== m) };
}

export const generacionDe = (cat: CatalogoGeneraciones, miembro: string): GeneracionPrograma | null =>
  cat.programas.find((p) => p.miembro === miembro.trim().toUpperCase()) ?? null;

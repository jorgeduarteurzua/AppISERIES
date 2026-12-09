/**
 * Volver a generar un programa con archivos a partir de cómo se generó (ver core/generador/generaciones).
 */
import { generarProgramaConArchivos } from '@core/generador/programaConArchivos';
import type { TipoProgramaArchivos } from '@core/generador/programaConArchivos';
import type { Tabla } from '@core/tablas/modelo';
import type { DatosGeneracion } from './storeProgramas';
import { resolverDesde } from './storeTablas';

export const TIPOS_COBOL = ['CBL', 'CBLLE', 'SQLCBL', 'SQLCBLLE'] as const;
export const esTipoCobol = (tipo: string): boolean => (TIPOS_COBOL as readonly string[]).includes(tipo);
export const esTipoSql = (tipo: string): boolean => tipo === 'SQLCBL' || tipo === 'SQLCBLLE';

/**
 * La misma generación con otro tipo de programa. Sin SQL en el tipo, todos los archivos pasan a nativo.
 * Al pasar de un tipo sin SQL a uno con SQL, todos pasan a SQL (se pueden cambiar uno por uno después).
 */
export function conTipo(g: DatosGeneracion, tipo: string): DatosGeneracion {
  if (!esTipoSql(tipo)) return { ...g, tipo, archivos: g.archivos.map((a) => ({ ...a, modo: 'nativo' as const })) };
  if (!esTipoSql(g.tipo)) return { ...g, tipo, archivos: g.archivos.map((a) => ({ ...a, modo: 'sql' as const })) };
  return { ...g, tipo };
}

export interface ResultadoRegenerar {
  cobol: string;
  advertencias: string[];
  error: string | null;
}

/** Genera de nuevo el programa. Los archivos tienen que estar abiertos en Tablas. */
export function regenerar(g: DatosGeneracion, catalogo: Record<string, Tabla>): ResultadoRegenerar {
  const faltan = g.archivos.filter((a) => !catalogo[a.nombre]).map((a) => a.nombre);
  if (faltan.length > 0) {
    return { cobol: '', advertencias: [], error: `Faltan en Tablas: ${faltan.join(', ')}. Abra la carpeta con sus fuentes PF y LF.` };
  }
  const nombres = new Set(g.archivos.map((a) => a.nombre));
  try {
    const r = generarProgramaConArchivos({
      nombrePrograma: g.miembro,
      tipo: g.tipo as TipoProgramaArchivos,
      autor: g.autor,
      archivos: g.archivos.map((a) => ({ nombre: a.nombre, tabla: catalogo[a.nombre], modo: a.modo })),
      resolverArchivo: resolverDesde(catalogo),
      bibliotecaDatos: g.archivos.some((a) => a.modo === 'sql') ? g.bibliotecaDatos : '',
      relaciones: g.relaciones.filter((r) => nombres.has(r.origen) && nombres.has(r.destino)),
      catalogo,
    });
    return { ...r, error: null };
  } catch (e) {
    return { cobol: '', advertencias: [], error: e instanceof Error ? e.message : String(e) };
  }
}

export const AVISO_PERDIDA =
  'Se vuelve a generar el programa y se perderá lo que tiene ahora, incluidos los cambios hechos a mano. Lo anterior no se puede recuperar desde la aplicación.';

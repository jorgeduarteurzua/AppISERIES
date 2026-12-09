/**
 * Relaciones entre archivos (PF y LF): qué campos de un archivo se corresponden con qué campos de otro,
 * para leer los datos de uno a partir del otro. Es la base del diagrama de relaciones y de la lectura
 * relacionada que se genera en un programa.
 *
 * Una relación va de un archivo de origen (el que ya se leyó) a uno de destino (el que se busca), por
 * igualdad de campos: cada par es «campo del origen = campo del destino».
 */
import type { Tabla } from '../tablas/modelo';

/** De dónde sale la relación: la hizo el usuario, ya existe en el DDS, la une un programa o se sugiere por los nombres. */
export type FuenteRelacion = 'usuario' | 'jfile' | 'pfile' | 'reffld' | 'programa' | 'sugerida';

export interface ParCampos {
  /** Campo del archivo de origen. */
  origen: string;
  /** Campo del archivo de destino. */
  destino: string;
}

export type OperadorFiltro = '=' | '<>' | '>' | '>=' | '<' | '<=';
export const OPERADORES_FILTRO: readonly OperadorFiltro[] = ['=', '<>', '>', '>=', '<', '<='];
export const MAX_FILTROS = 8;
export const MAX_LARGO_VALOR = 60;

/**
 * Una condición fija que se agrega a la relación, además de la igualdad de campos: por ejemplo, solo las
 * direcciones de tipo 'P' (`DIRECCION.TIPO = 'P'`). El valor es un literal, no un campo ni una variable.
 */
export interface FiltroRelacion {
  /** En qué archivo de la relación está el campo. */
  en: 'origen' | 'destino';
  campo: string;
  operador: OperadorFiltro;
  /** El valor sin comillas: un número (`10`, `-3.5`) o un texto. */
  valor: string;
}

/**
 * Cómo se lee el archivo de destino a partir del de origen (el «padre», que ya está leído):
 * uno lee un solo registro (1:1 o N:1) y arios recorre todos los que coinciden (1:N).
 * Sin elegir, se deduce de las llaves.
 */
export type LecturaRelacion = 'uno' | 'varios';
export const LECTURAS: readonly LecturaRelacion[] = ['uno', 'varios'];

export interface Relacion {
  /** Estable: depende solo de los archivos, de los pares y de los filtros. */
  id: string;
  origen: string;
  destino: string;
  pares: ParCampos[];
  fuente: FuenteRelacion;
  /** Condiciones fijas, si las hay. Sin filtros no existe la propiedad. */
  filtros?: FiltroRelacion[];
  /** Un registro o varios del destino; sin la propiedad se deduce de las llaves. */
  lectura?: LecturaRelacion;
}

/** Los archivos abiertos en Tablas, por nombre (la forma de `useTablas.catalogo`). */
export type CatalogoTablas = Record<string, Tabla>;

export const RE_NOMBRE_ARCHIVO = /^[A-Z$#@][A-Z0-9$#@_]{0,9}$/;

/** Nombre de archivo en mayúsculas y sin biblioteca: `lib/archivo` -> `ARCHIVO`. */
export function nombreSinBiblioteca(texto: string): string {
  return texto.trim().replace(/^.*\//, '').toUpperCase();
}

/** Un filtro dejado con la forma normal: nombre del campo en mayúsculas; el valor tal cual (un texto puede llevar espacios). */
export function normalizarFiltro(f: FiltroRelacion): FiltroRelacion {
  return { en: f.en, campo: f.campo.trim().toUpperCase(), operador: f.operador, valor: f.valor };
}

const textoDeFiltro = (f: FiltroRelacion): string => `${f.en === 'origen' ? 'O' : 'D'}.${f.campo.toUpperCase()}${f.operador}${JSON.stringify(f.valor)}`;

/** Identificador de una relación: no cambia con el orden de los pares ni de los filtros. */
export function idRelacion(origen: string, destino: string, pares: ParCampos[], filtros: FiltroRelacion[] = []): string {
  const lista = pares.map((p) => `${p.origen.toUpperCase()}=${p.destino.toUpperCase()}`).sort();
  const base = `${origen.toUpperCase()}>${destino.toUpperCase()}:${lista.join('+')}`;
  return filtros.length === 0 ? base : `${base}|${filtros.map(textoDeFiltro).sort().join('|')}`;
}

export function crearRelacion(
  origen: string,
  destino: string,
  pares: ParCampos[],
  fuente: FuenteRelacion,
  filtros: FiltroRelacion[] = [],
  lectura?: LecturaRelacion,
): Relacion {
  const o = nombreSinBiblioteca(origen);
  const d = nombreSinBiblioteca(destino);
  const ps = pares.map((p) => ({ origen: p.origen.trim().toUpperCase(), destino: p.destino.trim().toUpperCase() }));
  const fs = filtros.map(normalizarFiltro);
  return { id: idRelacion(o, d, ps, fs), origen: o, destino: d, pares: ps, fuente, ...(fs.length > 0 ? { filtros: fs } : {}), ...(lectura ? { lectura } : {}) };
}

/** La misma relación con otros pares o filtros (conserva el origen y el destino). */
export function conCambios(
  r: Relacion,
  cambios: { pares?: ParCampos[]; filtros?: FiltroRelacion[]; fuente?: FuenteRelacion; lectura?: LecturaRelacion | null },
): Relacion {
  const lectura = cambios.lectura === undefined ? r.lectura : (cambios.lectura ?? undefined);
  return crearRelacion(r.origen, r.destino, cambios.pares ?? r.pares, cambios.fuente ?? r.fuente, cambios.filtros ?? r.filtros ?? [], lectura);
}

/**
 * La misma relación vista desde el otro archivo: el origen pasa a ser el destino. Los pares y filtros se dan vuelta.
 * La lectura (uno o varios) se pierde: depende de cuál sea ahora el destino.
 */
export function invertirRelacion(r: Relacion): Relacion {
  return crearRelacion(
    r.destino,
    r.origen,
    r.pares.map((p) => ({ origen: p.destino, destino: p.origen })),
    r.fuente,
    (r.filtros ?? []).map((f) => ({ ...f, en: f.en === 'origen' ? 'destino' : 'origen' })),
  );
}

/** Resuelve un archivo por nombre (para `camposDelArchivo`, que busca el físico de un lógico). */
export const resolverEn = (catalogo: CatalogoTablas) => (nombre: string): Tabla | null => catalogo[nombre.toUpperCase()] ?? null;

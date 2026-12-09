/**
 * Relaciones que el usuario guardó: un catálogo único para toda la aplicación (no por carpeta), con
 * cuántas veces se usó cada una y cuándo, para ofrecer primero las que más se usan.
 * Son funciones puras: la fecha se recibe como texto ISO.
 */
import { LECTURAS, MAX_FILTROS, MAX_LARGO_VALOR, OPERADORES_FILTRO, RE_NOMBRE_ARCHIVO, crearRelacion, idRelacion } from './modelo';
import type { FiltroRelacion, ParCampos, Relacion } from './modelo';

export interface RelacionGuardada extends Relacion {
  /** Cuántas veces se usó para generar un programa. */
  usos: number;
  creada: string;
  ultimoUso: string | null;
}

export interface CatalogoRelaciones {
  version: 1;
  relaciones: RelacionGuardada[];
}

export const MAX_RELACIONES = 500;
const MAX_PARES = 16;

export const catalogoRelacionesVacio = (): CatalogoRelaciones => ({ version: 1, relaciones: [] });

const esTexto = (x: unknown): x is string => typeof x === 'string';
const nombreValido = (x: unknown): x is string => esTexto(x) && RE_NOMBRE_ARCHIVO.test(x.trim().toUpperCase());

/** Los filtros que se leen del disco: los de forma válida, hasta el máximo. */
function filtrosLeidos(valor: unknown): FiltroRelacion[] {
  if (!Array.isArray(valor)) return [];
  const salida: FiltroRelacion[] = [];
  for (const f of valor.slice(0, MAX_FILTROS) as Array<Partial<FiltroRelacion> | null>) {
    if (!f || typeof f !== 'object') continue;
    const en = f.en === 'origen' || f.en === 'destino' ? f.en : null;
    const operador = OPERADORES_FILTRO.find((o) => o === f.operador);
    if (!en || !operador || !nombreValido(f.campo) || !esTexto(f.valor) || f.valor.length > MAX_LARGO_VALOR) continue;
    salida.push({ en, campo: f.campo.trim().toUpperCase(), operador, valor: f.valor });
  }
  return salida;
}

/** Lo que se lee de un archivo de configuración, dejado con la forma correcta (descarta lo que no sirve). */
export function normalizarCatalogoRelaciones(valor: unknown): CatalogoRelaciones {
  const lista = (valor as Partial<CatalogoRelaciones> | null)?.relaciones;
  if (!Array.isArray(lista)) return catalogoRelacionesVacio();
  const porId = new Map<string, RelacionGuardada>();
  for (const x of lista as Array<Partial<RelacionGuardada> | null>) {
    if (!x || typeof x !== 'object' || !nombreValido(x.origen) || !nombreValido(x.destino) || !Array.isArray(x.pares)) continue;
    const pares: ParCampos[] = [];
    for (const p of x.pares.slice(0, MAX_PARES) as Array<Partial<ParCampos> | null>) {
      if (p && nombreValido(p.origen) && nombreValido(p.destino)) {
        pares.push({ origen: p.origen.trim().toUpperCase(), destino: p.destino.trim().toUpperCase() });
      }
    }
    if (pares.length === 0) continue;
    const rel = crearRelacion(x.origen, x.destino, pares, 'usuario', filtrosLeidos(x.filtros), LECTURAS.find((l) => l === x.lectura));
    const g: RelacionGuardada = {
      ...rel,
      usos: Number.isInteger(x.usos) && (x.usos as number) >= 0 ? (x.usos as number) : 0,
      creada: esTexto(x.creada) ? x.creada : '',
      ultimoUso: esTexto(x.ultimoUso) ? x.ultimoUso : null,
    };
    const previa = porId.get(g.id);
    if (!previa || g.usos > previa.usos) porId.set(g.id, g);
  }
  return { version: 1, relaciones: [...porId.values()].slice(0, MAX_RELACIONES) };
}

/** Guarda una relación. Si ya estaba (mismos archivos y pares) conserva su uso. */
export function guardarRelacion(cat: CatalogoRelaciones, rel: Relacion, ahora: string): CatalogoRelaciones {
  const nueva = crearRelacion(rel.origen, rel.destino, rel.pares, 'usuario', rel.filtros ?? [], rel.lectura);
  if (nueva.pares.length === 0) throw new Error('La relación no tiene campos.');
  const existente = cat.relaciones.find((r) => r.id === nueva.id);
  if (existente) {
    // El id no depende de la lectura: guardar de nuevo con otra lectura la actualiza.
    if (existente.lectura === nueva.lectura) return cat;
    const { lectura: _anterior, ...sinLectura } = existente;
    return { ...cat, relaciones: cat.relaciones.map((r) => (r.id === nueva.id ? { ...sinLectura, ...(nueva.lectura ? { lectura: nueva.lectura } : {}) } : r)) };
  }
  if (cat.relaciones.length >= MAX_RELACIONES) throw new Error(`Hay ${MAX_RELACIONES} relaciones guardadas: borre alguna antes de agregar otra.`);
  return { ...cat, relaciones: [...cat.relaciones, { ...nueva, usos: 0, creada: ahora, ultimoUso: null }] };
}

/** Anota que una relación se usó (la guarda si todavía no estaba). */
export function registrarUso(cat: CatalogoRelaciones, rel: Relacion, ahora: string): CatalogoRelaciones {
  const id = idRelacion(rel.origen, rel.destino, rel.pares, rel.filtros ?? []);
  const base = cat.relaciones.some((r) => r.id === id) ? cat : guardarRelacion(cat, rel, ahora);
  return { ...base, relaciones: base.relaciones.map((r) => (r.id === id ? { ...r, usos: r.usos + 1, ultimoUso: ahora } : r)) };
}

export function quitarRelacion(cat: CatalogoRelaciones, id: string): CatalogoRelaciones {
  return { ...cat, relaciones: cat.relaciones.filter((r) => r.id !== id) };
}

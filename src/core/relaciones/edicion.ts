/**
 * Cambios que el usuario hace a una relación desde el diagrama: unir dos campos, quitar un par, agregar o
 * quitar un filtro. Todas devuelven una relación nueva (con otro id) y no tocan la que reciben. La relación
 * que sale de un cambio queda como del usuario.
 */
import { MAX_FILTROS, conCambios, crearRelacion } from './modelo';
import type { FiltroRelacion, ParCampos, Relacion } from './modelo';

/** Un campo de un archivo, como se elige en el diagrama. */
export interface CampoElegido {
  archivo: string;
  campo: string;
}

/**
 * Agrega a la relación el par «campo = campo». Sin relación todavía, la crea con el primer archivo como
 * origen. Lanza un Error con el motivo si los campos no sirven.
 */
export function unirCampos(actual: Relacion | null, desde: CampoElegido, hasta: CampoElegido): Relacion {
  const a = desde.archivo.toUpperCase();
  const b = hasta.archivo.toUpperCase();
  if (a === b) throw new Error('Elija campos de dos archivos distintos.');
  const base = actual ?? crearRelacion(a, b, [], 'usuario');
  const directa = base.origen === a && base.destino === b;
  const inversa = base.origen === b && base.destino === a;
  if (!directa && !inversa) throw new Error(`La relación es entre ${base.origen} y ${base.destino}.`);
  const par: ParCampos = directa ? { origen: desde.campo, destino: hasta.campo } : { origen: hasta.campo, destino: desde.campo };
  const norm = { origen: par.origen.toUpperCase(), destino: par.destino.toUpperCase() };
  if (base.pares.some((p) => p.origen === norm.origen && p.destino === norm.destino)) throw new Error('Ese par ya está en la relación.');
  return conCambios(base, { pares: [...base.pares, par], fuente: 'usuario' });
}

/** Quita un par. Una relación necesita al menos uno: quitar el último lanza un Error. */
export function quitarPar(rel: Relacion, indice: number): Relacion {
  if (indice < 0 || indice >= rel.pares.length) throw new Error('Ese par no existe.');
  if (rel.pares.length === 1) throw new Error('La relación necesita al menos un par de campos.');
  return conCambios(rel, { pares: rel.pares.filter((_, i) => i !== indice), fuente: 'usuario' });
}

/** Agrega un filtro (una condición fija con un valor). Lanza un Error si ya hay el máximo o está repetido. */
export function agregarFiltro(rel: Relacion, filtro: FiltroRelacion): Relacion {
  const actuales = rel.filtros ?? [];
  if (actuales.length >= MAX_FILTROS) throw new Error(`Una relación admite hasta ${MAX_FILTROS} filtros.`);
  const nueva = conCambios(rel, { filtros: [...actuales, filtro], fuente: 'usuario' });
  if (nueva.filtros!.length !== new Set(nueva.filtros!.map((f) => JSON.stringify(f))).size) throw new Error('Ese filtro ya está en la relación.');
  return nueva;
}

export function quitarFiltro(rel: Relacion, indice: number): Relacion {
  const actuales = rel.filtros ?? [];
  if (indice < 0 || indice >= actuales.length) throw new Error('Ese filtro no existe.');
  return conCambios(rel, { filtros: actuales.filter((_, i) => i !== indice), fuente: 'usuario' });
}

/** Una relación que viene de otro lado (un programa, el DDS, una sugerencia) pasa a ser del usuario para poder cambiarla. */
export function comoDelUsuario(rel: Relacion): Relacion {
  return conCambios(rel, { fuente: 'usuario' });
}

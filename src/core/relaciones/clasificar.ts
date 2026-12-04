/**
 * Revisa una relación y dice cómo se leería el archivo de destino a partir del de origen.
 *
 * - Por la llave completa del destino: 1:1 si el destino es UNIQUE, 1:N si puede repetir la llave.
 * - Por el comienzo de la llave del destino (llave parcial): 1:N. En E/S nativa se posiciona con START
 *   y se lee mientras la parte compartida no cambie.
 * - Sin ruta de acceso: los campos no son el comienzo de la llave del destino. En nativo hay que usar
 *   un lógico cuya llave empiece por esos campos; con SQL no hace falta.
 */
import { camposDelArchivo } from '../edicion/camposDeArchivo';
import type { CampoDeArchivo } from '../edicion/camposDeArchivo';
import { indicesDe } from '../tablas/indices';
import { llavesDe } from '../tablas/modelo';
import type { Tabla } from '../tablas/modelo';
import { MAX_FILTROS, MAX_LARGO_VALOR, OPERADORES_FILTRO, resolverEn } from './modelo';
import type { CatalogoTablas, FiltroRelacion, ParCampos, Relacion } from './modelo';

export interface ProblemaRelacion {
  nivel: 'error' | 'aviso';
  mensaje: string;
}

export type Cardinalidad = '1:1' | '1:N';
export type Acceso = 'llave' | 'llave-parcial' | 'sin-ruta';

export interface Clasificacion {
  cardinalidad: Cardinalidad;
  acceso: Acceso;
  /** La parte de la llave del destino que se usa para leer, en su orden. */
  llaveUsada: string[];
  /** Los pares en el orden de la llave del destino (los que no son de la llave, al final). */
  pares: ParCampos[];
  /** Lógicos del destino cuya llave empieza por los campos de la relación (ruta de acceso alternativa). */
  logicos: string[];
  problemas: ProblemaRelacion[];
}

const esFechaHora = (c: CampoDeArchivo) => c.tipo === 'L' || c.tipo === 'T' || c.tipo === 'Z';
/** Clase de dato: A alfanumérico, N numérico, L/T/Z fecha, hora y marca de tiempo. */
export const claseDeDato = (c: CampoDeArchivo): string => (esFechaHora(c) ? c.tipo : c.tipo === 'A' || c.tipo === '' ? 'A' : 'N');

/** Campos de un archivo por nombre. */
export function camposPorNombre(tabla: Tabla, catalogo: CatalogoTablas): Map<string, CampoDeArchivo> {
  return new Map(camposDelArchivo(tabla, resolverEn(catalogo)).map((c) => [c.nombre, c]));
}

/** Llave del archivo, en su orden. */
export function llaveDelArchivo(tabla: Tabla): string[] {
  const r = tabla.registros[0];
  return r ? llavesDe(r).map((k) => k.nombre.toUpperCase()) : [];
}

const textoClase: Record<string, string> = { A: 'alfanumérico', N: 'numérico', L: 'fecha', T: 'hora', Z: 'marca de tiempo' };

/** Los filtros: que su campo exista, que el valor sea de la clase del campo y que quepa. */
function validarFiltros(
  rel: Relacion,
  camposA: Map<string, CampoDeArchivo>,
  camposB: Map<string, CampoDeArchivo>,
  error: (m: string) => void,
  aviso: (m: string) => void,
): void {
  const filtros: FiltroRelacion[] = rel.filtros ?? [];
  if (filtros.length > MAX_FILTROS) error(`Hay más de ${MAX_FILTROS} filtros.`);
  for (const f of filtros) {
    const archivo = f.en === 'origen' ? rel.origen : rel.destino;
    const campo = (f.en === 'origen' ? camposA : camposB).get(f.campo);
    const nombre = `${archivo}.${f.campo}`;
    if (!OPERADORES_FILTRO.includes(f.operador)) error(`El operador «${f.operador}» del filtro de ${nombre} no es válido.`);
    if (!campo) {
      error(`El filtro usa ${f.campo}, que no es un campo de ${archivo}.`);
      continue;
    }
    if (f.valor.trim() === '') error(`El filtro de ${nombre} no tiene valor.`);
    else if (f.valor.length > MAX_LARGO_VALOR) error(`El valor del filtro de ${nombre} pasa de ${MAX_LARGO_VALOR} caracteres.`);
    else if (/[\u0000-\u001f]/.test(f.valor)) error(`El valor del filtro de ${nombre} tiene caracteres de control.`);
    const clase = claseDeDato(campo);
    if (clase === 'N') {
      if (!/^-?\d+(\.\d+)?$/.test(f.valor.trim())) error(`${nombre} es numérico: el valor «${f.valor}» tiene que ser un número.`);
    } else if (clase !== 'A') {
      aviso(`${nombre} es ${textoClase[clase]}: el valor del filtro se compara como texto (por ejemplo 2026-12-31).`);
    } else if (f.valor.length > campo.longitud) {
      aviso(`El valor «${f.valor}» tiene más caracteres (${f.valor.length}) que ${nombre} (${campo.longitud}): nunca coincidirá.`);
    }
  }
}

export function clasificarRelacion(rel: Relacion, catalogo: CatalogoTablas): Clasificacion {
  const problemas: ProblemaRelacion[] = [];
  const error = (mensaje: string) => problemas.push({ nivel: 'error', mensaje });
  const aviso = (mensaje: string) => problemas.push({ nivel: 'aviso', mensaje });
  const vacia: Clasificacion = { cardinalidad: '1:N', acceso: 'sin-ruta', llaveUsada: [], pares: rel.pares, logicos: [], problemas };

  const A = catalogo[rel.origen];
  const B = catalogo[rel.destino];
  if (rel.origen === rel.destino) error('Un archivo no se relaciona consigo mismo en esta versión.');
  if (!A) error(`${rel.origen} no está abierto en Tablas.`);
  if (!B) error(`${rel.destino} no está abierto en Tablas.`);
  if (rel.pares.length === 0) error('La relación no tiene campos: elija al menos un par.');
  if (!A || !B || rel.origen === rel.destino || rel.pares.length === 0) return vacia;

  const camposA = camposPorNombre(A, catalogo);
  const camposB = camposPorNombre(B, catalogo);
  const vistosDestino = new Set<string>();
  for (const p of rel.pares) {
    const a = camposA.get(p.origen);
    const b = camposB.get(p.destino);
    if (!a) error(`${p.origen} no es un campo de ${rel.origen}.`);
    if (!b) error(`${p.destino} no es un campo de ${rel.destino}.`);
    if (vistosDestino.has(p.destino)) error(`${p.destino} está dos veces en la relación.`);
    vistosDestino.add(p.destino);
    if (!a || !b) continue;
    const ca = claseDeDato(a);
    const cb = claseDeDato(b);
    if (ca !== cb) {
      error(`${rel.origen}.${p.origen} es ${textoClase[ca]} y ${rel.destino}.${p.destino} es ${textoClase[cb]}: no se pueden comparar.`);
    } else if (ca === 'N' && (a.longitud !== b.longitud || a.decimales !== b.decimales)) {
      aviso(`${p.origen} (${a.longitud},${a.decimales}) y ${p.destino} (${b.longitud},${b.decimales}) no tienen el mismo largo: los valores se comparan igual, pero conviene revisarlo.`);
    } else if (ca === 'A' && a.longitud !== b.longitud) {
      aviso(`${p.origen} (${a.longitud}) y ${p.destino} (${b.longitud}) no tienen el mismo largo: se rellena o se corta al comparar.`);
    }
  }
  validarFiltros(rel, camposA, camposB, error, aviso);
  if (problemas.some((p) => p.nivel === 'error')) return vacia;

  const llaveB = llaveDelArchivo(B);
  const unico = B.keywords.some((k) => k.nombre === 'UNIQUE');
  const destinos = new Set(rel.pares.map((p) => p.destino));
  let m = 0;
  while (m < llaveB.length && destinos.has(llaveB[m])) m++;

  const ordenados = [
    ...llaveB.slice(0, m).map((k) => rel.pares.find((p) => p.destino === k)!),
    ...rel.pares.filter((p) => !llaveB.slice(0, m).includes(p.destino)),
  ];
  const resto = rel.pares.filter((p) => !llaveB.slice(0, m).includes(p.destino));
  if (m > 0 && resto.length > 0) {
    aviso(`${resto.map((p) => p.destino).join(', ')} no ${resto.length === 1 ? 'es' : 'son'} parte del comienzo de la llave de ${rel.destino} (${llaveB.join(', ')}): se compara al leer, no al posicionar.`);
  }

  if (m === 0) {
    const logicos = indicesDe(rel.destino, catalogo)
      .filter((i) => i.llaves.length >= destinos.size && i.llaves.slice(0, destinos.size).every((k) => destinos.has(k.nombre.toUpperCase())))
      .map((i) => i.nombre);
    aviso(
      llaveB.length === 0
        ? `${rel.destino} no tiene llave: en E/S nativa no hay ruta de acceso; use SQL o un lógico.`
        : `${[...destinos].join(', ')} no es el comienzo de la llave de ${rel.destino} (${llaveB.join(', ')}): en E/S nativa no hay ruta de acceso.` +
            (logicos.length > 0 ? ` Sirve el lógico ${logicos.join(' o ')}; con SQL no hace falta.` : ' Use un lógico con esa llave o SQL.'),
    );
    return { cardinalidad: '1:N', acceso: 'sin-ruta', llaveUsada: [], pares: ordenados, logicos, problemas };
  }
  if (m === llaveB.length) {
    return { cardinalidad: unico ? '1:1' : '1:N', acceso: 'llave', llaveUsada: llaveB, pares: ordenados, logicos: [], problemas };
  }
  return { cardinalidad: '1:N', acceso: 'llave-parcial', llaveUsada: llaveB.slice(0, m), pares: ordenados, logicos: [], problemas };
}

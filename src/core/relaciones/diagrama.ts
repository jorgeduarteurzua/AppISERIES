/**
 * Diseño del diagrama de relaciones: dónde va cada caja (un archivo), qué campos muestra y por dónde pasa la
 * línea de cada pareja de archivos. Son funciones puras: el componente solo dibuja lo que devuelven.
 *
 * Una pareja de archivos tiene una sola línea. Si hay varias relaciones entre los mismos archivos (la del
 * DDS, la de un programa, la que guardó el usuario), la línea es la mejor y las demás quedan como «otras».
 */
import type { CampoDeArchivo } from '../edicion/camposDeArchivo';
import { camposPorNombre, clasificarRelacion, llaveDelArchivo } from './clasificar';
import type { Clasificacion } from './clasificar';
import type { RelacionesEntre } from './detectar';
import type { CatalogoTablas, Relacion } from './modelo';
import { tipoDeTabla } from '../tablas/modelo';

export type OrigenCandidata = 'trabajo' | 'guardada' | 'programa' | 'existente' | 'sugerida';

/** Una relación posible entre dos archivos y de dónde sale. */
export interface Candidata {
  relacion: Relacion;
  origen: OrigenCandidata;
  /** Programas que la usan (las que salen de los programas). */
  programas?: string[];
  /** Por qué se sugiere (las sugeridas). */
  motivo?: string;
}

export interface Pareja {
  /** Los dos archivos en orden alfabético: `A|B`. */
  clave: string;
  elegida: Candidata;
  clasificacion: Clasificacion;
  /** Las demás relaciones entre estos archivos, de mejor a peor. */
  otras: Candidata[];
}

/** De mayor a menor: lo que el usuario está armando, lo que guardó, lo que hacen los programas, el DDS y las sugerencias. */
const PRIORIDAD: Record<string, number> = { trabajo: 50, guardada: 40, programa: 30, jfile: 26, pfile: 22, reffld: 15, sugerida: 10 };

const prioridadDe = (c: Candidata): number => (c.origen === 'existente' ? (PRIORIDAD[c.relacion.fuente] ?? 20) : PRIORIDAD[c.origen]);

const PESO_ACCESO = { llave: 3, 'llave-parcial': 2, 'sin-ruta': 1 } as const;
/** Cuánto sirve una relación para leer: 0 con errores; por la llave completa más que por una parte; 1:1 un poco más que 1:N. */
export function puntajeDeLectura(c: Clasificacion): number {
  return c.problemas.some((p) => p.nivel === 'error') ? 0 : PESO_ACCESO[c.acceso] * 10 + (c.cardinalidad === '1:1' ? 1 : 0);
}

export const clavePareja = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Todas las relaciones conocidas entre los archivos elegidos, con su origen. */
export function candidatasDe(entre: RelacionesEntre, trabajo: Relacion[] = []): Candidata[] {
  return [
    ...trabajo.map((relacion): Candidata => ({ relacion, origen: 'trabajo' })),
    ...entre.guardadas.map((relacion): Candidata => ({ relacion, origen: 'guardada' })),
    ...entre.deProgramas.map((a): Candidata => ({ relacion: a.relacion, origen: 'programa', programas: a.programas })),
    ...entre.existentes.map((relacion): Candidata => ({ relacion, origen: 'existente' })),
    ...entre.sugeridas.map((s): Candidata => ({ relacion: s.relacion, origen: 'sugerida', motivo: s.motivo })),
  ];
}

/** Una pareja por cada par de archivos que tiene alguna relación; la elegida es la de más prioridad y mejor lectura. */
export function parejasDe(candidatas: Candidata[], catalogo: CatalogoTablas): Pareja[] {
  const porClave = new Map<string, Array<{ c: Candidata; clasificacion: Clasificacion }>>();
  const vistas = new Set<string>();
  for (const c of candidatas) {
    if (vistas.has(c.relacion.id)) continue;
    vistas.add(c.relacion.id);
    const k = clavePareja(c.relacion.origen, c.relacion.destino);
    const lista = porClave.get(k) ?? [];
    lista.push({ c, clasificacion: clasificarRelacion(c.relacion, catalogo) });
    porClave.set(k, lista);
  }
  const orden = (x: { c: Candidata; clasificacion: Clasificacion }, y: typeof x) =>
    prioridadDe(y.c) - prioridadDe(x.c) ||
    puntajeDeLectura(y.clasificacion) - puntajeDeLectura(x.clasificacion) ||
    (y.c.programas?.length ?? 0) - (x.c.programas?.length ?? 0) ||
    x.c.relacion.id.localeCompare(y.c.relacion.id);
  return [...porClave.entries()]
    .map(([clave, lista]) => {
      const [mejor, ...resto] = lista.sort(orden);
      return { clave, elegida: mejor.c, clasificacion: mejor.clasificacion, otras: resto.map((r) => r.c) };
    })
    .sort((a, b) => a.clave.localeCompare(b.clave));
}

// --- Cajas y líneas ---

export const ANCHO_CAJA = 230;
export const ALTO_ENCABEZADO = 28;
export const ALTO_FILA = 18;
export const ALTO_PIE = 22;
const SEPARACION_X = 160;
const SEPARACION_Y = 30;
const MARGEN = 30;

export interface FilaCaja {
  campo: string;
  llave: boolean;
  /** Está en alguna relación del diagrama (un par o un filtro). */
  relacionado: boolean;
  definicion: string;
  /** Posición del centro de la fila, dentro de la caja. */
  y: number;
}

export interface Caja {
  archivo: string;
  tipo: 'PF' | 'LF';
  x: number;
  y: number;
  ancho: number;
  alto: number;
  filas: FilaCaja[];
  /** Campos del archivo que no se muestran (se ven con «ver todos»). */
  ocultos: number;
  total: number;
  expandida: boolean;
  /** Hay más campos que los que se muestran compactos: se ofrece «ver todos» o «ver menos». */
  conPie: boolean;
}

export interface Linea {
  clave: string;
  pareja: Pareja;
  /** Trazo de la curva, en coordenadas del diagrama. */
  camino: string;
  desde: { x: number; y: number };
  hasta: { x: number; y: number };
  /** Punto medio de la curva, para el rótulo. */
  medio: { x: number; y: number };
  /** Texto del rótulo: `1:N RUT=RUT`. */
  rotulo: string;
}

export interface Diagrama {
  cajas: Caja[];
  lineas: Linea[];
  ancho: number;
  alto: number;
}

export interface OpcionesDiagrama {
  /** Archivos con todos sus campos a la vista. */
  expandidos?: ReadonlySet<string>;
  /** Posición de las cajas que el usuario movió. */
  posiciones?: Readonly<Record<string, { x: number; y: number }>>;
}

const definicionCorta = (c: CampoDeArchivo): string =>
  ['A', 'L', 'T', 'Z'].includes(c.tipo) ? `${c.longitud}${c.tipo}` : `${c.longitud},${c.decimales}${c.tipo}`;

/** Campos de un archivo que algún filtro o par de las parejas nombra. */
function camposRelacionados(archivo: string, parejas: Pareja[]): Set<string> {
  const s = new Set<string>();
  for (const p of parejas) {
    for (const r of [p.elegida.relacion]) {
      if (r.origen === archivo) {
        r.pares.forEach((x) => s.add(x.origen));
        (r.filtros ?? []).filter((f) => f.en === 'origen').forEach((f) => s.add(f.campo));
      }
      if (r.destino === archivo) {
        r.pares.forEach((x) => s.add(x.destino));
        (r.filtros ?? []).filter((f) => f.en === 'destino').forEach((f) => s.add(f.campo));
      }
    }
  }
  return s;
}

/** La caja de un archivo: sus llaves y sus campos relacionados, o todos si está expandida. Sin posición todavía. */
function cajaDe(archivo: string, catalogo: CatalogoTablas, parejas: Pareja[], expandida: boolean): Caja {
  const tabla = catalogo[archivo];
  const campos = [...camposPorNombre(tabla, catalogo).values()];
  const llaves = new Set(llaveDelArchivo(tabla));
  const rel = camposRelacionados(archivo, parejas);
  const ordenLlave = llaveDelArchivo(tabla);
  const compactos = [
    ...ordenLlave.flatMap((k) => campos.filter((c) => c.nombre === k)),
    ...campos.filter((c) => !llaves.has(c.nombre) && rel.has(c.nombre)),
  ];
  const visibles = expandida ? campos : compactos;
  const conPie = campos.length > compactos.length;
  const filas = visibles.map((c, i): FilaCaja => ({
    campo: c.nombre,
    llave: llaves.has(c.nombre),
    relacionado: rel.has(c.nombre),
    definicion: definicionCorta(c),
    y: ALTO_ENCABEZADO + i * ALTO_FILA + ALTO_FILA / 2,
  }));
  return {
    archivo,
    tipo: tipoDeTabla(tabla),
    x: 0,
    y: 0,
    ancho: ANCHO_CAJA,
    alto: ALTO_ENCABEZADO + filas.length * ALTO_FILA + (conPie ? ALTO_PIE : 6),
    filas,
    ocultos: campos.length - visibles.length,
    total: campos.length,
    expandida,
    conPie,
  };
}

/** Orden en que se colocan las cajas: de las más relacionadas a las menos, recorriendo las parejas. */
function ordenDeCajas(archivos: string[], parejas: Pareja[]): string[] {
  const vecinos = new Map<string, Set<string>>(archivos.map((a) => [a, new Set<string>()]));
  for (const p of parejas) {
    const [a, b] = p.clave.split('|');
    vecinos.get(a)?.add(b);
    vecinos.get(b)?.add(a);
  }
  const porGrado = [...archivos].sort((a, b) => vecinos.get(b)!.size - vecinos.get(a)!.size || a.localeCompare(b));
  const orden: string[] = [];
  for (const raiz of porGrado) {
    if (orden.includes(raiz)) continue;
    const cola = [raiz];
    while (cola.length > 0) {
      const a = cola.shift()!;
      if (orden.includes(a)) continue;
      orden.push(a);
      cola.push(...[...vecinos.get(a)!].sort((x, y) => vecinos.get(y)!.size - vecinos.get(x)!.size || x.localeCompare(y)));
    }
  }
  return orden;
}

/** Curva entre un lado de una caja y un lado de la otra; `punto` da el centro de una fila. */
function trazar(
  desde: { x: number; y: number; hacia: 1 | -1 },
  hasta: { x: number; y: number; hacia: 1 | -1 },
  /** Cuánto se aleja la curva de la caja; si no se da, según la distancia entre las cajas. */
  salida?: number,
): { camino: string; medio: { x: number; y: number } } {
  const tramo = salida ?? Math.max(50, Math.min(120, Math.abs(hasta.x - desde.x) / 2));
  const c1 = { x: desde.x + desde.hacia * tramo, y: desde.y };
  const c2 = { x: hasta.x + hasta.hacia * tramo, y: hasta.y };
  return {
    camino: `M ${desde.x} ${desde.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${hasta.x} ${hasta.y}`,
    medio: { x: (desde.x + 3 * c1.x + 3 * c2.x + hasta.x) / 8, y: (desde.y + 3 * c1.y + 3 * c2.y + hasta.y) / 8 },
  };
}

export function rotuloDe(p: Pareja): string {
  const r = p.elegida.relacion;
  const campos = r.pares.map((x) => (x.origen === x.destino ? x.origen : `${x.origen}=${x.destino}`)).join(', ');
  const lectura = r.lectura ? (r.lectura === 'uno' ? '1:1' : '1:N') : p.clasificacion.cardinalidad;
  return `${lectura} ${campos}${r.filtros && r.filtros.length > 0 ? ' +filtro' : ''}`;
}

/** Cajas y líneas de los archivos elegidos. Los archivos que no están abiertos en Tablas no se dibujan. */
export function disenarDiagrama(archivos: string[], catalogo: CatalogoTablas, parejas: Pareja[], opciones: OpcionesDiagrama = {}): Diagrama {
  const nombres = [...new Set(archivos.map((a) => a.toUpperCase()))].filter((a) => catalogo[a]);
  const dibujables = parejas.filter((p) => p.clave.split('|').every((a) => nombres.includes(a)));
  const cajas = new Map(nombres.map((a) => [a, cajaDe(a, catalogo, dibujables, opciones.expandidos?.has(a) ?? false)]));

  // Posiciones: las que movió el usuario, y el resto en columnas, de arriba abajo.
  const columnas = nombres.length <= 4 ? 2 : 3;
  const alturas = Array.from({ length: columnas }, () => MARGEN);
  ordenDeCajas(nombres, dibujables).forEach((a, i) => {
    const caja = cajas.get(a)!;
    const c = i % columnas;
    caja.x = MARGEN + c * (ANCHO_CAJA + SEPARACION_X);
    caja.y = alturas[c];
    alturas[c] += caja.alto + SEPARACION_Y;
  });
  for (const [a, pos] of Object.entries(opciones.posiciones ?? {})) {
    const caja = cajas.get(a);
    // Una posición que no es un número (un puntero sin coordenadas) se ignora: dejaría la caja fuera de la vista.
    if (caja && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      caja.x = Math.max(0, Math.round(pos.x));
      caja.y = Math.max(0, Math.round(pos.y));
    }
  }

  // Las líneas entre cajas de la misma columna dan la vuelta por la derecha: cada una un poco más lejos, para no montarse.
  let vueltas = 0;
  const lineas: Linea[] = dibujables.map((p) => {
    const r = p.elegida.relacion;
    const a = cajas.get(r.origen)!;
    const b = cajas.get(r.destino)!;
    const fila = (caja: Caja, campo: string | undefined) => (campo ? caja.filas.find((f) => f.campo === campo) : undefined)?.y ?? caja.alto / 2;
    const ya = a.y + fila(a, r.pares[0]?.origen);
    const yb = b.y + fila(b, r.pares[0]?.destino);
    // Por el lado de cada caja que mira a la otra; si se montan en horizontal, las dos por la derecha.
    let desde: { x: number; y: number; hacia: 1 | -1 };
    let hasta: { x: number; y: number; hacia: 1 | -1 };
    let salida: number | undefined;
    if (a.x + a.ancho + 20 <= b.x) {
      desde = { x: a.x + a.ancho, y: ya, hacia: 1 };
      hasta = { x: b.x, y: yb, hacia: -1 };
    } else if (b.x + b.ancho + 20 <= a.x) {
      desde = { x: a.x, y: ya, hacia: -1 };
      hasta = { x: b.x + b.ancho, y: yb, hacia: 1 };
    } else {
      desde = { x: a.x + a.ancho, y: ya, hacia: 1 };
      hasta = { x: b.x + b.ancho, y: yb, hacia: 1 };
      salida = 50 + 26 * vueltas++;
    }
    const { camino, medio } = trazar(desde, hasta, salida);
    return { clave: p.clave, pareja: p, camino, desde, hasta, medio, rotulo: rotuloDe(p) };
  });

  const lista = [...cajas.values()];
  return {
    cajas: lista,
    lineas,
    ancho: Math.max(0, ...lista.map((c) => c.x + c.ancho)) + MARGEN + 60,
    alto: Math.max(0, ...lista.map((c) => c.y + c.alto)) + MARGEN,
  };
}

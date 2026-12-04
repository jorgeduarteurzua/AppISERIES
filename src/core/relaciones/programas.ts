/**
 * Lo que los programas COBOL que ya existen enseñan de los archivos: cuáles usan, con qué pantallas y,
 * sobre todo, cómo los unen. Sirve para ofrecer relaciones reales (las que alguien ya escribió) y para
 * ordenar las sugerencias: dos archivos que se usan juntos en varios programas se relacionan más
 * probablemente que dos que solo comparten el nombre de un campo.
 *
 * Solo se lee texto: nada se compila ni se ejecuta. Del programa se toman:
 *  - los archivos de E/S nativa (SELECT ... ASSIGN TO DATABASE-archivo) y sus copias (COPY DDS-... OF archivo);
 *  - las pantallas (ASSIGN TO WORKSTATION-pantalla);
 *  - los archivos que nombra el SQL incorporado (FROM, JOIN, INTO, UPDATE);
 *  - las uniones de SQL con alias (WHERE A.campo = B.campo), también cuando la sentencia se arma con STRING.
 */
import { clasificarRelacion } from './clasificar';
import type { Clasificacion } from './clasificar';
import { crearRelacion } from './modelo';
import type { CatalogoTablas, ParCampos, Relacion } from './modelo';

export interface UsoPrograma {
  programa: string;
  /** Archivos con E/S nativa (SELECT ... ASSIGN TO DATABASE-). */
  nativos: string[];
  /** Archivos que nombra el SQL, o la copia de su registro (COPY DDS-... OF). */
  sql: string[];
  /** Pantallas (ASSIGN TO WORKSTATION-). */
  pantallas: string[];
  /** Uniones con alias que hace el SQL. */
  uniones: Relacion[];
}

const NOMBRE = '[A-Z$#@][A-Z0-9$#@_]{0,9}';
/** Palabras que pueden seguir a un nombre de archivo en un FROM sin ser su alias. */
const NO_ALIAS = new Set(['WHERE', 'ON', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'JOIN', 'GROUP', 'ORDER', 'HAVING', 'UNION', 'FOR', 'WITH', 'FETCH', 'USING', 'SET', 'AS', 'AND', 'OR', 'INTO', 'END', 'OPTIMIZE', 'READ']);

/** Las líneas de código de un fuente COBOL de formato fijo (sin comentarios ni área de secuencia), en un texto. */
export function codigoCobol(texto: string): string {
  return texto
    .split(/\r?\n/)
    .filter((l) => l.length > 7 && l[6] !== '*' && l[6] !== '/')
    .map((l) => l.slice(7))
    .join(' ');
}

const unaVez = <T>(lista: T[]): T[] => [...new Set(lista)];

/** Las uniones por igualdad entre campos con alias que hay en el SQL del texto (ya sin comentarios). */
function unionesSql(codigo: string, conocidos: ReadonlySet<string>): Relacion[] {
  // Las sentencias armadas con STRING dejan comillas, DELIMITED y espacios de más: se limpian.
  const limpio = codigo
    .replace(/DELIMITED\s+(?:BY\s+)?SIZE/gi, ' ')
    .replace(/['"]/g, ' ')
    .replace(/\s+/g, ' ');
  const porClave = new Map<string, { origen: string; destino: string; pares: ParCampos[] }>();
  // Cada sentencia parte en su SELECT, UPDATE, DELETE o INSERT: los alias (A, B, C) valen solo dentro de ella.
  for (const sentencia of limpio.split(/(?=\b(?:SELECT|UPDATE|DELETE|INSERT)\b)/i)) {
    const alias = new Map<string, string>();
    const desde = /\b(?:FROM|JOIN)\b([^;]*?)(?=\bWHERE\b|\bGROUP\b|\bORDER\b|\bHAVING\b|\bUNION\b|\bON\b|\bFOR\b|\bFETCH\b|\bWITH\b|\bOPTIMIZE\b|\)|$)/gi;
    for (const m of sentencia.matchAll(desde)) {
      for (const item of m[1].split(/,|\b(?:INNER|LEFT|RIGHT|FULL|CROSS|OUTER|JOIN)\b/i)) {
        const t = item.trim().match(new RegExp(`^(?:[A-Z0-9$#@_]+[/.])?(${NOMBRE})(?:\\s+(?:AS\\s+)?(${NOMBRE}))?\\s*$`, 'i'));
        if (!t) continue;
        const archivo = t[1].toUpperCase();
        const a = t[2]?.toUpperCase();
        if (conocidos.has(archivo)) alias.set(a && !NO_ALIAS.has(a) ? a : archivo, archivo);
      }
    }
    if (alias.size < 2) continue;
    for (const m of sentencia.matchAll(new RegExp(`\\b(${NOMBRE})\\.(${NOMBRE})\\s*=\\s*(${NOMBRE})\\.(${NOMBRE})\\b`, 'gi'))) {
      const fa = alias.get(m[1].toUpperCase());
      const fb = alias.get(m[3].toUpperCase());
      if (!fa || !fb || fa === fb) continue;
      const k = `${fa}>${fb}`;
      const g = porClave.get(k) ?? { origen: fa, destino: fb, pares: [] };
      if (!g.pares.some((p) => p.origen === m[2].toUpperCase() && p.destino === m[4].toUpperCase())) {
        g.pares.push({ origen: m[2].toUpperCase(), destino: m[4].toUpperCase() });
      }
      porClave.set(k, g);
    }
  }
  return [...porClave.values()].map((g) => crearRelacion(g.origen, g.destino, g.pares, 'programa'));
}

/**
 * Lo que un programa usa. `conocidos` son los archivos de Tablas: solo esos se toman como archivos del SQL
 * (así `FROM Y` de un ciclo PERFORM no cuenta) y lo que no es uno de ellos se toma como pantalla en un COPY.
 */
export function analizarPrograma(programa: string, texto: string, conocidos: ReadonlySet<string>): UsoPrograma {
  const codigo = codigoCobol(texto);
  const nativos: string[] = [];
  const pantallas: string[] = [];
  for (const m of codigo.matchAll(new RegExp(`ASSIGN\\s+TO\\s+(DATABASE|WORKSTATION)-(${NOMBRE})`, 'gi'))) {
    const nombre = m[2].toUpperCase();
    (m[1].toUpperCase() === 'DATABASE' ? nativos : pantallas).push(nombre);
  }
  const sql: string[] = [];
  for (const m of codigo.matchAll(new RegExp(`\\bCOPY\\s+DDS-[A-Z0-9$#@_-]+\\s+OF\\s+(${NOMBRE})`, 'gi'))) {
    const nombre = m[1].toUpperCase();
    if (conocidos.has(nombre)) sql.push(nombre);
    else pantallas.push(nombre);
  }
  const limpio = codigo.replace(/DELIMITED\s+(?:BY\s+)?SIZE/gi, ' ').replace(/['"]/g, ' ');
  for (const m of limpio.matchAll(new RegExp(`\\b(?:FROM|JOIN|INTO|UPDATE)\\s+(?:[A-Z0-9$#@_]+[/.])?(${NOMBRE})\\b`, 'gi'))) {
    const nombre = m[1].toUpperCase();
    if (conocidos.has(nombre)) sql.push(nombre);
  }
  // Una lista FROM con varios archivos (FROM A X, B Y): el segundo en adelante.
  for (const m of limpio.matchAll(/\bFROM\b([^;]*?)(?=\bWHERE\b|\bGROUP\b|\bORDER\b|\bHAVING\b|\bUNION\b|\bON\b|\bFOR\b|\bFETCH\b|\bWITH\b|\)|$)/gi)) {
    for (const item of m[1].split(',').slice(1)) {
      const t = item.trim().match(new RegExp(`^(?:[A-Z0-9$#@_]+[/.])?(${NOMBRE})\\b`, 'i'));
      if (t && conocidos.has(t[1].toUpperCase())) sql.push(t[1].toUpperCase());
    }
  }
  return {
    programa: programa.toUpperCase(),
    nativos: unaVez(nativos).filter((a) => conocidos.has(a)),
    sql: unaVez(sql),
    pantallas: unaVez(pantallas),
    uniones: unionesSql(codigo, conocidos),
  };
}

/** Los archivos que un programa usa, de cualquier forma. */
export const archivosDelPrograma = (u: UsoPrograma): string[] => unaVez([...u.nativos, ...u.sql]);

/** Una relación que se vio en uno o más programas. */
export interface RelacionAprendida {
  relacion: Relacion;
  /** Programas donde aparece, sin repetir y en orden. */
  programas: string[];
  /** Cómo se leería (con la dirección que mejor ruta de acceso tiene). */
  clasificacion: Clasificacion;
}

const PESO_ACCESO = { llave: 3, 'llave-parcial': 2, 'sin-ruta': 1 } as const;
const puntajeDeClasificacion = (c: Clasificacion): number =>
  c.problemas.some((p) => p.nivel === 'error') ? 0 : PESO_ACCESO[c.acceso] * 10 + (c.cardinalidad === '1:1' ? 1 : 0);

/**
 * Las uniones de los programas, juntas por relación. Un SQL no tiene dirección (A.x = B.y es lo mismo que
 * B.y = A.x): se elige la que mejor se lee, por la llave completa del destino primero, y a igualdad la que
 * apareció primero.
 */
export function relacionesDeProgramas(usos: UsoPrograma[], catalogo: CatalogoTablas): RelacionAprendida[] {
  const porId = new Map<string, RelacionAprendida>();
  for (const u of usos) {
    for (const r of u.uniones) {
      const alreves = crearRelacion(r.destino, r.origen, r.pares.map((p) => ({ origen: p.destino, destino: p.origen })), 'programa');
      const c1 = clasificarRelacion(r, catalogo);
      const c2 = clasificarRelacion(alreves, catalogo);
      const [relacion, clasificacion] = puntajeDeClasificacion(c2) > puntajeDeClasificacion(c1) ? [alreves, c2] : [r, c1];
      const previa = porId.get(relacion.id);
      if (previa) {
        if (!previa.programas.includes(u.programa)) previa.programas.push(u.programa);
      } else {
        porId.set(relacion.id, { relacion, programas: [u.programa], clasificacion });
      }
    }
  }
  return [...porId.values()].sort((a, b) => b.programas.length - a.programas.length || a.relacion.id.localeCompare(b.relacion.id));
}

/** Pares de archivos (A|B, por orden alfabético) y los programas donde se usan juntos. */
export function archivosJuntos(usos: UsoPrograma[]): Map<string, string[]> {
  const juntos = new Map<string, string[]>();
  for (const u of usos) {
    const lista = archivosDelPrograma(u).sort();
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const k = `${lista[i]}|${lista[j]}`;
        juntos.set(k, [...(juntos.get(k) ?? []), u.programa]);
      }
    }
  }
  return juntos;
}

/** Clave de un par de archivos en `archivosJuntos`, sin importar el orden. */
export const clavePar = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

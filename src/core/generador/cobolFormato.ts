/**
 * Ayudantes del COBOL de formato fijo (columnas 8 a 72) que comparten los generadores de programas.
 */
import type { CampoDeArchivo } from '../edicion/camposDeArchivo';

// --- Formato fijo ---
export const areaA = (t: string): string => `       ${t}`;
export const areaB = (t: string, nivel = 0): string => `           ${'   '.repeat(nivel)}${t}`;
export const comentario = (t = ''): string => `      *${t}`;
export const parrafo = (nombre: string): string[] => [areaA(`${nombre}.`), comentario('-'.repeat(nombre.length))];

/** Nombre de miembro u objeto: hasta 10 caracteres. */
export const RE_NOMBRE = /^[A-Z$#@][A-Z0-9$#@_]{0,9}$/;

/** Reparte palabras en líneas del área B sin pasar de la columna 72. */
export function envolver(palabras: string[], nivel: number, primera = ''): string[] {
  const ancho = 72 - 11 - nivel * 3;
  const lineas: string[] = [];
  let actual = primera;
  for (const p of palabras) {
    if (actual !== '' && actual.length + 1 + p.length > ancho) {
      lineas.push(actual);
      actual = `   ${p}`;
    } else actual = actual === '' ? p : `${actual} ${p}`;
  }
  if (actual !== '') lineas.push(actual);
  return lineas.map((l) => areaB(l, nivel));
}


/** PIC de una variable de trabajo para un campo del archivo. */
export function picDe(c: CampoDeArchivo): string {
  if (c.tipo === 'L') return 'X(10)';
  if (c.tipo === 'T') return 'X(8)';
  if (c.tipo === 'Z') return 'X(26)';
  if (c.tipo === 'A' || c.tipo === '') return `X(${c.longitud})`;
  const enteros = c.longitud - c.decimales;
  if (c.decimales === 0) return `S9(${c.longitud})`;
  return enteros > 0 ? `S9(${enteros})V9(${c.decimales})` : `SV9(${c.decimales})`;
}

/** START de un archivo por su llave: en dos líneas si con un nombre de 10 caracteres pasaría de la columna 72. */
export function startPorLlave(archivo: string, nivel = 0): string[] {
  const una = areaB(`START ${archivo} KEY IS NOT LESS THAN EXTERNALLY-DESCRIBED-KEY`, nivel);
  return una.length <= 72 ? [una] : [areaB(`START ${archivo}`, nivel), areaB('KEY IS NOT LESS THAN EXTERNALLY-DESCRIBED-KEY', nivel + 1)];
}

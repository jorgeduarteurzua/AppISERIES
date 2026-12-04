/**
 * Acceso a archivos (PF y LF) desde un programa COBOL: las definiciones y los párrafos de cada archivo.
 *
 * Cada archivo usa un solo modo, a elección: E/S nativa de COBOL (SELECT, FD y READ, WRITE, REWRITE,
 * DELETE) o SQL incorporado (variables de trabajo y EXEC SQL). En un programa SQLCBL se pueden mezclar.
 * Un lógico es de solo lectura. Los párrafos de cada archivo A son:
 *   LEER-A         lee un registro por su llave (se carga antes); deja HAY-A en "S" o "N"
 *   AGREGAR-A      agrega un registro (se cargan antes sus campos)
 *   MODIFICAR-A    cambia el registro leído (nativo) o el de la llave cargada (SQL)
 *   ELIMINAR-A     elimina el registro de la llave cargada
 *   INICIAR-A      deja el archivo listo para leerlo completo, desde el principio
 *   SIGUIENTE-A    lee el siguiente registro; deja HAY-A en "N" al terminar
 *   CERRAR-A       (solo SQL) cierra el cursor de INICIAR-A
 * Los campos se cargan en REG-A (nativo) o en las variables <CAMPO>-A del grupo A-WS (SQL).
 * Los mensajes quedan en MENSAJE-WS (el programa debe tenerlo, PIC X(78)); con SQL, también SQLCODE-ED.
 */
import { camposDelArchivo } from '../edicion/camposDeArchivo';
import type { CampoDeArchivo, ResolverArchivo } from '../edicion/camposDeArchivo';
import { llavesDe, tipoDeTabla } from '../tablas/modelo';
import type { Tabla } from '../tablas/modelo';
import { RE_NOMBRE, areaA, areaB, comentario, envolver, parrafo, picDe, startPorLlave } from './cobolFormato';

export type ModoArchivo = 'nativo' | 'sql';

export interface ArchivoElegido {
  /** Nombre del archivo (miembro), sin biblioteca. */
  nombre: string;
  tabla: Tabla;
  modo: ModoArchivo;
}

export interface OpcionesAcceso {
  archivos: ArchivoElegido[];
  resolverArchivo?: ResolverArchivo;
  /** Biblioteca de los archivos en el SQL (vacío = lista de bibliotecas). */
  bibliotecaDatos?: string;
}

export interface TrozosAcceso {
  /** Líneas SELECT del FILE-CONTROL (solo archivos nativos). */
  fileControl: string[];
  /** FD y registro de cada archivo nativo. */
  fileSection: string[];
  /** Variables de nivel 77: un indicador HAY-A por archivo. */
  variables77: string[];
  /** Grupos de nivel 01: los estados de archivo y las variables de trabajo de SQL. */
  variables01: string[];
  /** Sentencias OPEN (sin punto final). */
  abrir: string[];
  /** Archivos nativos que se cierran. */
  cerrar: string[];
  parrafos: string[];
  usaSql: boolean;
  usaNativo: boolean;
  advertencias: string[];
}

/** Palabras reservadas de COBOL que suelen ser nombres de campo: en E/S nativa no compilan. */
const RESERVADAS = new Set([
  'DATE', 'TIME', 'DAY', 'KEY', 'NAME', 'VALUE', 'SIZE', 'RECORD', 'FILE', 'STATUS', 'COUNT', 'LENGTH', 'NUMBER', 'LINE',
  'PAGE', 'CODE', 'START', 'END', 'READ', 'WRITE', 'TEXT', 'MODE', 'SEQUENCE', 'SORT', 'TABLE', 'SECTION', 'OPEN', 'CLOSE',
  'LABEL', 'LEVEL', 'ORDER', 'GROUP', 'FROM', 'TO', 'BY', 'IN', 'OF', 'IF', 'ELSE', 'NEXT', 'USE', 'WHEN', 'WITH', 'ZERO',
]);

/** Texto en líneas de comentario que no pasan de la columna 72. */
export function comentarioLargo(texto: string): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    if (actual !== '' && actual.length + 1 + palabra.length > 62) {
      lineas.push(actual);
      actual = palabra;
    } else actual = actual === '' ? palabra : `${actual} ${palabra}`;
  }
  if (actual !== '') lineas.push(actual);
  return lineas.map((l) => comentario(` ${l}`));
}

export const hv = (c: CampoDeArchivo, a: string): string => `${c.nombre}-${a}`.slice(0, 30);

/** Mensaje de error de SQL en MENSAJE-WS. */
export const errorSql = (nivel: number): string[] => [
  areaB('MOVE SQLCODE TO SQLCODE-ED', nivel),
  areaB('STRING "Error SQL " SQLCODE-ED DELIMITED BY SIZE', nivel),
  areaB('INTO MENSAJE-WS END-STRING', nivel + 2),
];

export interface Datos {
  nombre: string;
  campos: CampoDeArchivo[];
  llaves: CampoDeArchivo[];
  logico: boolean;
  unico: boolean;
  /** Alguna llave es DESCEND (el START de la lectura relacionada supone llaves ascendentes). */
  descendente: boolean;
}

/** Los datos de un archivo elegido (campos, llaves, si es lógico o único). Null si no tiene campos. */
export function datosDe(elegido: ArchivoElegido, resolver?: ResolverArchivo): Datos | null {
  const campos = camposDelArchivo(elegido.tabla, resolver);
  if (campos.length === 0) return null;
  const registro = elegido.tabla.registros[0];
  const lineasLlave = llavesDe(registro);
  return {
    nombre: elegido.nombre.trim().toUpperCase(),
    campos,
    llaves: lineasLlave.flatMap((k) => campos.filter((c) => c.nombre === k.nombre.toUpperCase())),
    logico: tipoDeTabla(elegido.tabla) === 'LF',
    unico: elegido.tabla.keywords.some((k) => k.nombre === 'UNIQUE'),
    descendente: lineasLlave.some((k) => k.keywords.some((w) => w.nombre === 'DESCEND')),
  };
}

function parrafosNativo(d: Datos): string[] {
  const a = d.nombre;
  const o: string[] = [];
  const llaves = d.llaves.map((k) => k.nombre).join(', ');
  o.push(
    ...parrafo(`INICIAR-${a}`),
    ...comentarioLargo(`Deja ${a} listo para leerlo desde el principio (siguiente: SIGUIENTE-${a}).`),
    areaB(`INITIALIZE REG-${a}`),
    areaB(`MOVE "S" TO HAY-${a}`),
    ...startPorLlave(a),
    areaB(`INVALID KEY MOVE "N" TO HAY-${a}`, 1),
    areaB('END-START.'),
    comentario(),
    ...parrafo(`SIGUIENTE-${a}`),
    ...comentarioLargo(`Lee el siguiente registro de ${a}; HAY-${a} queda en "N" al terminar.`),
    areaB(`READ ${a} NEXT RECORD`),
    areaB(`AT END MOVE "N" TO HAY-${a}`, 1),
    areaB(`NOT AT END MOVE "S" TO HAY-${a}`, 1),
    areaB('END-READ.'),
    comentario(),
  );
  if (d.llaves.length > 0) {
  o.push(
    ...parrafo(`LEER-${a}`),
    ...comentarioLargo(`Antes cargue la llave (${llaves}) en REG-${a}.`),
    areaB(`READ ${a} KEY IS EXTERNALLY-DESCRIBED-KEY`),
    areaB('INVALID KEY', 1),
    areaB(`MOVE "N" TO HAY-${a}`, 2),
    areaB(`MOVE "No existe en ${a}." TO MENSAJE-WS`, 2),
    areaB('NOT INVALID KEY', 1),
    areaB(`MOVE "S" TO HAY-${a}`, 2),
    areaB('END-READ.'),
    comentario(),
  );
  }
  if (d.logico) return o;
  o.push(
    ...parrafo(`AGREGAR-${a}`),
    ...comentarioLargo(`Antes cargue los campos de REG-${a}.`),
    areaB(`WRITE REG-${a}`),
    areaB('INVALID KEY', 1),
    areaB(`MOVE "Ya existe en ${a}." TO MENSAJE-WS`, 2),
    areaB('END-WRITE.'),
    comentario(),
  );
  if (d.llaves.length === 0) return o;
  o.push(
    ...parrafo(`MODIFICAR-${a}`),
    ...comentarioLargo(`Antes lea con LEER-${a} (bloquea el registro) y cambie REG-${a}.`),
    areaB(`REWRITE REG-${a}`),
    areaB('INVALID KEY', 1),
    areaB(`MOVE "Error al modificar ${a}." TO MENSAJE-WS`, 2),
    areaB('END-REWRITE.'),
    comentario(),
    ...parrafo(`ELIMINAR-${a}`),
    ...comentarioLargo(`Antes cargue la llave (${llaves}) en REG-${a}.`),
    areaB(`DELETE ${a} RECORD`),
    areaB('INVALID KEY', 1),
    areaB(`MOVE "Error al eliminar ${a}." TO MENSAJE-WS`, 2),
    areaB('END-DELETE.'),
    comentario(),
  );
  return o;
}

function parrafosSql(d: Datos, tabla: string): string[] {
  const a = d.nombre;
  const o: string[] = [];
  const cursor = `C_${a}`.slice(0, 18);
  const columnas = (n: number, primera: string, lista: string[]) =>
    envolver(lista.map((c, i) => `${c}${i < lista.length - 1 ? ',' : ''}`), n, primera);
  const nombres = d.campos.map((c) => c.nombre);
  const variables = d.campos.map((c) => `:${hv(c, a)}`);
  const donde = d.llaves.map((k, i) => areaB(`${i === 0 ? 'WHERE' : '  AND'} ${k.nombre} = :${hv(k, a)}`, 1));
  const llaves = d.llaves.map((k) => hv(k, a)).join(', ');
  o.push(
    ...parrafo(`INICIAR-${a}`),
    ...comentarioLargo(`Abre un cursor de ${a} para leerlo completo (siguiente: SIGUIENTE-${a}, al terminar: CERRAR-${a}).`),
    areaB('EXEC SQL'),
    areaB(`DECLARE ${cursor} CURSOR FOR`, 1),
    ...columnas(1, 'SELECT', nombres),
    areaB(`FROM ${tabla}`, 1),
    ...(d.llaves.length > 0 ? columnas(1, 'ORDER BY', d.llaves.map((k) => k.nombre)) : []),
    areaB('END-EXEC'),
    areaB('EXEC SQL'),
    areaB(`OPEN ${cursor}`, 1),
    areaB('END-EXEC'),
    areaB('IF SQLCODE = 0'),
    areaB(`MOVE "S" TO HAY-${a}`, 1),
    areaB('ELSE'),
    areaB(`MOVE "N" TO HAY-${a}`, 1),
    ...errorSql(1),
    areaB('END-IF.'),
    comentario(),
    ...parrafo(`SIGUIENTE-${a}`),
    ...comentarioLargo(`Lee el siguiente registro de ${a}; HAY-${a} queda en "N" al terminar.`),
    areaB('EXEC SQL'),
    areaB(`FETCH ${cursor}`, 1),
    ...columnas(2, 'INTO', variables),
    areaB('END-EXEC'),
    areaB('IF SQLCODE = 0'),
    areaB(`MOVE "S" TO HAY-${a}`, 1),
    areaB('ELSE'),
    areaB(`MOVE "N" TO HAY-${a}`, 1),
    areaB('IF SQLCODE NOT = 100', 1),
    ...errorSql(2),
    areaB('END-IF', 1),
    areaB('END-IF.'),
    comentario(),
    ...parrafo(`CERRAR-${a}`),
    ...comentarioLargo(`Cierra el cursor de INICIAR-${a}.`),
    areaB('EXEC SQL'),
    areaB(`CLOSE ${cursor}`, 1),
    areaB('END-EXEC.'),
    comentario(),
  );
  if (d.llaves.length > 0) {
  o.push(
    ...parrafo(`LEER-${a}`),
    ...comentarioLargo(`Antes cargue la llave (${llaves}).`),
    areaB('EXEC SQL'),
    ...columnas(1, 'SELECT', nombres),
    ...columnas(2, 'INTO', variables),
    areaB(`FROM ${tabla}`, 1),
    ...donde,
    areaB('END-EXEC'),
    areaB('IF SQLCODE = 0'),
    areaB(`MOVE "S" TO HAY-${a}`, 1),
    areaB('ELSE'),
    areaB(`MOVE "N" TO HAY-${a}`, 1),
    areaB('IF SQLCODE = 100', 1),
    areaB(`MOVE "No existe en ${a}." TO MENSAJE-WS`, 2),
    areaB('ELSE', 1),
    ...errorSql(2),
    areaB('END-IF', 1),
    areaB('END-IF.'),
    comentario(),
  );
  }
  if (d.logico) return o;
  const noLlave = d.campos.filter((c) => !c.llave);
  o.push(
    ...parrafo(`AGREGAR-${a}`),
    comentario(' Antes cargue los campos.'),
    areaB('EXEC SQL'),
    areaB(`INSERT INTO ${tabla}`, 1),
    ...envolver(nombres.map((n, i) => `${n}${i < nombres.length - 1 ? ',' : ')'}`), 2, '('),
    ...envolver(variables.map((v, i) => `${v}${i < variables.length - 1 ? ',' : ')'}`), 2, 'VALUES ('),
    areaB('END-EXEC'),
    areaB('IF SQLCODE NOT = 0'),
    ...errorSql(1),
    areaB('END-IF.'),
    comentario(),
  );
  if (d.llaves.length > 0 && noLlave.length > 0) {
    o.push(
      ...parrafo(`MODIFICAR-${a}`),
      ...comentarioLargo(`Antes cargue la llave (${llaves}) y los campos que cambian.`),
      areaB('EXEC SQL'),
      areaB(`UPDATE ${tabla}`, 1),
      ...noLlave.map((c, i) => areaB(`${i === 0 ? '   SET' : '      '} ${c.nombre} = :${hv(c, a)}${i < noLlave.length - 1 ? ',' : ''}`, 1)),
      ...d.llaves.map((k, i) => areaB(`${i === 0 ? ' WHERE' : '   AND'} ${k.nombre} = :${hv(k, a)}`, 1)),
      areaB('END-EXEC'),
      areaB('IF SQLCODE NOT = 0'),
      ...errorSql(1),
      areaB('END-IF.'),
      comentario(),
    );
  }
  if (d.llaves.length > 0) o.push(
    ...parrafo(`ELIMINAR-${a}`),
    ...comentarioLargo(`Antes cargue la llave (${llaves}).`),
    areaB('EXEC SQL'),
    areaB(`DELETE FROM ${tabla}`, 1),
    ...donde,
    areaB('END-EXEC'),
    areaB('IF SQLCODE NOT = 0'),
    ...errorSql(1),
    areaB('END-IF.'),
    comentario(),
  );
  return o;
}

/** Definiciones y párrafos de los archivos elegidos. Lanza un Error si un nombre no sirve o se repite. */
export function generarAccesoArchivos(op: OpcionesAcceso): TrozosAcceso {
  const adv: string[] = [];
  const vistos = new Set<string>();
  const r: TrozosAcceso = {
    fileControl: [],
    fileSection: [],
    variables77: [],
    variables01: [],
    abrir: [],
    cerrar: [],
    parrafos: [],
    usaSql: false,
    usaNativo: false,
    advertencias: adv,
  };
  const estados: string[] = [];
  const grupos: string[] = [];
  const tablaSql = (a: string) => (op.bibliotecaDatos?.trim() ? `${op.bibliotecaDatos.trim().toUpperCase()}/${a}` : a);

  for (const elegido of op.archivos) {
    const a = elegido.nombre.trim().toUpperCase();
    if (!RE_NOMBRE.test(a)) throw new Error(`El nombre del archivo ${elegido.nombre} no es válido (máximo 10 caracteres: A-Z, 0-9, $ # @ _).`);
    if (vistos.has(a)) throw new Error(`El archivo ${a} está dos veces.`);
    vistos.add(a);
    const d = datosDe({ ...elegido, nombre: a }, op.resolverArchivo);
    if (!d) {
      adv.push(`${a}: no tiene campos (un lógico sin lista necesita su físico abierto en Tablas): no se genera su acceso.`);
      continue;
    }
    const campos = d.campos;
    if (d.llaves.length === 0) {
      adv.push(`${a}: no tiene llave; solo se generan ${d.logico ? 'listar' : 'agregar y listar'} (leer, modificar y eliminar necesitan una).`);
    }
    if (d.logico) adv.push(`${a} es un lógico: solo se generan leer y listar (es de solo lectura).`);
    r.variables77.push(areaA(`77 ${`HAY-${a}`.padEnd(21)} PIC X(1).`));

    if (elegido.modo === 'nativo') {
      r.usaNativo = true;
      r.fileControl.push(
        areaB(`SELECT ${a.padEnd(10)} ASSIGN        TO DATABASE-${a}`),
        areaB('ORGANIZATION  IS INDEXED', 6),
        areaB('ACCESS MODE   IS DYNAMIC', 6),
        areaB('RECORD KEY    IS EXTERNALLY-DESCRIBED-KEY', 6),
        ...(d.unico ? [] : [areaB('WITH DUPLICATES', 9)]),
        areaB(`FILE STATUS   IS FS-${a}.`, 6),
      );
      r.fileSection.push(areaA(`FD  ${a} LABEL RECORD STANDARD.`), areaA(`01  REG-${a}.`), areaB(`COPY DDS-ALL-FORMATS OF ${a}.`));
      estados.push(areaA(`   05 ${`FS-${a}`.padEnd(18)} PIC X(02) VALUE "00".`));
      r.abrir.push(areaB(`OPEN ${d.logico ? 'INPUT' : 'I-O'} ${a}`));
      r.cerrar.push(a);
      for (const c of campos.filter((x) => RESERVADAS.has(x.nombre))) {
        adv.push(`${a}: el campo ${c.nombre} es una palabra reservada de COBOL: con E/S nativa no compila; use SQL para este archivo o dele otro nombre (ALIAS) en el DDS.`);
      }
      r.parrafos.push(...parrafosNativo(d));
    } else {
      r.usaSql = true;
      grupos.push(comentario(` Variables de ${a}`), areaA(`01 ${a}-WS.`));
      for (const c of campos) grupos.push(areaA(`   05 ${hv(c, a).padEnd(25)} PIC ${picDe(c)}.`));
      r.parrafos.push(...parrafosSql(d, tablaSql(a)));
      if (!d.unico && d.llaves.length > 0 && !d.logico) {
        adv.push(`${a}: no es UNIQUE; si la llave se repite, LEER-${a} con SQL devuelve error por varias filas (SQLCODE -811).`);
      }
    }
  }
  if (estados.length > 0) r.variables01.push(areaA('01 ESTADOS-ARCHIVOS.'), ...estados);
  r.variables01.push(...grupos);
  return r;
}

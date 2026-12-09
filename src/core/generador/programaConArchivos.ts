/**
 * Programa COBOL nuevo con los archivos que se elijan: las definiciones y los párrafos de acceso de
 * cada uno (ver accesoArchivos.ts), listo para escribirle la lógica en PRINCIPAL. Cada archivo usa
 * E/S nativa o SQL; el SQL solo en los tipos SQLCBL y SQLCBLLE (siempre se compila con COMMIT(*NONE)).
 */
import { RE_NOMBRE, areaA, areaB, comentario, parrafo } from './cobolFormato';
import { comentarioLargo, generarAccesoArchivos } from './accesoArchivos';
import type { OpcionesAcceso } from './accesoArchivos';
import { PARRAFO_RECORRIDO, generarLecturasRelacionadas } from './lecturaRelacionada';
import type { CatalogoTablas, Relacion } from '../relaciones/modelo';

export type TipoProgramaArchivos = 'CBL' | 'CBLLE' | 'SQLCBL' | 'SQLCBLLE';

export interface OpcionesProgramaArchivos extends OpcionesAcceso {
  nombrePrograma: string;
  tipo: TipoProgramaArchivos;
  autor: string;
  /** Relaciones guardadas entre los archivos elegidos: se genera la lectura relacionada de cada una. */
  relaciones?: Relacion[];
  /** Tablas abiertas (para clasificar las relaciones). Si falta, se usan solo los archivos elegidos. */
  catalogo?: CatalogoTablas;
}

export interface ResultadoProgramaArchivos {
  cobol: string;
  advertencias: string[];
}

export function generarProgramaConArchivos(op: OpcionesProgramaArchivos): ResultadoProgramaArchivos {
  const programa = op.nombrePrograma.trim().toUpperCase();
  if (!RE_NOMBRE.test(programa)) throw new Error('El nombre del programa no es válido (máximo 10 caracteres: A-Z, 0-9, $ # @ _).');
  if (op.archivos.length === 0) throw new Error('Elija al menos un archivo.');
  const tipoSql = op.tipo === 'SQLCBL' || op.tipo === 'SQLCBLLE';
  const conSql = op.archivos.filter((a) => a.modo === 'sql');
  if (!tipoSql && conSql.length > 0) {
    throw new Error(`${conSql.map((a) => a.nombre.toUpperCase()).join(', ')} usa SQL y el tipo ${op.tipo} no lo admite: elija COBOL con SQL (SQLCBL o SQLCBLLE) o pase el archivo a E/S nativa.`);
  }
  const acceso = generarAccesoArchivos(op);
  const adv = [...acceso.advertencias];
  const catalogo: CatalogoTablas = op.catalogo ?? Object.fromEntries(op.archivos.map((a) => [a.nombre.trim().toUpperCase(), a.tabla]));
  const lecturas = generarLecturasRelacionadas({
    relaciones: op.relaciones ?? [],
    archivos: op.archivos,
    catalogo,
    resolverArchivo: op.resolverArchivo,
    bibliotecaDatos: op.bibliotecaDatos,
  });
  adv.push(...lecturas.advertencias);
  const nativos = acceso.usaNativo;
  const conRelaciones = lecturas.lecturas.length > 0;
  const resumen = op.archivos
    .map((a) => `${a.nombre.toUpperCase()} (${a.modo === 'sql' ? 'SQL' : 'nativo'})`)
    .join(', ');

  const t: string[] = [
    areaA('IDENTIFICATION DIVISION.'),
    comentario('------------------------'),
    areaA(`PROGRAM-ID.  ${programa}.`),
    areaA(`AUTHOR. ${(op.autor.trim() || 'APPISERIES').toUpperCase().replace(/[^A-Z0-9 ]/g, '')}.`),
    ...comentarioLargo(`Archivos: ${resumen}.`),
    comentario(' Generado por AppISERIES.'),
    ...(acceso.usaSql ? [comentario(' Con SQL: compilar con COMMIT(*NONE).')] : []),
    areaA('ENVIRONMENT DIVISION.'),
    areaA('CONFIGURATION SECTION.'),
    areaA('SOURCE-COMPUTER.  IBM-AS400.'),
    areaA('OBJECT-COMPUTER.  IBM-AS400.'),
    ...(nativos ? [areaA('INPUT-OUTPUT SECTION.'), areaA('FILE-CONTROL.'), comentario('-------------'), ...acceso.fileControl] : []),
    areaA('DATA DIVISION.'),
    ...(nativos ? [areaA('FILE SECTION.'), comentario('-------------'), ...acceso.fileSection] : []),
    areaA('WORKING-STORAGE SECTION.'),
    comentario('-----------------------'),
    areaA('77 MENSAJE-WS            PIC X(78).'),
    ...acceso.variables77,
    ...(lecturas.usaCoincide ? [areaA('77 COINCIDE-WS           PIC X(1).')] : []),
    ...(acceso.usaSql ? [areaA('77 SQLCODE-ED            PIC -(8)9.'), areaB('EXEC SQL'), areaB('INCLUDE SQLCA', 1), areaB('END-EXEC.')] : []),
    ...acceso.variables01,
    areaA('PROCEDURE DIVISION.'),
    comentario('-------------------'),
    areaA('PRINCIPAL.'),
    areaB('PERFORM INICIO'),
    ...(conRelaciones
      ? [
          comentario('    Recorre los archivos relacionados; procese cada registro'),
          comentario('    donde dice Procese aqui (ver RECORRER-RELACIONES).'),
          areaB(`PERFORM ${PARRAFO_RECORRIDO}`),
        ]
      : []),
    comentario('    Escriba aqui la logica del programa. Para cada archivo A'),
    comentario('    hay LEER-A, AGREGAR-A, MODIFICAR-A, ELIMINAR-A,'),
    comentario('    INICIAR-A y SIGUIENTE-A (ver su detalle mas abajo).'),
    areaB('PERFORM TERMINO'),
    areaB('GOBACK.'),
    comentario(),
    ...parrafo('INICIO'),
    ...acceso.abrir,
    areaB('MOVE SPACES TO MENSAJE-WS.'),
    comentario(),
    ...parrafo('TERMINO'),
    areaB(acceso.cerrar.length > 0 ? `CLOSE ${acceso.cerrar.join(' ')}.` : 'CONTINUE.'),
    comentario(),
    ...(conRelaciones
      ? [
          comentario(' Lectura relacionada: con el archivo de origen cargado,'),
          comentario(' cada pareja lee el de destino (LEE: un registro; INI y'),
          comentario(' SIG: varios, con START o cursor).'),
          comentario(),
          ...lecturas.recorrido,
          ...lecturas.parrafos,
          comentario(' Acceso a cada archivo.'),
          comentario(),
        ]
      : []),
    ...acceso.parrafos,
  ];
  const largas = t.filter((l) => l.length > 72);
  if (largas.length > 0) adv.push(`${largas.length} líneas pasan de la columna 72; revíselas en el editor.`);
  return { cobol: `${t.join('\n')}\n`, advertencias: adv };
}

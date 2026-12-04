/**
 * Lenguaje de un fuente de programa según su extensión o su tipo de miembro.
 * RPG queda reconocido para abrirlo y editarlo, pero todavía no se compila desde la aplicación.
 */
import type { TipoFuente } from '../as400/tipos';

export type LenguajePrograma = 'cobol' | 'cl' | 'rpg';

export interface InfoTipoPrograma {
  /** Tipo de miembro (SRCTYPE). */
  tipo: string;
  lenguaje: LenguajePrograma;
  /** Tipo con que se envía y compila; null si todavía no se puede (RPG). */
  envio: TipoFuente | null;
  /** Archivo fuente habitual. */
  archivoFuente: string;
}

export const TIPOS_PROGRAMA: Record<string, InfoTipoPrograma> = {
  cbl: { tipo: 'CBL', lenguaje: 'cobol', envio: 'CBL', archivoFuente: 'QCBLSRC' },
  cblle: { tipo: 'CBLLE', lenguaje: 'cobol', envio: 'CBLLE', archivoFuente: 'QCBLSRC' },
  sqlcbl: { tipo: 'SQLCBL', lenguaje: 'cobol', envio: 'SQLCBL', archivoFuente: 'QCBLSRC' },
  sqlcblle: { tipo: 'SQLCBLLE', lenguaje: 'cobol', envio: 'SQLCBLLE', archivoFuente: 'QCBLSRC' },
  clp: { tipo: 'CLP', lenguaje: 'cl', envio: 'CLP', archivoFuente: 'QCLSRC' },
  clle: { tipo: 'CLLE', lenguaje: 'cl', envio: 'CLLE', archivoFuente: 'QCLSRC' },
  rpg: { tipo: 'RPG', lenguaje: 'rpg', envio: null, archivoFuente: 'QRPGSRC' },
  rpgle: { tipo: 'RPGLE', lenguaje: 'rpg', envio: null, archivoFuente: 'QRPGLESRC' },
  sqlrpgle: { tipo: 'SQLRPGLE', lenguaje: 'rpg', envio: null, archivoFuente: 'QRPGLESRC' },
};

/** Extensiones que abre la sección de programas. */
export const EXTENSIONES_PROGRAMA = Object.keys(TIPOS_PROGRAMA);

export function extensionDe(nombre: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(nombre);
  return m ? m[1].toLowerCase() : '';
}

/** Programa que corresponde a cada archivo fuente del IBM i (lo que dice dónde estaba el miembro). */
const POR_ARCHIVO_FUENTE: Record<string, InfoTipoPrograma> = {
  QCBLSRC: TIPOS_PROGRAMA.cbl,
  QCBLLESRC: TIPOS_PROGRAMA.cblle,
  QCLSRC: TIPOS_PROGRAMA.clp,
  QCLLESRC: TIPOS_PROGRAMA.clle,
  QRPGSRC: TIPOS_PROGRAMA.rpg,
  QRPGLESRC: TIPOS_PROGRAMA.rpgle,
};

/** Archivo fuente de una exportación: `GXCPSMI_QCBLSRC_120216_142832_TABLA1P.TXT` es de QCBLSRC. '' si no lo dice. */
export function archivoFuenteDeExportacion(nombre: string): string {
  const m = /^[A-Z0-9$#@]+_(Q[A-Z0-9$#@]+)_\d+_\d+_/i.exec(nombre.replace(/^.*[\\/]/, ''));
  return m ? m[1].toUpperCase() : '';
}

/**
 * Qué programa es un archivo. Por su extensión (.cbl, .sqlcbl, .clp...) y, si es un .TXT de una exportación
 * del IBM i, por el archivo fuente del que salió (QCBLSRC es COBOL, QCLSRC es CL) o por el nombre de la
 * carpeta que se abrió. Un .TXT sin ninguna de esas pistas no es un programa.
 */
export function infoDeArchivo(nombre: string, carpeta?: string): InfoTipoPrograma | null {
  const ext = extensionDe(nombre);
  if (TIPOS_PROGRAMA[ext]) return TIPOS_PROGRAMA[ext];
  if (ext !== 'txt') return null;
  const deCarpeta = (carpeta ?? '').replace(/[\\/]+$/, '').replace(/^.*[\\/]/, '').toUpperCase();
  // Si el nombre dice de qué archivo fuente salió (QDDSSRC, por ejemplo), manda el nombre y no la carpeta.
  const origen = archivoFuenteDeExportacion(nombre);
  return POR_ARCHIVO_FUENTE[origen !== '' ? origen : deCarpeta] ?? null;
}

/** El archivo se abrió por su origen y no por su extensión: el tipo exacto (CBL o SQLCBL) se ve en el texto. */
export const tipoSeDeduceDelTexto = (nombre: string): boolean => extensionDe(nombre) === 'txt';

/**
 * Un programa COBOL que lleva EXEC SQL es COBOL con SQL (SQLCBL, o SQLCBLLE si era ILE). Solo vale para
 * los archivos cuyo tipo no lo dice la extensión (los .TXT de una exportación).
 */
export function afinarTipoPorTexto(info: InfoTipoPrograma, texto: string): InfoTipoPrograma {
  if (info.lenguaje !== 'cobol' || info.tipo.startsWith('SQL')) return info;
  const conSql = texto.split(/\r?\n/).some((l) => l.length > 7 && l[6] !== '*' && l[6] !== '/' && /\bEXEC\s+SQL\b/i.test(l));
  return conSql ? (info.tipo === 'CBLLE' ? TIPOS_PROGRAMA.sqlcblle : TIPOS_PROGRAMA.sqlcbl) : info;
}

export function infoDeTipo(tipo: string): InfoTipoPrograma | null {
  return TIPOS_PROGRAMA[tipo.toLowerCase()] ?? null;
}

/** Nombre del miembro a partir del nombre del archivo: sin extensión ni prefijos de exportación. */
export function miembroDeArchivo(nombre: string): string {
  const base = nombre.replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]+$/, '');
  // Exportaciones como GXCPSMI_QCBLSRC_120216_142832_TABLA1P: el miembro es lo último.
  const partes = base.split('_');
  const ultimo = partes[partes.length - 1];
  return (partes.length >= 4 && /^\d+$/.test(partes[partes.length - 2]) ? ultimo : base).toUpperCase().slice(0, 10);
}

/** Secuencia estilo SEU que se muestra en el margen: 0001.00. El FTP numera de 1,00 en 1,00. */
export function secuenciaDeLinea(linea: number): string {
  return `${String(linea).padStart(4, '0')}.00`;
}

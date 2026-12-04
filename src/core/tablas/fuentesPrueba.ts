/**
 * Ubicación de los fuentes de ejemplo (DDS de archivos, pantallas y programas COBOL) para las pruebas.
 * Está aparte para que las pruebas no se importen entre sí.
 */

import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));

export const dirFuentesTablas = join(aqui, '../../../QDDSSRC');
export const dirFuentesPantallas = join(aqui, '../../../QDSPSRC');
export const dirFuentesProgramas = join(aqui, '../../../QCBLSRC');

import { describe, expect, it } from 'vitest';
import { generarCrud } from '../crud/crud';
import type { OpcionesCrud } from '../crud/crud';
import { parsearTabla } from '../tablas/parserTabla';
import { revisarProgramaYPantalla } from './coherencia';

const tabla = (llaves: string[]) =>
  parsearTabla(
    [
      '     A          R RT1',
      '     A            TIPREL         3A',
      '     A            NUMREL         8S 0',
      '     A            TIPDOC         1A',
      '     A            DESAGE        30A',
      '     A            IDTRX         36A',
      ...llaves.map((k) => `     A          K ${k}`),
    ].join('\n') + '\n',
    'T1.pf',
  );
const op: OpcionesCrud = { nombreTabla: 'T1', nombrePantalla: 'T1D', nombrePrograma: 'T1P', tipoCobol: 'SQLCBL', titulo: 'T1', autor: 'x', bibliotecaTabla: '' };

describe('programa y pantalla de la misma versión', () => {
  it('lo que genera el CRUD cuadra consigo mismo', () => {
    const r = generarCrud(tabla(['TIPREL', 'NUMREL', 'TIPDOC']), op);
    expect(revisarProgramaYPantalla(r.cobol, 'T1D', r.dds)).toEqual([]);
  });
  it('el programa de una generación anterior con la pantalla nueva: los campos y los indicadores que faltan (LBL1326)', () => {
    const viejo = generarCrud(tabla(['TIPREL', 'NUMREL', 'TIPDOC']), op);
    const nuevo = generarCrud(tabla(['IDTRX']), op);
    const p = revisarProgramaYPantalla(viejo.cobol, 'T1D', nuevo.dds);
    const nombres = p.map((x) => `${x.nombre} OF ${x.formato}`);
    expect(nombres).toEqual(expect.arrayContaining(['HK02 OF S01', 'HK03 OF S01']));
    expect(nombres.some((n) => /^IN5\d OF R01$/.test(n))).toBe(true);
    expect(p.map((x) => x.mensaje).join(' ')).toMatch(/HK02 no está en el formato S01 de la pantalla T1D/);
  });
  it('una copia de entrada de un formato sin campos de entrada (LBL1236)', () => {
    const r = generarCrud(tabla(['TIPREL']), op);
    const conCopia = r.cobol.replace('       01 FC01-OO.', '       01 FC01-II.\n          COPY DDS-FC01-I       OF T1D.\n       01 FC01-OO.');
    expect(revisarProgramaYPantalla(conCopia, 'T1D', r.dds).map((x) => x.mensaje).join(' ')).toMatch(/copia la entrada del formato FC01, que no tiene campos de entrada/);
  });
  it('un formato que no existe en la pantalla, y un programa que usa otra pantalla no se revisa', () => {
    const r = generarCrud(tabla(['TIPREL']), op);
    const sinDetalle = r.dds.replace(/R R01/, 'R X01');
    expect(revisarProgramaYPantalla(r.cobol, 'T1D', sinDetalle).some((x) => x.mensaje.includes('copia el formato R01'))).toBe(true);
    expect(revisarProgramaYPantalla(r.cobol, 'OTRA', r.dds)).toEqual([]);
  });
});

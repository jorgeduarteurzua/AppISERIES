import { describe, expect, it } from 'vitest';
import { generarProgramaConArchivos } from './programaConArchivos';
import type { OpcionesProgramaArchivos } from './programaConArchivos';
import type { ModoArchivo } from './accesoArchivos';
import { parsearTabla } from '../tablas/parserTabla';

const PF = parsearTabla(
  [
    '     A                                      UNIQUE',
    '     A          R RTABLA1',
    "     A            RUT           10S 0       TEXT('Rut')",
    "     A            DV             1A         TEXT('DV')",
    "     A            NOMBRES       30A         TEXT('Nombres')",
    "     A            SALDO         11P 2       TEXT('Saldo')",
    '     A          K RUT',
  ].join('\n') + '\n',
  'TABLA1.pf',
);
const LF = parsearTabla(['     A          R RTABLA1                   PFILE(TABLA1)', '     A          K NOMBRES', '     A          K RUT'].join('\n') + '\n', 'TABLA1L1.lf');
const SIN_LLAVE = parsearTabla(['     A          R RBITA', "     A            TEXTO         40A         TEXT('Texto')", '     A            NUM            5S 0'].join('\n') + '\n', 'BITACORA.pf');
const NO_UNICO = parsearTabla(['     A          R RMOV', '     A            CUENTA         8S 0', '     A            MONTO          9P 2', '     A          K CUENTA'].join('\n') + '\n', 'MOVIM.pf');
const CON_RESERVADA = parsearTabla(['     A          R RFECHAS', '     A            CODIGO         5A', '     A            DATE           8S 0', '     A          K CODIGO'].join('\n') + '\n', 'FECHAS.pf');

const catalogo: Record<string, typeof PF> = { TABLA1: PF, TABLA1L1: LF, BITACORA: SIN_LLAVE, MOVIM: NO_UNICO, FECHAS: CON_RESERVADA };
const resolverArchivo = (n: string) => catalogo[n.toUpperCase()] ?? null;

const generar = (archivos: Array<[string, ModoArchivo]>, extra: Partial<OpcionesProgramaArchivos> = {}) =>
  generarProgramaConArchivos({
    nombrePrograma: 'prueba',
    tipo: 'SQLCBL',
    autor: 'Jorge Duarte',
    archivos: archivos.map(([nombre, modo]) => ({ nombre, tabla: catalogo[nombre], modo })),
    resolverArchivo,
    ...extra,
  });

/** Texto de un párrafo, hasta el siguiente. */
const parrafo = (cobol: string, nombre: string): string => {
  const i = cobol.indexOf(`\n       ${nombre}.\n`);
  if (i < 0) return '';
  const resto = cobol.slice(i + 1);
  const fin = resto.slice(1).search(/\n {7}[A-Z][A-Z0-9-]*\.\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
};

describe('programa con archivos: E/S nativa', () => {
  const { cobol, advertencias } = generar([['TABLA1', 'nativo']], { tipo: 'CBL' });
  it('declara el archivo (sin duplicados si es UNIQUE), su registro y sus estados', () => {
    expect(cobol).toContain('PROGRAM-ID.  PRUEBA.');
    expect(cobol).toContain('INPUT-OUTPUT SECTION.');
    expect(cobol).toContain('SELECT TABLA1     ASSIGN        TO DATABASE-TABLA1');
    expect(cobol).toContain('RECORD KEY    IS EXTERNALLY-DESCRIBED-KEY');
    expect(cobol).not.toContain('WITH DUPLICATES');
    expect(cobol).toContain('FD  TABLA1 LABEL RECORD STANDARD.');
    expect(cobol).toContain('COPY DDS-ALL-FORMATS OF TABLA1.');
    expect(cobol).toContain('05 FS-TABLA1');
    expect(cobol).toContain('77 HAY-TABLA1');
    expect(cobol).toContain('77 MENSAJE-WS            PIC X(78).');
    expect(cobol).not.toContain('EXEC SQL');
    expect(cobol).not.toContain('SQLCA');
  });
  it('abre y cierra el archivo', () => {
    expect(parrafo(cobol, 'INICIO')).toMatch(/OPEN I-O TABLA1\n +MOVE SPACES TO MENSAJE-WS\./);
    expect(parrafo(cobol, 'TERMINO')).toContain('CLOSE TABLA1.');
  });
  it('tiene los párrafos de leer, agregar, modificar, eliminar y recorrer', () => {
    expect(parrafo(cobol, 'LEER-TABLA1')).toMatch(/READ TABLA1 KEY IS EXTERNALLY-DESCRIBED-KEY\n +INVALID KEY\n +MOVE "N" TO HAY-TABLA1\n +MOVE "No existe en TABLA1\." TO MENSAJE-WS\n +NOT INVALID KEY\n +MOVE "S" TO HAY-TABLA1\n +END-READ\./);
    expect(parrafo(cobol, 'LEER-TABLA1')).toContain('la llave (RUT) en REG-TABLA1');
    expect(parrafo(cobol, 'AGREGAR-TABLA1')).toContain('WRITE REG-TABLA1');
    expect(parrafo(cobol, 'MODIFICAR-TABLA1')).toContain('REWRITE REG-TABLA1');
    expect(parrafo(cobol, 'ELIMINAR-TABLA1')).toContain('DELETE TABLA1 RECORD');
    expect(parrafo(cobol, 'INICIAR-TABLA1')).toMatch(/INITIALIZE REG-TABLA1\n +MOVE "S" TO HAY-TABLA1\n +START TABLA1 KEY IS NOT LESS THAN EXTERNALLY-DESCRIBED-KEY/);
    expect(parrafo(cobol, 'SIGUIENTE-TABLA1')).toMatch(/READ TABLA1 NEXT RECORD\n +AT END MOVE "N" TO HAY-TABLA1\n +NOT AT END MOVE "S" TO HAY-TABLA1\n +END-READ\./);
    expect(parrafo(cobol, 'CERRAR-TABLA1')).toBe('');
  });
  it('un archivo que no es UNIQUE se declara con duplicados', () => {
    expect(generar([['MOVIM', 'nativo']], { tipo: 'CBL' }).cobol).toContain('WITH DUPLICATES');
  });
  it('sin avisos para un físico con llave', () => {
    expect(advertencias).toEqual([]);
  });
});

describe('programa con archivos: SQL', () => {
  const { cobol } = generar([['TABLA1', 'sql']], { bibliotecaDatos: 'datos' });
  it('trae las variables de trabajo y el SQLCA, sin SELECT ni FD del archivo', () => {
    expect(cobol).toContain('Con SQL: compilar con COMMIT(*NONE).');
    expect(cobol).toContain('INCLUDE SQLCA');
    expect(cobol).toContain('77 SQLCODE-ED            PIC -(8)9.');
    expect(cobol).toContain('01 TABLA1-WS.');
    expect(cobol).toMatch(/05 SALDO-TABLA1 +PIC S9\(9\)V9\(2\)\./);
    expect(cobol).toMatch(/05 NOMBRES-TABLA1 +PIC X\(30\)\./);
    expect(cobol).not.toContain('INPUT-OUTPUT SECTION');
    expect(cobol).not.toContain('FILE SECTION');
    expect(parrafo(cobol, 'TERMINO')).toMatch(/CONTINUE\./);
    expect(parrafo(cobol, 'INICIO')).not.toContain('OPEN');
  });
  it('lee, agrega, modifica y elimina por la llave', () => {
    expect(parrafo(cobol, 'LEER-TABLA1')).toMatch(/SELECT RUT, DV, NOMBRES, SALDO\n +INTO :RUT-TABLA1, :DV-TABLA1, :NOMBRES-TABLA1,\n +:SALDO-TABLA1\n +FROM DATOS\/TABLA1\n +WHERE RUT = :RUT-TABLA1\n +END-EXEC/);
    expect(parrafo(cobol, 'LEER-TABLA1')).toContain('IF SQLCODE = 100');
    expect(parrafo(cobol, 'AGREGAR-TABLA1')).toMatch(/INSERT INTO DATOS\/TABLA1\n +\( RUT, DV, NOMBRES, SALDO\)\n +VALUES \( :RUT-TABLA1, :DV-TABLA1, :NOMBRES-TABLA1,\n +:SALDO-TABLA1\)/);
    expect(parrafo(cobol, 'MODIFICAR-TABLA1')).toMatch(/UPDATE DATOS\/TABLA1\n +SET DV = :DV-TABLA1,\n +NOMBRES = :NOMBRES-TABLA1,\n +SALDO = :SALDO-TABLA1\n +WHERE RUT = :RUT-TABLA1/);
    expect(parrafo(cobol, 'ELIMINAR-TABLA1')).toMatch(/DELETE FROM DATOS\/TABLA1\n +WHERE RUT = :RUT-TABLA1/);
  });
  it('recorre con un cursor: iniciar, siguiente y cerrar', () => {
    expect(parrafo(cobol, 'INICIAR-TABLA1')).toMatch(/DECLARE C_TABLA1 CURSOR FOR\n +SELECT RUT, DV, NOMBRES, SALDO\n +FROM DATOS\/TABLA1\n +ORDER BY RUT\n +END-EXEC\n +EXEC SQL\n +OPEN C_TABLA1/);
    expect(parrafo(cobol, 'SIGUIENTE-TABLA1')).toMatch(/FETCH C_TABLA1\n +INTO :RUT-TABLA1/);
    expect(parrafo(cobol, 'CERRAR-TABLA1')).toContain('CLOSE C_TABLA1');
  });
  it('sin biblioteca de datos usa la lista de bibliotecas', () => {
    expect(generar([['TABLA1', 'sql']]).cobol).toContain('FROM TABLA1\n');
  });
});

describe('programa con archivos: varios archivos y modos', () => {
  const { cobol, advertencias } = generar([['TABLA1', 'nativo'], ['MOVIM', 'sql']]);
  it('mezcla un archivo nativo y uno con SQL en el mismo programa', () => {
    expect(cobol).toContain('SELECT TABLA1     ASSIGN        TO DATABASE-TABLA1');
    expect(cobol).not.toContain('DATABASE-MOVIM');
    expect(cobol).toContain('01 MOVIM-WS.');
    expect(cobol).not.toContain('01 TABLA1-WS.');
    expect(cobol).toContain('READ TABLA1 KEY IS');
    expect(cobol).toContain('INSERT INTO MOVIM');
    expect(cobol).toContain('INCLUDE SQLCA');
    expect(parrafo(cobol, 'INICIO')).toContain('OPEN I-O TABLA1');
    expect(parrafo(cobol, 'INICIO')).not.toContain('MOVIM\n');
  });
  it('las variables de nivel 77 van antes de los grupos de nivel 01', () => {
    expect(cobol.lastIndexOf('       77 ')).toBeLessThan(cobol.indexOf('       01 ESTADOS-ARCHIVOS.'));
    expect(cobol.indexOf('       77 HAY-MOVIM')).toBeGreaterThan(0);
    expect(cobol.indexOf('       77 HAY-MOVIM')).toBeLessThan(cobol.indexOf('       01 MOVIM-WS.'));
  });
  it('avisa si un archivo con SQL no es UNIQUE', () => {
    expect(advertencias.join(' ')).toMatch(/MOVIM: no es UNIQUE.*-811/);
  });
});

describe('programa con archivos: lógicos y archivos sin llave', () => {
  it('un lógico nativo se abre solo para leer y no tiene agregar, modificar ni eliminar', () => {
    const r = generar([['TABLA1L1', 'nativo']], { tipo: 'CBL' });
    expect(parrafo(r.cobol, 'INICIO')).toContain('OPEN INPUT TABLA1L1');
    expect(r.cobol).toContain('LEER-TABLA1L1.');
    expect(r.cobol).toContain('SIGUIENTE-TABLA1L1.');
    for (const p of ['AGREGAR', 'MODIFICAR', 'ELIMINAR']) expect(parrafo(r.cobol, `${p}-TABLA1L1`)).toBe('');
    expect(r.cobol).toContain('la llave (NOMBRES, RUT)');
    expect(r.advertencias.join(' ')).toMatch(/TABLA1L1 es un lógico: solo se generan leer y listar/);
  });
  it('un lógico con SQL tampoco escribe', () => {
    const r = generar([['TABLA1L1', 'sql']]);
    expect(r.cobol).toContain('SELECT RUT, DV, NOMBRES, SALDO');
    expect(parrafo(r.cobol, 'AGREGAR-TABLA1L1')).toBe('');
    expect(parrafo(r.cobol, 'ELIMINAR-TABLA1L1')).toBe('');
  });
  it('un físico sin llave solo agrega y lista, y avisa', () => {
    const r = generar([['BITACORA', 'sql']]);
    expect(parrafo(r.cobol, 'AGREGAR-BITACORA')).toContain('INSERT INTO BITACORA');
    expect(parrafo(r.cobol, 'INICIAR-BITACORA')).not.toContain('ORDER BY');
    for (const p of ['LEER', 'MODIFICAR', 'ELIMINAR']) expect(parrafo(r.cobol, `${p}-BITACORA`)).toBe('');
    expect(r.advertencias.join(' ')).toMatch(/BITACORA: no tiene llave/);
  });
});

describe('programa con archivos: errores y avisos', () => {
  it('SQL solo en los tipos con SQL', () => {
    expect(() => generar([['TABLA1', 'sql']], { tipo: 'CBL' })).toThrow(/TABLA1 usa SQL y el tipo CBL no lo admite/);
    expect(() => generar([['TABLA1', 'nativo']], { tipo: 'CBL' })).not.toThrow();
    expect(() => generar([['TABLA1', 'sql']], { tipo: 'SQLCBLLE' })).not.toThrow();
  });
  it('rechaza nombres inválidos, archivos repetidos y programas sin archivos', () => {
    expect(() => generar([['TABLA1', 'nativo']], { nombrePrograma: '1mal' })).toThrow(/nombre del programa no es válido/);
    expect(() => generar([['TABLA1', 'nativo'], ['TABLA1', 'sql']])).toThrow(/TABLA1 está dos veces/);
    expect(() => generar([])).toThrow(/al menos un archivo/);
  });
  it('un campo con palabra reservada de COBOL se avisa en nativo y no en SQL', () => {
    expect(generar([['FECHAS', 'nativo']], { tipo: 'CBL' }).advertencias.join(' ')).toMatch(/el campo DATE es una palabra reservada/);
    expect(generar([['FECHAS', 'sql']]).advertencias.join(' ')).not.toMatch(/reservada/);
  });
  it('un lógico sin su físico abierto avisa que no tiene campos', () => {
    const sinFisico = (n: string) => (n === 'TABLA1L1' ? LF : null);
    const r = generarProgramaConArchivos({
      nombrePrograma: 'P',
      tipo: 'SQLCBL',
      autor: '',
      archivos: [{ nombre: 'TABLA1L1', tabla: LF, modo: 'sql' }, { nombre: 'TABLA1', tabla: PF, modo: 'sql' }],
      resolverArchivo: sinFisico,
    });
    expect(r.advertencias.join(' ')).toMatch(/TABLA1L1: no tiene campos/);
    expect(r.cobol).not.toContain('TABLA1L1-WS');
    expect(r.cobol).toContain('01 TABLA1-WS.');
  });
});

describe('programa con archivos: formato fijo', () => {
  it('ninguna línea pasa de la columna 72 y las columnas 1 a 6 están limpias, con nombres de 10 caracteres', () => {
    const larga = parsearTabla(
      [
        '     A          R RLARGA',
        '     A            CAMPOUNO       9S 0',
        '     A            CAMPODOS       9S 0',
        '     A            CAMPOTRES      9S 0',
        '     A            CAMPOCUATRO   30A',
        '     A            CAMPOCINCO    30A',
        '     A            CAMPOSEIS     30A',
        '     A          K CAMPOUNO',
        '     A          K CAMPODOS',
        '     A          K CAMPOTRES',
      ].join('\n') + '\n',
      'ABCDEFGHIJ.pf',
    );
    catalogo.ABCDEFGHIJ = larga;
    for (const archivos of [[['ABCDEFGHIJ', 'nativo']], [['ABCDEFGHIJ', 'sql']], [['TABLA1', 'nativo'], ['ABCDEFGHIJ', 'sql'], ['TABLA1L1', 'sql']]] as Array<Array<[string, ModoArchivo]>>) {
      const r = generar(archivos, { nombrePrograma: 'ABCDEFGHIJ' });
      for (const l of r.cobol.split('\n')) {
        expect(l.length, l).toBeLessThanOrEqual(72);
        expect(l.slice(0, 6).trim(), l).toBe('');
      }
      expect(r.advertencias.filter((a) => /columna 72/.test(a))).toEqual([]);
    }
    delete catalogo.ABCDEFGHIJ;
  });
});

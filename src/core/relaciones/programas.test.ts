import { describe, expect, it } from 'vitest';
import { analizarPrograma, archivosDelPrograma, archivosJuntos, clavePar, codigoCobol, relacionesDeProgramas } from './programas';
import type { CatalogoTablas } from './modelo';
import { parsearTabla } from '../tablas/parserTabla';

const fuente = (...lineas: string[]) => `${lineas.join('\n')}\n`;
const CLIENTES = parsearTabla(
  fuente('     A                                      UNIQUE', '     A          R RCLIENTE', '     A            RUT           10S 0', '     A            NOMBRES       30A', '     A          K RUT'),
  'CLIENTES.pf',
);
const MOVIM = parsearTabla(
  fuente('     A                                      UNIQUE', '     A          R RMOV', '     A            CUENTA         8S 0', '     A            RUT           10S 0', '     A          K CUENTA'),
  'MOVIM.pf',
);
const DIRECCION = parsearTabla(
  fuente('     A          R RDIREC', '     A            RUT           10S 0', '     A            TIPO           1A', '     A          K RUT', '     A          K TIPO'),
  'DIRECCION.pf',
);
const catalogo: CatalogoTablas = { CLIENTES, MOVIM, DIRECCION };
const conocidos = new Set(Object.keys(catalogo));
/** Un fuente COBOL de formato fijo: el código empieza en la columna 8 y un * en la 7 es un comentario. */
const cobol = (...lineas: string[]) => lineas.map((l) => (l.startsWith('*') ? `      ${l}` : `       ${l}`)).join('\n');

describe('codigoCobol', () => {
  it('quita comentarios y el área de secuencia', () => {
    const t = ['000100 MOVE 1 TO X.', '      * FROM CLIENTES', '      / otra', '       MOVE 2 TO Y.', '', 'corta'].join('\n');
    expect(codigoCobol(t)).toBe('MOVE 1 TO X. MOVE 2 TO Y.');
  });
});

describe('analizarPrograma: archivos y pantallas', () => {
  const t = cobol(
    'SELECT CLIENTES ASSIGN TO DATABASE-CLIENTES',
    '    ORGANIZATION IS INDEXED.',
    'SELECT PANTALLA ASSIGN TO WORKSTATION-CLIEND-SI',
    '    ORGANIZATION IS TRANSACTION.',
    '01 REG-CLIENTES. COPY DDS-ALL-FORMATS OF CLIENTES.',
    '01 W1. COPY DDS-C01-I OF CLIEND.',
    '01 W2. COPY DDS-ALL-FORMATS OF MOVIM.',
    '*SELECT NOEXISTE ASSIGN TO DATABASE-DIRECCION',
    'PERFORM VARYING Y FROM 1 BY 1 UNTIL Y > 9',
    'EXEC SQL SELECT NOMBRES INTO :N FROM LIBDATOS/DIRECCION WHERE RUT = :R END-EXEC',
    'EXEC SQL UPDATE OTRATABLA SET X = 1 END-EXEC',
  );
  const u = analizarPrograma('clientep', t, conocidos);
  it('los archivos nativos, los que nombra el SQL y las pantallas, sin repetir', () => {
    expect(u.programa).toBe('CLIENTEP');
    expect(u.nativos).toEqual(['CLIENTES']);
    expect(u.pantallas).toEqual(['CLIEND']);
    expect(u.sql.sort()).toEqual(['CLIENTES', 'DIRECCION', 'MOVIM']);
    expect(archivosDelPrograma(u).sort()).toEqual(['CLIENTES', 'DIRECCION', 'MOVIM']);
  });
  it('no toma como archivo un FROM de PERFORM, un comentario ni una tabla que no está abierta', () => {
    expect(u.sql).not.toContain('Y');
    expect(u.sql).not.toContain('OTRATABLA');
    expect(u.nativos).not.toContain('DIRECCION');
  });
});

describe('analizarPrograma: uniones del SQL', () => {
  const un = (t: string) => analizarPrograma('P', t, conocidos).uniones.map((r) => r.id);

  it('una unión con alias en la lista de FROM', () => {
    expect(un(cobol('EXEC SQL', 'SELECT A.NOMBRES FROM GXDBSMI/CLIENTES A, GXDBSMI/MOVIM B', 'WHERE A.RUT = B.RUT AND B.CUENTA = :C', 'END-EXEC'))).toEqual(['CLIENTES>MOVIM:RUT=RUT']);
  });
  it('con JOIN ... ON y con AS', () => {
    expect(un(cobol('EXEC SQL SELECT * FROM CLIENTES AS C INNER JOIN MOVIM M ON C.RUT = M.RUT END-EXEC'))).toEqual(['CLIENTES>MOVIM:RUT=RUT']);
  });
  it('sin alias, con el nombre del archivo', () => {
    expect(un(cobol('EXEC SQL SELECT * FROM CLIENTES, MOVIM WHERE CLIENTES.RUT = MOVIM.RUT END-EXEC'))).toEqual(['CLIENTES>MOVIM:RUT=RUT']);
  });
  it('varios pares entre los mismos archivos van juntos en una relación', () => {
    expect(un(cobol('EXEC SQL SELECT 1 FROM CLIENTES A, DIRECCION B WHERE A.RUT = B.RUT AND A.NOMBRES = B.TIPO END-EXEC'))).toEqual(['CLIENTES>DIRECCION:NOMBRES=TIPO+RUT=RUT']);
  });
  it('tres archivos dan una relación por cada par unido', () => {
    const t = cobol('EXEC SQL SELECT 1 FROM CLIENTES A, DIRECCION B, MOVIM C', 'WHERE A.RUT = B.RUT AND C.RUT = A.RUT END-EXEC');
    expect(un(t).sort()).toEqual(['CLIENTES>DIRECCION:RUT=RUT', 'MOVIM>CLIENTES:RUT=RUT']);
  });  it('una sentencia armada con STRING, partida en varias líneas', () => {
    const t = cobol(
      "STRING 'SELECT A.RUT FROM CLIENTES A, MOVIM B ' DELIMITED SIZE",
      "       ' WHERE A.RUT = B.RUT AND ' DELIMITED SIZE",
      "       ' B.CUENTA > 0 ' DELIMITED SIZE",
      '   INTO SQL-TXT END-STRING.',
    );
    expect(un(t)).toEqual(['CLIENTES>MOVIM:RUT=RUT']);
  });
  it('los alias de una sentencia no se mezclan con los de otra', () => {
    const t = cobol('EXEC SQL SELECT 1 FROM CLIENTES A, MOVIM B WHERE A.RUT = B.RUT END-EXEC', 'EXEC SQL SELECT 1 FROM DIRECCION A, CLIENTES B WHERE A.RUT = B.RUT END-EXEC');
    expect(un(t).sort()).toEqual(['CLIENTES>MOVIM:RUT=RUT', 'DIRECCION>CLIENTES:RUT=RUT']);
  });
  it('ignora lo que no une dos archivos: un valor, una tabla desconocida o una sola tabla', () => {
    expect(un(cobol('EXEC SQL SELECT * FROM CLIENTES A WHERE A.RUT = :R END-EXEC'))).toEqual([]);
    expect(un(cobol('EXEC SQL SELECT * FROM CLIENTES A, OTRA B WHERE A.RUT = B.RUT END-EXEC'))).toEqual([]);
    expect(un(cobol('EXEC SQL SELECT * FROM CLIENTES A, CLIENTES B WHERE A.RUT = B.NOMBRES END-EXEC'))).toEqual([]);
    expect(un(cobol('*EXEC SQL SELECT * FROM CLIENTES A, MOVIM B WHERE A.RUT = B.RUT END-EXEC'))).toEqual([]);
  });
});

describe('relaciones que enseñan los programas', () => {
  const usos = [
    analizarPrograma('P1', cobol('EXEC SQL SELECT 1 FROM MOVIM A, CLIENTES B WHERE A.RUT = B.RUT END-EXEC'), conocidos),
    analizarPrograma('P2', cobol('EXEC SQL SELECT 1 FROM CLIENTES X, MOVIM Y WHERE X.RUT = Y.RUT END-EXEC'), conocidos),
    analizarPrograma('P3', cobol('EXEC SQL SELECT 1 FROM CLIENTES X, MOVIM Y WHERE X.RUT = Y.RUT END-EXEC', 'EXEC SQL SELECT 1 FROM DIRECCION D, CLIENTES C WHERE D.RUT = C.RUT END-EXEC'), conocidos),
  ];
  const aprendidas = relacionesDeProgramas(usos, catalogo);

  it('elige la dirección que se lee por la llave y junta los programas en que aparece', () => {
    const r = aprendidas.find((a) => a.relacion.id === 'MOVIM>CLIENTES:RUT=RUT')!;
    expect(r.programas).toEqual(['P1', 'P2', 'P3']);
    expect(r.clasificacion).toMatchObject({ cardinalidad: '1:1', acceso: 'llave' });
    expect(aprendidas.some((a) => a.relacion.id === 'CLIENTES>MOVIM:RUT=RUT')).toBe(false);
    expect(r.relacion.fuente).toBe('programa');
  });
  it('lo más repetido primero', () => {
    expect(aprendidas.map((a) => a.relacion.id)).toEqual(['MOVIM>CLIENTES:RUT=RUT', 'DIRECCION>CLIENTES:RUT=RUT']);
  });
  it('los archivos que se usan juntos, por par y sin importar el orden', () => {
    const j = archivosJuntos(usos);
    expect(j.get(clavePar('MOVIM', 'CLIENTES'))).toEqual(['P1', 'P2', 'P3']);
    expect(j.get(clavePar('CLIENTES', 'DIRECCION'))).toEqual(['P3']);
    // P3 usa los tres archivos: también están juntos MOVIM y DIRECCION.
    expect(j.get(clavePar('MOVIM', 'DIRECCION'))).toEqual(['P3']);
    expect(j.get(clavePar('MOVIM', 'OTRO'))).toBeUndefined();
    expect(clavePar('B', 'A')).toBe('A|B');
  });
});

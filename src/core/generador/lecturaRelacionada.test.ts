import { describe, expect, it } from 'vitest';
import { generarProgramaConArchivos } from './programaConArchivos';
import type { ModoArchivo } from './accesoArchivos';
import { parsearTabla } from '../tablas/parserTabla';
import { crearRelacion } from '../relaciones/modelo';
import type { FiltroRelacion, ParCampos } from '../relaciones/modelo';

const tabla = (nombre: string, lineas: string[]) => parsearTabla(lineas.join('\n') + '\n', `${nombre}.pf`);

const CLIENTES = tabla('CLIENTES', [
  '     A                                      UNIQUE',
  '     A          R RCLIENTES',
  '     A            CODCLI         5S 0',
  '     A            NOMBRE        30A',
  '     A            TIPO           1A',
  '     A          K CODCLI',
]);
const PEDIDOS = tabla('PEDIDOS', [
  '     A                                      UNIQUE',
  '     A          R RPEDIDOS',
  '     A            CODCLI         5S 0',
  '     A            NUMPED         7S 0',
  '     A            ESTADO         1A',
  '     A            MONTO          9P 2',
  '     A          K CODCLI',
  '     A          K NUMPED',
]);
const LINEAS = tabla('LINEAS', [
  '     A          R RLINEAS',
  '     A            NUMPED         7S 0',
  '     A            ITEM           3S 0',
  '     A            CODCLI         5S 0',
  '     A            DETALLE       30A',
]);
const DESC = tabla('DESC', [
  '     A          R RDESC',
  '     A            CODCLI         5S 0',
  '     A            FECHA          8S 0',
  '     A          K CODCLI',
  '     A          K FECHA                     DESCEND',
]);
const catalogo = { CLIENTES, PEDIDOS, LINEAS, DESC };
const resolverArchivo = (n: string) => (catalogo as Record<string, typeof CLIENTES>)[n.toUpperCase()] ?? null;

const rel = (o: string, d: string, pares: Array<[string, string]>, filtros: FiltroRelacion[] = []) =>
  crearRelacion(o, d, pares.map(([a, b]): ParCampos => ({ origen: a, destino: b })), 'usuario', filtros);

const generar = (modos: Record<string, ModoArchivo>, relaciones: ReturnType<typeof rel>[]) =>
  generarProgramaConArchivos({
    nombrePrograma: 'prueba',
    tipo: 'SQLCBL',
    autor: 'Jorge',
    archivos: Object.entries(modos).map(([nombre, modo]) => ({ nombre, tabla: (catalogo as Record<string, typeof CLIENTES>)[nombre], modo })),
    resolverArchivo,
    catalogo,
    relaciones,
  });

const parrafo = (cobol: string, nombre: string): string => {
  const i = cobol.indexOf(`\n       ${nombre}.\n`);
  if (i < 0) return '';
  const resto = cobol.slice(i + 1);
  const fin = resto.slice(1).search(/\n {7}[A-Z][A-Z0-9-]*\.\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
};

const sinPasar72 = (cobol: string) => cobol.split('\n').filter((l) => l.length > 72);

describe('lectura relacionada: nativo 1:1', () => {
  const r = generar({ PEDIDOS: 'nativo', CLIENTES: 'nativo' }, [rel('PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']])]);
  it('carga la llave y lee por la llave completa', () => {
    const p = parrafo(r.cobol, 'LEE-CLIENTES-DE-PEDIDOS');
    expect(p).toMatch(/MOVE CODCLI OF REG-PEDIDOS TO CODCLI OF REG-CLIENTES\n +READ CLIENTES KEY IS EXTERNALLY-DESCRIBED-KEY\n +INVALID KEY\n +MOVE "N" TO HAY-CLIENTES\n +MOVE "Sin CLIENTES de PEDIDOS\." TO MENSAJE-WS\n +NOT INVALID KEY\n +MOVE "S" TO HAY-CLIENTES\n +END-READ\./);
    expect(r.cobol).not.toContain('COINCIDE-WS');
  });
  it('no pasa de la columna 72 y lo anuncia en PRINCIPAL', () => {
    expect(sinPasar72(r.cobol)).toEqual([]);
    expect(r.cobol).toContain('PERFORM RECORRER-RELACIONES');
    expect(r.advertencias).toEqual([]);
  });
});

describe('lectura relacionada: nativo 1:N', () => {
  const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
  it('se posiciona con START y recorre mientras la llave parcial coincide', () => {
    expect(r.cobol).toContain('77 COINCIDE-WS           PIC X(1).');
    const ini = parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES');
    expect(ini).toMatch(/INITIALIZE REG-PEDIDOS\n +MOVE CODCLI OF REG-CLIENTES TO CODCLI OF REG-PEDIDOS\n +MOVE "S" TO HAY-PEDIDOS\n +START PEDIDOS KEY IS NOT LESS THAN EXTERNALLY-DESCRIBED-KEY\n +INVALID KEY MOVE "N" TO HAY-PEDIDOS\n +END-START\./);
    const sig = parrafo(r.cobol, 'SIG-PEDIDOS-DE-CLIENTES');
    expect(sig).toContain('PERFORM UNTIL COINCIDE-WS = "S" OR HAY-PEDIDOS = "N"');
    expect(sig).toContain('READ PEDIDOS NEXT RECORD');
    expect(sig).toMatch(/IF CODCLI OF REG-PEDIDOS NOT = CODCLI OF REG-CLIENTES\n +MOVE "N" TO HAY-PEDIDOS\n +ELSE\n +MOVE "S" TO COINCIDE-WS/);
    expect(sig).toContain('END-PERFORM.');
    expect(parrafo(r.cobol, 'CER-PEDIDOS-DE-CLIENTES')).toBe('');
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
});

describe('lectura relacionada: nativo sin ruta de acceso', () => {
  const r = generar({ PEDIDOS: 'nativo', LINEAS: 'nativo' }, [rel('PEDIDOS', 'LINEAS', [['NUMPED', 'NUMPED']])]);
  it('recorre el archivo y compara los campos, con aviso', () => {
    const sig = parrafo(r.cobol, 'SIG-LINEAS-DE-PEDIDOS');
    expect(sig).toMatch(/IF NUMPED OF REG-LINEAS = NUMPED OF REG-PEDIDOS\n +MOVE "S" TO COINCIDE-WS\n +END-IF/);
    expect(r.advertencias.join('\n')).toContain('PEDIDOS→LINEAS');
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
  it('sin llave en el destino no hace START', () => {
    expect(parrafo(r.cobol, 'INI-LINEAS-DE-PEDIDOS')).not.toContain('START');
  });
});

describe('lectura relacionada: SQL', () => {
  it('1:1 con SELECT INTO', () => {
    const r = generar({ PEDIDOS: 'sql', CLIENTES: 'sql' }, [rel('PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']])]);
    const p = parrafo(r.cobol, 'LEE-CLIENTES-DE-PEDIDOS');
    expect(p).toContain('MOVE CODCLI-PEDIDOS TO CODCLI-CLIENTES');
    expect(p).toMatch(/SELECT CODCLI, NOMBRE, TIPO\n +INTO :CODCLI-CLIENTES, :NOMBRE-CLIENTES, :TIPO-CLIENTES\n +FROM CLIENTES\n +WHERE CODCLI = :CODCLI-CLIENTES\n +END-EXEC/);
    expect(p).toContain('MOVE "Sin CLIENTES de PEDIDOS." TO MENSAJE-WS');
    expect(r.cobol).not.toContain('COINCIDE-WS');
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
  it('1:N con cursor CR01 sin guiones', () => {
    const r = generar({ CLIENTES: 'sql', PEDIDOS: 'sql' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    const ini = parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES');
    expect(ini).toContain('DECLARE CR01 CURSOR FOR');
    expect(ini).toMatch(/WHERE CODCLI = :CODCLI-PEDIDOS\n +ORDER BY CODCLI, NUMPED/);
    expect(ini).toContain('OPEN CR01');
    expect(parrafo(r.cobol, 'SIG-PEDIDOS-DE-CLIENTES')).toContain('FETCH CR01');
    expect(parrafo(r.cobol, 'CER-PEDIDOS-DE-CLIENTES')).toContain('CLOSE CR01');
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
});

describe('lectura relacionada: modos mezclados', () => {
  it('origen nativo y destino SQL pasa el valor con MOVE', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'sql' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    expect(parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES')).toContain('MOVE CODCLI OF REG-CLIENTES TO CODCLI-PEDIDOS');
    expect(r.cobol).not.toContain('COINCIDE-WS');
  });
  it('origen SQL y destino nativo usa la variable del origen', () => {
    const r = generar({ CLIENTES: 'sql', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    expect(parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES')).toContain('MOVE CODCLI-CLIENTES TO CODCLI OF REG-PEDIDOS');
    expect(parrafo(r.cobol, 'SIG-PEDIDOS-DE-CLIENTES')).toContain('NOT = CODCLI-CLIENTES');
  });
});

describe('lectura relacionada: filtros', () => {
  const filtro = (en: 'origen' | 'destino', campo: string, operador: FiltroRelacion['operador'], valor: string): FiltroRelacion => ({ en, campo, operador, valor });
  it('el filtro del origen protege todo el párrafo', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']], [filtro('origen', 'TIPO', '=', 'P')])]);
    expect(parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES')).toMatch(/IF TIPO OF REG-CLIENTES = "P"\n[\s\S]*ELSE\n +MOVE "N" TO HAY-PEDIDOS\n +END-IF\./);
  });
  it('el filtro del destino salta registros en nativo', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']], [filtro('destino', 'MONTO', '>', '1000.5'), filtro('destino', 'ESTADO', '<>', 'X')])]);
    const sig = parrafo(r.cobol, 'SIG-PEDIDOS-DE-CLIENTES');
    expect(sig).toMatch(/IF MONTO OF REG-PEDIDOS > 1000\.5 AND\s+ESTADO OF REG-PEDIDOS NOT = "X"\n +MOVE "S" TO COINCIDE-WS/);
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
  it('el filtro del destino va en el WHERE de SQL, con comillas dobladas', () => {
    const r = generar({ CLIENTES: 'sql', PEDIDOS: 'sql' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']], [filtro('destino', 'ESTADO', '=', "O'K")])]);
    expect(parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES')).toMatch(/AND ESTADO = 'O''K'/);
  });
  it('en el 1:1 nativo el filtro del destino se revisa después del READ', () => {
    const r = generar({ PEDIDOS: 'nativo', CLIENTES: 'nativo' }, [rel('PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']], [filtro('destino', 'TIPO', '=', 'P')])]);
    expect(parrafo(r.cobol, 'LEE-CLIENTES-DE-PEDIDOS')).toMatch(/IF HAY-CLIENTES = "S"\n +IF NOT \(TIPO OF REG-CLIENTES = "P"\)\n +MOVE "N" TO HAY-CLIENTES/);
  });
  it('un valor de más de 30 caracteres es un error', () => {
    expect(() =>
      generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']], [filtro('destino', 'ESTADO', '=', 'X'.repeat(31))])]),
    ).toThrow(/30 caracteres/);
  });
});

describe('lectura relacionada: nombres, avisos y errores', () => {
  it('dos relaciones entre los mismos archivos llevan -2 y el cursor siguiente', () => {
    const r = generar({ CLIENTES: 'sql', PEDIDOS: 'sql' }, [
      rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']]),
      rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']], [{ en: 'destino', campo: 'ESTADO', operador: '=', valor: 'A' }]),
    ]);
    expect(parrafo(r.cobol, 'INI-PEDIDOS-DE-CLIENTES-2')).toContain('DECLARE CR02 CURSOR FOR');
    expect(parrafo(r.cobol, 'CER-PEDIDOS-DE-CLIENTES-2')).toContain('CLOSE CR02');
  });
  it('ningún nombre de párrafo pasa de 30 caracteres', () => {
    const r = generar({ CLIENTES: 'sql', PEDIDOS: 'sql' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']]), rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']], [{ en: 'destino', campo: 'ESTADO', operador: '=', valor: 'A' }])]);
    for (const m of r.cobol.matchAll(/^ {7}([A-Z0-9-]+)\.$/gm)) expect(m[1].length).toBeLessThanOrEqual(30);
  });
  it('avisa si la llave del destino es DESCEND', () => {
    const r = generar({ CLIENTES: 'nativo', DESC: 'nativo' }, [rel('CLIENTES', 'DESC', [['CODCLI', 'CODCLI']])]);
    expect(r.advertencias.join('\n')).toContain('DESCEND');
  });
  it('una relación con un archivo que no se eligió es un error', () => {
    expect(() => generar({ CLIENTES: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])])).toThrow(/PEDIDOS no está entre los archivos/);
  });
  it('un error de la relación se informa con los dos archivos', () => {
    expect(() => generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['NOMBRE', 'CODCLI']])])).toThrow(/Relación CLIENTES→PEDIDOS:/);
  });
  it('sin relaciones no cambia el programa', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, []);
    expect(r.cobol).not.toContain('COINCIDE-WS');
    expect(r.cobol).not.toContain('Lectura relacionada');
  });
});

describe('lectura relacionada: un registro o varios, a elección', () => {
  const lectura = (lec: 'uno' | 'varios', o: string, d: string, pares: Array<[string, string]>) => {
    const r = rel(o, d, pares);
    return { ...r, lectura: lec };
  };
  it('«uno» en nativo sin la llave completa: START y el primero que coincide', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [lectura('uno', 'CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    const p = parrafo(r.cobol, 'LEE-PEDIDOS-DE-CLIENTES');
    expect(p).toMatch(/INITIALIZE REG-PEDIDOS\n +MOVE CODCLI OF REG-CLIENTES TO CODCLI OF REG-PEDIDOS\n +MOVE "S" TO HAY-PEDIDOS\n +START PEDIDOS/);
    expect(p).toContain('PERFORM UNTIL COINCIDE-WS = "S" OR HAY-PEDIDOS = "N"');
    expect(p).toMatch(/IF HAY-PEDIDOS = "N"\n +MOVE "Sin PEDIDOS de CLIENTES\." TO MENSAJE-WS/);
    expect(r.advertencias.join('\n')).toContain('se lee solo el primero');
    expect(r.cobol).toContain('77 COINCIDE-WS');
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
  it('«varios» aunque la llave sea única: INI y SIG', () => {
    const r = generar({ PEDIDOS: 'nativo', CLIENTES: 'nativo' }, [lectura('varios', 'PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']])]);
    expect(parrafo(r.cobol, 'INI-CLIENTES-DE-PEDIDOS')).toContain('START CLIENTES');
    expect(parrafo(r.cobol, 'SIG-CLIENTES-DE-PEDIDOS')).toContain('READ CLIENTES NEXT RECORD');
    expect(parrafo(r.cobol, 'LEE-CLIENTES-DE-PEDIDOS')).toBe('');
  });
  it('«uno» en SQL sin llave única toma el primero', () => {
    const r = generar({ CLIENTES: 'sql', LINEAS: 'sql' }, [lectura('uno', 'CLIENTES', 'LINEAS', [['CODCLI', 'CODCLI']])]);
    expect(parrafo(r.cobol, 'LEE-LINEAS-DE-CLIENTES')).toMatch(/WHERE CODCLI = :CODCLI-LINEAS\n +FETCH FIRST 1 ROW ONLY\n +END-EXEC/);
  });
  it('«uno» con la llave única completa no necesita FETCH FIRST', () => {
    const r = generar({ PEDIDOS: 'sql', CLIENTES: 'sql' }, [lectura('uno', 'PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']])]);
    expect(parrafo(r.cobol, 'LEE-CLIENTES-DE-PEDIDOS')).not.toContain('FETCH FIRST');
  });
});

describe('recorrido de las relaciones', () => {
  it('lee el archivo raíz completo y, por cada registro, el relacionado, y PRINCIPAL lo ejecuta', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    const p = parrafo(r.cobol, 'RECORRER-RELACIONES');
    expect(p).toMatch(/PERFORM INICIAR-CLIENTES\n +IF HAY-CLIENTES = "S"\n +PERFORM SIGUIENTE-CLIENTES\n +END-IF\n +PERFORM UNTIL HAY-CLIENTES = "N"/);
    expect(p).toMatch(/PERFORM INI-PEDIDOS-DE-CLIENTES\n +IF HAY-PEDIDOS = "S"\n +PERFORM SIG-PEDIDOS-DE-CLIENTES\n +END-IF\n +PERFORM UNTIL HAY-PEDIDOS = "N"/);
    expect(p).toContain('Procese aqui CLIENTES (REG-CLIENTES)');
    expect(p).toContain('Procese aqui PEDIDOS (REG-PEDIDOS)');
    expect(p).toMatch(/PERFORM SIGUIENTE-CLIENTES\n +END-PERFORM\./);
    expect(parrafo(r.cobol, 'PRINCIPAL')).toContain('PERFORM RECORRER-RELACIONES');
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
  it('los párrafos de relación van antes de los de cada archivo', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    const i = (n: string) => r.cobol.indexOf(`\n       ${n}.\n`);
    expect(i('TERMINO')).toBeLessThan(i('RECORRER-RELACIONES'));
    expect(i('RECORRER-RELACIONES')).toBeLessThan(i('INI-PEDIDOS-DE-CLIENTES'));
    expect(i('INI-PEDIDOS-DE-CLIENTES')).toBeLessThan(i('INICIAR-CLIENTES'));
  });
  it('encadena las relaciones, una dentro de otra', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo', LINEAS: 'nativo' }, [
      rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']]),
      rel('PEDIDOS', 'LINEAS', [['NUMPED', 'NUMPED']]),
    ]);
    const p = parrafo(r.cobol, 'RECORRER-RELACIONES');
    expect(p.indexOf('PERFORM INI-LINEAS-DE-PEDIDOS')).toBeGreaterThan(p.indexOf('PERFORM UNTIL HAY-PEDIDOS = "N"'));
    expect(p.indexOf('PERFORM INI-LINEAS-DE-PEDIDOS')).toBeLessThan(p.indexOf('PERFORM SIG-PEDIDOS-DE-CLIENTES', p.indexOf('PERFORM UNTIL HAY-PEDIDOS')));
    expect(sinPasar72(r.cobol)).toEqual([]);
  });
  it('dos relaciones desde el mismo archivo se leen una después de otra', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo', LINEAS: 'nativo' }, [
      rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']]),
      rel('CLIENTES', 'LINEAS', [['CODCLI', 'CODCLI']]),
    ]);
    const p = parrafo(r.cobol, 'RECORRER-RELACIONES');
    expect(p.indexOf('PERFORM INI-PEDIDOS-DE-CLIENTES')).toBeLessThan(p.indexOf('PERFORM INI-LINEAS-DE-CLIENTES'));
    expect(p.match(/PERFORM INICIAR-CLIENTES/g)).toHaveLength(1);
  });
  it('un registro hijo se lee con LEE y se procesa si existe', () => {
    const r = generar({ PEDIDOS: 'nativo', CLIENTES: 'nativo' }, [rel('PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']])]);
    expect(parrafo(r.cobol, 'RECORRER-RELACIONES')).toMatch(/PERFORM LEE-CLIENTES-DE-PEDIDOS\n +IF HAY-CLIENTES = "S"\n +\* +Procese aqui CLIENTES/);
  });
  it('con SQL cierra los cursores', () => {
    const r = generar({ CLIENTES: 'sql', PEDIDOS: 'sql' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']])]);
    const p = parrafo(r.cobol, 'RECORRER-RELACIONES');
    expect(p).toContain('PERFORM CER-PEDIDOS-DE-CLIENTES');
    expect(p).toContain('PERFORM CERRAR-CLIENTES');
  });
  it('un ciclo entre archivos no se repite y se avisa', () => {
    const r = generar({ CLIENTES: 'nativo', PEDIDOS: 'nativo' }, [rel('CLIENTES', 'PEDIDOS', [['CODCLI', 'CODCLI']]), rel('PEDIDOS', 'CLIENTES', [['CODCLI', 'CODCLI']])]);
    expect(r.advertencias.join('\n')).toContain('forma un ciclo');
    expect(r.advertencias.join('\n')).toContain('Hay 2 relaciones entre CLIENTES y PEDIDOS');
  });
  it('sin relaciones no hay recorrido', () => {
    const r = generar({ CLIENTES: 'nativo' }, []);
    expect(r.cobol).not.toContain('RECORRER-RELACIONES');
  });
});
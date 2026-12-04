import { describe, expect, it } from 'vitest';
import { formatosIniciales, generarProgramaPantalla } from './generadorProgramaPantalla';
import type { OpcionesProgramaPantalla, TipoProgramaPantalla } from './generadorProgramaPantalla';
import { parsearDspf } from '../parser/parserDspf';
import { parsearTabla } from '../tablas/parserTabla';

const PF = parsearTabla(
  [
    '     A          R RCLIENTE',
    '     A            RUT            9S 0',
    '     A            NOMBRE        40A',
    '     A            SALDO         11P 2',
    '     A          K RUT',
  ].join('\n') + '\n',
  'CLIENTES',
);
const resolver = (n: string) => (n === 'CLIENTES' ? PF : null);

// Pantalla con un subfile de clientes, su control, un pie de teclas y un detalle por RUT.
const DDS = [
  '     A                                      DSPSIZ(24 80 *DS3)',
  '     A                                      INDARA',
  "     A                                      CF01(01 'Ayuda')",
  "     A                                      CF03(03 'Salir')",
  "     A                                      CF05(05 'Renovar')",
  "     A                                      CF06(06 'Nuevo')",
  "     A                                      CF12(12 'Volver')",
  '     A          R S01                       SFL',
  '     A            OPC            1A  B  6  2',
  '     A            RUT       R        O  6  5REFFLD(RUT CLIENTES)',
  '     A            NOMBRE    R        O  6 16REFFLD(NOMBRE CLIENTES)',
  '     A            HK01      R        H      REFFLD(RUT CLIENTES)',
  '     A          R C01                       SFLCTL(S01)',
  '     A                                      SFLSIZ(0500)',
  '     A                                      SFLPAG(0012)',
  '     A                                      SFLCSRRRN(&REGREL)',
  '     A                                      OVERLAY',
  '     A  30                                  SFLDSP',
  '     A  31                                  SFLDSPCTL',
  '     A  32                                  SFLCLR',
  '     A  30                                  SFLEND(*MORE)',
  '     A            POSCUR         4S 0H      SFLRCDNBR(CURSOR)',
  '     A            REGREL         5S 0H',
  "     A                                  1  2'Clientes'",
  '     A          R P01                       OVERLAY',
  "     A                                 23  2'F3=Salir  F5=Renovar'",
  '     A          R R01',
  '     A            RUT       R        B  4 20REFFLD(RUT CLIENTES)',
  '     A            NOMBRE    R        B  5 20REFFLD(NOMBRE CLIENTES)',
  '     A  41                                  DSPATR(PR)',
  '     A            SALDO     R        O  6 20REFFLD(SALDO CLIENTES)',
  '     A            MENSAJE       70A  O 22  2',
  '     A          R AYUDA                     WINDOW(5 20 8 36)',
  "     A                                  1  2'Teclas de funcion'",
  "     A                                  3  2'F1=Ayuda'",
  '     A            PAUSA          1A  B  6 30DSPATR(ND)',
].join('\n') + '\n';
const pantalla = parsearDspf(DDS, 'CLIENTED');

const opciones = (tipo: TipoProgramaPantalla, extra: Partial<OpcionesProgramaPantalla> = {}): OpcionesProgramaPantalla => ({
  nombrePrograma: 'clientep',
  nombrePantalla: 'CLIENTED',
  tipo,
  autor: 'Jorge Duarte',
  formatoInicial: 'C01',
  resolverArchivo: resolver,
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

describe('programa desde una pantalla: esqueleto', () => {
  const { cobol, advertencias } = generarProgramaPantalla(pantalla, opciones('CBL'));

  it('formatos por los que se puede partir: normales y controles de subfile', () => {
    expect(formatosIniciales(pantalla)).toEqual(['C01', 'P01', 'R01']);
  });
  it('declara la pantalla, sus copias y las teclas del DSPF', () => {
    expect(cobol).toContain('PROGRAM-ID.  CLIENTEP.');
    expect(cobol).toContain('SELECT PANTALLA   ASSIGN        TO WORKSTATION-CLIENTED-SI');
    expect(cobol).toContain('COPY DDS-S01-I       OF CLIENTED.');
    expect(cobol).toContain('COPY DDS-C01-INDIC   OF CLIENTED.');
    expect(cobol).not.toContain('COPY DDS-P01-I');
    for (const n of [3, 5, 6, 12]) expect(cobol).toMatch(new RegExp(`88 F${n} +VALUE ${String(n).padStart(2, '0')}\\.`));
  });
  it('parte por el formato elegido; el pie se escribe después; F3 sale, F12 vuelve, cada tecla tiene su párrafo', () => {
    expect(parrafo(cobol, 'PRINCIPAL')).toContain('PERFORM MOSTRAR-C01');
    const mostrar = parrafo(cobol, 'MOSTRAR-C01');
    expect(mostrar.indexOf('PERFORM CARGAR-S01')).toBeGreaterThan(0);
    expect(mostrar.indexOf('PERFORM ESCRIBIR-P01')).toBeGreaterThan(mostrar.indexOf('FORMAT "C01"'));
    expect(mostrar).toMatch(/WHEN F3\n +MOVE "S" TO SALIR-WS/);
    expect(mostrar).toMatch(/WHEN F12\n +MOVE "S" TO FIN-C01/);
    expect(mostrar).toMatch(/WHEN F5\n +PERFORM CARGAR-S01/);
    expect(mostrar).toMatch(/WHEN INTRO\n +PERFORM PROCESAR-S01/);
    expect(cobol).toContain('       TECLA-F6-C01.');
    expect(cobol).toContain('       TECLA-F6-R01.');
  });
  it('la carga del subfile usa sus indicadores (SFLCLR, SFLDSP, SFLDSPCTL, SFLEND)', () => {
    const cargar = parrafo(cobol, 'CARGAR-S01');
    expect(cargar).toContain('MOVE I-ON  TO IN32 OF C01-O-INDIC');
    expect(cargar).toContain('MOVE I-OFF TO IN32 OF C01-O-INDIC');
    expect(cargar).toMatch(/IF NREL > 0\n +MOVE I-ON  TO IN30 OF C01-O-INDIC/);
    expect(cargar).toContain('MOVE I-ON  TO IN31 OF C01-O-INDIC');
    expect(cargar).toContain('OR NREL >= 500');
    expect(parrafo(cobol, 'PROCESAR-S01')).toContain('READ SUBFILE PANTALLA NEXT MODIFIED INTO S01-II');
  });
  it('ninguna línea pasa de la columna 72 y las columnas 1 a 6 están limpias', () => {
    for (const l of cobol.split('\n')) {
      expect(l.length, l).toBeLessThanOrEqual(72);
      expect(l.slice(0, 6).trim(), l).toBe('');
    }
    expect(advertencias).toEqual([]);
  });
});

describe('programa desde una pantalla: E/S nativa', () => {
  const { cobol } = generarProgramaPantalla(pantalla, opciones('CBL'));
  it('el archivo se declara indexado con su copia DDS', () => {
    expect(cobol).toContain('SELECT CLIENTES   ASSIGN        TO DATABASE-CLIENTES');
    expect(cobol).toContain('RECORD KEY    IS EXTERNALLY-DESCRIBED-KEY');
    expect(cobol).toContain('COPY DDS-ALL-FORMATS OF CLIENTES.');
    expect(parrafo(cobol, 'INICIO')).toContain('OPEN I-O CLIENTES');
  });
  it('el subfile se carga leyendo el archivo desde el principio', () => {
    const cargar = parrafo(cobol, 'CARGAR-S01');
    expect(cargar).toContain('START CLIENTES KEY IS NOT LESS THAN EXTERNALLY-DESCRIBED-KEY');
    expect(cargar).toContain('READ CLIENTES NEXT RECORD');
    expect(cargar).toContain('MOVE NOMBRE OF REG-CLIENTES TO NOMBRE OF S01-OO');
  });
  it('el detalle lee por la llave (RUT es entrada) y deja agregar y modificar', () => {
    expect(parrafo(cobol, 'PROCESAR-R01')).toContain('PERFORM LEER-CLIENTES-R01');
    const leer = parrafo(cobol, 'LEER-CLIENTES-R01');
    expect(leer).toContain('MOVE RUT OF R01-II TO RUT OF REG-CLIENTES');
    expect(leer).toContain('READ CLIENTES KEY IS EXTERNALLY-DESCRIBED-KEY');
    expect(leer).toContain('MOVE SALDO OF REG-CLIENTES TO SALDO OF R01-OO');
    expect(parrafo(cobol, 'AGREGAR-CLIENTES-R01')).toContain('WRITE REG-CLIENTES');
    expect(parrafo(cobol, 'MODIFICAR-CLIENTES-R01')).toContain('REWRITE REG-CLIENTES');
    expect(cobol).not.toContain('EXEC SQL');
  });
  it('el mensaje se muestra en el campo MENSAJE del formato', () => {
    expect(parrafo(cobol, 'MOSTRAR-R01')).toContain('MOVE MENSAJE-WS TO MENSAJE OF R01-OO');
  });
});

describe('programa desde una pantalla: SQL', () => {
  const { cobol } = generarProgramaPantalla(pantalla, opciones('SQLCBL', { bibliotecaDatos: 'datos' }));
  it('variables de trabajo con la definición del archivo y sin FD del archivo', () => {
    expect(cobol).toContain('INCLUDE SQLCA');
    expect(cobol).toMatch(/05 SALDO-CLIENTES +PIC S9\(9\)V9\(2\)\./);
    expect(cobol).toMatch(/05 NOMBRE-CLIENTES +PIC X\(40\)\./);
    expect(cobol).not.toContain('DATABASE-CLIENTES');
  });
  it('el subfile se carga con un cursor ordenado por la llave', () => {
    const cargar = parrafo(cobol, 'CARGAR-S01');
    expect(cargar).toMatch(/DECLARE C_CLIENTES CURSOR FOR\n +SELECT RUT, NOMBRE\n +FROM DATOS\/CLIENTES\n +ORDER BY RUT/);
    expect(cargar).toContain('FETCH C_CLIENTES');
    expect(cargar).toContain('MOVE NOMBRE-CLIENTES TO NOMBRE OF S01-OO');
  });
  it('el detalle lee con SELECT INTO por la llave; agregar y modificar con INSERT y UPDATE', () => {
    const leer = parrafo(cobol, 'LEER-CLIENTES-R01');
    expect(leer).toMatch(/SELECT RUT, NOMBRE, SALDO\n +INTO :RUT-CLIENTES, :NOMBRE-CLIENTES, :SALDO-CLIENTES/);
    expect(leer).toContain('WHERE RUT = :RUT-CLIENTES');
    expect(leer).toContain('IF SQLCODE = 100');
    expect(parrafo(cobol, 'AGREGAR-CLIENTES-R01')).toContain('INSERT INTO DATOS/CLIENTES');
    const modificar = parrafo(cobol, 'MODIFICAR-CLIENTES-R01');
    expect(modificar).toMatch(/SET NOMBRE = :NOMBRE-CLIENTES\n +WHERE RUT = :RUT-CLIENTES/);
  });
  it('ninguna línea pasa de la columna 72', () => {
    for (const l of cobol.split('\n')) expect(l.length, l).toBeLessThanOrEqual(72);
  });
});

describe('programa desde una pantalla: casos', () => {
  it('sin el archivo abierto, sin INDARA o sin la llave en la pantalla, avisa', () => {
    const sinArchivo = generarProgramaPantalla(pantalla, opciones('CBL', { resolverArchivo: () => null }));
    expect(sinArchivo.advertencias.join(' ')).toMatch(/CLIENTES .* no está abierto en Tablas/);
    expect(sinArchivo.cobol).toContain('Cargue aqui las filas de S01');
    const sinIndara = generarProgramaPantalla(parsearDspf(DDS.replace(/.*INDARA\n/, ''), 'X'), opciones('CBL'));
    expect(sinIndara.advertencias.join(' ')).toMatch(/INDARA/);
    expect(sinIndara.cobol).not.toContain('-INDIC');
    const sinLlave = generarProgramaPantalla(parsearDspf(DDS.replace(/.*RUT       R        B  4 20.*\n/, ''), 'X'), opciones('CBL'));
    expect(sinLlave.advertencias.join(' ')).toMatch(/R01: no tiene como entrada .* llave de CLIENTES \(RUT\)/);
  });
  it('parte por un formato normal y rechaza lo que no se puede', () => {
    expect(parrafo(generarProgramaPantalla(pantalla, opciones('CBL', { formatoInicial: 'r01' })).cobol, 'PRINCIPAL')).toContain('PERFORM MOSTRAR-R01');
    expect(() => generarProgramaPantalla(pantalla, opciones('CBL', { formatoInicial: 'S01' }))).toThrow(/no está en la pantalla/);
    expect(() => generarProgramaPantalla(pantalla, opciones('CBL', { nombrePrograma: '1MAL' }))).toThrow(/no es válido/);
  });
});

describe('programa desde una pantalla: detalles', () => {
  it('SFLEND solo con filas y cuando ya no quedan datos', () => {
    const cargar = parrafo(generarProgramaPantalla(pantalla, opciones('CBL')).cobol, 'CARGAR-S01');
    expect(cargar).toMatch(/IF NREL > 0\n +MOVE I-ON  TO IN30 OF C01-O-INDIC\n +MOVE 1 TO POSCUR OF C01-OO\n +IF HAY-REG = "N"\n +MOVE I-ON  TO IN30/);
    expect(cargar).not.toMatch(/END-IF\n +MOVE I-ON  TO IN30 OF C01-O-INDIC\.?\n/);
  });
  it('un archivo UNIQUE no lleva WITH DUPLICATES', () => {
    const unico = parsearTabla(`     A                                      UNIQUE\n${'     A          R RCLIENTE\n     A            RUT            9S 0\n     A            NOMBRE        40A\n     A            SALDO         11P 2\n     A          K RUT\n'}`, 'CLIENTES');
    const { cobol } = generarProgramaPantalla(pantalla, opciones('CBL', { resolverArchivo: (n) => (n === 'CLIENTES' ? unico : null) }));
    expect(cobol).not.toContain('WITH DUPLICATES');
    expect(generarProgramaPantalla(pantalla, opciones('CBL')).cobol).toContain('WITH DUPLICATES');
  });
});

describe('programa desde una pantalla: opciones del subfile y registro relativo', () => {
  const nativo = generarProgramaPantalla(pantalla, opciones('CBL')).cobol;
  const conSql = generarProgramaPantalla(pantalla, opciones('SQLCBL')).cobol;

  it('PROCESAR evalúa la opción 2, 4 y 5, y vuelve a cargar quedándose en la página del cursor', () => {
    const procesar = parrafo(nativo, 'PROCESAR-S01');
    expect(procesar).toContain('EVALUATE OPC OF S01-II');
    for (const n of ['2', '4', '5']) expect(procesar).toMatch(new RegExp(`WHEN "${n}"\\n +PERFORM OPCION-${n}-S01`));
    expect(procesar).toContain('MOVE "Opcion no valida." TO MENSAJE-WS');
    expect(procesar).toMatch(/IF HAY-OPC = "S"\n +PERFORM CARGAR-S01\n +IF REGREL OF C01-II > 0\n +AND REGREL OF C01-II <= NREL\n +MOVE REGREL OF C01-II TO POSCUR OF C01-OO/);
    expect(nativo).toContain('77 HAY-OPC               PIC X(1).');
  });
  it('2 y 5 llevan la llave oculta al detalle, lo leen y lo muestran', () => {
    for (const n of ['2', '5']) {
      const p = parrafo(nativo, `OPCION-${n}-S01`);
      expect(p, n).toMatch(/MOVE HK01 OF S01-II TO RUT OF R01-II\n +PERFORM LEER-CLIENTES-R01\n +IF HAY-REG = "S"\n +PERFORM MOSTRAR-R01/);
    }
    expect(parrafo(nativo, 'OPCION-2-S01')).toContain('MODIFICAR-CLIENTES-R01');
  });
  it('4 elimina por la llave: DELETE nativo o DELETE de SQL', () => {
    expect(parrafo(nativo, 'OPCION-4-S01')).toMatch(/MOVE HK01 OF S01-II TO RUT OF REG-CLIENTES\n +DELETE CLIENTES RECORD/);
    expect(parrafo(conSql, 'OPCION-4-S01')).toMatch(/MOVE HK01 OF S01-II TO RUT-CLIENTES\n +EXEC SQL\n +DELETE FROM CLIENTES\n +WHERE RUT = :RUT-CLIENTES/);
  });
  it('el control muestra la página donde quedó el cursor; la carga parte en la primera', () => {
    expect(parrafo(nativo, 'MOSTRAR-C01')).toMatch(/END-READ\n +IF REGREL OF C01-II > 0\n +MOVE REGREL OF C01-II TO POSCUR OF C01-OO/);
    expect(parrafo(nativo, 'CARGAR-S01')).toContain('MOVE 1 TO POSCUR OF C01-OO');
    expect(parrafo(nativo, 'CARGAR-S01')).toContain('MOVE RUT OF REG-CLIENTES TO HK01 OF S01-OO');
  });
  it('con SQL la llave visible y oculta no repite la columna', () => {
    const cargar = parrafo(conSql, 'CARGAR-S01');
    expect(cargar).toMatch(/SELECT RUT, NOMBRE\n/);
    expect(cargar).toMatch(/INTO :RUT-CLIENTES, :NOMBRE-CLIENTES\n/);
    expect(cargar).toContain('MOVE RUT-CLIENTES TO HK01 OF S01-OO');
  });
  it('sin la llave en el subfile, las opciones quedan para completar y se avisa', () => {
    const sinLlave = generarProgramaPantalla(parsearDspf(DDS.replace(/.*HK01.*\n/, ''), 'X'), opciones('CBL'));
    expect(sinLlave.advertencias.join(' ')).toMatch(/S01: no tiene la llave de CLIENTES/);
    expect(parrafo(sinLlave.cobol, 'OPCION-4-S01')).toContain('Escriba aqui lo que hace la opcion.');
  });
  it('ninguna línea pasa de la columna 72', () => {
    for (const l of [...nativo.split('\n'), ...conSql.split('\n')]) expect(l.length, l).toBeLessThanOrEqual(72);
  });
});

describe('programa desde una pantalla: F1, F3 y F12', () => {
  const { cobol } = generarProgramaPantalla(pantalla, opciones('CBL'));
  it('F1 muestra el formato AYUDA y espera Enter; AYUDA no es un formato del flujo', () => {
    expect(formatosIniciales(pantalla)).not.toContain('AYUDA');
    const ayuda = parrafo(cobol, 'MUESTRA-AYUDA');
    expect(ayuda).toMatch(/WRITE R-PANTALLA FROM AYUDA-OO FORMAT "AYUDA"/);
    expect(ayuda).toMatch(/READ PANTALLA INTO AYUDA-II FORMAT "AYUDA"/);
    expect(ayuda).toContain('MOVE ZEROES TO MDTO.');
    for (const f of ['C01', 'R01']) expect(parrafo(cobol, `MOSTRAR-${f}`), f).toMatch(/WHEN F1\n +PERFORM MUESTRA-AYUDA/);
    expect(cobol).not.toContain('TECLA-F1-');
    expect(cobol).not.toContain('MOSTRAR-AYUDA');
  });
  it('el pie se escribe con cada formato de pantalla completa', () => {
    expect(parrafo(cobol, 'MOSTRAR-R01')).toMatch(/FORMAT "R01"\n.*\n +PERFORM ESCRIBIR-P01/);
  });
  it('avisa si faltan F1, F3 o F12, o si F1 no tiene AYUDA', () => {
    const sinTeclas = parsearDspf(DDS.replace(/.*CF0[13].*\n/g, '').replace(/.*R AYUDA[\s\S]*$/, ''), 'X');
    const r = generarProgramaPantalla(sinTeclas, opciones('CBL'));
    expect(r.advertencias.join(' ')).toMatch(/no tiene F1 \(Ayuda\), F3 \(Salir\)/);
    const sinAyuda = parsearDspf(DDS.replace(/.*R AYUDA[\s\S]*$/, ''), 'X');
    expect(generarProgramaPantalla(sinAyuda, opciones('CBL')).advertencias.join(' ')).toMatch(/F1 pero no el formato AYUDA/);
  });
});

describe('programa desde una pantalla: pie con formatos de ventana', () => {
  const DDS_VENTANA =
    DDS +
    [
      '     A          R W01                       WINDOW(4 10 8 40)',
      '     A            DATO          10A  B  3  2',
      '     A          R PW01                      WINDOW(W01)',
      '     A                                      OVERLAY',
      "     A                                  6  2'F12=Volver'",
    ].join('\n') +
    '\n';
  const { cobol } = generarProgramaPantalla(parsearDspf(DDS_VENTANA, 'CLIENTED'), opciones('CBL'));

  it('el pie de pantalla completa se escribe antes de una ventana, y el de la ventana después de ella', () => {
    const mostrar = parrafo(cobol, 'MOSTRAR-W01');
    const pie = mostrar.indexOf('PERFORM ESCRIBIR-P01');
    const ventana = mostrar.indexOf('FORMAT "W01"');
    const pieVentana = mostrar.indexOf('PERFORM ESCRIBIR-PW01');
    expect(pie).toBeGreaterThan(-1);
    expect(pie).toBeLessThan(ventana);
    expect(pieVentana).toBeGreaterThan(ventana);
  });
  it('en un formato de pantalla completa el pie va después y el de la ventana no se escribe', () => {
    const mostrar = parrafo(cobol, 'MOSTRAR-R01');
    expect(mostrar.indexOf('PERFORM ESCRIBIR-P01')).toBeGreaterThan(mostrar.indexOf('FORMAT "R01"'));
    expect(mostrar).not.toContain('ESCRIBIR-PW01');
  });
});

describe('programa desde una pantalla: 2=Modificar y 5=Consultar con el detalle', () => {
  const nativo = generarProgramaPantalla(pantalla, opciones('CBL')).cobol;
  const conSql = generarProgramaPantalla(pantalla, opciones('SQLCBL')).cobol;

  it('cada opción deja el modo, lee el registro, muestra el detalle y limpia el modo', () => {
    expect(nativo).toContain('77 MODO-WS               PIC X(1).');
    for (const [n, modo] of [['2', 'M'], ['5', 'C']]) {
      const p = parrafo(nativo, `OPCION-${n}-S01`);
      expect(p, n).toMatch(new RegExp(`MOVE "${modo}" TO MODO-WS\\n +MOVE HK01 OF S01-II TO RUT OF R01-II\\n +PERFORM LEER-CLIENTES-R01\\n +IF HAY-REG = "S"\\n +PERFORM MOSTRAR-R01\\n +END-IF\\n +MOVE SPACES TO MODO-WS\\.`));
    }
  });
  it('INTRO en el detalle graba con 2, solo vuelve con 5 y sigue leyendo por la llave si no viene de una opción', () => {
    const procesar = parrafo(nativo, 'PROCESAR-R01');
    expect(procesar).toMatch(/EVALUATE MODO-WS\n +WHEN "M"\n +MOVE SPACES TO MENSAJE-WS\n +PERFORM MODIFICAR-CLIENTES-R01\n +IF MENSAJE-WS = SPACES\n +MOVE "Registro modificado\." TO MENSAJE-WS\n +MOVE "S" TO FIN-R01\n +END-IF\n +WHEN "C"\n +MOVE "S" TO FIN-R01\n +WHEN OTHER\n +PERFORM LEER-CLIENTES-R01\n +END-EVALUATE\./);
    expect(parrafo(conSql, 'PROCESAR-R01')).toContain('PERFORM MODIFICAR-CLIENTES-R01');
  });
  it('en consulta se enciende el indicador que protege los campos (DSPATR(PR))', () => {
    const mostrar = parrafo(nativo, 'MOSTRAR-R01');
    expect(mostrar).toMatch(/IF MODO-WS = "C"\n +MOVE I-ON {2}TO IN41 OF R01-O-INDIC\n +ELSE\n +MOVE I-OFF TO IN41 OF R01-O-INDIC\n +END-IF/);
    expect(mostrar.indexOf('IN41')).toBeLessThan(mostrar.indexOf('FORMAT "R01"'));
    expect(nativo).toContain('COPY DDS-R01-INDIC');
  });

  describe('con la llave solo para mostrar (como el detalle que arma «Detalle de un archivo…»)', () => {
    const ddsSalida = DDS.replace('RUT       R        B  4 20', 'RUT       R        O  4 20');
    const p = parsearDspf(ddsSalida, 'CLIENTED');
    const nat = generarProgramaPantalla(p, opciones('CBL'));
    const sq = generarProgramaPantalla(p, opciones('SQLCBL'));
    it('la opción deja la llave en el archivo y el detalle no la lee de la pantalla', () => {
      expect(parrafo(nat.cobol, 'OPCION-2-S01')).toMatch(/MOVE "M" TO MODO-WS\n +MOVE HK01 OF S01-II TO RUT OF REG-CLIENTES\n +PERFORM LEER-CLIENTES-R01/);
      expect(parrafo(sq.cobol, 'OPCION-5-S01')).toMatch(/MOVE "C" TO MODO-WS\n +MOVE HK01 OF S01-II TO RUT-CLIENTES\n +PERFORM LEER-CLIENTES-R01/);
      const leer = parrafo(nat.cobol, 'LEER-CLIENTES-R01');
      expect(leer).not.toContain('OF R01-II');
      expect(leer).toContain('La llave ya viene cargada por la opcion del subfile.');
      expect(leer).toContain('MOVE RUT OF REG-CLIENTES TO RUT OF R01-OO');
      expect(parrafo(sq.cobol, 'LEER-CLIENTES-R01')).not.toContain('OF R01-II');
      expect(parrafo(nat.cobol, 'PROCESAR-R01')).toMatch(/WHEN OTHER\n +CONTINUE/);
    });
    it('no avisa que falta algo y ninguna línea pasa de la columna 72', () => {
      expect(nat.advertencias).toEqual([]);
      for (const l of [...nat.cobol.split('\n'), ...sq.cobol.split('\n')]) expect(l.length, l).toBeLessThanOrEqual(72);
    });
  });

  it('sin un formato con los campos del archivo avisa y deja 2 y 5 para completar', () => {
    const sinDetalle = parsearDspf(DDS.replace(/     A          R R01[\s\S]*?(?=     A          R AYUDA)/, ''), 'X');
    const r = generarProgramaPantalla(sinDetalle, opciones('CBL'));
    expect(r.advertencias.join(' ')).toMatch(/S01: no hay un formato con los campos de CLIENTES .*Detalle de un archivo/);
    expect(parrafo(r.cobol, 'OPCION-2-S01')).toContain('CONTINUE.');
    expect(r.cobol).not.toContain('MODO-WS');
  });
  it('sin un indicador de protección avisa que en 5 los campos se pueden escribir', () => {
    const sinPr = generarProgramaPantalla(parsearDspf(DDS.replace(/.*DSPATR\(PR\).*\n/, ''), 'X'), opciones('CBL'));
    expect(sinPr.advertencias.join(' ')).toMatch(/R01: no tiene campos protegidos con DSPATR\(PR\)/);
    expect(parrafo(sinPr.cobol, 'MOSTRAR-R01')).not.toContain('MODO-WS');
  });
});

describe('programa desde una pantalla: línea de mensajes en un registro aparte', () => {
  const conMsg = parsearDspf(
    DDS.replace(
      '     A          R P01                       OVERLAY',
      ['     A          R MSG                       OVERLAY', '     A            MENSAJE       70A  O 22  2', '     A          R P01                       OVERLAY'].join('\n'),
    ),
    'X',
  );
  const { cobol } = generarProgramaPantalla(conMsg, opciones('CBL'));
  it('el mensaje va al campo de MSG antes de escribirlo y se limpia una vez', () => {
    const mostrar = parrafo(cobol, 'MOSTRAR-C01');
    expect(mostrar).toMatch(/MOVE MENSAJE-WS TO MENSAJE OF MSG-OO\n +MOVE SPACES {5}TO MENSAJE-WS/);
    expect(mostrar.indexOf('MOVE MENSAJE-WS')).toBeLessThan(mostrar.indexOf('PERFORM ESCRIBIR-MSG'));
    expect(parrafo(cobol, 'ESCRIBIR-MSG')).toContain('FORMAT "MSG"');
    expect(cobol).not.toContain('FIN-MSG');
  });
});

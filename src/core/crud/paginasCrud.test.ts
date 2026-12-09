/**
 * El detalle del CRUD en varias páginas (AvPág y RePág) cuando los campos no caben en una pantalla, la lista con
 * los campos que se elijan y el registro identificado por su número relativo (la llave puede repetirse).
 * La tabla se arma aquí con 36 campos y una llave de tres campos, como un archivo ancho de la vida real.
 */
import { describe, expect, it } from 'vitest';
import { validar } from '../edicion/validacion';
import { parsearTabla } from '../tablas/parserTabla';
import type { Tabla } from '../tablas/modelo';
import { generarCrud } from './crud';
import type { OpcionesCrud } from './crud';
import { nombreDetallePagina } from './generadorPantallaCrud';

function tablaAncha(): Tabla {
  const campos: Array<[string, string]> = [
    ['CODUSR', '10A'], ['TIPDOC', ' 1A'], ['TIPREL', ' 3A'], ['NUMREL', ' 8S 0'], ['DESCRIP', '30A'], ['MONTO', '15S 2'],
  ];
  for (let i = 1; i <= 29; i++) campos.push([`CAMPO${String(i).padStart(2, '0')}`, i % 5 === 0 ? '17S 4' : '12A']);
  const lineas = ['     A          R RANCHO'];
  for (const [n, t] of campos) {
    const m = /^\s*(\d+)(\w)(?:\s+(\d+))?$/.exec(t)!;
    const dec = m[3] ?? '';
    lineas.push(`     A            ${n.padEnd(10)} ${m[1].padStart(5)}${m[2]}${dec === '' ? '  ' : dec.padStart(2)}`);
  }
  lineas.push('     A          K TIPREL', '     A          K NUMREL', '     A          K TIPDOC');
  return parsearTabla(lineas.join('\n') + '\n', 'ANCHO');
}

function opciones(extra: Partial<OpcionesCrud> = {}): OpcionesCrud {
  return {
    nombreTabla: 'ANCHO',
    nombrePantalla: 'ANCHOD',
    nombrePrograma: 'ANCHOP',
    tipoCobol: 'SQLCBL',
    titulo: 'Mantencion de ANCHO',
    autor: 'Jorge',
    bibliotecaTabla: '',
    ancho: 80,
    ...extra,
  };
}

const sinErrores = (r: ReturnType<typeof generarCrud>) => validar(r.pantalla).filter((p) => p.nivel === 'error');
/** Texto de un párrafo, hasta el siguiente. */
const parrafo = (cobol: string, nombre: string): string => {
  const i = cobol.indexOf(`\n       ${nombre}.\n`);
  if (i < 0) return '';
  const resto = cobol.slice(i + 1);
  const fin = resto.slice(1).search(/\n {7}[A-Z][A-Z0-9-]*\.\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
};

describe('detalle en páginas: plan', () => {
  const r = generarCrud(tablaAncha(), opciones());
  const paginas = r.plan.diseno.paginas;
  it('ningún campo queda fuera: todos están en alguna página, y ninguna pasa de la capacidad', () => {
    expect(r.plan.detalle).toHaveLength(35);
    expect(paginas.length).toBeGreaterThan(1);
    expect(paginas.flatMap((p) => p.campos).map((c) => c.nombre).sort()).toEqual(r.plan.detalle.map((c) => c.nombre).sort());
    for (const p of paginas) expect(p.filas).toBeLessThanOrEqual(15);
    expect(r.plan.advertencias.join(' ')).toMatch(/El detalle tiene \d+ páginas/);
    expect(r.plan.advertencias.join(' ')).not.toMatch(/No caben todos/);
  });
  it('la llave está en la primera página y se repite arriba de las demás, en el orden de la llave', () => {
    expect(paginas[0].campos.filter((c) => c.llave).map((c) => c.nombre).sort()).toEqual(['NUMREL', 'TIPDOC', 'TIPREL']);
    for (const p of paginas.slice(1)) {
      expect(p.llavesRepetidas.map((l) => l.campo.nombre)).toEqual(['TIPREL', 'NUMREL', 'TIPDOC']);
      expect(p.llavesRepetidas.map((l) => l.fila)).toEqual([4, 5, 6]);
      expect(p.campos[0].filaDetalle).toBe(7);
    }
  });
  it('cada campo sabe su página y la lista no depende de que estén todos', () => {
    for (const p of paginas) for (const c of p.campos) expect(c.pagina).toBe(p.numero);
    expect(r.plan.lista.length).toBeLessThan(r.plan.detalle.length);
    expect(r.plan.advertencias.join(' ')).toMatch(/La lista muestra \d+ de 35 campos/);
  });
  it('se reparte a mano con paginasCampos y se explica lo que no sirve', () => {
    const a = generarCrud(tablaAncha(), opciones({ paginasCampos: { CAMPO29: 2, CAMPO28: 2 } }));
    expect(a.plan.detalle.find((c) => c.nombre === 'CAMPO29')?.pagina).toBe(2);
    expect(a.plan.detalle.find((c) => c.nombre === 'CAMPO28')?.pagina).toBe(2);
    expect(() => generarCrud(tablaAncha(), opciones({ paginasCampos: { TIPREL: 2 } }))).toThrow(/La llave TIPREL está en todas las páginas/);
    expect(() => generarCrud(tablaAncha(), opciones({ paginasCampos: { CAMPO01: 10 } }))).toThrow(/entero de 1 a 9/);
    expect(() => generarCrud(tablaAncha(), opciones({ paginasCampos: { NOEXISTE: 2 } }))).toThrow(/no existe/);
    expect(() => generarCrud(tablaAncha(), opciones({ paginasCampos: { CAMPO01: 5 } }))).toThrow(/no tiene campos: use páginas seguidas/);
  });
  it('una página que se llena a mano da un error claro', () => {
    const todos = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`CAMPO${String(i + 1).padStart(2, '0')}`, 2]));
    expect(() => generarCrud(tablaAncha(), opciones({ paginasCampos: todos }))).toThrow(/La página 2 necesita \d+ filas de campos y solo caben/);
  });
  it('si cabe en una pantalla es una sola página, como antes', () => {
    const chica = parsearTabla('     A          R R1\n     A            CODIGO         5S 0\n     A            NOMBRE        20A\n     A          K CODIGO\n', 'CHICA');
    const c = generarCrud(chica, { ...opciones(), nombreTabla: 'CHICA' });
    expect(c.plan.diseno.paginas).toHaveLength(1);
    expect(c.dds).not.toContain('ROLLUP');
    expect(c.cobol).not.toContain('PAGINA-WS');
    expect(c.plan.advertencias.join(' ')).not.toMatch(/páginas/);
  });
});

describe('detalle en páginas: pantalla (DDS)', () => {
  const r = generarCrud(tablaAncha(), opciones());
  const n = r.plan.diseno.paginas.length;
  it('un formato por página, con ROLLUP en todas menos la última y ROLLDOWN en todas menos la primera', () => {
    const nombres = r.pantalla.registros.map((x) => x.nombre);
    for (let i = 1; i <= n; i++) expect(nombres).toContain(nombreDetallePagina(false, i));
    const kw = (i: number) => r.pantalla.registros.find((x) => x.nombre === nombreDetallePagina(false, i))!.keywords.map((k) => `${k.nombre}(${k.parametros})`);
    expect(kw(1)).toContain('ROLLUP(42)');
    expect(kw(1).some((k) => k.startsWith('ROLLDOWN'))).toBe(false);
    expect(kw(n)).toContain('ROLLDOWN(43)');
    expect(kw(n).some((k) => k.startsWith('ROLLUP'))).toBe(false);
    if (n > 2) expect(kw(2)).toEqual(expect.arrayContaining(['ROLLUP(42)', 'ROLLDOWN(43)']));
  });
  it('dice en qué página está y la leyenda nombra AvPag y RePag', () => {
    expect(r.dds).toContain(`'Pagina 1 de ${n}'`);
    expect(r.dds).toContain(`'Pagina 2 de ${n}'`);
    expect(r.plan.diseno.leyendasDetalle.A.join(' ')).toContain('RePag/AvPag=Paginas');
  });
  it('la llave repetida de las otras páginas es de solo salida (sin DSPATR(PR), que daría CPD7552)', () => {
    const p2 = r.pantalla.registros.find((x) => x.nombre === 'R02')!;
    for (const nombre of ['TIPREL', 'NUMREL', 'TIPDOC']) {
      const c = p2.elementos.find((e) => e.tipo === 'campo' && e.nombre === nombre);
      expect(c).toMatchObject({ uso: 'salida' });
      expect((c as { keywords: Array<{ nombre: string; parametros: string }> }).keywords.some((k) => k.parametros === 'PR')).toBe(false);
    }
    expect(sinErrores(r)).toEqual([]);
  });
  it('el subfile guarda el número de registro relativo, además de la llave', () => {
    expect(r.dds).toMatch(/HKRRN +10S 0H/);
    expect(r.dds).toMatch(/HK01 /);
  });
  it('en ventana las páginas siguientes son W03, W04... (la W02 es la ayuda)', () => {
    expect([1, 2, 3, 4].map((i) => nombreDetallePagina(true, i))).toEqual(['W01', 'W03', 'W04', 'W05']);
    const w = generarCrud(tablaAncha(), opciones({ tipoPantalla: 'window' }));
    const nombres = w.pantalla.registros.map((x) => x.nombre);
    expect(nombres).toEqual(expect.arrayContaining(['W01', 'W02', 'W03', 'R99']));
    expect(sinErrores(w)).toEqual([]);
  });
});

describe('detalle en páginas: programa', () => {
  const r = generarCrud(tablaAncha(), opciones());
  const n = r.plan.diseno.paginas.length;
  it('lee y escribe el formato de la página actual y pasa de una a otra con su indicador', () => {
    expect(r.cobol).toContain('77 PAGINA-WS');
    expect(r.cobol).toContain('PERFORM ESCRIBE-PAGINA');
    expect(r.cobol).toContain('PERFORM LEE-PAGINA');
    const lee = parrafo(r.cobol, 'LEE-PAGINA');
    expect(lee).toContain('READ  PANTALLA   INTO R01-II FORMAT "R01"');
    expect(lee).toContain('IF IN42 OF R01-I-INDIC = I-ON');
    expect(lee).not.toContain('IN43 OF R01-I-INDIC');
    expect(lee).toContain(`IF IN43 OF R0${n}-I-INDIC = I-ON`);
    expect(lee).not.toContain(`IN42 OF R0${n}-I-INDIC`);
    expect(parrafo(r.cobol, 'ESCRIBE-PAGINA')).toContain('WRITE R-PANTALLA FROM R02-OO FORMAT "R02"');
    expect(parrafo(r.cobol, 'PAGINA-SIGUIENTE')).toContain(`IF PAGINA-WS < ${n}`);
    expect(parrafo(r.cobol, 'PAGINA-ANTERIOR')).toContain('IF PAGINA-WS > 1');
    expect(parrafo(r.cobol, 'MOSTRAR-DETALLE')).toMatch(/WHEN PAG-TECLA-WS = "A"\n\s+PERFORM PAGINA-SIGUIENTE/);
  });
  it('al cambiar de página guarda la página actual, y REGISTRO-A-PANTALLA llena todas', () => {
    expect(parrafo(r.cobol, 'PANTALLA-A-REGISTRO')).toMatch(/EVALUATE PAGINA-WS\n\s+WHEN 1\n\s+PERFORM PANTALLA-A-REGISTRO-1/);
    expect(parrafo(r.cobol, 'PANTALLA-A-REGISTRO-2')).toMatch(/MOVE \w+ OF R02-II TO \w+-WS/);
    const aPantalla = parrafo(r.cobol, 'REGISTRO-A-PANTALLA');
    expect(aPantalla).toContain('OF R01-OO');
    expect(aPantalla).toContain(`OF R0${n}-OO`);
    // La llave repetida se muestra en la página 2.
    expect(aPantalla).toMatch(/MOVE TIPREL-WS TO TIPREL OF R02-OO/);
  });
  it('los indicadores de cada formato se apagan y se encienden en el suyo', () => {
    const conf = parrafo(r.cobol, 'CONFIGURA-DETALLE');
    expect(conf).toContain('MOVE I-OFF TO IN40 OF R01-O-INDIC');
    expect(conf).toContain('MOVE I-OFF TO IN40 OF R02-O-INDIC');
    expect(conf).toContain('MOVE I-ON TO IN41 OF R01-O-INDIC');
    expect(conf).not.toContain('IN41 OF R02-O-INDIC');
    expect(conf).toContain('MOVE I-ON TO IN40 OF R02-O-INDIC');
    expect(r.cobol).toContain('01 R02-II.');
    expect(r.cobol).toContain('COPY DDS-R02-INDIC');
  });
  it('un error en otra página vuelve a ella', () => {
    const grabar = parrafo(r.cobol, 'GRABAR-DETALLE');
    expect(grabar).toMatch(/ELSE\n\s+IF PAG-ERR-WS > 0\n\s+MOVE PAG-ERR-WS TO PAGINA-WS/);
    const validar2 = generarCrud(tablaAncha(), opciones({ validacionesCampo: { CAMPO24: { requerido: 'si', regla: null } } }));
    expect(parrafo(validar2.cobol, 'VALIDAR-DETALLE')).toMatch(/MOVE 2 TO PAG-ERR-WS|MOVE 3 TO PAG-ERR-WS/);
  });
  it('no pasa de la columna 72', () => {
    const largas = r.cobol.split('\n').filter((l) => l.length > 72);
    expect(largas).toEqual([]);
  });
});

describe('el registro se identifica por su número relativo (RRN)', () => {
  const r = generarCrud(tablaAncha(), opciones());
  it('el cursor de la lista trae RRN(TBL) primero, y se guarda por fila', () => {
    const cursor = r.cobol.slice(r.cobol.indexOf('DECLARE C1 CURSOR FOR'), r.cobol.indexOf('END-EXEC', r.cobol.indexOf('DECLARE C1')));
    expect(cursor).toMatch(/SELECT RRN\(TBL\), /);
    expect(cursor).toContain('FROM ANCHO TBL');
    expect(r.cobol).toMatch(/01 FILA-SQL\.\n\s+05 FILA-RRN-SQ +PIC S9\(10\)\./);
    expect(r.cobol).toContain('MOVE FILA-RRN-SQ TO FL-RRN(CANT-FILAS)');
    expect(r.cobol).toContain('MOVE FL-RRN(I) TO HKRRN OF S01-OO');
    expect(r.cobol).toContain('MOVE HKRRN OF S01-II TO SEL-RRN(CANT-SEL)');
    expect(r.cobol).toContain('MOVE SEL-RRN(I) TO RRN-LW');
    expect(r.cobol).toContain('MOVE FL-RRN(I) TO RRN-LW');
  });
  it('leer, modificar y eliminar usan el RRN, no la llave (que puede repetirse)', () => {
    expect(parrafo(r.cobol, 'LEE-REGISTRO')).toMatch(/FROM ANCHO TBL\n\s+WHERE RRN\(TBL\) = :RRN-LW/);
    expect(parrafo(r.cobol, 'GRABAR-MODIFICACION')).toMatch(/UPDATE ANCHO TBL[\s\S]*WHERE RRN\(TBL\) = :RRN-LW/);
    expect(parrafo(r.cobol, 'ELIMINAR-REGISTRO')).toMatch(/DELETE FROM ANCHO TBL\n\s+WHERE RRN\(TBL\) = :RRN-LW/);
    expect(parrafo(r.cobol, 'GRABAR-MODIFICACION')).not.toContain('TIPREL = :TIPREL-LW');
    // La alta sigue siendo un INSERT con todos los campos.
    expect(parrafo(r.cobol, 'GRABAR-ALTA')).toContain('INSERT INTO ANCHO');
  });
});

describe('la lista con los campos principales', () => {
  it('lo que se elige en «Lista» manda y se ve con las teclas de desplazamiento; el posicionador es por la llave completa', () => {
    const r = generarCrud(tablaAncha(), opciones({ camposLista: ['TIPREL', 'NUMREL', 'TIPDOC', 'DESCRIP', 'MONTO'] }));
    // Las columnas salen en el orden pedido, no en el de la tabla.
    expect(r.plan.lista.map((c) => c.nombre)).toEqual(['TIPREL', 'NUMREL', 'TIPDOC', 'DESCRIP', 'MONTO']);
    expect(r.plan.diseno.columnasLista.map((c) => c.pos)).toEqual([1, 8, 18, 25, 56]);
    const otra = generarCrud(tablaAncha(), opciones({ camposLista: ['MONTO', 'DESCRIP', 'TIPREL'] }));
    expect(otra.plan.lista.map((c) => c.nombre)).toEqual(['MONTO', 'DESCRIP', 'TIPREL']);
    // El encabezado y la fila del programa siguen ese orden.
    expect(otra.cobol.indexOf('TO ENCAB-LINEA(1:')).toBeLessThan(otra.cobol.indexOf('MOVE MONTO-SQ TO MONTO-ED'));
    expect(otra.cobol).toMatch(/MOVE MONTO-ED TO FL-LINEA\(CANT-FILAS\)\(1:/);
    expect(r.plan.advertencias.join(' ')).not.toMatch(/La lista muestra/);
    expect(r.plan.posicionable).toBe(true);
    expect(r.plan.posicion.map((p) => p.campo.nombre)).toEqual(['TIPREL', 'NUMREL', 'TIPDOC']);
    expect(r.cobol).toContain('WHERE (TIPREL > :POS1-WS)');
    // Se puede elegir posicionar solo por el comienzo de la llave.
    const dos = generarCrud(tablaAncha(), opciones({ camposPosicion: ['TIPREL', 'NUMREL'] }));
    expect(dos.plan.posicion.map((p) => p.campo.nombre)).toEqual(['TIPREL', 'NUMREL']);
    expect(dos.cobol).toMatch(/OR \(TIPREL = :POS1-WS AND\n\s+NUMREL >= :POS2-WS\)/);
    const uno = generarCrud(tablaAncha(), opciones({ camposPosicion: ['TIPREL'] }));
    expect(uno.cobol).toContain('WHERE TIPREL >= :POSICION-WS');
    expect(generarCrud(tablaAncha(), opciones({ camposPosicion: [] })).plan.posicionable).toBe(false);
    // Tienen que ser el comienzo de la llave, en orden.
    expect(() => generarCrud(tablaAncha(), opciones({ camposPosicion: ['NUMREL'] }))).toThrow(/desde el comienzo de la llave y en su orden \(TIPREL, NUMREL, TIPDOC\)/);
    expect(() => generarCrud(tablaAncha(), opciones({ camposPosicion: ['DESCRIP'] }))).toThrow(/no es de la llave/);
    expect(r.cobol).toContain('ORDER BY TIPREL, NUMREL, TIPDOC');
  });
  it('sin elegir, la lista automática no pasa de unas pantallas de ancho y trae primero la llave', () => {
    const r = generarCrud(tablaAncha(), opciones());
    expect(r.plan.diseno.totalLinea).toBeLessThanOrEqual(r.plan.diseno.visible * 3);
    expect(r.plan.lista.filter((c) => c.llave).map((c) => c.nombre).sort()).toEqual(['NUMREL', 'TIPDOC', 'TIPREL']);
  });
});

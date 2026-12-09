import { describe, expect, it } from 'vitest';
import { agregarDetalleDeArchivo, incorporarCampos } from './camposDeArchivo';
import { agregarRegistro, asegurarTeclasYAyuda, completarSubfile, crearPantalla, NOMBRE_MENSAJES } from './operaciones';
import { validar } from './validacion';
import { revisarProgramaYPantalla } from '../as400/coherencia';
import { generarDspf } from '../generador/generadorDspf';
import { generarProgramaPantalla } from '../generador/generadorProgramaPantalla';
import { parsearDspf } from '../parser/parserDspf';
import { parsearTabla } from '../tablas/parserTabla';
import type { Campo } from '../modelo/pantalla';

const TABLA1 = parsearTabla(
  [
    '     A                                      UNIQUE',
    '     A          R RTABLA1',
    "     A            RUT           10S 0       TEXT('Rut')",
    "     A            DV             1A         TEXT('DV')",
    "     A            NOMBRES       30A         TEXT('Nombres')",
    "     A            DIRECCION     70A         TEXT('Direccion')",
    "     A            EMAIL        120A         TEXT('Email')",
    '     A          K RUT',
  ].join('\n') + '\n',
  'TABLA1.pf',
);

const campo = (p: ReturnType<typeof crearPantalla>, reg: string, nombre: string) =>
  p.registros.find((r) => r.nombre === reg)!.elementos.find((e): e is Campo => e.tipo === 'campo' && e.nombre === nombre);

describe('agregarDetalleDeArchivo', () => {
  const r = agregarDetalleDeArchivo(crearPantalla('P1'), { archivo: 'TABLA1', tabla: TABLA1 });
  const reg = r.pantalla.registros.find((x) => x.id === r.registroId)!;

  it('crea una ventana DT01 con la llave solo para mostrar y los demás campos de entrada y salida', () => {
    expect(reg.nombre).toBe('DT01');
    expect(reg.keywords.some((k) => k.nombre === 'WINDOW')).toBe(true);
    expect(campo(r.pantalla, 'DT01', 'RUT')).toMatchObject({ uso: 'salida', referencia: true });
    expect(campo(r.pantalla, 'DT01', 'NOMBRES')).toMatchObject({ uso: 'ambos', referencia: true });
    expect(campo(r.pantalla, 'DT01', 'MENSAJE')).toMatchObject({ uso: 'salida' });
  });
  it('los campos de entrada se protegen con DSPATR(PR) y un indicador libre; la llave no', () => {
    expect(r.indicadorProteccion).toBe(41);
    const pr = (n: string) => campo(r.pantalla, 'DT01', n)!.keywords.find((k) => k.nombre === 'DSPATR' && k.parametros === 'PR');
    expect(pr('NOMBRES')?.indicadores).toEqual([{ numero: 41, negado: false }]);
    expect(pr('RUT')).toBeUndefined();
    // Si el 41 ya lo usa otro formato, toma el siguiente.
    const ocupado = agregarRegistro(crearPantalla('P2'), { tipo: 'subfile', nombre: 'WS01', nombreControl: 'WC01' }).pantalla;
    ocupado.registros[0].keywords.push({ nombre: 'SFLDSP', parametros: '', indicadores: [{ numero: 41, negado: false }] });
    expect(agregarDetalleDeArchivo(ocupado, { archivo: 'TABLA1', tabla: TABLA1 }).indicadorProteccion).toBe(42);
  });
  it('el texto largo se parte con CNTFLD y lo que no cabe se avisa; la pantalla valida sin errores', () => {
    const email = campo(r.pantalla, 'DT01', 'EMAIL')!;
    expect(email.longitud).toBe(120);
    expect(email.keywords.find((k) => k.nombre === 'CNTFLD')?.parametros).toMatch(/^\d{3}$/);
    expect(validar(r.pantalla).filter((x) => x.nivel === 'error')).toEqual([]);
  });
  it('trae las teclas dentro de la ventana: Grabar con la opción 2 y Volver con la 5, según el indicador de protección', () => {
    const teclas = reg.elementos.filter((e) => e.tipo === 'constante' && /Intro/.test(e.texto));
    expect(teclas).toHaveLength(2);
    const [modificar, consultar] = teclas as Array<{ texto: string; fila: number; indicadores: Array<{ numero: number; negado: boolean }> }>;
    expect(modificar.texto).toBe('Intro=Grabar F12=Volver F3=Salir');
    expect(modificar.indicadores).toEqual([{ numero: 41, negado: true }]);
    expect(consultar.texto).toBe('Intro/F12=Volver F3=Salir');
    expect(consultar.indicadores).toEqual([{ numero: 41, negado: false }]);
    expect(consultar.fila).toBe(modificar.fila);
    // Debajo de MENSAJE y antes de la última línea de la ventana (la de mensajes del sistema).
    const mensaje = campo(r.pantalla, 'DT01', 'MENSAJE')!;
    const alto = Number(reg.keywords.find((k) => k.nombre === 'WINDOW')!.parametros.split(/\s+/)[2]);
    expect(modificar.fila).toBe(mensaje.fila! + 1);
    expect(modificar.fila).toBe(alto - 1);
    const dds = generarDspf(r.pantalla);
    expect(dds).toMatch(/ N41 +\d+ +2'Intro=Grabar F12=Volver F3=Salir'/);
    expect(dds).toMatch(/ {2}41 +\d+ +2'Intro\/F12=Volver F3=Salir'/);
  });  it('el DDS se vuelve a leer igual y un segundo detalle se llama DT02', () => {
    const dds = generarDspf(r.pantalla);
    expect(dds).toMatch(/R DT01 +WINDOW\(/);
    expect(generarDspf(parsearDspf(dds, 'P1'))).toBe(dds);
    expect(agregarDetalleDeArchivo(r.pantalla, { archivo: 'TABLA1', tabla: TABLA1 }).pantalla.registros.some((x) => x.nombre === 'DT02')).toBe(true);
  });
});

const ANCHA = parsearTabla(
  [
    '     A                                      UNIQUE',
    '     A          R RANCHA',
    "     A            RUT           10S 0       TEXT('Rut')",
    ...Array.from({ length: 22 }, (_, i) => `     A            CAMP${String(i + 1).padStart(2, '0')}          20A         TEXT('Campo ${i + 1}')`),
    '     A          K RUT',
  ].join('\n') + '\n',
  'ANCHA.pf',
);

describe('detalle de varias páginas', () => {
  const r = agregarDetalleDeArchivo(crearPantalla('PANT1'), { archivo: 'ANCHA', tabla: ANCHA });
  const nombresCampos = (n: string) =>
    r.pantalla.registros.find((x) => x.nombre === n)!.elementos.filter((e): e is Campo => e.tipo === 'campo').map((e) => e.nombre);

  it('reparte los campos en páginas DT01, DT02…, con la llave repetida solo para mostrar', () => {
    expect(r.paginas).toEqual(['DT01', 'DT02']);
    expect(r.indicadorProteccion).toBe(41);
    const todos = [...nombresCampos('DT01'), ...nombresCampos('DT02')].filter((n) => n.startsWith('CAMP'));
    expect(todos).toEqual(Array.from({ length: 22 }, (_, i) => `CAMP${String(i + 1).padStart(2, '0')}`));
    expect(r.avisos).toEqual([]);
    expect(campo(r.pantalla, 'DT02', 'RUT')).toMatchObject({ uso: 'salida' });
    expect(campo(r.pantalla, 'DT02', 'CAMP22')).toMatchObject({ uso: 'ambos' });
    expect(campo(r.pantalla, 'DT01', 'RUT')).toMatchObject({ uso: 'salida' });
  });
  it('AvPág (ROLLUP) en todas menos la última, RePág (ROLLDOWN) en todas menos la primera, y «Pagina n de N»', () => {
    const kw = (n: string, k: string) => r.pantalla.registros.find((x) => x.nombre === n)!.keywords.find((x) => x.nombre === k)?.parametros;
    expect(kw('DT01', 'ROLLUP')).toBe('42');
    expect(kw('DT01', 'ROLLDOWN')).toBeUndefined();
    expect(kw('DT02', 'ROLLDOWN')).toBe('43');
    expect(kw('DT02', 'ROLLUP')).toBeUndefined();
    const textos = (n: string) => r.pantalla.registros.find((x) => x.nombre === n)!.elementos.flatMap((e) => (e.tipo === 'constante' ? [e.texto] : []));
    expect(textos('DT01').some((t) => /^Pagina 1 de 2/.test(t))).toBe(true);
    expect(textos('DT02').some((t) => /^Pagina 2 de 2/.test(t))).toBe(true);
  });
  it('las dos ventanas son iguales, validan sin errores y el DDS se vuelve a leer igual', () => {
    const v = (n: string) => r.pantalla.registros.find((x) => x.nombre === n)!.keywords.find((x) => x.nombre === 'WINDOW')!.parametros;
    expect(v('DT01')).toBe(v('DT02'));
    expect(validar(r.pantalla).filter((x) => x.nivel === 'error')).toEqual([]);
    const dds = generarDspf(r.pantalla);
    expect(dds).toMatch(/ROLLUP\(42\)/);
    expect(dds).toMatch(/ROLLDOWN\(43\)/);
    expect(generarDspf(parsearDspf(dds, 'PANT1'))).toBe(dds);
  });
  it('un segundo detalle no repite los indicadores de las páginas', () => {
    const otro = agregarDetalleDeArchivo(r.pantalla, { archivo: 'TABLA1', tabla: TABLA1 });
    expect(otro.indicadorProteccion).toBe(44);
    expect(otro.paginas).toEqual(['DT03']);
  });

  const programa = (tipo: 'CBL' | 'SQLCBL') => {
    let p = agregarRegistro(crearPantalla('PANT1'), { tipo: 'subfile', nombre: 'WS01', nombreControl: 'WC01' }).pantalla;
    p = { ...p, registros: p.registros.filter((x) => x.nombre !== 'REG01') };
    const sfl = p.registros.find((x) => x.nombre === 'WS01')!;
    sfl.elementos = sfl.elementos.filter((e) => !(e.tipo === 'campo' && e.nombre === 'DETSFL'));
    p = incorporarCampos(p, { archivo: 'ANCHA', tabla: ANCHA, regId: sfl.id, campos: ['RUT', 'CAMP01'], uso: 'salida', etiqueta: 'ninguna', fila: 5, columna: 5 }).pantalla;
    p = agregarDetalleDeArchivo(p, { archivo: 'ANCHA', tabla: ANCHA }).pantalla;
    p = asegurarTeclasYAyuda(p).pantalla;
    const g = generarProgramaPantalla(p, {
      nombrePrograma: 'PANT1P',
      nombrePantalla: 'PANT1',
      tipo,
      autor: 'X',
      formatoInicial: 'WC01',
      resolverArchivo: (n) => (n === 'ANCHA' ? ANCHA : null),
    });
    return { g, dds: generarDspf(p) };
  };
  const parrafoDe = (cobol: string, nombre: string): string => {
    const i = cobol.indexOf(`\n       ${nombre}.\n`);
    if (i < 0) return '';
    const resto = cobol.slice(i + 1);
    const fin = resto.slice(1).search(/\n {7}[A-Z][A-Z0-9-]*\.\n/);
    return fin < 0 ? resto : resto.slice(0, fin + 1);
  };

  for (const tipo of ['CBL', 'SQLCBL'] as const) {
    it(`${tipo}: el programa escribe y lee la página actual, pasa de página con AvPág/RePág y graba todas`, () => {
      const { g, dds } = programa(tipo);
      const c = g.cobol;
      expect(g.advertencias.filter((a) => /Detalle de un archivo|no tiene la llave|ROLLUP/.test(a))).toEqual([]);
      // Solo la primera página es un formato del flujo.
      expect(c).toContain('PERFORM MOSTRAR-DT01');
      expect(c).not.toContain('MOSTRAR-DT02');
      expect(c).not.toContain('FIN-DT02');
      expect(c).toContain('77 PAGINA-WS');
      const mostrar = parrafoDe(c, 'MOSTRAR-DT01');
      expect(mostrar).toContain('MOVE 1 TO PAGINA-WS');
      expect(mostrar).toContain('PERFORM ESCRIBE-PAGINA-DT01');
      expect(mostrar).toContain('PERFORM LEE-PAGINA-DT01');
      expect(mostrar.indexOf('PAG-TECLA-WS = "A"')).toBeLessThan(mostrar.indexOf('WHEN F3'));
      const escribe = parrafoDe(c, 'ESCRIBE-PAGINA-DT01');
      expect(escribe).toContain('WRITE R-PANTALLA FROM DT02-OO FORMAT "DT02"');
      expect(escribe).toContain('MOVE I-ON  TO IN41 OF DT02-O-INDIC');
      const lee = parrafoDe(c, 'LEE-PAGINA-DT01');
      expect(lee).toContain('IF IN42 OF DT01-I-INDIC = I-ON');
      expect(lee).toContain('IF IN43 OF DT02-I-INDIC = I-ON');
      expect(lee).not.toContain('IN43 OF DT01-I-INDIC');
      expect(parrafoDe(c, 'PAGINA-SIGUIENTE-DT01')).toContain('ADD 1 TO PAGINA-WS');
      expect(parrafoDe(c, 'PAGINA-ANTERIOR-DT01')).toContain('SUBTRACT 1 FROM PAGINA-WS');
      const destino = tipo === 'SQLCBL' ? 'CAMP22-ANCHA' : 'CAMP22 OF REG-ANCHA';
      expect(parrafoDe(c, 'GUARDA-PAGINA-DT01')).toContain(`MOVE CAMP22 OF DT02-II TO ${destino}`);
      expect(parrafoDe(c, 'GUARDA-PAGINA-DT01')).toContain(`MOVE CAMP01 OF DT01-II TO ${tipo === 'SQLCBL' ? 'CAMP01-ANCHA' : 'CAMP01 OF REG-ANCHA'}`);
      expect(parrafoDe(c, 'CARGA-PAGINA-DT01')).toContain(`MOVE ${destino} TO CAMP22 OF DT02-OO`);
      // Lee y graba los campos de todas las páginas.
      expect(parrafoDe(c, 'LEER-ANCHA-DT01')).toContain(`MOVE ${destino} TO CAMP22 OF DT02-OO`);
      expect(parrafoDe(c, 'PROCESAR-DT01')).toContain('PERFORM GUARDA-PAGINA-DT01');
      if (tipo === 'SQLCBL') expect(parrafoDe(c, 'MODIFICAR-ANCHA-DT01')).toContain('CAMP22 = :CAMP22-ANCHA');
      expect(c.split('\n').filter((l) => l.length > 72)).toEqual([]);
      expect(revisarProgramaYPantalla(c, 'PANT1', dds)).toEqual([]);
    });
  }
});

describe('completarSubfile: línea de mensajes', () => {
  it('agrega el registro MSG (OVERLAY) con MENSAJE sobre el pie, no en el control', () => {
    const base = asegurarTeclasYAyuda(agregarRegistro(crearPantalla('P1'), { tipo: 'subfile', nombre: 'WS01', nombreControl: 'WC01', completo: false }).pantalla).pantalla;
    const ctl = base.registros.find((x) => x.nombre === 'WC01')!;
    const r = completarSubfile(base, ctl.id);
    const msg = r.pantalla.registros.find((x) => x.nombre === NOMBRE_MENSAJES)!;
    expect(msg.keywords.some((k) => k.nombre === 'OVERLAY')).toBe(true);
    expect(campo(r.pantalla, NOMBRE_MENSAJES, 'MENSAJE')).toMatchObject({ uso: 'salida', fila: 22, columna: 2 });
    expect(campo(r.pantalla, 'WC01', 'MENSAJE')).toBeUndefined();
    expect(validar(r.pantalla).filter((x) => x.nivel === 'error')).toEqual([]);
    // Repetir no agrega otro.
    const otra = completarSubfile(r.pantalla, ctl.id).pantalla;
    expect(otra.registros.filter((x) => x.nombre === NOMBRE_MENSAJES)).toHaveLength(1);
  });
});

describe('subfile + detalle + programa', () => {
  it('las opciones 2, 4 y 5 quedan conectadas sin avisos de lo que falta', () => {
    let p = agregarRegistro(crearPantalla('PANTALLA1'), { tipo: 'subfile', nombre: 'WS01', nombreControl: 'WC01' }).pantalla;
    p = { ...p, registros: p.registros.filter((x) => x.nombre !== 'REG01') };
    const sfl = p.registros.find((x) => x.nombre === 'WS01')!;
    p.registros.find((x) => x.nombre === 'WS01')!.elementos = sfl.elementos.filter((e) => !(e.tipo === 'campo' && e.nombre === 'DETSFL'));
    p = incorporarCampos(p, { archivo: 'TABLA1', tabla: TABLA1, regId: sfl.id, campos: ['RUT', 'NOMBRES'], uso: 'salida', etiqueta: 'ninguna', fila: 5, columna: 5 }).pantalla;
    p = agregarDetalleDeArchivo(p, { archivo: 'TABLA1', tabla: TABLA1 }).pantalla;
    p = asegurarTeclasYAyuda(p).pantalla;
    const g = generarProgramaPantalla(p, {
      nombrePrograma: 'PANTALLA1P',
      nombrePantalla: 'PANTALLA1',
      tipo: 'CBL',
      autor: 'X',
      formatoInicial: 'WC01',
      resolverArchivo: (n) => (n === 'TABLA1' ? TABLA1 : null),
    });
    expect(g.advertencias.filter((a) => /Detalle de un archivo|no tiene la llave/.test(a))).toEqual([]);
    expect(g.cobol).toContain('MOVE HK01 OF WS01-II TO RUT OF REG-TABLA1');
    expect(g.cobol).toContain('PERFORM MOSTRAR-DT01');
    expect(g.cobol).toContain('MOVE I-ON  TO IN41 OF DT01-O-INDIC');
    expect(g.cobol).toContain('MOVE MENSAJE-WS TO MENSAJE OF MSG-OO');
  });
});

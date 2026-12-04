import { describe, expect, it } from 'vitest';
import { agregarDetalleDeArchivo, incorporarCampos } from './camposDeArchivo';
import { agregarRegistro, asegurarTeclasYAyuda, completarSubfile, crearPantalla, NOMBRE_MENSAJES } from './operaciones';
import { validar } from './validacion';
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

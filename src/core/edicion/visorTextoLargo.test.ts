import { describe, expect, it } from 'vitest';
import { agregarDetalleDeArchivo, incorporarCampos } from './camposDeArchivo';
import { agregarRegistro, asegurarTeclasYAyuda, crearPantalla } from './operaciones';
import { validar } from './validacion';
import { visoresDe } from './visorTextoLargo';
import { revisarProgramaYPantalla } from '../as400/coherencia';
import { generarDspf } from '../generador/generadorDspf';
import { generarProgramaPantalla } from '../generador/generadorProgramaPantalla';
import { parsearDspf } from '../parser/parserDspf';
import { parsearTabla } from '../tablas/parserTabla';
import type { Constante } from '../modelo/pantalla';

const XMLT = parsearTabla(
  [
    '     A                                      UNIQUE',
    '     A          R RXML',
    "     A            IDTRX         36A         TEXT('ID TRANSACCION')",
    "     A            DESCRIP       30A         TEXT('Descripcion')",
    "     A            DETXML     20000A         COLHDG('Detalle XML')",
    '     A          K IDTRX',
  ].join('\n') + '\n',
  'XMLT.pf',
);

/** Una pantalla con un subfile de XMLT (con la llave oculta y la línea de opciones), su detalle y el visor del XML. */
function pantallaConVisor() {
  let p = agregarRegistro(crearPantalla('PANT1'), { tipo: 'subfile', nombre: 'WS01', nombreControl: 'WC01' }).pantalla;
  p = { ...p, registros: p.registros.filter((x) => x.nombre !== 'REG01') };
  const sfl = p.registros.find((x) => x.nombre === 'WS01')!;
  sfl.elementos = sfl.elementos.filter((e) => !(e.tipo === 'campo' && e.nombre === 'DETSFL'));
  p = incorporarCampos(p, { archivo: 'XMLT', tabla: XMLT, regId: sfl.id, campos: ['IDTRX', 'DESCRIP'], uso: 'salida', etiqueta: 'ninguna', fila: 5, columna: 5 }).pantalla;
  return agregarDetalleDeArchivo(p, { archivo: 'XMLT', tabla: XMLT });
}

const generar = (p: ReturnType<typeof crearPantalla>, tipo: 'CBL' | 'SQLCBL') =>
  generarProgramaPantalla(asegurarTeclasYAyuda(p).pantalla, {
    nombrePrograma: 'PANT1P',
    nombrePantalla: 'PANT1',
    tipo,
    autor: 'X',
    formatoInicial: 'WC01',
    resolverArchivo: (n) => (n === 'XMLT' ? XMLT : null),
  });

const parrafo = (cobol: string, nombre: string): string => {
  const i = cobol.indexOf(`\n       ${nombre}.\n`);
  if (i < 0) return '';
  const resto = cobol.slice(i + 1);
  const fin = resto.slice(1).search(/\n {7}[A-Z][A-Z0-9-]*\.\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
};

describe('«Detalle de un archivo…» con un texto largo', () => {
  const r = pantallaConVisor();
  it('el texto que no cabe no va en la ventana: se agrega un subfile de solo lectura para verlo', () => {
    const dt = r.pantalla.registros.find((x) => x.nombre === 'DT01')!;
    expect(dt.elementos.some((e) => e.tipo === 'campo' && e.nombre === 'DETXML')).toBe(false);
    const v = visoresDe(r.pantalla);
    expect(v.map((x) => [x.campo, x.archivo, x.control.nombre, x.subfile.nombre])).toEqual([['DETXML', 'XMLT', 'VC01', 'VS01']]);
    expect(r.agregados.join(' ')).toMatch(/DETXML \(texto largo: 7=Ver Detalle XML, en VC01\)/);
    expect(r.avisos.join(' ')).not.toMatch(/DETXML no cabe/);
  });
  it('la opción se agrega a la línea de opciones del subfile del archivo', () => {
    const ctl = r.pantalla.registros.find((x) => x.nombre === 'WC01')!;
    const linea = ctl.elementos.find((e): e is Constante => e.tipo === 'constante' && /^Opciones/.test(e.texto));
    if (linea) expect(linea.texto).toContain('7=Ver Detalle XML');
    else expect(r.avisos.join(' ')).toMatch(/Agregue «7=Ver Detalle XML»/);
  });
  it('el DDS se genera, se vuelve a leer igual y valida sin errores', () => {
    const dds = generarDspf(r.pantalla);
    expect(dds).toContain("TEXT('Ver DETXML de XMLT')");
    expect(dds).toMatch(/R VC01 +SFLCTL\(VS01\)/);
    expect(dds).toMatch(/SFLEND\(\*MORE\)/);
    expect(dds).toMatch(/VLARGO +5Y 0O +1 20EDTCDE\(Z\)/);
    const vuelta = parsearDspf(dds, 'PANT1');
    expect(visoresDe(vuelta).map((x) => x.campo)).toEqual(['DETXML']);
    expect(validar(r.pantalla).filter((x) => x.nivel === 'error')).toEqual([]);
  });
});

describe('el programa de la pantalla atiende la opción 7', () => {
  const p = pantallaConVisor().pantalla;
  for (const tipo of ['CBL', 'SQLCBL'] as const) {
    it(`${tipo}: lee el texto del registro de la fila y lo muestra en el visor`, () => {
      const g = generar(p, tipo);
      const procesar = parrafo(g.cobol, 'PROCESAR-WS01');
      expect(procesar).toMatch(/WHEN "7"\n\s+PERFORM OPCION-7-WS01/);
      const op7 = parrafo(g.cobol, 'OPCION-7-WS01');
      if (tipo === 'SQLCBL') {
        expect(op7).toMatch(/SELECT DETXML\n\s+INTO :TL-TEXTO\n\s+FROM XMLT\n\s+WHERE IDTRX = :IDTRX-XMLT/);
      } else {
        expect(op7).toContain('READ XMLT KEY IS EXTERNALLY-DESCRIBED-KEY');
        expect(op7).toContain('MOVE DETXML OF REG-XMLT TO TL-TEXTO');
      }
      expect(op7).toContain('PERFORM MOSTRAR-VC01');
      const m = parrafo(g.cobol, 'MOSTRAR-VC01');
      expect(m).toContain('MOVE 20000 TO TL-LARGO');
      expect(m).toMatch(/IF TL-TEXTO\(TL-LARGO:1\) = SPACE OR LOW-VALUE/);
      expect(m).toMatch(/MOVE TL-TEXTO\(TL-I:70\) TO VLINEA OF VS01-OO/);
      expect(m).toContain('ADD 70 TO TL-I');
      expect(m).toContain('MOVE TL-LARGO TO VLARGO OF VC01-OO');
      expect(g.cobol).toContain(`77 TL-TEXTO              PIC X(${Math.ceil(20000 / 70) * 70}).`);
      // El visor no es un formato del flujo: no tiene su propio MOSTRAR genérico con FIN-VC01.
      expect(g.cobol).not.toContain('FIN-VC01');
      expect(g.cobol).not.toContain('VC01-II');
      expect(revisarProgramaYPantalla(g.cobol, 'PANT1', generarDspf(asegurarTeclasYAyuda(p).pantalla))).toEqual([]);
      expect(g.cobol.split('\n').filter((l) => l.length > 72)).toEqual([]);
    });
  }
});

describe('EDTCDE y el tipo del campo (CPD7554)', () => {
  it('EDTCDE en un campo de tipo S es un error; con Y o en blanco no', () => {
    const dds = (tipo: string) =>
      ['     A                                      DSPSIZ(24 80 *DS3)', '     A          R R1', `     A            NUM            5${tipo} 0O  3 20EDTCDE(Z)`].join('\n') + '\n';
    const errores = (t: string) => validar(parsearDspf(dds(t), 'X')).filter((x) => x.nivel === 'error').map((x) => x.mensaje);
    expect(errores('S').join(' ')).toMatch(/EDTCDE solo vale en un campo de tipo Y .*CPD7554/);
    expect(errores('Y')).toEqual([]);
    expect(errores(' ')).toEqual([]);
  });
});

/**
 * Un texto muy largo (como un XML de 20000) no va en el detalle: se ve aparte, en un subfile de solo lectura, con
 * la opción 7 de la lista («Ver» y el encabezado del campo). El largo es hasta el último carácter con datos.
 */
import { describe, expect, it } from 'vitest';
import { validar } from '../edicion/validacion';
import { parsearTabla } from '../tablas/parserTabla';
import { generarCrud } from './crud';
import { revisarProgramaYPantalla } from '../as400/coherencia';
import type { OpcionesCrud } from './crud';

const tabla = parsearTabla(
  [
    '     A          R RXML',
    "     A            IDTRX         36A         TEXT('ID TRANSACCION')",
    "     A            DESCRIP       30A         TEXT('DESCRIPCION')",
    "     A            DETXML     20000A         COLHDG('Detalle XML')",
    '     A            NOTA         500A',
    '     A          K IDTRX',
  ].join('\n') + '\n',
  'XMLT.pf',
);
const opciones = (extra: Partial<OpcionesCrud> = {}): OpcionesCrud => ({
  nombreTabla: 'XMLT',
  nombrePantalla: 'XMLTD',
  nombrePrograma: 'XMLTP',
  tipoCobol: 'SQLCBL',
  titulo: 'Mantencion de XMLT',
  autor: 'x',
  bibliotecaTabla: '',
  ancho: 80,
  ...extra,
});
const sinErrores = (r: ReturnType<typeof generarCrud>) => validar(r.pantalla).filter((p) => p.nivel === 'error');
const parrafo = (cobol: string, nombre: string): string => {
  const i = cobol.indexOf(`\n       ${nombre}.\n`);
  if (i < 0) return '';
  const resto = cobol.slice(i + 1);
  const fin = resto.slice(1).search(/\n {7}[A-Z][A-Z0-9-]*\.\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
};

describe('un campo que no cabe ni solo en una página', () => {
  it('sin elegir campos queda fuera del detalle con un aviso, sin error', () => {
    const r = generarCrud(tabla, opciones());
    expect(r.plan.detalle.map((c) => c.nombre)).not.toContain('DETXML');
    expect(r.plan.detalle.map((c) => c.nombre)).toContain('NOTA');
    expect(r.plan.fueraPorTamano).toEqual(['DETXML']);
    expect(r.plan.advertencias.join(' ')).toMatch(/DETXML \(20000\) no cabe en el detalle ni solo en una página: queda fuera\. Márquelo como «Texto largo \(subfile\)»/);
  });
  it('si se pide en el detalle, el error dice cómo verlo', () => {
    expect(() => generarCrud(tabla, opciones({ camposDetalle: ['IDTRX', 'DETXML'] }))).toThrow(/quítelo del detalle y márquelo como «Texto largo \(subfile\)»/);
  });
});

describe('texto largo en un subfile de solo lectura', () => {
  const r = generarCrud(tabla, opciones({ camposDetalle: ['IDTRX', 'DESCRIP'], camposTextoLargo: ['DETXML'] }));
  const tl = r.plan.textosLargos[0];
  it('es la opción 7 y se llama «Ver» con el encabezado del campo', () => {
    expect(tl).toMatchObject({ opcion: '7', texto: 'Ver Detalle XML', sfl: 'V01', ctl: 'VC01' });
    expect(r.plan.diseno.textoOpciones).toBe('Opciones: 2=Modificar   4=Eliminar   5=Consultar   7=Ver Detalle XML');
    expect(r.dds).toContain("'Opciones: 2=Modificar   4=Eliminar   5=Consultar   7=Ver Detalle XML'".slice(0, 30));
  });
  it('la pantalla tiene el subfile con líneas de largo fijo y valida sin errores', () => {
    expect(r.plan.diseno.visor).toMatchObject({ ancho: 76, pagina: 18, filaSubfile: 5 });
    expect(tl.tamanoSubfile).toBe(Math.ceil(20000 / 76));
    expect(r.dds).toMatch(/R V01 +SFL/);
    expect(r.dds).toMatch(/VLINEA +76A +O +5 +2/);
    expect(r.dds).toMatch(/R VC01 +SFLCTL\(V01\)/);
    expect(r.dds).toContain('SFLSIZ(0264)');
    expect(r.dds).toContain('SFLPAG(0018)');
    expect(r.dds).toMatch(/33 +SFLEND\(\*MORE\)/);
    expect(r.dds).toContain("'Largo con datos :'");
    // EDTCDE con tipo S da CPD7554 en el AS400: el largo es de tipo Y.
    expect(r.dds).toMatch(/VLARGO +5Y 0O +3 20EDTCDE\(Z\)/);
    expect(sinErrores(r)).toEqual([]);
  });
  it('la opción 7 lee el campo del registro elegido por su RRN', () => {
    expect(parrafo(r.cobol, 'EJECUTA-OPCION')).toMatch(/WHEN "7"\n\s+PERFORM VER-DETXML/);
    expect(r.cobol).toContain('Opcion no valida: use 2, 4, 5 o 7.');
    const ver = parrafo(r.cobol, 'VER-DETXML');
    expect(ver).toMatch(/SELECT DETXML\n\s+INTO :TL-TEXTO\n\s+FROM XMLT TBL\n\s+WHERE RRN\(TBL\) = :RRN-LW/);
    expect(ver).toContain('PERFORM MOSTRAR-VC01');
    expect(r.cobol).toContain(`77 TL-TEXTO              PIC X(${264 * 76}).`);
  });
  it('el largo es hasta el último carácter con datos y se carga una línea por tramo fijo', () => {
    const m = parrafo(r.cobol, 'MOSTRAR-VC01');
    expect(m).toContain('MOVE 20000 TO TL-LARGO');
    expect(m).toMatch(/IF TL-TEXTO\(TL-LARGO:1\) = SPACE OR LOW-VALUE\n\s+SUBTRACT 1 FROM TL-LARGO/);
    expect(m).toMatch(/PERFORM UNTIL TL-I > TL-LARGO\n\s+MOVE TL-TEXTO\(TL-I:76\) TO VLINEA OF V01-OO/);
    expect(m).toContain('ADD 76 TO TL-I');
    expect(m).toContain('MOVE TL-LARGO TO VLARGO OF VC01-OO');
    expect(m).toMatch(/IF F3\n\s+MOVE "S" TO SALIR-WS/);
    // El control no tiene campos de entrada: sin copia -I ni INTO (un 01 vacío da LBL1236 al compilar).
    expect(r.cobol).not.toContain('COPY DDS-VC01-I ');
    expect(r.cobol).not.toContain('VC01-II');
    expect(m).toMatch(/READ  PANTALLA   FORMAT "VC01"\n\s+INDICATORS ARE VC01-I-INDIC END-READ/);
    expect(r.cobol).toContain('COPY DDS-VC01-INDIC');
    // El programa y la pantalla cuadran: cada copia, campo e indicador existe.
    expect(revisarProgramaYPantalla(r.cobol, 'XMLTD', r.dds)).toEqual([]);
    expect(r.cobol).toContain('COPY DDS-V01-O');
    expect(r.cobol.split('\n').filter((l) => l.length > 72)).toEqual([]);
  });
  it('en ventana el subfile va en una ventana y también valida', () => {
    const w = generarCrud(tabla, opciones({ tipoPantalla: 'window', camposDetalle: ['IDTRX', 'DESCRIP'], camposTextoLargo: ['DETXML'] }));
    expect(w.plan.diseno.visor.ventana).not.toBeNull();
    expect(w.dds).toMatch(/R VC01 +SFLCTL\(V01\)/);
    expect(sinErrores(w)).toEqual([]);
  });
  it('lo que no sirve como texto largo da un error claro', () => {
    expect(() => generarCrud(tabla, opciones({ camposTextoLargo: ['IDTRX'] }))).toThrow(/La llave IDTRX no se puede ver aparte/);
    expect(() => generarCrud(tabla, opciones({ camposDetalle: ['IDTRX', 'NOTA'], camposTextoLargo: ['NOTA'] }))).toThrow(/quítelo del detalle/);
    expect(() => generarCrud(tabla, opciones({ camposTextoLargo: ['NOEXISTE'] }))).toThrow(/no existe/);
  });
  it('dos textos largos son las opciones 7 y 8', () => {
    const d = generarCrud(tabla, opciones({ camposDetalle: ['IDTRX', 'DESCRIP'], camposTextoLargo: ['DETXML', 'NOTA'] }));
    expect(d.plan.textosLargos.map((x) => [x.opcion, x.sfl, x.ctl])).toEqual([
      ['7', 'V01', 'VC01'],
      ['8', 'V02', 'VC02'],
    ]);
    expect(d.plan.diseno.textoOpciones).toMatch(/7=Ver Detalle XML +8=Ver NOTA/);
    expect(sinErrores(d)).toEqual([]);
  });
});

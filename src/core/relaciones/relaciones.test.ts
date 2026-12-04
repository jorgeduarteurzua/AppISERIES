import { describe, expect, it } from 'vitest';
import { clasificarRelacion } from './clasificar';
import { detectarExistentes, relacionesEntre, sugerirRelaciones } from './detectar';
import {
  catalogoRelacionesVacio,
  guardarRelacion,
  normalizarCatalogoRelaciones,
  quitarRelacion,
  registrarUso,
} from './guardadas';
import { conCambios, crearRelacion, idRelacion, invertirRelacion } from './modelo';
import type { CatalogoTablas } from './modelo';
import { parsearTabla } from '../tablas/parserTabla';

const fuente = (...lineas: string[]) => `${lineas.join('\n')}\n`;
const unico = '     A                                      UNIQUE';
/** Campo que toma su definición de otro archivo (R en la columna 29 y REFFLD desde la 45). */
const referencia = (nombre: string, zona: string) => `     A            ${nombre.padEnd(10)}R${' '.repeat(15)}${zona}`;

const CLIENTES = parsearTabla(
  fuente(unico, '     A          R RCLIENTE', '     A            RUT           10S 0', '     A            DV             1A', '     A            NOMBRES       30A', '     A          K RUT'),
  'CLIENTES.pf',
);
const DIRECCION = parsearTabla(
  fuente('     A          R RDIREC', '     A            RUT           10S 0', '     A            TIPO           1A', '     A            CALLE         40A', '     A          K RUT', '     A          K TIPO'),
  'DIRECCION.pf',
);
const MOVIM = parsearTabla(
  fuente(unico, '     A          R RMOV', '     A            CUENTA         8S 0', '     A            RUT           10S 0', '     A            MONTO          9P 2', '     A          K CUENTA'),
  'MOVIM.pf',
);
const CLIENTL1 = parsearTabla(fuente('     A          R RCLIENTE                  PFILE(CLIENTES)', '     A          K NOMBRES', '     A          K RUT'), 'CLIENTL1.lf');
const DIRL1 = parsearTabla(fuente('     A          R RDIREC                    PFILE(DIRECCION)', '     A          K CALLE'), 'DIRL1.lf');
const UNIDO = parsearTabla(
  fuente(
    '     A          R RJOIN                     JFILE(CLIENTES DIRECCION)',
    '     A          J                           JOIN(1 2)',
    '     A                                      JFLD(RUT RUT)',
    '     A            RUT',
    '     A            NOMBRES',
    '     A            CALLE',
  ),
  'UNIDO.lf',
);
const ASIGNA = parsearTabla(fuente('     A          R RASIG', referencia('RUT', 'REFFLD(RUT CLIENTES)'), '     A            DESCRIP       20A'), 'ASIGNA.pf');

const catalogo: CatalogoTablas = { CLIENTES, DIRECCION, MOVIM, CLIENTL1, DIRL1, UNIDO, ASIGNA };
const par = (origen: string, destino = origen) => ({ origen, destino });
const rel = (o: string, d: string, ...pares: Array<[string, string?]>) => crearRelacion(o, d, pares.map(([a, b]) => par(a, b)), 'usuario');

describe('relación: identificador', () => {
  it('no depende del orden de los pares ni de mayúsculas', () => {
    const a = idRelacion('movim', 'clientes', [par('RUT'), par('DV')]);
    expect(a).toBe(idRelacion('MOVIM', 'CLIENTES', [par('DV'), par('rut')]));
    expect(a).toBe('MOVIM>CLIENTES:DV=DV+RUT=RUT');
  });
  it('quita la biblioteca de los nombres', () => {
    expect(crearRelacion('lib/movim', 'LIBDATOS/clientes', [par('rut')], 'usuario')).toMatchObject({ origen: 'MOVIM', destino: 'CLIENTES' });
  });
});

describe('clasificar una relación', () => {
  it('por la llave completa de un destino UNIQUE es 1:1', () => {
    const c = clasificarRelacion(rel('MOVIM', 'CLIENTES', ['RUT']), catalogo);
    expect(c).toMatchObject({ cardinalidad: '1:1', acceso: 'llave', llaveUsada: ['RUT'], logicos: [] });
    expect(c.problemas).toEqual([]);
  });
  it('por la llave completa de un destino que repite la llave es 1:N', () => {
    const duplicable = { ...CLIENTES, keywords: [] };
    const c = clasificarRelacion(rel('MOVIM', 'CLIENTES', ['RUT']), { ...catalogo, CLIENTES: duplicable });
    expect(c).toMatchObject({ cardinalidad: '1:N', acceso: 'llave' });
  });
  it('por el comienzo de la llave del destino es 1:N con llave parcial', () => {
    const c = clasificarRelacion(rel('CLIENTES', 'DIRECCION', ['RUT']), catalogo);
    expect(c).toMatchObject({ cardinalidad: '1:N', acceso: 'llave-parcial', llaveUsada: ['RUT'] });
    expect(c.problemas).toEqual([]);
  });
  it('deja los pares en el orden de la llave del destino', () => {
    const c = clasificarRelacion(crearRelacion('CLIENTES', 'DIRECCION', [{ origen: 'DV', destino: 'TIPO' }, par('RUT')], 'usuario'), catalogo);
    expect(c.acceso).toBe('llave');
    expect(c.pares.map((p) => p.destino)).toEqual(['RUT', 'TIPO']);
    expect(c.llaveUsada).toEqual(['RUT', 'TIPO']);
  });
  it('sin ruta de acceso avisa y propone el lógico del destino cuya llave empieza por esos campos', () => {
    const c = clasificarRelacion(crearRelacion('CLIENTES', 'DIRECCION', [{ origen: 'NOMBRES', destino: 'CALLE' }], 'usuario'), catalogo);
    expect(c).toMatchObject({ acceso: 'sin-ruta', cardinalidad: '1:N', logicos: ['DIRL1'] });
    expect(c.problemas.some((p) => p.nivel === 'error')).toBe(false);
    expect(c.problemas.map((p) => p.mensaje).join(' ')).toMatch(/CALLE no es el comienzo de la llave de DIRECCION \(RUT, TIPO\).*Sirve el lógico DIRL1/);
    const sinLogico = clasificarRelacion(crearRelacion('CLIENTES', 'DIRECCION', [{ origen: 'NOMBRES', destino: 'CALLE' }], 'usuario'), { ...catalogo, DIRL1: CLIENTL1 });
    expect(sinLogico.logicos).toEqual([]);
    expect(sinLogico.problemas.map((p) => p.mensaje).join(' ')).toMatch(/Use un lógico con esa llave o SQL/);
  });
  it('un archivo sin llave no tiene ruta de acceso', () => {
    const sinLlave = parsearTabla(fuente('     A          R RBIT', '     A            RUT           10S 0'), 'BITACORA.pf');
    const c = clasificarRelacion(rel('CLIENTES', 'BITACORA', ['RUT']), { ...catalogo, BITACORA: sinLlave });
    expect(c.acceso).toBe('sin-ruta');
    expect(c.problemas[0].mensaje).toMatch(/BITACORA no tiene llave/);
  });
  it('avisa si una llave llega con un campo fuera del comienzo de la llave', () => {
    const c = clasificarRelacion(
      crearRelacion('CLIENTES', 'DIRECCION', [par('RUT'), { origen: 'NOMBRES', destino: 'CALLE' }], 'usuario'),
      catalogo,
    );
    expect(c.acceso).toBe('llave-parcial');
    expect(c.problemas.some((p) => p.nivel === 'aviso' && /CALLE no es parte del comienzo de la llave/.test(p.mensaje))).toBe(true);
    expect(c.pares.map((p) => p.destino)).toEqual(['RUT', 'CALLE']);
  });

  describe('errores', () => {
    const errores = (r: ReturnType<typeof rel>, cat = catalogo) => clasificarRelacion(r, cat).problemas.filter((p) => p.nivel === 'error').map((p) => p.mensaje);
    it('archivos que no están abiertos, el mismo archivo y sin campos', () => {
      expect(errores(rel('MOVIM', 'NOEXISTE', ['RUT'])).join(' ')).toMatch(/NOEXISTE no está abierto en Tablas/);
      expect(errores(rel('MOVIM', 'MOVIM', ['RUT'])).join(' ')).toMatch(/consigo mismo/);
      expect(errores(rel('MOVIM', 'CLIENTES')).join(' ')).toMatch(/no tiene campos/);
    });
    it('campos que no existen o repetidos', () => {
      expect(errores(rel('MOVIM', 'CLIENTES', ['XX', 'RUT'])).join(' ')).toMatch(/XX no es un campo de MOVIM/);
      expect(errores(rel('MOVIM', 'CLIENTES', ['RUT'], ['CUENTA', 'RUT'])).join(' ')).toMatch(/RUT está dos veces/);
    });
    it('campos de distinta clase no se pueden comparar', () => {
      expect(errores(rel('MOVIM', 'DIRECCION', ['MONTO', 'TIPO'])).join(' ')).toMatch(/MOVIM\.MONTO es numérico y DIRECCION\.TIPO es alfanumérico/);
      expect(errores(rel('CLIENTES', 'MOVIM', ['NOMBRES', 'CUENTA'])).join(' ')).toMatch(/CLIENTES\.NOMBRES es alfanumérico y MOVIM\.CUENTA es numérico/);
      expect(errores(rel('CLIENTES', 'DIRECCION', ['DV', 'TIPO']))).toEqual([]);
    });
    it('el mismo tipo con distinto largo es solo un aviso', () => {
      const c = clasificarRelacion(rel('MOVIM', 'CLIENTES', ['CUENTA', 'RUT']), catalogo);
      expect(c.problemas.filter((p) => p.nivel === 'error')).toEqual([]);
      expect(c.problemas.some((p) => p.nivel === 'aviso' && /no tienen el mismo largo/.test(p.mensaje))).toBe(true);
      expect(c.acceso).toBe('llave');
    });
  });
});
describe('detectar las relaciones que ya existen', () => {
  const existentes = detectarExistentes(catalogo);
  const buscar = (fuente: string, origen: string, destino: string) => existentes.find((r) => r.fuente === fuente && r.origen === origen && r.destino === destino);

  it('la unión de un lógico (JFILE, JOIN y JFLD)', () => {
    expect(buscar('jfile', 'CLIENTES', 'DIRECCION')?.pares).toEqual([par('RUT')]);
  });
  it('un lógico y su físico, por la llave del lógico', () => {
    expect(buscar('pfile', 'CLIENTL1', 'CLIENTES')?.pares).toEqual([par('NOMBRES'), par('RUT')]);
    expect(buscar('pfile', 'DIRL1', 'DIRECCION')?.pares).toEqual([par('CALLE')]);
  });
  it('un campo con REFFLD a otro archivo abierto', () => {
    expect(buscar('reffld', 'ASIGNA', 'CLIENTES')?.pares).toEqual([par('RUT')]);
  });
  it('sin repetir, y los demás archivos no inventan relaciones', () => {
    expect(new Set(existentes.map((r) => r.id)).size).toBe(existentes.length);
    expect(existentes.filter((r) => r.origen === 'MOVIM')).toEqual([]);
  });
  it('JOIN con los nombres de los archivos en vez de sus números, y con biblioteca', () => {
    const nombres = parsearTabla(
      fuente(
        '     A          R RJOIN                     JFILE(LIB/CLIENTES LIB/MOVIM)',
        '     A          J                           JOIN(MOVIM CLIENTES)',
        '     A                                      JFLD(RUT RUT)',
        '     A                                      JFLD(CUENTA RUT)',
      ),
      'J2.lf',
    );
    const r = detectarExistentes({ ...catalogo, J2: nombres }).find((x) => x.fuente === 'jfile' && x.origen === 'MOVIM');
    expect(r).toMatchObject({ destino: 'CLIENTES', pares: [par('RUT'), par('CUENTA', 'RUT')] });
  });
  it('un JFLD sin JOIN en una unión de dos archivos se toma como el primero con el segundo', () => {
    const sinJoin = parsearTabla(fuente('     A          R RJOIN                     JFILE(CLIENTES MOVIM)', '     A          J', '     A                                      JFLD(RUT RUT)'), 'J3.lf');
    const r = detectarExistentes({ CLIENTES, MOVIM, J3: sinJoin }).find((x) => x.fuente === 'jfile');
    expect(r).toMatchObject({ origen: 'CLIENTES', destino: 'MOVIM' });
  });
});

describe('sugerir relaciones por los nombres de los campos', () => {
  const s = sugerirRelaciones(['CLIENTES', 'DIRECCION', 'MOVIM', 'NOABIERTO'], catalogo);
  const ids = s.map((x) => x.relacion.id);

  it('un archivo con la llave completa de otro, con el mismo nombre y tipo', () => {
    expect(ids).toContain('MOVIM>CLIENTES:RUT=RUT');
    expect(ids).toContain('DIRECCION>CLIENTES:RUT=RUT');
    expect(s.find((x) => x.relacion.id === 'MOVIM>CLIENTES:RUT=RUT')).toMatchObject({ puntaje: 100, motivo: 'MOVIM tiene la llave completa de CLIENTES (RUT).' });
  });
  it('con solo el comienzo de la llave, con menos puntaje', () => {
    const x = s.find((r) => r.relacion.id === 'CLIENTES>DIRECCION:RUT=RUT')!;
    expect(x.puntaje).toBeLessThan(100);
    expect(x.motivo).toBe('CLIENTES tiene el comienzo de la llave de DIRECCION (RUT de RUT, TIPO).');
  });
  it('no sugiere lo que no comparte llave ni archivos que no están abiertos', () => {
    expect(ids.some((i) => /CUENTA/.test(i))).toBe(false);
    expect(ids.some((i) => /NOABIERTO/.test(i))).toBe(false);
  });
  it('no sugiere un lógico con su físico (el DDS ya los une) y ordena de más a menos probable', () => {
    const con = sugerirRelaciones(['CLIENTES', 'CLIENTL1'], catalogo);
    expect(con).toEqual([]);
    expect(s.map((x) => x.puntaje)).toEqual([...s.map((x) => x.puntaje)].sort((a, b) => b - a));
  });
  it('un campo con el mismo nombre pero otro tipo no cuenta', () => {
    const texto = parsearTabla(fuente('     A          R RT', '     A            RUT           10A'), 'TEXTO.pf');
    expect(sugerirRelaciones(['TEXTO', 'CLIENTES'], { ...catalogo, TEXTO: texto }).some((x) => x.relacion.origen === 'TEXTO')).toBe(false);
  });
});

describe('relaciones guardadas', () => {
  const ahora = '2026-11-30T10:00:00.000Z';
  const r = rel('MOVIM', 'CLIENTES', ['RUT']);

  it('guarda una relación una sola vez', () => {
    const uno = guardarRelacion(catalogoRelacionesVacio(), r, ahora);
    expect(uno.relaciones).toEqual([{ ...r, fuente: 'usuario', usos: 0, creada: ahora, ultimoUso: null }]);
    expect(guardarRelacion(uno, rel('MOVIM', 'CLIENTES', ['RUT']), '2027-01-01T00:00:00.000Z')).toBe(uno);
  });
  it('no guarda una relación sin campos', () => {
    expect(() => guardarRelacion(catalogoRelacionesVacio(), rel('A', 'B'), ahora)).toThrow(/no tiene campos/);
  });
  it('cuenta los usos y guarda la relación si no estaba', () => {
    const usada = registrarUso(registrarUso(catalogoRelacionesVacio(), r, ahora), r, '2026-12-01T00:00:00.000Z');
    expect(usada.relaciones).toHaveLength(1);
    expect(usada.relaciones[0]).toMatchObject({ usos: 2, creada: ahora, ultimoUso: '2026-12-01T00:00:00.000Z' });
  });
  it('quita una relación por su id', () => {
    const uno = guardarRelacion(catalogoRelacionesVacio(), r, ahora);
    expect(quitarRelacion(uno, r.id).relaciones).toEqual([]);
    expect(quitarRelacion(uno, 'otra').relaciones).toHaveLength(1);
  });
  it('lo que se lee del disco se limpia: nombres inválidos, pares vacíos y repetidos', () => {
    expect(normalizarCatalogoRelaciones(null)).toEqual(catalogoRelacionesVacio());
    expect(normalizarCatalogoRelaciones({ relaciones: 'x' })).toEqual(catalogoRelacionesVacio());
    const sucio = {
      relaciones: [
        { origen: 'movim', destino: 'clientes', pares: [{ origen: 'rut', destino: 'rut' }, { origen: 'a b', destino: 'x' }, null], usos: 3, creada: ahora },
        { origen: 'MOVIM', destino: 'CLIENTES', pares: [{ origen: 'RUT', destino: 'RUT' }], usos: 7, ultimoUso: ahora },
        { origen: '1MAL', destino: 'CLIENTES', pares: [{ origen: 'RUT', destino: 'RUT' }] },
        { origen: 'A', destino: 'B', pares: [] },
        { origen: 'A', destino: 'B' },
        'texto',
        { origen: 'A', destino: 'B', pares: [{ origen: 'X', destino: 'Y' }], usos: -4, fuente: 'jfile' },
      ],
    };
    const n = normalizarCatalogoRelaciones(sucio).relaciones;
    expect(n.map((x) => x.id)).toEqual(['MOVIM>CLIENTES:RUT=RUT', 'A>B:X=Y']);
    expect(n[0]).toMatchObject({ usos: 7, ultimoUso: ahora, fuente: 'usuario' });
    expect(n[1]).toMatchObject({ usos: 0, creada: '', ultimoUso: null, fuente: 'usuario' });
  });
  it('no pasa de 500 relaciones al leer', () => {
    const muchas = Array.from({ length: 600 }, (_, i) => ({ origen: `A${i}`, destino: 'B', pares: [{ origen: 'X', destino: 'Y' }] }));
    expect(normalizarCatalogoRelaciones({ relaciones: muchas }).relaciones).toHaveLength(500);
  });
});

describe('relaciones entre los archivos elegidos', () => {
  const ahora = '2026-11-30T10:00:00.000Z';
  it('junta lo existente, lo guardado (lo más usado primero) y lo sugerido que falta', () => {
    let cat = guardarRelacion(catalogoRelacionesVacio(), rel('MOVIM', 'CLIENTES', ['RUT']), ahora);
    cat = registrarUso(cat, rel('DIRECCION', 'CLIENTES', ['RUT']), ahora);
    cat = registrarUso(cat, rel('DIRECCION', 'CLIENTES', ['RUT']), ahora);
    const r = relacionesEntre(['CLIENTES', 'DIRECCION', 'MOVIM'], catalogo, cat);
    expect(r.existentes.map((x) => x.id)).toContain('CLIENTES>DIRECCION:RUT=RUT');
    expect(r.guardadas.map((x) => x.id)).toEqual(['DIRECCION>CLIENTES:RUT=RUT', 'MOVIM>CLIENTES:RUT=RUT']);
    // Lo guardado y lo existente no se sugieren otra vez.
    const sugeridas = r.sugeridas.map((x) => x.relacion.id);
    expect(sugeridas).not.toContain('MOVIM>CLIENTES:RUT=RUT');
    expect(sugeridas).not.toContain('CLIENTES>DIRECCION:RUT=RUT');
    expect(sugeridas).toContain('MOVIM>DIRECCION:RUT=RUT');
  });
  it('solo las relaciones entre los archivos elegidos', () => {
    const cat = guardarRelacion(catalogoRelacionesVacio(), rel('MOVIM', 'CLIENTES', ['RUT']), ahora);
    const r = relacionesEntre(['CLIENTES', 'DIRECCION'], catalogo, cat);
    expect(r.guardadas).toEqual([]);
    expect(r.existentes.every((x) => ['CLIENTES', 'DIRECCION'].includes(x.origen) && ['CLIENTES', 'DIRECCION'].includes(x.destino))).toBe(true);
  });
});

describe('filtros de una relación', () => {
  const filtro = (en: 'origen' | 'destino', campo: string, operador: '=' | '<>' | '>' | '>=' | '<' | '<=', valor: string) => ({ en, campo, operador, valor });
  const con = (...filtros: ReturnType<typeof filtro>[]) => crearRelacion('CLIENTES', 'DIRECCION', [par('RUT')], 'usuario', filtros);
  const mensajes = (r: ReturnType<typeof con>, nivel: 'error' | 'aviso') => clasificarRelacion(r, catalogo).problemas.filter((p) => p.nivel === nivel).map((p) => p.mensaje);

  it('sin filtros la relación no tiene la propiedad y su id no cambia', () => {
    const r = rel('CLIENTES', 'DIRECCION', ['RUT']);
    expect('filtros' in r).toBe(false);
    expect(r.id).toBe('CLIENTES>DIRECCION:RUT=RUT');
  });
  it('con filtros el id cambia, no depende del orden y distingue valor, operador y archivo', () => {
    const a = con(filtro('destino', 'tipo', '=', 'P'), filtro('origen', 'DV', '<>', 'K'));
    const b = con(filtro('origen', 'dv', '<>', 'K'), filtro('destino', 'TIPO', '=', 'P'));
    expect(a.id).toBe(b.id);
    expect(a.id).not.toBe('CLIENTES>DIRECCION:RUT=RUT');
    expect(a.filtros).toEqual([filtro('destino', 'TIPO', '=', 'P'), filtro('origen', 'DV', '<>', 'K')]);
    expect(con(filtro('destino', 'TIPO', '=', 'P')).id).not.toBe(con(filtro('destino', 'TIPO', '=', 'Q')).id);
    expect(con(filtro('destino', 'TIPO', '=', 'P')).id).not.toBe(con(filtro('destino', 'TIPO', '<>', 'P')).id);
    expect(con(filtro('destino', 'TIPO', '=', 'P')).id).not.toBe(con(filtro('origen', 'TIPO', '=', 'P')).id);
  });
  it('invertir da vuelta archivos, pares y filtros, y volver a invertir da la misma relación', () => {
    const r = crearRelacion('MOVIM', 'CLIENTES', [{ origen: 'RUT', destino: 'RUT' }], 'usuario', [filtro('destino', 'DV', '=', 'K')]);
    const i = invertirRelacion(r);
    expect(i).toMatchObject({ origen: 'CLIENTES', destino: 'MOVIM', filtros: [filtro('origen', 'DV', '=', 'K')] });
    expect(invertirRelacion(i)).toEqual(r);
    expect(invertirRelacion(rel('A', 'B', ['X', 'Y'])).pares).toEqual([{ origen: 'Y', destino: 'X' }]);
  });
  it('conCambios cambia los pares o los filtros y recalcula el id', () => {
    const r = rel('CLIENTES', 'DIRECCION', ['RUT']);
    const c = conCambios(r, { filtros: [filtro('destino', 'TIPO', '=', 'P')] });
    expect(c.id).toBe(idRelacion('CLIENTES', 'DIRECCION', r.pares, c.filtros));
    expect(conCambios(c, { filtros: [] }).id).toBe(r.id);
    expect(conCambios(r, { pares: [par('RUT'), { origen: 'DV', destino: 'TIPO' }] }).pares).toHaveLength(2);
  });

  describe('validación', () => {
    it('un filtro bien armado no da problemas', () => {
      expect(clasificarRelacion(con(filtro('destino', 'TIPO', '=', 'P')), catalogo).problemas).toEqual([]);
      expect(mensajes(con(filtro('origen', 'NOMBRES', '>=', 'M')), 'error')).toEqual([]);
    });
    it('el campo tiene que existir en el archivo que se dice', () => {
      expect(mensajes(con(filtro('destino', 'NOMBRES', '=', 'X')), 'error').join(' ')).toMatch(/NOMBRES, que no es un campo de DIRECCION/);
      expect(mensajes(con(filtro('origen', 'TIPO', '=', 'X')), 'error').join(' ')).toMatch(/TIPO, que no es un campo de CLIENTES/);
    });
    it('un campo numérico pide un número', () => {
      expect(mensajes(crearRelacion('MOVIM', 'CLIENTES', [par('RUT')], 'usuario', [filtro('origen', 'MONTO', '>', 'mucho')]), 'error').join(' ')).toMatch(/MOVIM\.MONTO es numérico: el valor «mucho» tiene que ser un número/);
      expect(mensajes(crearRelacion('MOVIM', 'CLIENTES', [par('RUT')], 'usuario', [filtro('origen', 'MONTO', '>', '-1500.25')]), 'error')).toEqual([]);
    });
    it('sin valor, con caracteres de control o demasiado largo es un error; más largo que el campo es un aviso', () => {
      expect(mensajes(con(filtro('destino', 'TIPO', '=', '  ')), 'error').join(' ')).toMatch(/no tiene valor/);
      expect(mensajes(con(filtro('destino', 'TIPO', '=', 'a\nb')), 'error').join(' ')).toMatch(/caracteres de control/);
      expect(mensajes(con(filtro('destino', 'TIPO', '=', 'x'.repeat(61))), 'error').join(' ')).toMatch(/pasa de 60 caracteres/);
      expect(mensajes(con(filtro('destino', 'TIPO', '=', 'PP')), 'aviso').join(' ')).toMatch(/más caracteres \(2\) que DIRECCION\.TIPO \(1\)/);
    });
    it('un operador que no existe y demasiados filtros', () => {
      const malo = { ...con(filtro('destino', 'TIPO', '=', 'P')), filtros: [{ en: 'destino' as const, campo: 'TIPO', operador: 'LIKE' as never, valor: 'P' }] };
      expect(mensajes(malo, 'error').join(' ')).toMatch(/operador «LIKE»/);
      const muchos = con(...Array.from({ length: 9 }, (_, i) => filtro('destino', 'TIPO', '=', String(i))));
      expect(mensajes(muchos, 'error').join(' ')).toMatch(/más de 8 filtros/);
    });
  });

  describe('catálogo guardado', () => {
    const ahora = '2026-12-01T10:00:00.000Z';
    it('guarda la relación con sus filtros y distingue una con filtro de la misma sin él', () => {
      const sin = rel('CLIENTES', 'DIRECCION', ['RUT']);
      const con1 = con(filtro('destino', 'TIPO', '=', 'P'));
      const cat = guardarRelacion(guardarRelacion(catalogoRelacionesVacio(), sin, ahora), con1, ahora);
      expect(cat.relaciones).toHaveLength(2);
      expect(cat.relaciones.find((r) => r.id === con1.id)?.filtros).toEqual([filtro('destino', 'TIPO', '=', 'P')]);
      expect(registrarUso(cat, con1, ahora).relaciones.find((r) => r.id === con1.id)?.usos).toBe(1);
      expect(registrarUso(cat, con1, ahora).relaciones.find((r) => r.id === sin.id)?.usos).toBe(0);
    });
    it('al leer del disco descarta los filtros que no sirven y conserva los buenos', () => {
      const n = normalizarCatalogoRelaciones({
        relaciones: [
          {
            origen: 'CLIENTES',
            destino: 'DIRECCION',
            pares: [{ origen: 'RUT', destino: 'RUT' }],
            filtros: [
              { en: 'destino', campo: 'tipo', operador: '=', valor: 'P' },
              { en: 'otro', campo: 'TIPO', operador: '=', valor: 'P' },
              { en: 'destino', campo: 'TIPO', operador: 'LIKE', valor: 'P' },
              { en: 'destino', campo: 'TIPO', operador: '=', valor: 5 },
              { en: 'destino', campo: 'TIPO', operador: '=', valor: 'x'.repeat(61) },
              null,
            ],
          },
          { origen: 'A', destino: 'B', pares: [{ origen: 'X', destino: 'Y' }], filtros: 'no' },
        ],
      }).relaciones;
      expect(n[0].filtros).toEqual([filtro('destino', 'TIPO', '=', 'P')]);
      expect(n[0].id).toBe(con(filtro('destino', 'TIPO', '=', 'P')).id);
      expect('filtros' in n[1]).toBe(false);
    });
  });
});

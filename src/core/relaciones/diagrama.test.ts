import { describe, expect, it } from 'vitest';
import { ALTO_ENCABEZADO, ALTO_FILA, ALTO_PIE, ANCHO_CAJA, candidatasDe, clavePareja, disenarDiagrama, parejasDe, rotuloDe } from './diagrama';
import { relacionesEntre } from './detectar';
import { catalogoRelacionesVacio, guardarRelacion } from './guardadas';
import { crearRelacion } from './modelo';
import type { CatalogoTablas } from './modelo';
import { parsearTabla } from '../tablas/parserTabla';

const fuente = (...lineas: string[]) => `${lineas.join('\n')}\n`;
const CLIENTES = parsearTabla(
  fuente(
    '     A                                      UNIQUE',
    '     A          R RCLIENTE',
    '     A            RUT           10S 0',
    '     A            DV             1A',
    '     A            NOMBRES       30A',
    '     A            APEPAT        30A',
    '     A            APEMAT        30A',
    '     A            EMAIL        120A',
    '     A          K RUT',
  ),
  'CLIENTES.pf',
);
const DIRECCION = parsearTabla(
  fuente('     A          R RDIREC', '     A            RUT           10S 0', '     A            TIPO           1A', '     A            CALLE         40A', '     A          K RUT', '     A          K TIPO'),
  'DIRECCION.pf',
);
const MOVIM = parsearTabla(
  fuente('     A                                      UNIQUE', '     A          R RMOV', '     A            CUENTA         8S 0', '     A            RUT           10S 0', '     A            MONTO          9P 2', '     A          K CUENTA'),
  'MOVIM.pf',
);
const catalogo: CatalogoTablas = { CLIENTES, DIRECCION, MOVIM };
const rel = (o: string, d: string, campo = 'RUT', fuenteRel: 'usuario' | 'programa' = 'usuario') => crearRelacion(o, d, [{ origen: campo, destino: campo }], fuenteRel);
const ahora = '2026-12-01T10:00:00.000Z';

describe('elegir la relación de cada pareja de archivos', () => {
  it('una sola pareja por dos archivos, con la relación de más prioridad y las demás como otras', () => {
    const guardada = rel('MOVIM', 'CLIENTES');
    const deProgramas = rel('CLIENTES', 'MOVIM', 'DV');
    const entre = relacionesEntre(['CLIENTES', 'MOVIM'], catalogo, guardarRelacion(catalogoRelacionesVacio(), guardada, ahora), {
      aprendidas: [{ relacion: deProgramas, programas: ['P1', 'P2'], clasificacion: { cardinalidad: '1:N', acceso: 'sin-ruta', llaveUsada: [], pares: [], logicos: [], problemas: [] } }],
    });
    const parejas = parejasDe(candidatasDe(entre), catalogo);
    expect(parejas).toHaveLength(1);
    expect(parejas[0].clave).toBe('CLIENTES|MOVIM');
    expect(parejas[0].elegida).toMatchObject({ origen: 'guardada' });
    expect(parejas[0].elegida.relacion.id).toBe(guardada.id);
    expect(parejas[0].otras.map((o) => o.origen)).toEqual(['programa']);
  });

  it('lo que el usuario está armando manda sobre lo guardado', () => {
    const entre = relacionesEntre(['CLIENTES', 'MOVIM'], catalogo, guardarRelacion(catalogoRelacionesVacio(), rel('MOVIM', 'CLIENTES'), ahora));
    const trabajo = rel('CLIENTES', 'MOVIM', 'DV');
    const p = parejasDe(candidatasDe(entre, [trabajo]), catalogo)[0];
    expect(p.elegida.origen).toBe('trabajo');
    expect(p.elegida.relacion.id).toBe(trabajo.id);
    expect(p.otras.map((o) => o.origen)).toContain('guardada');
  });

  it('entre sugerencias, la que se lee por la llave completa gana a la que solo tiene el comienzo', () => {
    const p = parejasDe(candidatasDe(relacionesEntre(['CLIENTES', 'DIRECCION'], catalogo, catalogoRelacionesVacio())), catalogo);
    expect(p).toHaveLength(1);
    expect(p[0].elegida.origen).toBe('sugerida');
    expect(p[0].elegida.relacion.id).toBe('DIRECCION>CLIENTES:RUT=RUT');
    expect(p[0].clasificacion).toMatchObject({ cardinalidad: '1:1', acceso: 'llave' });
    expect(p[0].otras.map((o) => o.relacion.id)).toEqual(['CLIENTES>DIRECCION:RUT=RUT']);
  });

  it('no repite una relación que viene de dos lados, y una sin errores le gana a otra con errores', () => {
    const buena = rel('MOVIM', 'CLIENTES');
    const mala = crearRelacion('CLIENTES', 'MOVIM', [{ origen: 'NOMBRES', destino: 'CUENTA' }], 'usuario');
    const p = parejasDe(
      [
        { relacion: mala, origen: 'sugerida' },
        { relacion: buena, origen: 'sugerida' },
        { relacion: buena, origen: 'sugerida' },
      ],
      catalogo,
    );
    expect(p[0].elegida.relacion.id).toBe(buena.id);
    expect(p[0].otras).toHaveLength(1);
  });

  it('la relación del DDS de un lógico con su físico vale más que una referencia REFFLD', () => {
    const pfile = { ...rel('MOVIM', 'CLIENTES'), fuente: 'pfile' as const };
    const reffld = { ...rel('CLIENTES', 'MOVIM', 'DV'), fuente: 'reffld' as const };
    const p = parejasDe([{ relacion: reffld, origen: 'existente' }, { relacion: pfile, origen: 'existente' }], catalogo);
    expect(p[0].elegida.relacion.id).toBe(pfile.id);
  });

  it('la clave de la pareja no depende del orden', () => {
    expect(clavePareja('MOVIM', 'CLIENTES')).toBe('CLIENTES|MOVIM');
    expect(clavePareja('CLIENTES', 'MOVIM')).toBe('CLIENTES|MOVIM');
  });
});

describe('diseñar el diagrama', () => {
  const entre = relacionesEntre(['CLIENTES', 'DIRECCION', 'MOVIM'], catalogo, catalogoRelacionesVacio());
  const parejas = parejasDe(candidatasDe(entre), catalogo);
  const d = disenarDiagrama(['CLIENTES', 'DIRECCION', 'MOVIM'], catalogo, parejas);
  const caja = (a: string) => d.cajas.find((c) => c.archivo === a)!;

  it('una caja por archivo, con la llave y los campos relacionados, y los demás ocultos', () => {
    expect(d.cajas.map((c) => c.archivo).sort()).toEqual(['CLIENTES', 'DIRECCION', 'MOVIM']);
    expect(caja('CLIENTES').filas.map((f) => f.campo)).toEqual(['RUT']);
    expect(caja('CLIENTES')).toMatchObject({ total: 6, ocultos: 5, conPie: true, tipo: 'PF', expandida: false });
    expect(caja('DIRECCION').filas.map((f) => [f.campo, f.llave, f.relacionado])).toEqual([
      ['RUT', true, true],
      ['TIPO', true, false],
    ]);
    expect(caja('DIRECCION').conPie).toBe(true);
    expect(caja('CLIENTES').filas[0]).toMatchObject({ definicion: '10,0S', y: ALTO_ENCABEZADO + ALTO_FILA / 2 });
  });

  it('expandida muestra todos los campos en el orden del archivo, y la altura crece', () => {
    const e = disenarDiagrama(['CLIENTES', 'DIRECCION', 'MOVIM'], catalogo, parejas, { expandidos: new Set(['CLIENTES']) });
    const c = e.cajas.find((x) => x.archivo === 'CLIENTES')!;
    expect(c.filas.map((f) => f.campo)).toEqual(['RUT', 'DV', 'NOMBRES', 'APEPAT', 'APEMAT', 'EMAIL']);
    expect(c).toMatchObject({ ocultos: 0, expandida: true, conPie: true });
    expect(c.alto).toBe(ALTO_ENCABEZADO + 6 * ALTO_FILA + ALTO_PIE);
    expect(c.alto).toBeGreaterThan(caja('CLIENTES').alto);
    expect(c.filas.find((f) => f.campo === 'RUT')).toMatchObject({ llave: true, relacionado: true });
    expect(c.filas.find((f) => f.campo === 'DV')).toMatchObject({ llave: false, relacionado: false });
  });

  it('una caja sin campos de más no lleva «ver todos»', () => {
    const solo = disenarDiagrama(['MOVIM', 'CLIENTES'], { CLIENTES, MOVIM }, parejasDe(candidatasDe(relacionesEntre(['MOVIM', 'CLIENTES'], { CLIENTES, MOVIM }, catalogoRelacionesVacio())), { CLIENTES, MOVIM }));
    const m = solo.cajas.find((c) => c.archivo === 'MOVIM')!;
    // CUENTA es la llave y RUT está relacionado; MONTO queda oculto.
    expect(m.filas.map((f) => f.campo)).toEqual(['CUENTA', 'RUT']);
    expect(m.conPie).toBe(true);
  });

  it('las cajas se reparten en columnas sin montarse y la línea sale del lado que mira a la otra caja', () => {
    for (const a of d.cajas) for (const b of d.cajas) {
      if (a === b) continue;
      const seMontan = a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
      expect(seMontan, `${a.archivo} con ${b.archivo}`).toBe(false);
    }
    for (const l of d.lineas) {
      const r = l.pareja.elegida.relacion;
      const a = caja(r.origen);
      const b = caja(r.destino);
      const [x1, x2] = [l.desde.x, l.hasta.x];
      if (a.x < b.x) expect([x1, x2]).toEqual([a.x + a.ancho, b.x]);
      else if (b.x < a.x) expect([x1, x2]).toEqual([a.x, b.x + b.ancho]);
      expect(l.camino).toMatch(/^M [\d.-]+ [\d.-]+ C /);
    }
  });

  it('la línea parte de la fila del campo relacionado de cada caja', () => {
    const l = d.lineas.find((x) => x.clave === 'CLIENTES|DIRECCION')!;
    expect(l.desde.y).toBe(caja(l.pareja.elegida.relacion.origen).y + ALTO_ENCABEZADO + ALTO_FILA / 2);
    expect(l.hasta.y).toBe(caja(l.pareja.elegida.relacion.destino).y + ALTO_ENCABEZADO + ALTO_FILA / 2);
  });

  it('un rótulo con la cardinalidad y los campos, y el aviso de filtro', () => {
    const l = d.lineas.find((x) => x.clave === 'CLIENTES|DIRECCION')!;
    expect(l.rotulo).toBe('1:1 RUT');
    expect(l.medio.x).toBeGreaterThan(0);
    const conFiltro = crearRelacion('DIRECCION', 'CLIENTES', [{ origen: 'RUT', destino: 'RUT' }], 'usuario', [{ en: 'origen', campo: 'TIPO', operador: '=', valor: 'P' }]);
    const p = parejasDe([{ relacion: conFiltro, origen: 'trabajo' }], catalogo)[0];
    expect(rotuloDe(p)).toBe('1:1 RUT +filtro');
    // El campo del filtro también se ve en la caja aunque no sea de la llave de relación.
    const dd = disenarDiagrama(['DIRECCION', 'CLIENTES'], catalogo, [p]);
    expect(dd.cajas.find((c) => c.archivo === 'DIRECCION')!.filas.find((f) => f.campo === 'TIPO')).toMatchObject({ relacionado: true });
  });

  it('las posiciones que movió el usuario mandan, sin pasar de 0, y las cajas montadas en horizontal usan el mismo lado', () => {
    const m = disenarDiagrama(['CLIENTES', 'DIRECCION', 'MOVIM'], catalogo, parejas, { posiciones: { CLIENTES: { x: 100.4, y: 50 }, DIRECCION: { x: 120, y: 400 }, MOVIM: { x: -20, y: -5 } } });
    const c = m.cajas.find((x) => x.archivo === 'CLIENTES')!;
    expect([c.x, c.y]).toEqual([100, 50]);
    expect(m.cajas.find((x) => x.archivo === 'MOVIM')).toMatchObject({ x: 0, y: 0 });
    const l = m.lineas.find((x) => x.clave === 'CLIENTES|DIRECCION')!;
    // Las dos se ven de frente: las dos líneas salen por la derecha de cada caja (curva en C).
    // La relación elegida va de DIRECCION a CLIENTES.
    expect(l.pareja.elegida.relacion.origen).toBe('DIRECCION');
    expect(l.desde.x).toBe(120 + ANCHO_CAJA);
    expect(l.hasta.x).toBe(c.x + ANCHO_CAJA);
    expect(m.ancho).toBeGreaterThan(120 + ANCHO_CAJA);
    expect(m.alto).toBeGreaterThan(400);
  });

  it('una posición que no es un número se ignora y la caja queda donde estaba', () => {
    const m = disenarDiagrama(['CLIENTES', 'DIRECCION'], catalogo, parejas, { posiciones: { CLIENTES: { x: Number.NaN, y: 10 } } });
    expect(m.cajas.find((x) => x.archivo === 'CLIENTES')).toMatchObject({ x: 30, y: 30 });
  });

  it('un archivo que no está abierto no se dibuja ni deja líneas sueltas', () => {
    const x = disenarDiagrama(['CLIENTES', 'NOEXISTE'], catalogo, parejas);
    expect(x.cajas.map((c) => c.archivo)).toEqual(['CLIENTES']);
    expect(x.lineas).toEqual([]);
    expect(disenarDiagrama([], catalogo, [])).toMatchObject({ cajas: [], lineas: [] });
  });

  it('con más de cuatro archivos usa tres columnas', () => {
    const muchos: CatalogoTablas = {};
    for (const n of ['A1', 'A2', 'A3', 'A4', 'A5']) muchos[n] = MOVIM;
    const x = disenarDiagrama(Object.keys(muchos), muchos, []);
    expect(new Set(x.cajas.map((c) => c.x)).size).toBe(3);
  });
});

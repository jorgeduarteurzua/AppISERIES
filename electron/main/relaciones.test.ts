import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AlmacenRelaciones, registrarIpcRelaciones } from './relaciones';
import { catalogoRelacionesVacio, guardarRelacion } from '../../src/core/relaciones/guardadas';
import { crearRelacion } from '../../src/core/relaciones/modelo';

let carpeta: string;
let ruta: string;
beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), 'relaciones-'));
  ruta = join(carpeta, 'datos', 'relaciones.json');
});
afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

const ahora = '2026-11-30T10:00:00.000Z';
const relacion = (o: string, d: string, campo: string) => crearRelacion(o, d, [{ origen: campo, destino: campo }], 'usuario');
const conUna = () => guardarRelacion(catalogoRelacionesVacio(), relacion('MOVIM', 'CLIENTES', 'RUT'), ahora);

describe('AlmacenRelaciones', () => {
  it('sin archivo parte de un catálogo vacío', async () => {
    expect(await new AlmacenRelaciones(ruta).leer()).toEqual(catalogoRelacionesVacio());
  });

  it('guarda (creando la carpeta) y vuelve a leer lo mismo, también en otra instancia', async () => {
    const guardado = await new AlmacenRelaciones(ruta).guardar(conUna());
    expect(guardado.relaciones).toHaveLength(1);
    expect(JSON.parse(await readFile(ruta, 'utf-8')).relaciones[0].id).toBe('MOVIM>CLIENTES:RUT=RUT');
    expect(await new AlmacenRelaciones(ruta).leer()).toEqual(guardado);
  });

  it('un archivo dañado o con otra forma se trata como vacío', async () => {
    await new AlmacenRelaciones(ruta).guardar(conUna());
    await writeFile(ruta, '{ no es json', 'utf-8');
    expect(await new AlmacenRelaciones(ruta).leer()).toEqual(catalogoRelacionesVacio());
    await writeFile(ruta, JSON.stringify({ relaciones: [{ origen: 'X' }, 5] }), 'utf-8');
    expect((await new AlmacenRelaciones(ruta).leer()).relaciones).toEqual([]);
  });

  it('lo que se guarda se limpia antes de escribirlo', async () => {
    const r = await new AlmacenRelaciones(ruta).guardar({ relaciones: [{ origen: 'a', destino: 'b', pares: [{ origen: 'x', destino: 'y' }], usos: 2 }, { origen: '1', destino: 'b' }], extra: 'x' });
    expect(r.relaciones.map((x) => x.id)).toEqual(['A>B:X=Y']);
    expect(JSON.parse(await readFile(ruta, 'utf-8'))).toEqual(r);
  });

  it('dos guardados seguidos no se pisan: queda el último, completo', async () => {
    const almacen = new AlmacenRelaciones(ruta);
    const uno = conUna();
    const dos = guardarRelacion(uno, relacion('DIRECCION', 'CLIENTES', 'RUT'), ahora);
    await Promise.all([almacen.guardar(uno), almacen.guardar(dos), almacen.guardar(uno), almacen.guardar(dos)]);
    expect((await almacen.leer()).relaciones).toHaveLength(2);
  });
});

describe('canales de las relaciones', () => {
  const crear = () => {
    const canales = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
    registrarIpcRelaciones({ handle: (c, f) => void canales.set(c, f) }, new AlmacenRelaciones(ruta));
    return (canal: string, ...args: unknown[]) => canales.get(canal)!(null, ...args) as Promise<{ catalogo: { relaciones: unknown[] }; error: string | null }>;
  };

  it('registra leer y guardar', async () => {
    const llamar = crear();
    expect(await llamar('relaciones:leer')).toEqual({ catalogo: catalogoRelacionesVacio(), error: null });
    const r = await llamar('relaciones:guardar', conUna());
    expect(r.error).toBeNull();
    expect(r.catalogo.relaciones).toHaveLength(1);
    expect((await llamar('relaciones:leer')).catalogo.relaciones).toHaveLength(1);
  });

  it('con datos que no sirven guarda un catálogo vacío en vez de fallar', async () => {
    const llamar = crear();
    expect((await llamar('relaciones:guardar', 'cualquier cosa')).catalogo.relaciones).toEqual([]);
    expect((await llamar('relaciones:guardar', undefined)).error).toBeNull();
  });

  it('un error de escritura vuelve como texto, sin lanzar', async () => {
    // La «carpeta» es un archivo: no se puede crear el archivo dentro de ella.
    await writeFile(join(carpeta, 'datos'), 'x', 'utf-8');
    const r = await crear()('relaciones:guardar', conUna());
    expect(r.error).toEqual(expect.any(String));
    expect(r.catalogo.relaciones).toEqual([]);
  });
});

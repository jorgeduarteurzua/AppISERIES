// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogoRelacionesVacio } from '@core/relaciones/guardadas';
import { crearRelacion } from '@core/relaciones/modelo';
import { MAX_PROGRAMAS_A_LEER, olvidarProgramasLeidos, useRelaciones } from './storeRelaciones';

const rel = (o: string, d: string, campo = 'RUT') => crearRelacion(o, d, [{ origen: campo, destino: campo }], 'usuario');
const SQL = (a: string, b: string) => `       PROCEDURE DIVISION.\n           EXEC SQL SELECT 1 FROM ${a} X, ${b} Y WHERE X.RUT = Y.RUT END-EXEC.\n`;

let almacen: ReturnType<typeof catalogoRelacionesVacio>;
let api: { relaciones: { leer: ReturnType<typeof vi.fn>; guardar: ReturnType<typeof vi.fn> }; leerFuente: ReturnType<typeof vi.fn> };

beforeEach(() => {
  almacen = catalogoRelacionesVacio();
  olvidarProgramasLeidos();
  useRelaciones.setState(useRelaciones.getInitialState(), true);
  api = {
    relaciones: {
      leer: vi.fn(async () => ({ catalogo: almacen, error: null })),
      guardar: vi.fn(async (c) => {
        almacen = c;
        return { catalogo: c, error: null };
      }),
    },
    leerFuente: vi.fn(async (ruta: string) => (ruta.includes('P2') ? SQL('MOVIM', 'DIRECCION') : SQL('CLIENTES', 'MOVIM'))),
  };
  (window as unknown as { api: unknown }).api = api;
});

describe('relaciones guardadas', () => {
  it('lee el catálogo una sola vez', async () => {
    almacen = { version: 1, relaciones: [{ ...rel('A', 'B'), usos: 2, creada: '', ultimoUso: null }] };
    await useRelaciones.getState().cargar();
    await useRelaciones.getState().cargar();
    expect(api.relaciones.leer).toHaveBeenCalledTimes(1);
    expect(useRelaciones.getState()).toMatchObject({ cargadas: true, error: null });
    expect(useRelaciones.getState().guardadas.relaciones.map((r) => r.id)).toEqual(['A>B:RUT=RUT']);
  });

  it('guarda por el almacén y deja lo que devolvió', async () => {
    expect(await useRelaciones.getState().guardar(rel('MOVIM', 'CLIENTES'))).toBe(true);
    expect(api.relaciones.guardar).toHaveBeenCalledTimes(1);
    expect(almacen.relaciones.map((r) => r.id)).toEqual(['MOVIM>CLIENTES:RUT=RUT']);
    expect(useRelaciones.getState().guardadas.relaciones).toHaveLength(1);
    // La misma relación otra vez no se repite.
    await useRelaciones.getState().guardar(rel('MOVIM', 'CLIENTES'));
    expect(useRelaciones.getState().guardadas.relaciones).toHaveLength(1);
  });

  it('quita una relación y cuenta un uso', async () => {
    await useRelaciones.getState().guardar(rel('MOVIM', 'CLIENTES'));
    await useRelaciones.getState().registrarUso(rel('MOVIM', 'CLIENTES'));
    expect(useRelaciones.getState().guardadas.relaciones[0].usos).toBe(1);
    await useRelaciones.getState().quitar('MOVIM>CLIENTES:RUT=RUT');
    expect(useRelaciones.getState().guardadas.relaciones).toEqual([]);
    expect(almacen.relaciones).toEqual([]);
  });

  it('si el almacén falla avisa y no cambia lo que se ve', async () => {
    api.relaciones.guardar.mockResolvedValueOnce({ catalogo: catalogoRelacionesVacio(), error: 'disco lleno' });
    expect(await useRelaciones.getState().guardar(rel('MOVIM', 'CLIENTES'))).toBe(false);
    expect(useRelaciones.getState().error).toMatch(/No se pudieron guardar las relaciones: disco lleno/);
    expect(useRelaciones.getState().guardadas.relaciones).toEqual([]);
    api.relaciones.guardar.mockRejectedValueOnce(new Error('sin permiso'));
    expect(await useRelaciones.getState().guardar(rel('A', 'B'))).toBe(false);
    expect(useRelaciones.getState().error).toMatch(/sin permiso/);
    useRelaciones.getState().limpiarError();
    expect(useRelaciones.getState().error).toBeNull();
  });

  it('una relación sin campos no se guarda y avisa', async () => {
    expect(await useRelaciones.getState().guardar(crearRelacion('A', 'B', [], 'usuario'))).toBe(false);
    expect(useRelaciones.getState().error).toMatch(/no tiene campos/);
    expect(api.relaciones.guardar).not.toHaveBeenCalled();
  });

  it('un error al leer deja el catálogo vacío y avisa', async () => {
    api.relaciones.leer.mockResolvedValueOnce({ catalogo: catalogoRelacionesVacio(), error: 'dañado' });
    await useRelaciones.getState().cargar();
    expect(useRelaciones.getState()).toMatchObject({ cargadas: true });
    expect(useRelaciones.getState().error).toMatch(/No se pudieron leer las relaciones guardadas: dañado/);
  });

  it('sin almacén (pruebas o navegador) trabaja en memoria', async () => {
    (window as unknown as { api: unknown }).api = {};
    await useRelaciones.getState().cargar();
    expect(await useRelaciones.getState().guardar(rel('MOVIM', 'CLIENTES'))).toBe(true);
    expect(useRelaciones.getState().guardadas.relaciones).toHaveLength(1);
  });
});

describe('aprender de los programas de una carpeta', () => {
  const conocidos = new Set(['CLIENTES', 'MOVIM', 'DIRECCION']);
  const programas = [
    { nombre: 'P1.TXT', ruta: 'C:/q/P1.TXT', miembro: 'P1' },
    { nombre: 'P2.TXT', ruta: 'C:/q/P2.TXT', miembro: 'P2' },
  ];

  it('lee cada programa y deja qué archivos usa y cómo los une', async () => {
    await useRelaciones.getState().aprender('C:/q', programas, conocidos);
    const s = useRelaciones.getState();
    expect(s).toMatchObject({ aprendiendo: false, carpetaAprendida: 'C:/q', omitidos: 0 });
    expect(s.usos.map((u) => u.programa)).toEqual(['P1', 'P2']);
    expect(s.usos[0].uniones.map((r) => r.id)).toEqual(['CLIENTES>MOVIM:RUT=RUT']);
    expect(s.usos[1].sql.sort()).toEqual(['DIRECCION', 'MOVIM']);
  });

  it('no vuelve a leer lo que ya leyó, y recalcula con otros archivos conocidos', async () => {
    await useRelaciones.getState().aprender('C:/q', programas, conocidos);
    await useRelaciones.getState().aprender('C:/q', programas, new Set(['CLIENTES', 'MOVIM']));
    expect(api.leerFuente).toHaveBeenCalledTimes(2);
    expect(useRelaciones.getState().usos[1].sql).toEqual(['MOVIM']);
  });

  it('un programa que no se puede leer no impide aprender de los demás', async () => {
    api.leerFuente.mockImplementation(async (ruta: string) => {
      if (ruta.includes('P1')) throw new Error('bloqueado');
      return SQL('CLIENTES', 'MOVIM');
    });
    await useRelaciones.getState().aprender('C:/q', programas, conocidos);
    expect(useRelaciones.getState().usos.map((u) => u.programa)).toEqual(['P2']);
  });

  it('con demasiados programas lee los primeros y cuenta los omitidos', async () => {
    const muchos = Array.from({ length: MAX_PROGRAMAS_A_LEER + 25 }, (_, i) => ({ nombre: `P${i}.TXT`, ruta: `C:/q/X${i}.TXT`, miembro: `X${i}` }));
    await useRelaciones.getState().aprender('C:/q', muchos, conocidos);
    expect(api.leerFuente).toHaveBeenCalledTimes(MAX_PROGRAMAS_A_LEER);
    expect(useRelaciones.getState()).toMatchObject({ omitidos: 25 });
    expect(useRelaciones.getState().usos).toHaveLength(MAX_PROGRAMAS_A_LEER);
  });

  it('una lectura vieja no pisa a una más nueva', async () => {
    let soltar: () => void = () => undefined;
    api.leerFuente.mockImplementationOnce(() => new Promise<string>((r) => (soltar = () => r(SQL('CLIENTES', 'MOVIM')))));
    const vieja = useRelaciones.getState().aprender('C:/vieja', [programas[0]], conocidos);
    await useRelaciones.getState().aprender('C:/nueva', [programas[1]], conocidos);
    soltar();
    await vieja;
    expect(useRelaciones.getState().carpetaAprendida).toBe('C:/nueva');
    expect(useRelaciones.getState().usos.map((u) => u.programa)).toEqual(['P2']);
  });
});

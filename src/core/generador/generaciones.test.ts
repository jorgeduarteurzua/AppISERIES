import { describe, expect, it } from 'vitest';
import { generacionDe, generacionesVacias, guardarGeneracion, normalizarGeneraciones, quitarGeneracion } from './generaciones';

const base = {
  miembro: 'pedidos',
  tipo: 'SQLCBL',
  autor: 'Jorge',
  bibliotecaDatos: 'MILIB',
  archivos: [
    { nombre: 'clientes', modo: 'sql' as const },
    { nombre: 'PEDIDOS', modo: 'nativo' as const },
  ],
  relaciones: [{ id: 'x', origen: 'CLIENTES', destino: 'PEDIDOS', pares: [{ origen: 'CODCLI', destino: 'CODCLI' }], fuente: 'usuario' as const }],
};

describe('cómo se generó cada programa', () => {
  it('guarda en mayúsculas y reemplaza el del mismo miembro', () => {
    let c = guardarGeneracion(generacionesVacias(), base, '2026-11-06T00:00:00.000Z');
    c = guardarGeneracion(c, { ...base, tipo: 'CBL' }, '2026-11-07T00:00:00.000Z');
    expect(c.programas).toHaveLength(1);
    const g = generacionDe(c, 'PEDIDOS')!;
    expect(g.tipo).toBe('CBL');
    expect(g.archivos.map((a) => a.nombre)).toEqual(['CLIENTES', 'PEDIDOS']);
    expect(g.relaciones[0]).toMatchObject({ origen: 'CLIENTES', destino: 'PEDIDOS' });
    expect(g.actualizada).toBe('2026-11-07T00:00:00.000Z');
  });

  it('quita la de un miembro', () => {
    const c = guardarGeneracion(generacionesVacias(), base, 'ahora');
    expect(quitarGeneracion(c, 'pedidos').programas).toEqual([]);
  });

  it('descarta lo que no sirve al leerlo del disco', () => {
    expect(normalizarGeneraciones(null)).toEqual(generacionesVacias());
    const c = normalizarGeneraciones({
      programas: [
        { miembro: 'MALO NOMBRE', archivos: [{ nombre: 'A', modo: 'sql' }] },
        { miembro: 'SINARCH', archivos: [] },
        { miembro: 'BUENO', tipo: 'CBL', archivos: [{ nombre: 'A', modo: 'raro' }, { nombre: 'A', modo: 'sql' }, { nombre: 'x y', modo: 'sql' }], relaciones: 'no' },
      ],
    });
    expect(c.programas.map((p) => p.miembro)).toEqual(['BUENO']);
    expect(c.programas[0].archivos).toEqual([{ nombre: 'A', modo: 'sql' }]);
    expect(c.programas[0].relaciones).toEqual([]);
  });
});

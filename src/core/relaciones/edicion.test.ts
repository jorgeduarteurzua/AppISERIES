import { describe, expect, it } from 'vitest';
import { agregarFiltro, comoDelUsuario, quitarFiltro, quitarPar, unirCampos } from './edicion';
import { crearRelacion } from './modelo';

const base = crearRelacion('MOVIM', 'CLIENTES', [{ origen: 'RUT', destino: 'RUT' }], 'programa');
const f = (campo: string, valor: string, en: 'origen' | 'destino' = 'destino') => ({ en, campo, operador: '=' as const, valor });

describe('unir campos', () => {
  it('sin relación crea una con el primer archivo como origen', () => {
    const r = unirCampos(null, { archivo: 'movim', campo: 'rut' }, { archivo: 'CLIENTES', campo: 'RUT' });
    expect(r).toMatchObject({ origen: 'MOVIM', destino: 'CLIENTES', fuente: 'usuario', pares: [{ origen: 'RUT', destino: 'RUT' }] });
    expect(r.id).toBe('MOVIM>CLIENTES:RUT=RUT');
  });
  it('agrega el par a una relación existente, en la dirección de la relación, vengan los clics en el orden que vengan', () => {
    const directa = unirCampos(base, { archivo: 'MOVIM', campo: 'MONTO' }, { archivo: 'CLIENTES', campo: 'SALDO' });
    const alReves = unirCampos(base, { archivo: 'CLIENTES', campo: 'SALDO' }, { archivo: 'MOVIM', campo: 'MONTO' });
    expect(directa.pares).toEqual([{ origen: 'RUT', destino: 'RUT' }, { origen: 'MONTO', destino: 'SALDO' }]);
    expect(alReves.id).toBe(directa.id);
    expect(directa.fuente).toBe('usuario');
    expect(base.pares).toHaveLength(1);
  });
  it('rechaza el mismo archivo, otros archivos y un par repetido', () => {
    expect(() => unirCampos(null, { archivo: 'A', campo: 'X' }, { archivo: 'a', campo: 'Y' })).toThrow(/dos archivos distintos/);
    expect(() => unirCampos(base, { archivo: 'A', campo: 'X' }, { archivo: 'B', campo: 'Y' })).toThrow(/entre MOVIM y CLIENTES/);
    expect(() => unirCampos(base, { archivo: 'CLIENTES', campo: 'rut' }, { archivo: 'MOVIM', campo: 'RUT' })).toThrow(/ya está en la relación/);
  });
});

describe('quitar un par', () => {
  const dos = unirCampos(base, { archivo: 'MOVIM', campo: 'MONTO' }, { archivo: 'CLIENTES', campo: 'SALDO' });
  it('quita el elegido y cambia el id', () => {
    const r = quitarPar(dos, 0);
    expect(r.pares).toEqual([{ origen: 'MONTO', destino: 'SALDO' }]);
    expect(r.id).not.toBe(dos.id);
  });
  it('no deja la relación sin campos y rechaza un par que no existe', () => {
    expect(() => quitarPar(base, 0)).toThrow(/al menos un par/);
    expect(() => quitarPar(dos, 5)).toThrow(/no existe/);
  });
});

describe('filtros', () => {
  it('agrega y quita, y la relación sin filtros vuelve a su id', () => {
    const con = agregarFiltro(base, f('dv', 'K'));
    expect(con.filtros).toEqual([f('DV', 'K')]);
    expect(con.id).not.toBe(base.id);
    expect(con.fuente).toBe('usuario');
    const sin = quitarFiltro(con, 0);
    expect('filtros' in sin).toBe(false);
    expect(sin.id).toBe(base.id);
  });
  it('rechaza uno repetido, uno que no existe y más del máximo', () => {
    const con = agregarFiltro(base, f('DV', 'K'));
    expect(() => agregarFiltro(con, f('dv', 'K'))).toThrow(/ya está en la relación/);
    expect(() => quitarFiltro(con, 3)).toThrow(/no existe/);
    let r = base;
    for (let i = 0; i < 8; i++) r = agregarFiltro(r, f('DV', String(i)));
    expect(() => agregarFiltro(r, f('DV', 'otro'))).toThrow(/hasta 8 filtros/);
  });
  it('una relación de otro origen pasa a ser del usuario sin cambiar su id', () => {
    const u = comoDelUsuario(base);
    expect(u.fuente).toBe('usuario');
    expect(u.id).toBe(base.id);
  });
});

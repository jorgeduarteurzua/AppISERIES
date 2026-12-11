import { describe, expect, it } from 'vitest';
import { CAMPOS_SISTEMA, TIPOS_CAMPO_SISTEMA, agregarCampoSistema, agregarRegistro, crearPantalla } from './operaciones';
import { validar } from './validacion';
import { generarDspf } from '../generador/generadorDspf';
import { parsearDspf } from '../parser/parserDspf';
import type { Campo } from '../modelo/pantalla';

function conCampos() {
  let p = crearPantalla('PANT1');
  const reg = p.registros[0];
  let fila = 1;
  for (const tipo of TIPOS_CAMPO_SISTEMA) {
    p = agregarCampoSistema(p, reg.id, tipo, fila++, 60).pantalla;
  }
  return { p, regId: reg.id };
}

describe('campos del sistema en el editor', () => {
  it('DATE, TIME, USER y SYSNAME quedan como campos del sistema, de salida y con su keyword', () => {
    const { p, regId } = conCampos();
    const campos = p.registros.find((r) => r.id === regId)!.elementos.filter((e): e is Campo => e.tipo === 'campo');
    expect(campos.map((c) => c.nombre)).toEqual(['DATE', 'TIME', 'USER', 'SYSNAME']);
    for (const c of campos) {
      expect(c).toMatchObject({ sistema: true, uso: 'salida', referencia: false });
      expect(c.keywords.map((k) => k.nombre)).toEqual([c.nombre]);
      expect(c.longitud).toBe(CAMPOS_SISTEMA[c.nombre as keyof typeof CAMPOS_SISTEMA]);
    }
  });

  it('en el DDS salen como la keyword, sin nombre y sin asterisco, y se leen igual', () => {
    const { p } = conCampos();
    const dds = generarDspf(p);
    for (const [i, t] of TIPOS_CAMPO_SISTEMA.entries()) {
      expect(dds).toMatch(new RegExp(`^ {5}A {2,}${i + 1} 60${t}$`, 'm'));
      expect(dds).not.toContain(`*${t}`);
    }
    expect(generarDspf(parsearDspf(dds, 'PANT1'))).toBe(dds);
    const vuelta = parsearDspf(dds, 'PANT1');
    expect(vuelta.registros[0].elementos.filter((e) => e.tipo === 'campo' && e.sistema)).toHaveLength(4);
  });

  it('la pantalla valida sin errores y un campo del sistema sin keyword es un error', () => {
    const { p } = conCampos();
    expect(validar(p).filter((x) => x.nivel === 'error')).toEqual([]);
    const roto = structuredClone(p);
    (roto.registros[0].elementos[0] as Campo).keywords = [];
    expect(validar(roto).some((x) => x.nivel === 'error' && /campo del sistema necesita la keyword/.test(x.mensaje))).toBe(true);
  });

  it('se pueden poner en cualquier formato, también en el control de un subfile', () => {
    const base = agregarRegistro(crearPantalla('PANT1'), { tipo: 'subfile', nombre: 'WS01', nombreControl: 'WC01' }).pantalla;
    const ctl = base.registros.find((r) => r.nombre === 'WC01')!;
    const p = agregarCampoSistema(base, ctl.id, 'DATE', 1, 72).pantalla;
    expect(generarDspf(p)).toMatch(/ 1 72DATE/);
    expect(validar(p).filter((x) => x.nivel === 'error')).toEqual([]);
  });

  it('rechaza un tipo que no es del sistema y no cambia la pantalla original', () => {
    const p = crearPantalla('PANT1');
    expect(() => agregarCampoSistema(p, p.registros[0].id, 'FECHA' as never, 1, 1)).toThrow(/no es un campo del sistema/);
    agregarCampoSistema(p, p.registros[0].id, 'DATE', 1, 1);
    expect(p.registros[0].elementos).toHaveLength(0);
  });
});

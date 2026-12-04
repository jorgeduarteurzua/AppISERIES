/**
 * Las relaciones con los fuentes reales: los archivos de QDDSSRC y los programas de QCBLSRC.
 * Esas carpetas no están en el repositorio (ver .gitignore): sin ellas estas pruebas se saltan.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import iconv from 'iconv-lite';
import { describe, expect, it } from 'vitest';
import { clasificarRelacion } from './clasificar';
import { detectarExistentes, relacionesEntre, sugerirRelaciones } from './detectar';
import { catalogoRelacionesVacio, guardarRelacion } from './guardadas';
import type { CatalogoTablas } from './modelo';
import { analizarPrograma, archivosJuntos, relacionesDeProgramas } from './programas';
import type { UsoPrograma } from './programas';
import { nombreArchivoTabla } from '../tablas/modelo';
import { parsearTabla } from '../tablas/parserTabla';
import { dirFuentesProgramas, dirFuentesTablas } from '../tablas/fuentesPrueba';

const hayFuentes = existsSync(dirFuentesTablas) && existsSync(dirFuentesProgramas);
const leer = (dir: string, f: string) => iconv.decode(readFileSync(join(dir, f)), 'windows-1252');

describe.skipIf(!hayFuentes)('relaciones con los fuentes reales (QDDSSRC y QCBLSRC)', () => {
  const catalogo: CatalogoTablas = {};
  const usos: UsoPrograma[] = [];
  if (hayFuentes) {
    for (const f of readdirSync(dirFuentesTablas).filter((n) => /\.(txt|pf|lf)$/i.test(n))) {
      catalogo[nombreArchivoTabla(f)] = parsearTabla(leer(dirFuentesTablas, f), f);
    }
    const conocidos = new Set(Object.keys(catalogo));
    for (const f of readdirSync(dirFuentesProgramas).filter((n) => /\.txt$/i.test(n))) {
      usos.push(analizarPrograma(f.replace(/^GXCPSMI_QCBLSRC_\d+_\d+_/, '').replace(/\.TXT$/i, ''), leer(dirFuentesProgramas, f), conocidos));
    }
  }
  const aprendidas = relacionesDeProgramas(usos, catalogo);
  const juntos = archivosJuntos(usos);
  const uso = (programa: string) => usos.find((u) => u.programa === programa)!;

  it('lee un programa: archivos nativos, pantalla y SQL', () => {
    const u = uso('ASQRY24');
    expect(u.nativos.sort()).toEqual(['ASQRY24F', 'ASQRY25F', 'ASQRY26F', 'ASQRY37F']);
    expect(u.pantallas).toContain('ASQRY20D');
    expect(u.sql).toEqual(expect.arrayContaining(['ASQRY23F', 'ASQRY24F', 'ASQRY36F']));
    // Lo que no es un archivo de Tablas (ARCBAS, ARCMARCAR) no cuenta.
    expect(u.sql).not.toContain('ARCBAS');
  });

  it('detecta los lógicos y sus físicos (no hay uniones JFILE ni REFFLD entre archivos en estos fuentes)', () => {
    const ex = detectarExistentes(catalogo);
    expect(ex.filter((r) => r.fuente === 'pfile').map((r) => r.id).sort()).toEqual([
      'ASQRY01L>ASQRY01F:WHFILE=WHFILE+WHFLDI=WHFLDI',
      'ASQRY27L01>ASQRY27F:FECPRO1=FECPRO1+HORPRO1=HORPRO1+NOMCONS=NOMCONS+SECEJE=SECEJE+USRPRO=USRPRO',
      'ISMIPRU0>SMIPRU00:SMICOD=SMICOD',
    ]);
    expect(ex.filter((r) => r.fuente === 'jfile' || r.fuente === 'reffld')).toEqual([]);
  });

  it('aprende de los programas las uniones con alias, también las que arma un STRING', () => {
    const ids = aprendidas.map((a) => a.relacion.id);
    // ASQRY25 y ASQRY30: A.NOMCONS = B.NOMCONS entre dos archivos con la misma llave.
    const consultas = aprendidas.find((a) => a.relacion.id === 'ASQRY23F>ASQRY25F:NOMCONS=NOMCONS')!;
    expect(consultas.programas).toEqual(expect.arrayContaining(['ASQRY25', 'ASQRY30']));
    expect(consultas.clasificacion).toMatchObject({ cardinalidad: '1:1', acceso: 'llave' });
    // ASQRY23 arma el SQL con STRING: B.NOMFIL = A.WHFILE y B.NOMFLD = A.WHFLDI van en la misma relación.
    expect(ids).toContain('ASQRY36F>ASQRY01F:NOMFIL=WHFILE+NOMFLD=WHFLDI');
    // INSHEAD: FROM GXDBSMI/ASQRY01F A, GXDBSMI/ASQRY28F B, GXDBSMI/ASQRY41F C ... A.WHFLDI = C.NOMFLD.
    expect(aprendidas.find((a) => a.relacion.id === 'ASQRY01F>ASQRY41F:WHFLDI=NOMFLD')?.programas).toEqual(expect.arrayContaining(['INSHEAD']));
    expect(aprendidas.length).toBeGreaterThanOrEqual(15);
  });

  it('todas las uniones aprendidas se pueden revisar y ninguna tiene errores de campos', () => {
    for (const a of aprendidas) {
      const errores = a.clasificacion.problemas.filter((p) => p.nivel === 'error').map((p) => p.mensaje);
      expect(errores, a.relacion.id).toEqual([]);
    }
  });

  it('elige la dirección que se lee por la llave del destino', () => {
    // ASQRY25 escribe A.NOMARC = B.WHFILE: WHFILE es la llave de ASQRY02F, no de ASQRY24F.
    const r = aprendidas.find((a) => a.relacion.id === 'ASQRY24F>ASQRY02F:NOMARC=WHFILE')!;
    expect(r.clasificacion).toMatchObject({ acceso: 'llave', llaveUsada: ['WHFILE'] });
    expect(r.programas).toEqual(expect.arrayContaining(['ASQRY25']));
  });

  it('los archivos que se usan juntos en muchos programas', () => {
    expect(juntos.get('ASQRY23F|ASQRY24F')!.length).toBeGreaterThanOrEqual(10);
    expect(juntos.get('ASQRY23F|ASQRY25F')).toEqual(expect.arrayContaining(['ASQRY24', 'ASQRY25', 'ASQRY30']));
  });

  it('sugiere por la llave NOMCONS y pone primero lo que los programas usan juntos', () => {
    const elegidos = ['ASQRY23F', 'ASQRY24F', 'ASQRY25F', 'ASQRY26F', 'ASQRY28F'];
    const s = sugerirRelaciones(elegidos, catalogo, juntos);
    expect(s[0].puntaje).toBeGreaterThan(100);
    expect(s[0].motivo).toMatch(/Se usan juntos en \d+ programas \(/);
    expect(s.every((x) => x.relacion.pares.every((p) => p.origen === p.destino))).toBe(true);
    // Sin los programas, las mismas sugerencias salen con menos puntaje.
    const sin = sugerirRelaciones(elegidos, catalogo);
    expect(sin.map((x) => x.relacion.id).sort()).toEqual(s.map((x) => x.relacion.id).sort());
    expect(sin.find((x) => x.relacion.id === s[0].relacion.id)!.puntaje).toBeLessThan(s[0].puntaje);
  });

  it('para ASQRY23F, ASQRY25F y ASQRY38F junta lo aprendido, lo guardado y lo sugerido sin repetir', () => {
    const elegidos = ['ASQRY23F', 'ASQRY25F', 'ASQRY38F'];
    const guardadas = guardarRelacion(
      catalogoRelacionesVacio(),
      aprendidas.find((a) => a.relacion.id === 'ASQRY38F>ASQRY23F:NOMCONS=NOMCONS')!.relacion,
      '2026-11-30T10:00:00.000Z',
    );
    const r = relacionesEntre(elegidos, catalogo, guardadas, { aprendidas, juntos });
    expect(r.guardadas.map((x) => x.id)).toEqual(['ASQRY38F>ASQRY23F:NOMCONS=NOMCONS']);
    expect(r.deProgramas.map((x) => x.relacion.id)).toContain('ASQRY23F>ASQRY25F:NOMCONS=NOMCONS');
    expect(r.deProgramas.map((x) => x.relacion.id)).not.toContain('ASQRY38F>ASQRY23F:NOMCONS=NOMCONS');
    const todas = [...r.existentes.map((x) => x.id), ...r.guardadas.map((x) => x.id), ...r.deProgramas.map((x) => x.relacion.id), ...r.sugeridas.map((x) => x.relacion.id)];
    expect(new Set(todas).size).toBe(todas.length);
  });

  it('una relación entre archivos sin campos en común se rechaza con un motivo', () => {
    const c = clasificarRelacion({ id: 'x', origen: 'ASQRY23F', destino: 'ASQRY02F', pares: [{ origen: 'NOMCONS', destino: 'NOEXISTE' }], fuente: 'usuario' }, catalogo);
    expect(c.problemas.map((p) => p.mensaje)).toEqual(['NOEXISTE no es un campo de ASQRY02F.']);
  });
});

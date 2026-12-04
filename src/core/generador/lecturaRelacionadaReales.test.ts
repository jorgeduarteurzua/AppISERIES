/**
 * La lectura relacionada con los fuentes reales (QDDSSRC y QCBLSRC): cada relación aprendida de los
 * programas se genera en nativo y en SQL. Esas carpetas no están en el repositorio (ver .gitignore):
 * sin ellas estas pruebas se saltan.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import iconv from 'iconv-lite';
import { describe, expect, it } from 'vitest';
import { clasificarRelacion } from '../relaciones/clasificar';
import type { CatalogoTablas, Relacion } from '../relaciones/modelo';
import { analizarPrograma, relacionesDeProgramas } from '../relaciones/programas';
import type { UsoPrograma } from '../relaciones/programas';
import { nombreArchivoTabla } from '../tablas/modelo';
import { parsearTabla } from '../tablas/parserTabla';
import { dirFuentesProgramas, dirFuentesTablas } from '../tablas/fuentesPrueba';
import { generarProgramaConArchivos } from './programaConArchivos';
import type { ModoArchivo } from './accesoArchivos';

const hayFuentes = existsSync(dirFuentesTablas) && existsSync(dirFuentesProgramas);
const leer = (dir: string, f: string) => iconv.decode(readFileSync(join(dir, f)), 'windows-1252');

describe.skipIf(!hayFuentes)('lectura relacionada con los fuentes reales', () => {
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
  const aprendidas: Relacion[] = relacionesDeProgramas(usos, catalogo).map((a) => a.relacion);
  const generables = aprendidas.filter((r) => !clasificarRelacion(r, catalogo).problemas.some((p) => p.nivel === 'error'));
  const resolverArchivo = (n: string) => catalogo[n.toUpperCase()] ?? null;

  const generar = (r: Relacion, modo: ModoArchivo) =>
    generarProgramaConArchivos({
      nombrePrograma: 'PRUEBA',
      tipo: 'SQLCBL',
      autor: 'x',
      archivos: [r.origen, r.destino].map((n) => ({ nombre: n, tabla: catalogo[n], modo })),
      resolverArchivo,
      bibliotecaDatos: 'MILIB',
      catalogo,
      relaciones: [r],
    });

  it('hay relaciones aprendidas para probar', () => {
    expect(generables.length).toBeGreaterThan(5);
  });

  for (const modo of ['nativo', 'sql'] as const) {
    it(`todas se generan en ${modo} sin pasar de la columna 72 y con párrafos de hasta 30 caracteres`, () => {
      const problemas: string[] = [];
      for (const r of generables) {
        try {
          const { cobol } = generar(r, modo);
          for (const l of cobol.split('\n')) if (l.length > 72) problemas.push(`${r.id}: ${l}`);
          for (const m of cobol.matchAll(/^ {7}([A-Z0-9$#@-]+)\.$/gm)) if (m[1].length > 30) problemas.push(`${r.id}: nombre largo ${m[1]}`);
          if (!/-DE-/.test(cobol)) problemas.push(`${r.id}: no hay párrafo de lectura relacionada`);
        } catch (e) {
          problemas.push(`${r.id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      expect(problemas).toEqual([]);
    });
  }
});

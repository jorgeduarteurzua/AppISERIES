/**
 * Relaciones que ya existen en los archivos y relaciones que se pueden sugerir.
 *
 * Existentes (se leen del DDS de los archivos abiertos en Tablas):
 *  - JFILE y JFLD: la unión de un lógico (JOIN, JFLD(campo1 campo2)).
 *  - PFILE: un lógico y su físico, por los campos de la llave del lógico.
 *  - REFFLD: un campo que toma su definición de otro archivo. Es una referencia, no siempre un enlace
 *    de datos: se dibuja distinta y no se sugiere para generar código.
 * Sugeridas: los campos de la llave de un archivo que otro tiene con el mismo nombre y tipo.
 */
import { archivoDeReferenciaTabla } from './reffld';
import { camposPorNombre, claseDeDato, llaveDelArchivo } from './clasificar';
import { camposDe, llavesDe, parametroDe, tipoDeTabla } from '../tablas/modelo';
import type { Tabla } from '../tablas/modelo';
import { crearRelacion, nombreSinBiblioteca } from './modelo';
import type { CatalogoTablas, ParCampos, Relacion } from './modelo';
import type { CatalogoRelaciones, RelacionGuardada } from './guardadas';
import { clavePar } from './programas';
import type { RelacionAprendida } from './programas';

const palabras = (texto: string): string[] => texto.trim().split(/[\s,]+/).filter((x) => x !== '');

/** Junta los pares de varias líneas en una relación por cada (origen, destino). */
function agrupar(partes: Array<{ origen: string; destino: string; par: ParCampos }>, fuente: Relacion['fuente']): Relacion[] {
  const porClave = new Map<string, { origen: string; destino: string; pares: ParCampos[] }>();
  for (const p of partes) {
    const k = `${p.origen}>${p.destino}`;
    const g = porClave.get(k) ?? { origen: p.origen, destino: p.destino, pares: [] };
    if (!g.pares.some((x) => x.origen === p.par.origen.toUpperCase() && x.destino === p.par.destino.toUpperCase())) {
      g.pares.push({ origen: p.par.origen.toUpperCase(), destino: p.par.destino.toUpperCase() });
    }
    porClave.set(k, g);
  }
  return [...porClave.values()].map((g) => crearRelacion(g.origen, g.destino, g.pares, fuente));
}

/** Uniones de los lógicos con JFILE: JOIN dice qué dos archivos se unen y cada JFLD, qué campos. */
function deJfile(catalogo: CatalogoTablas): Relacion[] {
  const partes: Array<{ origen: string; destino: string; par: ParCampos }> = [];
  for (const tabla of Object.values(catalogo)) {
    for (const r of tabla.registros) {
      const jfile = parametroDe(r.keywords, 'JFILE');
      if (jfile === null) continue;
      const archivos = palabras(jfile).map(nombreSinBiblioteca);
      const archivoDe = (ref: string): string | undefined => (/^\d+$/.test(ref) ? archivos[Number(ref) - 1] : nombreSinBiblioteca(ref));
      for (const e of r.elementos) {
        if (e.tipo !== 'union') continue;
        const join = parametroDe(e.keywords, 'JOIN');
        const [a, b] = join !== null ? palabras(join) : ['1', '2'];
        const origen = a ? archivoDe(a) : undefined;
        const destino = b ? archivoDe(b) : undefined;
        if (!origen || !destino) continue;
        for (const k of e.keywords.filter((x) => x.nombre === 'JFLD')) {
          const [c1, c2] = palabras(k.parametros);
          if (c1 && c2) partes.push({ origen, destino, par: { origen: c1, destino: c2 } });
        }
      }
    }
  }
  return agrupar(partes, 'jfile');
}

/** Cada lógico con su físico: los campos de la llave del lógico, que el físico también tiene. */
function dePfile(catalogo: CatalogoTablas): Relacion[] {
  const salida: Relacion[] = [];
  for (const [nombre, tabla] of Object.entries(catalogo)) {
    if (tipoDeTabla(tabla) !== 'LF') continue;
    for (const r of tabla.registros) {
      const pfile = parametroDe(r.keywords, 'PFILE');
      if (pfile === null) continue;
      for (const f of palabras(pfile).map(nombreSinBiblioteca)) {
        const fisico = catalogo[f];
        if (!fisico) continue;
        const campos = camposPorNombre(fisico, catalogo);
        const pares = llavesDe(r).map((k) => k.nombre.toUpperCase()).filter((k) => campos.has(k)).map((k) => ({ origen: k, destino: k }));
        salida.push(crearRelacion(nombre, f, pares, 'pfile'));
      }
    }
  }
  return salida;
}

/** Campos que toman su definición de otro archivo abierto. */
function deReffld(catalogo: CatalogoTablas): Relacion[] {
  const partes: Array<{ origen: string; destino: string; par: ParCampos }> = [];
  for (const [nombre, tabla] of Object.entries(catalogo)) {
    for (const r of tabla.registros) {
      for (const c of camposDe(r)) {
        const ref = archivoDeReferenciaTabla(c);
        if (!ref || ref.archivo === nombre.toUpperCase()) continue;
        const destino = catalogo[ref.archivo];
        if (!destino || !camposPorNombre(destino, catalogo).has(ref.campo)) continue;
        partes.push({ origen: nombre.toUpperCase(), destino: ref.archivo, par: { origen: c.nombre, destino: ref.campo } });
      }
    }
  }
  return agrupar(partes, 'reffld');
}

/** Las relaciones que ya existen en el DDS de los archivos abiertos. */
export function detectarExistentes(catalogo: CatalogoTablas): Relacion[] {
  const vistas = new Set<string>();
  return [...deJfile(catalogo), ...dePfile(catalogo), ...deReffld(catalogo)].filter((r) => {
    if (vistas.has(r.id)) return false;
    vistas.add(r.id);
    return true;
  });
}

export interface Sugerencia {
  relacion: Relacion;
  motivo: string;
  /** Más alto, más probable: 100 con la llave completa del destino, menos con el comienzo de la llave. */
  puntaje: number;
}

/** El lógico y su físico ya están relacionados por el propio DDS. */
function sonLogicoYFisico(a: Tabla, nombreA: string, b: Tabla, nombreB: string): boolean {
  const apunta = (l: Tabla, f: string) => l.registros.some((r) => palabras(parametroDe(r.keywords, 'PFILE') ?? '').map(nombreSinBiblioteca).includes(f));
  return (tipoDeTabla(a) === 'LF' && apunta(a, nombreB)) || (tipoDeTabla(b) === 'LF' && apunta(b, nombreA));
}

/** Los programas donde dos archivos se usan juntos, por par (ver rchivosJuntos). */
export type ArchivosJuntos = ReadonlyMap<string, string[]>;

/**
 * Sugerencias para los archivos elegidos: lo que un archivo tiene de la llave de otro, con el mismo nombre y
 * tipo. Si se dan los programas donde los archivos se usan juntos, esas parejas van primero.
 */
export function sugerirRelaciones(archivos: string[], catalogo: CatalogoTablas, juntos?: ArchivosJuntos): Sugerencia[] {
  const nombres = [...new Set(archivos.map((a) => a.toUpperCase()))].filter((a) => catalogo[a]);
  const salida: Sugerencia[] = [];
  for (const a of nombres) {
    const camposA = camposPorNombre(catalogo[a], catalogo);
    for (const b of nombres) {
      if (a === b || sonLogicoYFisico(catalogo[a], a, catalogo[b], b)) continue;
      const camposB = camposPorNombre(catalogo[b], catalogo);
      const llaveB = llaveDelArchivo(catalogo[b]);
      const pares: ParCampos[] = [];
      for (const k of llaveB) {
        const ca = camposA.get(k);
        const cb = camposB.get(k);
        if (!ca || !cb || claseDeDato(ca) !== claseDeDato(cb)) break;
        pares.push({ origen: k, destino: k });
      }
      if (pares.length === 0) continue;
      const completa = pares.length === llaveB.length;
      const programas = juntos?.get(clavePar(a, b)) ?? [];
      const base = completa
        ? `${a} tiene la llave completa de ${b} (${pares.map((p) => p.destino).join(', ')}).`
        : `${a} tiene el comienzo de la llave de ${b} (${pares.map((p) => p.destino).join(', ')} de ${llaveB.join(', ')}).`;
      const juntosEn = `Se usan juntos en ${programas.length} ${programas.length === 1 ? 'programa' : 'programas'} (${programas.slice(0, 3).join(', ')}${programas.length > 3 ? ', ...' : ''}).`;
      salida.push({
        relacion: crearRelacion(a, b, pares, 'sugerida'),
        motivo: programas.length > 0 ? `${base} ${juntosEn}` : base,
        puntaje: (completa ? 100 : 50 + pares.length) + Math.min(programas.length, 20),
      });
    }
  }
  return salida.sort((x, y) => y.puntaje - x.puntaje || x.relacion.id.localeCompare(y.relacion.id));
}

export interface RelacionesEntre {
  /** Las que ya están en el DDS. */
  existentes: Relacion[];
  /** Las que guardó el usuario, las más usadas primero. */
  guardadas: RelacionGuardada[];
  /** Las que unen los programas existentes y todavía no existen ni están guardadas. */
  deProgramas: RelacionAprendida[];
  /** Las que se sugieren y todavía no existen, ni están guardadas, ni las une un programa. */
  sugeridas: Sugerencia[];
}

/** Todo lo que se sabe de la relación entre los archivos elegidos (en cualquier dirección). */
export function relacionesEntre(
  archivos: string[],
  catalogo: CatalogoTablas,
  guardadas: CatalogoRelaciones,
  /** Lo que se aprendió de los programas (ver 
elacionesDeProgramas y rchivosJuntos). */
  programas: { aprendidas: RelacionAprendida[]; juntos?: ArchivosJuntos } = { aprendidas: [] },
): RelacionesEntre {
  const elegidos = new Set(archivos.map((a) => a.toUpperCase()));
  const entre = (r: Relacion) => elegidos.has(r.origen) && elegidos.has(r.destino);
  const existentes = detectarExistentes(catalogo).filter(entre);
  const propias = guardadas.relaciones
    .filter(entre)
    .sort((a, b) => b.usos - a.usos || (b.ultimoUso ?? '').localeCompare(a.ultimoUso ?? '') || a.id.localeCompare(b.id));
  const yaConocidas = new Set([...existentes, ...propias].map((r) => r.id));
  const deProgramas = programas.aprendidas.filter((a) => entre(a.relacion) && !yaConocidas.has(a.relacion.id));
  const conocidas = new Set([...yaConocidas, ...deProgramas.map((a) => a.relacion.id)]);
  return {
    existentes,
    guardadas: propias,
    deProgramas,
    sugeridas: sugerirRelaciones(archivos, catalogo, programas.juntos).filter((s) => !conocidas.has(s.relacion.id)),
  };
}

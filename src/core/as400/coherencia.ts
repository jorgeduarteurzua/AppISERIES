/**
 * Revisa que un programa COBOL y la pantalla (DSPF) que usa sean de la misma versión: que cada formato que el
 * programa copia (COPY DDS-<formato>-x OF <pantalla>), cada campo que nombra (<CAMPO> OF <formato>-II/-OO) y
 * cada indicador (INnn OF <formato>-I-INDIC/-O-INDIC) existan en esa pantalla. Si no, el compilador da LBL1326
 * («no es un nombre definido»). Solo lee texto: no compila nada.
 */
import { parsearDspf } from '../parser/parserDspf';
import type { Keyword, Registro } from '../modelo/pantalla';

export interface ProblemaCoherencia {
  formato: string;
  nombre: string;
  mensaje: string;
}

/** Indicadores que usa un formato: los que condicionan, los de respuesta (ROLLUP(42)) y los de las teclas del archivo. */
function indicadoresDe(r: Registro, deArchivo: Set<number>): Set<number> {
  const n = new Set<number>(deArchivo);
  const deKeyword = (k: Keyword) => {
    k.indicadores.forEach((i) => n.add(i.numero));
    k.alternativas?.forEach((g) => g.forEach((i) => n.add(i.numero)));
    const resp = /^\s*(\d{1,2})\b/.exec(k.parametros);
    if (resp && /^(ROLLUP|ROLLDOWN|PAGEUP|PAGEDOWN|C[AF]\d\d|HELP|HOME|PRINT|CLEAR|SETOF|SETOFF|CHANGE|VLDCMDKEY|BLANKS)$/.test(k.nombre)) {
      n.add(Number(resp[1]));
    }
  };
  r.indicadores.forEach((i) => n.add(i.numero));
  r.keywords.forEach(deKeyword);
  for (const e of r.elementos) {
    e.indicadores.forEach((i) => n.add(i.numero));
    e.alternativas?.forEach((g) => g.forEach((i) => n.add(i.numero)));
    e.keywords.forEach(deKeyword);
  }
  return n;
}

/** Problemas entre el programa y la pantalla `nombrePantalla`; vacío si el programa no la usa o todo cuadra. */
export function revisarProgramaYPantalla(cobol: string, nombrePantalla: string, dds: string): ProblemaCoherencia[] {
  const dspf = nombrePantalla.trim().toUpperCase();
  // Solo las líneas de código (sin comentarios), desde la columna 8.
  const codigo = cobol
    .split(/\r?\n/)
    .filter((l) => l.length > 6 && l[6] !== '*' && l[6] !== '/')
    .map((l) => l.slice(7, 72).toUpperCase())
    .join('\n');
  const copias = [...codigo.matchAll(/COPY\s+DDS-([A-Z0-9$#@_]+)-(?:I|O|INDIC|BOTH|ALL-FORMATS)\s+OF\s+([A-Z0-9$#@_]+)/g)].filter(
    (m) => m[2] === dspf,
  );
  if (copias.length === 0) return [];
  let pantalla;
  try {
    pantalla = parsearDspf(dds, dspf);
  } catch {
    return [];
  }
  const registros = new Map(pantalla.registros.map((r) => [r.nombre.toUpperCase(), r]));
  const deArchivo = new Set<number>(pantalla.teclasFuncion.map((t) => t.respuestaInd ?? t.numero));
  const problemas: ProblemaCoherencia[] = [];
  const visto = new Set<string>();
  const agregar = (p: ProblemaCoherencia) => {
    const k = `${p.formato}|${p.nombre}`;
    if (visto.has(k)) return;
    visto.add(k);
    problemas.push(p);
  };
  const copiados = new Set(copias.map((m) => m[1]));
  for (const f of copiados) {
    if (!registros.has(f)) agregar({ formato: f, nombre: f, mensaje: `El programa copia el formato ${f}, que no está en la pantalla ${dspf}.` });
  }
  // Una copia de entrada (-I) o de salida (-O) de un formato sin campos de ese uso deja un 01 vacío (LBL1236).
  for (const m of copias) {
    const r = registros.get(m[1]);
    const uso = /-I\s+OF/.test(m[0]) ? 'entrada' : /-O\s+OF/.test(m[0]) ? 'salida' : null;
    if (!r || !uso) continue;
    const tiene = r.elementos.some(
      (e) =>
        e.tipo === 'campo' &&
        e.nombre !== '' &&
        (uso === 'entrada' ? ['entrada', 'ambos', 'oculto'].includes(e.uso) : ['salida', 'ambos', 'oculto'].includes(e.uso)),
    );
    if (!tiene) {
      agregar({
        formato: m[1],
        nombre: `-${uso === 'entrada' ? 'I' : 'O'}`,
        mensaje: `El programa copia la ${uso} del formato ${m[1]}, que no tiene campos de ${uso} (LBL1236).`,
      });
    }
  }
  // CAMPO OF FMT-II / FMT-OO
  for (const m of codigo.matchAll(/\b([A-Z0-9$#@_]+)\s+OF\s+([A-Z0-9$#@_]+)-(II|OO)\b/g)) {
    const [, campo, f] = m;
    const r = registros.get(f);
    if (!r || !copiados.has(f)) continue;
    const existe = r.elementos.some((e) => e.tipo === 'campo' && e.nombre.toUpperCase() === campo);
    if (!existe) agregar({ formato: f, nombre: campo, mensaje: `${campo} no está en el formato ${f} de la pantalla ${dspf}.` });
  }
  // INnn OF FMT-I-INDIC / FMT-O-INDIC
  for (const m of codigo.matchAll(/\bIN(\d{2})\s+OF\s+([A-Z0-9$#@_]+)-(?:I|O)-INDIC\b/g)) {
    const numero = Number(m[1]);
    const f = m[2];
    const r = registros.get(f);
    if (!r || !copiados.has(f)) continue;
    if (!indicadoresDe(r, deArchivo).has(numero)) {
      agregar({ formato: f, nombre: `IN${m[1]}`, mensaje: `El indicador ${m[1]} no se usa en el formato ${f} de la pantalla ${dspf}.` });
    }
  }
  return problemas;
}

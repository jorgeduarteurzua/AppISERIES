/**
 * Lectura relacionada: los párrafos COBOL que leen el archivo de destino B a partir del registro ya
 * cargado del archivo de origen A (el «padre»), según una relación guardada (ver core/relaciones), y el
 * recorrido que los encadena. Cada archivo puede usar E/S nativa o SQL, en cualquier combinación.
 *
 * Según la lectura de la relación (la que se eligió o la que sale de las llaves):
 *   un registro  →  LEE-B-DE-A     lee el registro de B que corresponde a A; deja HAY-B en "S" o "N"
 *   varios       →  INI-B-DE-A     se posiciona (START) o abre el cursor; deja HAY-B en "S" o "N"
 *                   SIG-B-DE-A     lee el siguiente registro de B relacionado; HAY-B queda en "N" al terminar
 *                   CER-B-DE-A     (solo SQL) cierra el cursor
 * Los valores de A se toman de REG-A (nativo) o de las variables <CAMPO>-A (SQL), y se pasan a B con MOVE.
 * Mientras se recorre B, A debe seguir cargado. Un nombre repetido (mismos archivos, otra relación)
 * lleva el sufijo -2, -3...
 *
 * RECORRER-RELACIONES recorre el conjunto: lee cada archivo raíz (el que nunca es destino) completo y, por
 * cada registro, lee los archivos relacionados, uno dentro de otro, con un lugar marcado para procesar.
 */
import { claseDeDato, clasificarRelacion } from '../relaciones/clasificar';
import type { Clasificacion } from '../relaciones/clasificar';
import type { CatalogoTablas, FiltroRelacion, LecturaRelacion, OperadorFiltro, ParCampos, Relacion } from '../relaciones/modelo';
import type { ResolverArchivo } from '../edicion/camposDeArchivo';
import { areaB, comentario, envolver, parrafo, startPorLlave } from './cobolFormato';
import { comentarioLargo, datosDe, errorSql, hv } from './accesoArchivos';
import type { ArchivoElegido, Datos, ModoArchivo } from './accesoArchivos';

export interface OpcionesLecturaRelacionada {
  relaciones: Relacion[];
  archivos: ArchivoElegido[];
  catalogo: CatalogoTablas;
  resolverArchivo?: ResolverArchivo;
  bibliotecaDatos?: string;
}

export interface NombresLectura {
  lee?: string;
  ini?: string;
  sig?: string;
  cer?: string;
}

export interface LecturaGenerada {
  relacion: Relacion;
  /** Cómo se lee el destino: un registro o varios. */
  lectura: LecturaRelacion;
  /** Lo que dicen las llaves (la lectura elegida puede ser otra). */
  cardinalidad: '1:1' | '1:N';
  /** Nombres de los párrafos, en orden de uso. */
  nombres: string[];
  parrafoDe: NombresLectura;
  /** El destino se lee con SQL (hay CER-). */
  sql: boolean;
  parrafos: string[];
}

export interface ResultadoLecturaRelacionada {
  lecturas: LecturaGenerada[];
  parrafos: string[];
  /** El párrafo que recorre todas las relaciones (vacío si no hay relaciones). */
  recorrido: string[];
  /** Hace falta declarar COINCIDE-WS (PIC X(1)). */
  usaCoincide: boolean;
  advertencias: string[];
}

export const PARRAFO_RECORRIDO = 'RECORRER-RELACIONES';
/** Relaciones encadenadas que el recorrido anida como máximo (más profundo pasaría de la columna 72). */
const MAX_PROFUNDIDAD = 5;

interface Lado {
  nombre: string;
  modo: ModoArchivo;
  d: Datos;
}

const MAX_LITERAL = 30;

type Tokens = string[];

const unir = (listas: Tokens[], separador: string): Tokens => listas.flatMap((l, i) => (i === 0 ? l : [separador, ...l]));
const punto = (ls: string[]): string[] => ls.map((l, i) => (i === ls.length - 1 ? `${l}.` : l));

const OP_COBOL: Record<OperadorFiltro, string> = { '=': '=', '<>': 'NOT =', '>': '>', '>=': '>=', '<': '<', '<=': '<=' };

function literal(valor: string, clase: string, sql: boolean, donde: string): string {
  if (clase === 'N') {
    const v = valor.trim();
    if (v.replace(/\D/g, '').length > 18) throw new Error(`${donde}: el número ${v} tiene más de 18 dígitos.`);
    return v;
  }
  if (valor.length > MAX_LITERAL) {
    throw new Error(`${donde}: el valor «${valor}» pasa de ${MAX_LITERAL} caracteres; con este generador un literal de COBOL no puede ser más largo.`);
  }
  return sql ? `'${valor.replace(/'/g, "''")}'` : `"${valor.replace(/"/g, '""')}"`;
}

/** Campo de un registro cargado: `CAMPO OF REG-A` (nativo) o la variable `CAMPO-A` (SQL). */
const referencia = (campo: string, l: Lado): Tokens => {
  if (l.modo === 'nativo') return [`${campo} OF REG-${l.nombre}`];
  const c = l.d.campos.find((x) => x.nombre === campo);
  return [c ? hv(c, l.nombre) : `${campo}-${l.nombre}`.slice(0, 30)];
};

function nombresDeParrafo(a: string, b: string, usados: Map<string, number>): (pre: string) => string {
  const clave = `${a}>${b}`;
  const n = (usados.get(clave) ?? 0) + 1;
  usados.set(clave, n);
  return (pre) => `${pre}-${b}-DE-${a}${n > 1 ? `-${n}` : ''}`;
}

export function generarLecturasRelacionadas(op: OpcionesLecturaRelacionada): ResultadoLecturaRelacionada {
  const adv: string[] = [];
  const lecturas: LecturaGenerada[] = [];
  const usados = new Map<string, number>();
  let usaCoincide = false;
  let cursores = 0;
  const tablaSql = (a: string) => (op.bibliotecaDatos?.trim() ? `${op.bibliotecaDatos.trim().toUpperCase()}/${a}` : a);

  const lados = new Map<string, Lado>();
  for (const e of op.archivos) {
    const nombre = e.nombre.trim().toUpperCase();
    const d = datosDe({ ...e, nombre }, op.resolverArchivo);
    if (d) lados.set(nombre, { nombre, modo: e.modo, d });
  }

  for (const rel of op.relaciones) {
    const titulo = `${rel.origen}→${rel.destino}`;
    const A = lados.get(rel.origen);
    const B = lados.get(rel.destino);
    for (const n of [rel.origen, rel.destino]) {
      if (!lados.has(n)) throw new Error(`Relación ${titulo}: ${n} no está entre los archivos elegidos (o no tiene campos).`);
    }
    const cl = clasificarRelacion(rel, op.catalogo);
    const error = cl.problemas.find((p) => p.nivel === 'error');
    if (error) throw new Error(`Relación ${titulo}: ${error.mensaje}`);
    for (const p of cl.problemas) adv.push(`${titulo}: ${p.mensaje}`);
    lecturas.push(generar(rel, cl, A!, B!));
  }

  function generar(rel: Relacion, cl: Clasificacion, A: Lado, B: Lado): LecturaGenerada {
    const a = A.nombre;
    const b = B.nombre;
    const titulo = `${a}→${b}`;
    const nombre = nombresDeParrafo(a, b, usados);
    const repeticion = usados.get(`${a}>${b}`)!;
    const sufijo = repeticion > 1 ? `-${repeticion}` : '';
    const unicoPorLlave = cl.cardinalidad === '1:1';
    const lectura: LecturaRelacion = rel.lectura ?? (unicoPorLlave ? 'uno' : 'varios');
    if (lectura === 'uno' && !unicoPorLlave) {
      adv.push(`${titulo}: se pidió leer un registro, pero ${b} puede tener varios por cada ${a}: se lee solo el primero que coincide.`);
    }
    const claseDe = (l: Lado, campo: string) => claseDeDato(l.d.campos.find((c) => c.nombre === campo)!);
    const filtros: FiltroRelacion[] = rel.filtros ?? [];
    const deOrigen = filtros.filter((f) => f.en === 'origen');
    const deDestino = filtros.filter((f) => f.en === 'destino');
    const m = cl.llaveUsada.length;
    const paresLlave = cl.pares.slice(0, m);
    const paresExtra = cl.pares.slice(m);
    const hayB = `HAY-${b}`;
    const mensajeSin = (n: number) => areaB(`MOVE "Sin ${b} de ${a}." TO MENSAJE-WS`, n);
    const detalle = `Con ${a} cargado, lee ${b} (${rel.pares.map((p) => `${p.origen}=${p.destino}`).join(', ')}).`;

    const filtroCobol = (f: FiltroRelacion, l: Lado): Tokens => [
      ...referencia(f.campo, l),
      OP_COBOL[f.operador],
      literal(f.valor, claseDe(l, f.campo), false, `Relación ${titulo}`),
    ];
    // Condiciones del archivo B ya leído (nativo): pares fuera de la llave y filtros del destino.
    const condicionesB = (pares: ParCampos[]): Tokens[] => [
      ...pares.map((p) => [...referencia(p.destino, B), '=', ...referencia(p.origen, A)]),
      ...deDestino.map((f) => filtroCobol(f, B)),
    ];
    const guardaOrigen = deOrigen.map((f) => filtroCobol(f, A));

    // MOVE de los valores de A a los campos (o variables) de B que se usan para leer.
    const mover = (pares: ParCampos[], n: number): string[] =>
      pares.flatMap((p) => envolver([...referencia(p.origen, A), 'TO', ...referencia(p.destino, B)], n, 'MOVE'));

    const conGuarda = (cuerpo: (n: number) => string[]): string[] => {
      if (guardaOrigen.length === 0) return punto(cuerpo(0));
      return [...envolver(unir(guardaOrigen, 'AND'), 0, 'IF'), ...cuerpo(1), areaB('ELSE'), areaB(`MOVE "N" TO ${hayB}`, 1), areaB('END-IF.')];
    };

    const o: string[] = [];
    const nombres: string[] = [];
    const parrafoDe: NombresLectura = {};
    const abrir = (clave: keyof NombresLectura, pre: string, texto: string) => {
      const n = nombre(pre);
      nombres.push(n);
      parrafoDe[clave] = n;
      o.push(...parrafo(n), ...comentarioLargo(texto));
    };
    const nombreSig = `SIG-${b}-DE-${a}${sufijo}`;

    if (B.modo === 'sql') {
      const tabla = tablaSql(b);
      const nombresCol = B.d.campos.map((c) => c.nombre);
      const vars = B.d.campos.map((c) => `:${hv(c, b)}`);
      const columnas = (n: number, primera: string, lista: string[]) =>
        envolver(lista.map((c, i) => `${c}${i < lista.length - 1 ? ',' : ''}`), n, primera);
      const donde = (n: number): string[] => {
        const condiciones = [
          ...cl.pares.map((p) => `${p.destino} = :${hv(B.d.campos.find((c) => c.nombre === p.destino)!, b)}`),
          ...deDestino.map((f) => `${f.campo} ${f.operador} ${literal(f.valor, claseDe(B, f.campo), true, `Relación ${titulo}`)}`),
        ];
        return condiciones.map((c, i) => areaB(`${i === 0 ? 'WHERE' : '  AND'} ${c}`, n));
      };
      const orden = (n: number): string[] => (B.d.llaves.length > 0 ? columnas(n, 'ORDER BY', B.d.llaves.map((k) => k.nombre)) : []);
      const seleccionar = (n: number): string[] => [
        ...columnas(n, 'SELECT', nombresCol),
        ...columnas(n + 1, 'INTO', vars),
        areaB(`FROM ${tabla}`, n),
        ...donde(n),
        // Sin llave única completa pueden coincidir varios: se toma el primero.
        ...(unicoPorLlave ? [] : [...orden(n), areaB('FETCH FIRST 1 ROW ONLY', n)]),
      ];
      const estado = (n: number, conAviso: boolean): string[] => [
        areaB('IF SQLCODE = 0', n),
        areaB(`MOVE "S" TO ${hayB}`, n + 1),
        areaB('ELSE', n),
        areaB(`MOVE "N" TO ${hayB}`, n + 1),
        ...(conAviso
          ? [areaB('IF SQLCODE = 100', n + 1), mensajeSin(n + 2), areaB('ELSE', n + 1), ...errorSql(n + 2), areaB('END-IF', n + 1)]
          : [areaB('IF SQLCODE NOT = 100', n + 1), ...errorSql(n + 2), areaB('END-IF', n + 1)]),
        areaB('END-IF', n),
      ];
      if (lectura === 'uno') {
        abrir('lee', 'LEE', detalle);
        o.push(
          ...conGuarda((n) => [
            ...mover(cl.pares, n),
            areaB('EXEC SQL', n),
            ...seleccionar(n + 1),
            areaB('END-EXEC', n),
            ...estado(n, true),
          ]),
        );
        o.push(comentario());
      } else {
        const cursor = `CR${String(++cursores).padStart(2, '0')}`;
        abrir('ini', 'INI', `${detalle} Siguiente: ${nombreSig}; al terminar, CER-${b}-DE-${a}${sufijo}.`);
        o.push(
          ...conGuarda((n) => [
            ...mover(cl.pares, n),
            areaB('EXEC SQL', n),
            areaB(`DECLARE ${cursor} CURSOR FOR`, n + 1),
            ...columnas(n + 1, 'SELECT', nombresCol),
            areaB(`FROM ${tabla}`, n + 1),
            ...donde(n + 1),
            ...orden(n + 1),
            areaB('END-EXEC', n),
            areaB('EXEC SQL', n),
            areaB(`OPEN ${cursor}`, n + 1),
            areaB('END-EXEC', n),
            areaB('IF SQLCODE = 0', n),
            areaB(`MOVE "S" TO ${hayB}`, n + 1),
            areaB('ELSE', n),
            areaB(`MOVE "N" TO ${hayB}`, n + 1),
            ...errorSql(n + 1),
            areaB('END-IF', n),
          ]),
        );
        o.push(comentario());
        abrir('sig', 'SIG', `Lee el siguiente ${b} relacionado con ${a}; ${hayB} queda en "N" al terminar.`);
        o.push(
          ...punto([areaB('EXEC SQL'), areaB(`FETCH ${cursor}`, 1), ...columnas(2, 'INTO', vars), areaB('END-EXEC'), ...estado(0, false)]),
          comentario(),
        );
        abrir('cer', 'CER', `Cierra el cursor de INI-${b}-DE-${a}${sufijo}.`);
        o.push(...punto([areaB('EXEC SQL'), areaB(`CLOSE ${cursor}`, 1), areaB('END-EXEC')]), comentario());
      }
    } else {
      // E/S nativa. Con llave completa y un registro: READ por la llave. En lo demás: START y lectura siguiente.
      const extras = condicionesB(paresExtra);
      const iniNativo = (n: number): string[] => [
        ...(B.d.llaves.length > 0 ? [areaB(`INITIALIZE REG-${b}`, n)] : []),
        ...mover(paresLlave, n),
        areaB(`MOVE "S" TO ${hayB}`, n),
        ...(B.d.llaves.length > 0 ? [...startPorLlave(b, n), areaB(`INVALID KEY MOVE "N" TO ${hayB}`, n + 1), areaB('END-START', n)] : [areaB('CONTINUE', n)]),
      ];
      const coincide = (n: number): string[] =>
        extras.length === 0
          ? [areaB('MOVE "S" TO COINCIDE-WS', n)]
          : [...envolver(unir(extras, 'AND'), n, 'IF'), areaB('MOVE "S" TO COINCIDE-WS', n + 1), areaB('END-IF', n)];
      const prefijo: Tokens[] = paresLlave.map((p) => [...referencia(p.destino, B), 'NOT =', ...referencia(p.origen, A)]);
      const sigNativo = (n: number): string[] => [
        areaB('MOVE "N" TO COINCIDE-WS', n),
        areaB(`PERFORM UNTIL COINCIDE-WS = "S" OR ${hayB} = "N"`, n),
        areaB(`READ ${b} NEXT RECORD`, n + 1),
        areaB(`AT END MOVE "N" TO ${hayB}`, n + 2),
        areaB('END-READ', n + 1),
        areaB(`IF ${hayB} = "S"`, n + 1),
        ...(prefijo.length > 0
          ? [...envolver(unir(prefijo, 'OR'), n + 2, 'IF'), areaB(`MOVE "N" TO ${hayB}`, n + 3), areaB('ELSE', n + 2), ...coincide(n + 3), areaB('END-IF', n + 2)]
          : coincide(n + 2)),
        areaB('END-IF', n + 1),
        areaB('END-PERFORM', n),
      ];
      if (B.d.descendente && (lectura === 'varios' || cl.acceso !== 'llave')) {
        adv.push(`${titulo}: la llave de ${b} tiene un campo DESCEND; el START supone llaves ascendentes: pruébelo en el IBM i.`);
      }
      if (cl.acceso === 'sin-ruta') adv.push(`${titulo}: se recorre ${b} completo y se filtra por los campos relacionados (puede ser lento con muchos registros).`);

      if (lectura === 'uno' && cl.acceso === 'llave') {
        abrir('lee', 'LEE', detalle);
        o.push(
          ...conGuarda((n) => [
            ...mover(paresLlave, n),
            areaB(`READ ${b} KEY IS EXTERNALLY-DESCRIBED-KEY`, n),
            areaB('INVALID KEY', n + 1),
            areaB(`MOVE "N" TO ${hayB}`, n + 2),
            mensajeSin(n + 2),
            areaB('NOT INVALID KEY', n + 1),
            areaB(`MOVE "S" TO ${hayB}`, n + 2),
            areaB('END-READ', n),
            ...(extras.length === 0
              ? []
              : [
                  areaB(`IF ${hayB} = "S"`, n),
                  ...envolver(unir(extras, 'AND').map((t, i, l) => (i === 0 ? `(${t}` : i === l.length - 1 ? `${t})` : t)), n + 1, 'IF NOT'),
                  areaB(`MOVE "N" TO ${hayB}`, n + 2),
                  mensajeSin(n + 2),
                  areaB('END-IF', n + 1),
                  areaB('END-IF', n),
                ]),
          ]),
          comentario(),
        );
      } else if (lectura === 'uno') {
        // Un registro sin la llave completa: START por lo que haya de la llave y el primero que coincide.
        usaCoincide = true;
        abrir('lee', 'LEE', `${detalle} Se lee el primero que coincide.`);
        o.push(
          ...conGuarda((n) => [
            ...iniNativo(n),
            areaB(`IF ${hayB} = "S"`, n),
            ...sigNativo(n + 1),
            areaB('END-IF', n),
            areaB(`IF ${hayB} = "N"`, n),
            mensajeSin(n + 1),
            areaB('END-IF', n),
          ]),
          comentario(),
        );
      } else {
        usaCoincide = true;
        abrir('ini', 'INI', `${detalle} Siguiente: ${nombreSig}.`);
        o.push(...conGuarda(iniNativo), comentario());
        abrir('sig', 'SIG', `Lee el siguiente ${b} relacionado con ${a}; ${hayB} queda en "N" al terminar.`);
        o.push(...punto(sigNativo(0)), comentario());
      }
    }
    return { relacion: rel, lectura, cardinalidad: cl.cardinalidad, nombres, parrafoDe, sql: B.modo === 'sql', parrafos: o };
  }

  // Dos relaciones entre los mismos archivos (en cualquier dirección): se leería dos veces lo mismo.
  const parejas = new Map<string, number>();
  for (const l of lecturas) {
    const k = [l.relacion.origen, l.relacion.destino].sort().join('~');
    parejas.set(k, (parejas.get(k) ?? 0) + 1);
  }
  for (const [k, n] of parejas) {
    if (n > 1) adv.push(`Hay ${n} relaciones entre ${k.replace('~', ' y ')}: se lee dos veces. Deje marcada solo la que necesite.`);
  }

  const recorrido = generarRecorrido(lecturas, lados, adv);
  return { lecturas, parrafos: lecturas.flatMap((l) => l.parrafos), recorrido, usaCoincide, advertencias: adv };
}

/**
 * RECORRER-RELACIONES: lee cada archivo raíz completo y, por cada registro, lee los archivos relacionados
 * anidados. Un archivo ya leído más arriba no se vuelve a leer (evita los ciclos).
 */
function generarRecorrido(lecturas: LecturaGenerada[], lados: Map<string, Lado>, adv: string[]): string[] {
  if (lecturas.length === 0) return [];
  const origenes = [...new Set(lecturas.map((l) => l.relacion.origen))];
  const destinos = new Set(lecturas.map((l) => l.relacion.destino));
  let raices = origenes.filter((o) => !destinos.has(o));
  if (raices.length === 0) raices = [origenes[0]];
  const usadas = new Set<LecturaGenerada>();

  /** El lugar donde el usuario procesa el registro leído (con CONTINUE si no hay nada más dentro). */
  const procesar = (archivo: string, n: number, vacio: boolean): string[] => [
    comentario(`${'   '.repeat(n)}    Procese aqui ${archivo} (REG-${archivo})`),
    ...(vacio ? [areaB('CONTINUE', n)] : []),
  ];

  const hijos = (archivo: string, camino: string[]): LecturaGenerada[] =>
    lecturas.filter((l) => l.relacion.origen === archivo && !camino.includes(l.relacion.destino));

  const lecturaDe = (l: LecturaGenerada, camino: string[], n: number, profundidad: number): string[] => {
    usadas.add(l);
    const b = l.relacion.destino;
    const hayB = `HAY-${b}`;
    const siguientes = profundidad >= MAX_PROFUNDIDAD ? [] : hijos(b, [...camino, b]);
    if (profundidad >= MAX_PROFUNDIDAD && hijos(b, [...camino, b]).length > 0) {
      adv.push(`Recorrido: se anidan como máximo ${MAX_PROFUNDIDAD} relaciones seguidas; las que siguen a ${b} no se incluyen.`);
    }
    const dentro = (nn: number): string[] => [
      ...procesar(b, nn, siguientes.length === 0),
      ...siguientes.flatMap((s) => lecturaDe(s, [...camino, b], nn, profundidad + 1)),
    ];
    if (l.lectura === 'uno') {
      return [areaB(`PERFORM ${l.parrafoDe.lee}`, n), areaB(`IF ${hayB} = "S"`, n), ...dentro(n + 1), areaB('END-IF', n)];
    }
    return [
      areaB(`PERFORM ${l.parrafoDe.ini}`, n),
      areaB(`IF ${hayB} = "S"`, n),
      areaB(`PERFORM ${l.parrafoDe.sig}`, n + 1),
      areaB('END-IF', n),
      areaB(`PERFORM UNTIL ${hayB} = "N"`, n),
      ...dentro(n + 1),
      areaB(`PERFORM ${l.parrafoDe.sig}`, n + 1),
      areaB('END-PERFORM', n),
      ...(l.sql ? [areaB(`PERFORM ${l.parrafoDe.cer}`, n)] : []),
    ];
  };

  const cuerpo: string[] = [];
  for (const r of raices) {
    const lado = lados.get(r);
    const tieneCer = lado?.modo === 'sql';
    const hayR = `HAY-${r}`;
    const hijas = hijos(r, [r]);
    const dentro = [...procesar(r, 1, hijas.length === 0), ...hijas.flatMap((h) => lecturaDe(h, [r], 1, 1))];
    cuerpo.push(
      areaB(`PERFORM INICIAR-${r}`),
      areaB(`IF ${hayR} = "S"`),
      areaB(`PERFORM SIGUIENTE-${r}`, 1),
      areaB('END-IF'),
      areaB(`PERFORM UNTIL ${hayR} = "N"`),
      ...dentro,
      areaB(`PERFORM SIGUIENTE-${r}`, 1),
      areaB('END-PERFORM'),
      ...(tieneCer ? [areaB(`PERFORM CERRAR-${r}`)] : []),
    );
  }
  for (const l of lecturas.filter((x) => !usadas.has(x))) {
    adv.push(`Recorrido: ${l.relacion.origen}→${l.relacion.destino} no se incluye (forma un ciclo con otras relaciones); use sus párrafos a mano.`);
  }
  return [
    ...parrafo(PARRAFO_RECORRIDO),
    ...comentarioLargo('Recorre los archivos relacionados: lee cada archivo raiz completo y, por cada registro, los archivos relacionados con él.'),
    ...punto(cuerpo),
    comentario(),
  ];
}

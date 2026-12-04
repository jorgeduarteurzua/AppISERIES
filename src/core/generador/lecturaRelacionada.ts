/**
 * Lectura relacionada: los párrafos COBOL que leen el archivo de destino B a partir del registro ya
 * cargado del archivo de origen A, según una relación guardada (ver core/relaciones). Cada archivo puede
 * usar E/S nativa o SQL, en cualquier combinación.
 *
 * Con la llave completa de B y B único (1:1):
 *   LEE-B-DE-A      lee el registro de B que corresponde a A; deja HAY-B en "S" o "N"
 * En los demás casos (1:N):
 *   INI-B-DE-A      se posiciona (START) o abre el cursor; deja HAY-B en "S" o "N"
 *   SIG-B-DE-A      lee el siguiente registro de B relacionado; HAY-B queda en "N" al terminar
 *   CER-B-DE-A      (solo SQL) cierra el cursor
 * Los valores de A se toman de REG-A (nativo) o de las variables <CAMPO>-A (SQL), y se pasan a B con MOVE.
 * Mientras se recorre B, A debe seguir cargado. Un nombre repetido (mismos archivos, otra relación)
 * lleva el sufijo -2, -3...
 */
import { claseDeDato, clasificarRelacion } from '../relaciones/clasificar';
import type { Clasificacion } from '../relaciones/clasificar';
import type { CatalogoTablas, FiltroRelacion, OperadorFiltro, ParCampos, Relacion } from '../relaciones/modelo';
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

export interface LecturaGenerada {
  relacion: Relacion;
  cardinalidad: '1:1' | '1:N';
  /** Nombres de los párrafos, en orden de uso. */
  nombres: string[];
  parrafos: string[];
}

export interface ResultadoLecturaRelacionada {
  lecturas: LecturaGenerada[];
  parrafos: string[];
  /** Hace falta declarar COINCIDE-WS (PIC X(1)). */
  usaCoincide: boolean;
  advertencias: string[];
}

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
    const uno = cl.cardinalidad === '1:1';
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
    const abrir = (pre: string, texto: string) => {
      const n = nombre(pre);
      nombres.push(n);
      o.push(...parrafo(n), ...comentarioLargo(texto));
    };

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
      const seleccionar = (n: number): string[] => [
        ...columnas(n, 'SELECT', nombresCol),
        ...columnas(n + 1, 'INTO', vars),
        areaB(`FROM ${tabla}`, n),
        ...donde(n),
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
      if (uno) {
        abrir('LEE', detalle);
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
        abrir('INI', `${detalle} Siguiente: SIG-${b}-DE-${a}${sufijo}; al terminar, CER-${b}-DE-${a}${sufijo}.`);
        o.push(
          ...conGuarda((n) => [
            ...mover(cl.pares, n),
            areaB('EXEC SQL', n),
            areaB(`DECLARE ${cursor} CURSOR FOR`, n + 1),
            ...columnas(n + 1, 'SELECT', nombresCol),
            areaB(`FROM ${tabla}`, n + 1),
            ...donde(n + 1),
            ...(B.d.llaves.length > 0 ? columnas(n + 1, 'ORDER BY', B.d.llaves.map((k) => k.nombre)) : []),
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
        abrir('SIG', `Lee el siguiente ${b} relacionado con ${a}; ${hayB} queda en "N" al terminar.`);
        o.push(
          ...punto([
            areaB('EXEC SQL'),
            areaB(`FETCH ${cursor}`, 1),
            ...columnas(2, 'INTO', vars),
            areaB('END-EXEC'),
            ...estado(0, false),
          ]),
          comentario(),
        );
        abrir('CER', `Cierra el cursor de INI-${b}-DE-${a}.`);
        o.push(...punto([areaB('EXEC SQL'), areaB(`CLOSE ${cursor}`, 1), areaB('END-EXEC')]), comentario());
      }
    } else if (uno) {
      abrir('LEE', detalle);
      const extras = condicionesB(paresExtra);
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
                ...envolver([...unir(extras, 'AND')].map((t, i, l) => (i === 0 ? `(${t}` : i === l.length - 1 ? `${t})` : t)), n + 1, 'IF NOT'),
                areaB(`MOVE "N" TO ${hayB}`, n + 2),
                mensajeSin(n + 2),
                areaB('END-IF', n + 1),
                areaB('END-IF', n),
              ]),
        ]),
        comentario(),
      );
    } else {
      usaCoincide = true;
      if (B.d.descendente) {
        adv.push(`${titulo}: la llave de ${b} tiene un campo DESCEND; el START de INI-${b}-DE-${a} supone llaves ascendentes: pruébelo en el IBM i.`);
      }
      if (cl.acceso === 'sin-ruta') adv.push(`${titulo}: se recorre ${b} completo y se filtra por los campos relacionados (puede ser lento con muchos registros).`);
      abrir('INI', `${detalle} Siguiente: SIG-${b}-DE-${a}${sufijo}.`);
      o.push(
        ...conGuarda((n) => [
          ...(B.d.llaves.length > 0 ? [areaB(`INITIALIZE REG-${b}`, n)] : []),
          ...mover(paresLlave, n),
          areaB(`MOVE "S" TO ${hayB}`, n),
          ...(B.d.llaves.length > 0
            ? [...startPorLlave(b, n), areaB(`INVALID KEY MOVE "N" TO ${hayB}`, n + 1), areaB('END-START', n)]
            : [areaB('CONTINUE', n)]),
        ]),
        comentario(),
      );
      abrir('SIG', `Lee el siguiente ${b} relacionado con ${a}; ${hayB} queda en "N" al terminar.`);
      const extras = condicionesB(paresExtra);
      const coincide = (n: number): string[] =>
        extras.length === 0
          ? [areaB('MOVE "S" TO COINCIDE-WS', n)]
          : [...envolver(unir(extras, 'AND'), n, 'IF'), areaB('MOVE "S" TO COINCIDE-WS', n + 1), areaB('END-IF', n)];
      const prefijo: Tokens[] = paresLlave.map((p) => [...referencia(p.destino, B), 'NOT =', ...referencia(p.origen, A)]);
      o.push(
        ...punto([
          areaB('MOVE "N" TO COINCIDE-WS'),
          areaB(`PERFORM UNTIL COINCIDE-WS = "S" OR ${hayB} = "N"`),
          areaB(`READ ${b} NEXT RECORD`, 1),
          areaB(`AT END MOVE "N" TO ${hayB}`, 2),
          areaB('END-READ', 1),
          areaB(`IF ${hayB} = "S"`, 1),
          ...(prefijo.length > 0
            ? [...envolver(unir(prefijo, 'OR'), 2, 'IF'), areaB(`MOVE "N" TO ${hayB}`, 3), areaB('ELSE', 2), ...coincide(3), areaB('END-IF', 2)]
            : coincide(2)),
          areaB('END-IF', 1),
          areaB('END-PERFORM'),
        ]),
        comentario(),
      );
    }
    return { relacion: rel, cardinalidad: cl.cardinalidad, nombres, parrafos: o };
  }

  return { lecturas, parrafos: lecturas.flatMap((l) => l.parrafos), usaCoincide, advertencias: adv };
}

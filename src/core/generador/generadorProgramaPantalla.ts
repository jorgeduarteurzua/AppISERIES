/**
 * Programa COBOL que atiende una pantalla cualquiera (formato fijo, columnas 8 a 72).
 *
 * - Esqueleto: la pantalla por WORKSTATION con CONTROL-AREA, las copias DDS de cada formato,
 *   un párrafo MOSTRAR-<formato> por formato con su ciclo de teclas, y por cada subfile su carga
 *   (CARGAR-<sfl>) y la lectura de las opciones (PROCESAR-<sfl>). Cada tecla deja un párrafo para
 *   completar. Se parte por el formato que se elija.
 * - Acceso a los datos: los campos con REFFLD(CAMPO ARCHIVO) se leen y graban en ese archivo,
 *   con E/S nativa de COBOL (CBL, CBLLE) o con SQL incorporado (SQLCBL, SQLCBLLE), según el tipo.
 *   En un formato normal se lee por la llave del archivo (si la pantalla tiene sus campos);
 *   en un subfile se cargan los registros del archivo.
 */
import { archivoDeReferencia, camposDelArchivo } from '../edicion/camposDeArchivo';
import type { CampoDeArchivo, ResolverArchivo } from '../edicion/camposDeArchivo';
import type { Campo, IndicadorCond, Keyword, PantallaDSPF, Registro } from '../modelo/pantalla';
import { parametroDe } from '../tablas/modelo';
import { TECLAS_BASICAS, formatoDeAyuda } from '../edicion/operaciones';
import { visoresDe } from '../edicion/visorTextoLargo';
import { RE_NOMBRE, areaA, areaB, comentario, envolver, parrafo, picDe, startPorLlave } from './cobolFormato';

export type TipoProgramaPantalla = 'CBL' | 'CBLLE' | 'SQLCBL' | 'SQLCBLLE';

export interface OpcionesProgramaPantalla {
  nombrePrograma: string;
  /** Miembro de la pantalla (DSPF). */
  nombrePantalla: string;
  tipo: TipoProgramaPantalla;
  autor: string;
  /** Formato por el que parte el programa (un formato normal o el control de un subfile). */
  formatoInicial: string;
  /** Biblioteca de los archivos en el SQL (vacío = lista de bibliotecas). */
  bibliotecaDatos?: string;
  resolverArchivo?: ResolverArchivo;
}

export interface ResultadoProgramaPantalla {
  cobol: string;
  advertencias: string[];
}

const usoEntrada = (c: Campo) => c.uso === 'entrada' || c.uso === 'ambos' || c.uso === 'oculto';
const usoSalida = (c: Campo) => c.uso === 'salida' || c.uso === 'ambos' || c.uso === 'oculto' || c.uso === 'programa';
/** Un campo del archivo una sola vez (en un subfile la llave puede estar visible y oculta). */
function sinRepetir<T extends { archivo: CampoDeArchivo }>(lista: T[]): T[] {
  return lista.filter((x, i) => lista.findIndex((y) => y.archivo.nombre === x.archivo.nombre) === i);
}

/** Campo de opción de un subfile (OPC u OPCION, de entrada). */
const esOpcion = (c: Campo): boolean => /^OPC(ION)?$/i.test(c.nombre) && (c.uso === 'entrada' || c.uso === 'ambos');

/** Opciones del subfile, como en el CRUD. */
const OPCIONES = [
  { valor: '2', texto: 'Modificar' },
  { valor: '4', texto: 'Eliminar' },
  { valor: '5', texto: 'Consultar' },
];

const camposDe = (r: Registro): Campo[] => r.elementos.filter((e): e is Campo => e.tipo === 'campo' && !e.sistema && e.nombre !== '');

function indicadoresDe(r: Registro): number[] {
  const n = new Set<number>();
  const agregar = (l: IndicadorCond[], a?: IndicadorCond[][]) => {
    for (const i of l) n.add(i.numero);
    for (const g of a ?? []) for (const i of g) n.add(i.numero);
  };
  agregar(r.indicadores, r.alternativas);
  for (const k of r.keywords) {
    agregar(k.indicadores, k.alternativas);
    // AvPág y RePág devuelven su indicador en el área de indicadores de entrada.
    if (k.nombre === 'ROLLUP' || k.nombre === 'ROLLDOWN') {
      const n = Number(k.parametros.trim());
      if (Number.isInteger(n) && n > 0) agregar([{ numero: n, negado: false }]);
    }
  }
  for (const e of r.elementos) {
    agregar(e.indicadores, e.alternativas);
    if (e.tipo === 'campo') for (const k of e.keywords) agregar(k.indicadores, k.alternativas);
  }
  return [...n].sort((a, b) => a - b);
}

/** Indicador que condiciona una keyword del registro (sin negar), o null. */
function indicadorDe(r: Registro, nombre: string): IndicadorCond | null {
  const k = r.keywords.find((x: Keyword) => x.nombre === nombre);
  return k?.indicadores[0] ?? null;
}

/** Uso de un archivo en un formato: los campos de la pantalla que vienen de él. */
interface UsoArchivo {
  archivo: string;
  registro: Registro;
  /** Campo de la pantalla y el campo del archivo del que viene. */
  campos: Array<{ pantalla: Campo; archivo: CampoDeArchivo; /** Formato de la página, si el detalle tiene varias. */ formato?: string }>;
  llaves: CampoDeArchivo[];
}

/** Indicador de respuesta de ROLLUP/ROLLDOWN de un formato (AvPág, RePág), o null. */
function indicadorDeRoll(r: Registro, nombre: 'ROLLUP' | 'ROLLDOWN'): number | null {
  const k = r.keywords.find((x) => x.nombre === nombre);
  const n = k ? Number(k.parametros.trim()) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function generarProgramaPantalla(p: PantallaDSPF, op: OpcionesProgramaPantalla): ResultadoProgramaPantalla {
  const adv: string[] = [];
  const programa = op.nombrePrograma.trim().toUpperCase();
  const dspf = op.nombrePantalla.trim().toUpperCase();
  if (!RE_NOMBRE.test(programa)) throw new Error('El nombre del programa no es válido (máximo 10 caracteres: A-Z, 0-9, $ # @ _).');
  if (!RE_NOMBRE.test(dspf)) throw new Error('El nombre de la pantalla no es válido.');
  const sql = op.tipo === 'SQLCBL' || op.tipo === 'SQLCBLLE';
  const indara = p.keywordsArchivo.some((k) => k.nombre === 'INDARA');
  const ayuda = formatoDeAyuda(p);
  const faltan = TECLAS_BASICAS.filter((b) => !p.teclasFuncion.some((t) => t.numero === b.numero));
  if (faltan.length > 0) adv.push(`La pantalla no tiene ${faltan.map((b) => `F${b.numero} (${b.texto})`).join(', ')}: agréguelas con «Teclas y ayuda» en Pantallas.`);
  if (p.teclasFuncion.some((t) => t.numero === 1) && !ayuda) adv.push('La pantalla tiene F1 pero no el formato AYUDA: F1 queda para completar (agréguelo con «Teclas y ayuda»).');
  if (!indara) adv.push('La pantalla no tiene INDARA: el programa no maneja indicadores. Se recomienda agregar INDARA a la pantalla.');

  // La ayuda de teclas (AYUDA) no es un formato del flujo: la muestra F1.
  // Los visores de texto largo tampoco: los muestra la opción 7 (8, 9) del subfile de su archivo.
  const visores = visoresDe(p);
  const esVisor = (r: Registro) => visores.some((v) => v.control === r);
  // Un detalle de varias páginas son formatos seguidos: la primera (con ROLLUP) y las siguientes (con ROLLDOWN).
  // Solo la primera es un formato del flujo: el programa pasa de una página a otra con AvPág y RePág.
  const paginasDe = new Map<Registro, Registro[]>();
  const paginaSiguiente = new Set<Registro>();
  p.registros.forEach((r, i) => {
    if (r.clase !== 'normal' || indicadorDeRoll(r, 'ROLLUP') === null || indicadorDeRoll(r, 'ROLLDOWN') !== null) return;
    if (!indara) {
      adv.push(`${r.nombre}: tiene ROLLUP (AvPag) pero la pantalla no tiene INDARA: el programa no puede saber qué página pidió el usuario; las páginas quedan como formatos aparte.`);
      return;
    }
    const cadena = [r];
    for (let j = i + 1; j < p.registros.length; j++) {
      const sig = p.registros[j];
      if (cadena[cadena.length - 1] === sig || indicadorDeRoll(cadena[cadena.length - 1], 'ROLLUP') === null) break;
      if (sig.clase !== 'normal' || indicadorDeRoll(sig, 'ROLLDOWN') === null) {
        adv.push(`${r.nombre}: tiene ROLLUP pero ${sig.nombre} (el formato que sigue) no tiene ROLLDOWN: las páginas deben estar seguidas.`);
        break;
      }
      cadena.push(sig);
    }
    if (cadena.length > 1) {
      paginasDe.set(r, cadena);
      cadena.slice(1).forEach((x) => paginaSiguiente.add(x));
    }
  });
  const formatos = p.registros.filter((r) => r.clase !== 'subfile' && r !== ayuda && !esVisor(r) && !paginaSiguiente.has(r));
  /** Opciones de un subfile: 2, 4 y 5, y 7, 8 y 9 para los textos largos de su archivo. */
  const opcionesDe = (u: UsoArchivo | undefined): Array<{ valor: string; texto: string; visor?: (typeof visores)[number] }> => [
    ...OPCIONES,
    ...(u ? visores.filter((v) => v.archivo === u.archivo && datosVisores.some((d) => d.visor === v)) : []).slice(0, 3).map((v, i) => ({ valor: String(7 + i), texto: `Ver ${v.campo}`, visor: v })),
  ];
  const inicial = formatos.find((r) => r.nombre.toUpperCase() === op.formatoInicial.toUpperCase());
  if (!inicial) throw new Error(`El formato ${op.formatoInicial} no está en la pantalla (debe ser un formato normal o el control de un subfile).`);
  const sflDe = (c: Registro): Registro | null =>
    c.clase === 'control-subfile' ? (p.registros.find((r) => r.clase === 'subfile' && r.nombre === c.subfileControlado) ?? null) : null;

  // Formatos que solo se escriben (sin entrada, con OVERLAY): mensajes y teclas.
  const soloEscritura = (r: Registro) =>
    r.clase === 'normal' && r !== inicial && camposDe(r).every((c) => !usoEntrada(c)) && r.keywords.some((k) => k.nombre === 'OVERLAY');
  const tieneEntrada = (r: Registro) => camposDe(r).some(usoEntrada);
  const tieneSalida = (r: Registro) => camposDe(r).some(usoSalida);
  const conIndicadores = (r: Registro) => indara && indicadoresDe(r).length > 0;

  // --- Archivos de los campos con REFFLD ---
  const usos: UsoArchivo[] = [];
  const archivos = new Map<string, CampoDeArchivo[]>();
  const unicos = new Set<string>();
  for (const r of p.registros) {
    const porArchivo = new Map<string, Campo[]>();
    for (const c of camposDe(r)) {
      const ref = archivoDeReferencia(c);
      if (!ref) continue;
      porArchivo.set(ref.archivo, [...(porArchivo.get(ref.archivo) ?? []), c]);
    }
    for (const [archivo, campos] of porArchivo) {
      if (!RE_NOMBRE.test(archivo)) continue;
      const tabla = op.resolverArchivo?.(archivo) ?? null;
      if (!tabla) {
        adv.push(`El archivo ${archivo} (de los campos de ${r.nombre}) no está abierto en Tablas: no se genera su acceso.`);
        continue;
      }
      const deArchivo = camposDelArchivo(tabla, op.resolverArchivo);
      archivos.set(archivo, deArchivo);
      if (tabla.keywords.some((k) => k.nombre === 'UNIQUE')) unicos.add(archivo);
      const pares = campos.flatMap((c) => {
        const ref = archivoDeReferencia(c)!;
        const a = deArchivo.find((x) => x.nombre === ref.campo);
        if (!a) adv.push(`El campo ${ref.campo} no está en ${archivo}.`);
        return a ? [{ pantalla: c, archivo: a }] : [];
      });
      usos.push({ archivo, registro: r, campos: pares, llaves: deArchivo.filter((x) => x.llave) });
    }
  }
  const usoDe = (r: Registro) => usos.filter((u) => u.registro === r);
  const tablaSql = (a: string) => (op.bibliotecaDatos?.trim() ? `${op.bibliotecaDatos.trim().toUpperCase()}/${a}` : a);
  const hv = (c: CampoDeArchivo, a: string) => `${c.nombre}-${a}`.slice(0, 30);
  /** Los usos de un formato; en un detalle de varias páginas, con los campos de todas (cada uno con su formato). */
  const usosConPaginas = (r: Registro): UsoArchivo[] => {
    const cadena = paginasDe.get(r);
    return usoDe(r).map((u) =>
      cadena
        ? {
            ...u,
            campos: cadena.flatMap((pg) =>
              usoDe(pg)
                .filter((x) => x.archivo === u.archivo)
                .flatMap((x) => x.campos.map((c) => ({ ...c, formato: pg.nombre }))),
            ),
          }
        : u,
    );
  };

  // --- Detalle de las opciones 2 (modificar) y 5 (consultar) de un subfile ---
  const todasLasLlaves = (u: UsoArchivo) => u.llaves.every((k) => u.campos.some((c) => c.archivo.nombre === k.nombre));
  const llavesEnEntrada = (u: UsoArchivo) => u.llaves.every((k) => u.campos.some((c) => c.archivo.nombre === k.nombre && usoEntrada(c.pantalla)));
  /**
   * Formato donde se muestra un registro del archivo: uno normal con todos los campos de su llave.
   * Se prefiere el que tiene la llave de entrada (se escribe en la pantalla); si no, la llave se muestra
   * y la deja quien lo llama (la opción del subfile).
   */
  const detalleDe = (archivo: string): Registro | undefined => {
    const uso = (f: Registro) => usoDe(f).find((x) => x.archivo === archivo && x.llaves.length > 0 && todasLasLlaves(x));
    const candidatos = formatos.filter((f) => f.clase === 'normal' && !soloEscritura(f) && uso(f));
    return candidatos.find((f) => llavesEnEntrada(uso(f)!)) ?? candidatos[0];
  };
  const detallesDeOpciones = new Set<Registro>();
  for (const ctl of formatos.filter((r) => r.clase === 'control-subfile')) {
    const sfl = sflDe(ctl);
    const u = sfl && camposDe(sfl).some(esOpcion) ? usoDe(sfl)[0] : undefined;
    if (!u || u.llaves.length === 0 || !llavesEnEntrada(u)) continue;
    const d = detalleDe(u.archivo);
    if (d) detallesDeOpciones.add(d);
  }
  /** Indicador que protege los campos del detalle (DSPATR(PR) con indicador), para consultar sin modificar. */
  const indicadorProteccion = (r: Registro): number | null => {
    for (const c of camposDe(r)) {
      const k = c.keywords.find((x) => x.nombre === 'DSPATR' && /\bPR\b/i.test(x.parametros) && x.indicadores.length === 1 && !x.indicadores[0].negado);
      if (k) return k.indicadores[0].numero;
    }
    return null;
  };

  // Largo de cada texto largo (el del campo en el archivo) y de cada línea del visor.
  const datosVisores = visores.flatMap((v) => {
    const tabla = op.resolverArchivo?.(v.archivo) ?? null;
    const campo = tabla ? camposDelArchivo(tabla, op.resolverArchivo).find((c) => c.nombre === v.campo) : undefined;
    const linea = camposDe(v.subfile)[0];
    if (!campo || !linea) {
      adv.push(`${v.control.nombre}: muestra ${v.campo} de ${v.archivo}, que no está abierto en Tablas (o no tiene ese campo): no se genera.`);
      return [];
    }
    return [{ visor: v, longitud: campo.longitud, ancho: linea.longitud, linea: linea.nombre }];
  });

  const teclas = [...p.teclasFuncion].sort((a, b) => a.numero - b.numero);
  const hayTecla = (n: number) => teclas.some((t) => t.numero === n);

  const t: string[] = [];
  // --- Identificación y entorno ---
  t.push(
    areaA('IDENTIFICATION DIVISION.'),
    comentario('------------------------'),
    areaA(`PROGRAM-ID.  ${programa}.`),
    areaA(`AUTHOR. ${(op.autor.trim() || 'APPISERIES').toUpperCase().replace(/[^A-Z0-9 ]/g, '')}.`),
    comentario(` Programa de la pantalla ${dspf}. Generado por AppISERIES.`),
    comentario(sql ? ' COBOL con SQL: compilar con COMMIT(*NONE).' : ' COBOL con E/S nativa.'),
    areaA('ENVIRONMENT DIVISION.'),
    areaA('CONFIGURATION SECTION.'),
    areaA('SOURCE-COMPUTER.  IBM-AS400.'),
    areaA('OBJECT-COMPUTER.  IBM-AS400.'),
    areaA('INPUT-OUTPUT SECTION.'),
    areaA('FILE-CONTROL.'),
    comentario('-------------'),
    areaB(`SELECT PANTALLA   ASSIGN        TO WORKSTATION-${dspf}-SI`),
    areaB('ORGANIZATION  IS TRANSACTION', 6),
    areaB('ACCESS MODE   IS DYNAMIC', 6),
    areaB('RELATIVE KEY  IS NREL', 6),
    areaB('CONTROL-AREA  IS AREA-CONTROL', 6),
    areaB('FILE STATUS   IS FS-PANTALLA.', 6),
  );
  if (!sql) {
    for (const a of archivos.keys()) {
      t.push(
        areaB(`SELECT ${a.padEnd(10)} ASSIGN        TO DATABASE-${a}`),
        areaB('ORGANIZATION  IS INDEXED', 6),
        areaB('ACCESS MODE   IS DYNAMIC', 6),
        areaB('RECORD KEY    IS EXTERNALLY-DESCRIBED-KEY', 6),
        ...(unicos.has(a) ? [] : [areaB('WITH DUPLICATES', 9)]),
        areaB(`FILE STATUS   IS FS-${a}.`, 6),
      );
    }
  }
  t.push(
    areaA('DATA DIVISION.'),
    areaA('FILE SECTION.'),
    comentario('-------------'),
    areaA('FD  PANTALLA LABEL RECORD STANDARD.'),
    areaA(`01  R-PANTALLA           PIC X(${p.tamano.filas * p.tamano.columnas}).`),
  );
  if (!sql) {
    for (const a of archivos.keys()) {
      t.push(areaA(`FD  ${a} LABEL RECORD STANDARD.`), areaA(`01  REG-${a}.`), areaB(`COPY DDS-ALL-FORMATS OF ${a}.`));
    }
  }
  t.push(
    areaA('WORKING-STORAGE SECTION.'),
    comentario('-----------------------'),
    areaA('77 NREL                  PIC 9(4).'),
    areaA('77 SALIR-WS              PIC X(1).'),
    areaA('77 HAY-REG               PIC X(1).'),
    ...(p.registros.some((r) => r.clase === 'subfile' && camposDe(r).some(esOpcion)) ? [areaA('77 HAY-OPC               PIC X(1).')] : []),
    ...(detallesDeOpciones.size > 0 ? [areaA('77 MODO-WS               PIC X(1).')] : []),
    ...(paginasDe.size > 0 ? [areaA('77 PAGINA-WS             PIC 9 VALUE 1.'), areaA('77 PAG-TECLA-WS          PIC X(1).')] : []),
    areaA('77 MENSAJE-WS            PIC X(78).'),
    ...(datosVisores.length > 0
      ? [
          areaA('77 TL-LARGO              PIC 9(5).'),
          areaA('77 TL-I                  PIC 9(5).'),
          areaA('77 FIN-VER               PIC X(1).'),
          // Múltiplo del largo de la línea: la última línea se mueve entera, con blancos al final.
          areaA(`77 TL-TEXTO              PIC X(${Math.max(...datosVisores.map((v) => Math.ceil(v.longitud / v.ancho) * v.ancho))}).`),
        ]
      : []),
    areaA('77 I-ON                  PIC 1 VALUE B"1".'),
    areaA('77 I-OFF                 PIC 1 VALUE B"0".'),
    ...formatos.filter((r) => !soloEscritura(r)).map((r) => areaA(`77 ${`FIN-${r.nombre}`.padEnd(21)} PIC X(1).`)),
  );
  if (sql) {
    t.push(areaA('77 SQLCODE-ED            PIC -(8)9.'), areaB('EXEC SQL'), areaB('INCLUDE SQLCA', 1), areaB('END-EXEC.'));
    for (const [a, campos] of archivos) {
      t.push(comentario(` Variables de ${a}`), areaA(`01 ${a}-WS.`));
      for (const c of campos) t.push(areaA(`   05 ${hv(c, a).padEnd(25)} PIC ${picDe(c)}.`));
    }
  }
  t.push(
    areaA('01 WS-ESTADOS.'),
    areaA('   05 FS-PANTALLA         PIC X(02) VALUE "00".'),
    ...(sql ? [] : [...archivos.keys()].map((a) => areaA(`   05 ${`FS-${a}`.padEnd(18)} PIC X(02) VALUE "00".`))),
    areaA('01 AREA-CONTROL.'),
    areaA('   05 MDTO               PIC 9(02).'),
    areaA('      88 INTRO           VALUE 00.'),
    ...teclas.map((k) => areaA(`      88 ${`F${k.numero}`.padEnd(15)}VALUE ${String(k.numero).padStart(2, '0')}.`)),
  );
  // Copias de la pantalla: entrada, salida e indicadores de cada formato que los tiene.
  for (const r of p.registros) {
    const f = r.nombre;
    if (tieneEntrada(r)) t.push(areaA(`01 ${f}-II.`), areaA(`   COPY DDS-${f}-I       OF ${dspf}.`));
    if (tieneSalida(r)) t.push(areaA(`01 ${f}-OO.`), areaA(`   COPY DDS-${f}-O       OF ${dspf}.`));
    if (conIndicadores(r)) t.push(areaA(`01 ${f}-IND.`), areaA(`   COPY DDS-${f}-INDIC   OF ${dspf}.`));
  }

  // --- Procedimiento ---
  t.push(
    areaA('PROCEDURE DIVISION.'),
    comentario('-------------------'),
    areaA('PRINCIPAL.'),
    areaB('PERFORM INICIO'),
    areaB(`PERFORM MOSTRAR-${inicial.nombre}`),
    areaB('PERFORM TERMINO'),
    areaB('GOBACK.'),
    comentario(),
    ...parrafo('INICIO'),
    areaB('OPEN I-O PANTALLA'),
    ...(sql ? [] : [...archivos.keys()].map((a) => areaB(`OPEN I-O ${a}`))),
    areaB('MOVE "N"    TO SALIR-WS'),
    areaB('MOVE SPACES TO MENSAJE-WS'),
    ...p.registros.flatMap((r) => [
      ...(tieneEntrada(r) ? [areaB(`INITIALIZE ${r.nombre}-II`)] : []),
      ...(tieneSalida(r) ? [areaB(`INITIALIZE ${r.nombre}-OO`)] : []),
    ]),
  );
  t[t.length - 1] += '.';
  t.push(
    comentario(),
    ...parrafo('TERMINO'),
    areaB(`CLOSE PANTALLA${sql ? '' : [...archivos.keys()].map((a) => ` ${a}`).join('')}.`),
    comentario(),
  );

  const escribir = (r: Registro, nivel: number): string[] => {
    const desde = tieneSalida(r) ? ` FROM ${r.nombre}-OO` : '';
    const lineas = [areaB(`WRITE R-PANTALLA${desde} FORMAT "${r.nombre}"`, nivel)];
    lineas.push(conIndicadores(r) ? areaB(`INDICATORS ARE ${r.nombre}-O-INDIC END-WRITE`, nivel + 2) : areaB('END-WRITE', nivel + 2));
    return lineas;
  };
  const leer = (r: Registro, nivel: number): string[] => {
    const into = tieneEntrada(r) ? ` INTO ${r.nombre}-II` : '';
    return [
      areaB(`READ PANTALLA${into} FORMAT "${r.nombre}"`, nivel),
      conIndicadores(r) ? areaB(`INDICATORS ARE ${r.nombre}-I-INDIC END-READ`, nivel + 2) : areaB('END-READ', nivel + 2),
    ];
  };
  const indicador = (r: Registro, ind: IndicadorCond | null, encendido: boolean, nivel: number): string[] => {
    if (!ind || !conIndicadores(r)) return [];
    const valor = encendido !== ind.negado ? 'I-ON ' : 'I-OFF';
    return [areaB(`MOVE ${valor} TO IN${String(ind.numero).padStart(2, '0')} OF ${r.nombre}-O-INDIC`, nivel)];
  };
  const mensajeEn = (r: Registro) => camposDe(r).find((c) => /^(MENSAJE|MSG|MENSAJ)/i.test(c.nombre) && usoSalida(c));

  // Formatos que solo se escriben (el pie de teclas, mensajes): se escriben con cada formato.
  // Un pie de pantalla completa va después de un formato de pantalla completa (si fuera antes, el
  // formato sin OVERLAY lo borraría) y antes de una ventana (después, la quitaría). Uno con
  // WINDOW(formato) va después de ese formato.
  const escritos = p.registros.filter((r) => r !== ayuda && soloEscritura(r));
  const ventanaDe = (r: Registro) => parametroDe(r.keywords, 'WINDOW')?.trim().toUpperCase() ?? null;
  const esVentana = (r: Registro) => r.keywords.some((k) => k.nombre === 'WINDOW');
  const escritosAntes = (r: Registro) => escritos.filter((x) => ventanaDe(x) === null && esVentana(r));
  const escritosDespues = (r: Registro) =>
    escritos.filter((x) => ventanaDe(x) === r.nombre.toUpperCase() || (ventanaDe(x) === null && !esVentana(r)));
  for (const r of escritos) {
    const lineas = escribir(r, 0);
    lineas[lineas.length - 1] += '.';
    t.push(...parrafo(`ESCRIBIR-${r.nombre}`), ...lineas, comentario());
  }
  // F1: la ayuda de teclas (formato AYUDA), hasta que se presione Enter.
  if (ayuda) {
    const escrita = escribir(ayuda, 0);
    t.push(
      ...parrafo('MUESTRA-AYUDA'),
      comentario(` F1: muestra las teclas de la pantalla (${ayuda.nombre}) y espera Enter.`),
      ...escrita,
      ...leer(ayuda, 0),
      areaB('MOVE ZEROES TO MDTO.'),
      comentario(),
    );
  }
  const teclaPropia = (n: number, sfl: Registro | null) => n === 3 || n === 12 || (n === 1 && ayuda !== null) || (sfl !== null && n === 5);

  for (const r of formatos.filter((x) => !soloEscritura(x))) {
    const f = r.nombre;
    const sfl = sflDe(r);
    const msg = mensajeEn(r);
    // El mensaje va al campo MENSAJE del formato o de un formato que se escribe con él (el pie, una línea de mensajes).
    const mensajes = (reg: Registro, propio: Campo | undefined): string[] => {
      const destinos = propio
        ? [{ formato: reg.nombre, campo: propio.nombre }]
        : [...escritosAntes(reg), ...escritosDespues(reg)].flatMap((x) => {
            const m = mensajeEn(x);
            return m ? [{ formato: x.nombre, campo: m.nombre }] : [];
          });
      if (destinos.length === 0) return [];
      return [
        ...destinos.map((d) => areaB(`MOVE MENSAJE-WS TO ${d.campo} OF ${d.formato}-OO`, 1)),
        areaB('MOVE SPACES     TO MENSAJE-WS', 1),
      ];
    };
    // Detalle de las opciones del subfile: en consulta (modo "C") se protegen los campos.
    const indProteccion = detallesDeOpciones.has(r) ? indicadorProteccion(r) : null;
    const proteccion = (reg: Registro): string[] =>
      indProteccion !== null && conIndicadores(reg)
        ? [
            areaB('IF MODO-WS = "C"', 1),
            areaB(`MOVE I-ON  TO IN${String(indProteccion).padStart(2, '0')} OF ${f}-O-INDIC`, 2),
            areaB('ELSE', 1),
            areaB(`MOVE I-OFF TO IN${String(indProteccion).padStart(2, '0')} OF ${f}-O-INDIC`, 2),
            areaB('END-IF', 1),
          ]
        : [];
    const cadena = sfl ? undefined : paginasDe.get(r);
    const ramas: string[] = [];
    const rama = (cond: string, ...sentencias: string[]) => ramas.push(areaB(`WHEN ${cond}`, 2), ...sentencias.map((s) => areaB(s, 3)));
    // AvPág y RePág llegan por su indicador, no como tecla de función: se atienden primero.
    if (cadena) {
      rama('PAG-TECLA-WS = "A"', `PERFORM PAGINA-SIGUIENTE-${f}`.slice(0, 41));
      rama('PAG-TECLA-WS = "R"', `PERFORM PAGINA-ANTERIOR-${f}`.slice(0, 41));
    }
    if (hayTecla(3)) rama('F3', 'MOVE "S" TO SALIR-WS');
    if (hayTecla(12)) rama('F12', `MOVE "S" TO FIN-${f}`);
    if (hayTecla(1) && ayuda) rama('F1', 'PERFORM MUESTRA-AYUDA');
    if (sfl && hayTecla(5)) rama('F5', `PERFORM CARGAR-${sfl.nombre}`);
    for (const k of teclas.filter((x) => !teclaPropia(x.numero, sfl))) {
      rama(`F${k.numero}`, `PERFORM TECLA-F${k.numero}-${f}`.slice(0, 41));
    }
    rama('INTRO', `PERFORM PROCESAR-${sfl ? sfl.nombre : f}`);
    rama('OTHER', 'CONTINUE');
    t.push(
      ...parrafo(`MOSTRAR-${f}`),
      ...(sfl ? [areaB(`PERFORM CARGAR-${sfl.nombre}`)] : []),
      areaB(`MOVE "N" TO FIN-${f}`),
      ...(cadena ? [areaB('MOVE 1 TO PAGINA-WS')] : []),
      areaB(`PERFORM UNTIL FIN-${f} = "S" OR SALIR-WS = "S"`),
      ...(cadena ? [] : mensajes(r, msg)),
      ...(cadena ? [] : proteccion(r)),
      ...escritosAntes(r).map((x) => areaB(`PERFORM ESCRIBIR-${x.nombre}`, 1)),
      ...(cadena ? [areaB(`PERFORM ESCRIBE-PAGINA-${f}`, 1)] : escribir(r, 1)),
      ...escritosDespues(r).map((x) => areaB(`PERFORM ESCRIBIR-${x.nombre}`, 1)),
      ...(cadena ? [areaB(`PERFORM LEE-PAGINA-${f}`, 1)] : leer(r, 1)),
      ...(sfl ? posicionDelCursor(r, 1) : []),
      areaB('EVALUATE TRUE', 1),
      ...ramas,
      areaB('END-EVALUATE', 1),
      areaB('END-PERFORM.'),
      comentario(),
    );
    // Teclas: un párrafo para completar.
    for (const k of teclas.filter((x) => !teclaPropia(x.numero, sfl))) {
      t.push(
        ...parrafo(`TECLA-F${k.numero}-${f}`),
        comentario(` F${k.numero}${k.texto ? ` (${k.texto.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 14)})` : ''} en ${f}: escriba aqui lo que hace.`),
        ...formatos
          .filter((x) => x !== r && !soloEscritura(x))
          .slice(0, 1)
          .map((x) => comentario(` Por ejemplo, para ir a otro formato: PERFORM MOSTRAR-${x.nombre}`)),
        areaB('CONTINUE.'),
        comentario(),
      );
    }
    if (!sfl) {
      // INTRO en un formato normal: leer los datos por la llave (si la pantalla tiene sus campos).
      const esDetalle = detallesDeOpciones.has(r);
      // En el detalle de las opciones del subfile la llave puede ser de salida: la deja la opción.
      const usosR = usosConPaginas(r);
      const leibles = usosR.filter((u) => u.llaves.length > 0 && (llavesEnEntrada(u) || (esDetalle && todasLasLlaves(u))));
      for (const u of usosR.filter((x) => !leibles.includes(x))) {
        adv.push(`${f}: no tiene como entrada todos los campos de la llave de ${u.archivo} (${u.llaves.map((k) => k.nombre).join(', ') || 'sin llave'}); no se genera su lectura por llave.`);
      }
      const u0 = leibles[0];
      if (esDetalle) {
        // Opción 2: INTRO graba los cambios. Opción 5: INTRO solo vuelve. Sin opción (formato inicial): lee por la llave.
        const graba = u0 !== undefined && sinRepetir(u0.campos.filter((c) => usoEntrada(c.pantalla))).some((c) => !sql || !c.archivo.llave);
        t.push(
          ...parrafo(`PROCESAR-${f}`),
          comentario(` INTRO: con la opcion 2 graba; con la 5 solo vuelve.`),
          areaB('EVALUATE MODO-WS'),
          areaB('WHEN "M"', 1),
          ...(graba
            ? [
                ...(cadena ? [areaB(`PERFORM GUARDA-PAGINA-${f}`, 2)] : []),
                areaB('MOVE SPACES TO MENSAJE-WS', 2),
                areaB(`PERFORM MODIFICAR-${u0.archivo}-${f}`, 2),
                areaB('IF MENSAJE-WS = SPACES', 2),
                areaB('MOVE "Registro modificado." TO MENSAJE-WS', 3),
                areaB(`MOVE "S" TO FIN-${f}`, 3),
                areaB('END-IF', 2),
              ]
            : [comentario('    Grabe aqui los cambios.'), areaB(`MOVE "S" TO FIN-${f}`, 2)]),
          areaB('WHEN "C"', 1),
          areaB(`MOVE "S" TO FIN-${f}`, 2),
          areaB('WHEN OTHER', 1),
          ...(u0 && llavesEnEntrada(u0) ? [areaB(`PERFORM LEER-${u0.archivo}-${f}`, 2)] : [areaB('CONTINUE', 2)]),
          areaB('END-EVALUATE.'),
          comentario(),
        );
      } else {
        t.push(
          ...parrafo(`PROCESAR-${f}`),
          comentario(` INTRO en ${f}: valide los datos y haga lo que corresponde.`),
          ...leibles.map((u) => areaB(`PERFORM LEER-${u.archivo}-${f}`)),
          areaB('CONTINUE.'),
          comentario(),
        );
      }
      for (const u of leibles) t.push(...accesoPorLlave(u, f));
      if (cadena) t.push(...parrafosDePaginas(f, cadena, leibles[0]));
    } else {
      t.push(...subfile(r, sfl));
    }
  }

  /**
   * Detalle de varias páginas: escribir y leer la página actual, pasar de una a otra con AvPág y RePág, y llevar lo
   * escrito en la página al archivo (GUARDA-PAGINA) y del archivo a la página (CARGA-PAGINA).
   */
  function parrafosDePaginas(f: string, cadena: Registro[], u: UsoArchivo | undefined): string[] {
    const o: string[] = [];
    const total = cadena.length;
    const cierra = (l: string[]): string[] => {
      l[l.length - 1] += '.';
      return l;
    };
    const indProt = indicadorProteccion(cadena[0]);
    const ind2 = (n: number) => String(n).padStart(2, '0');
    // ESCRIBE-PAGINA: el mensaje y la protección (opción 5) en la página que se muestra.
    const escribe: string[] = [areaB('EVALUATE PAGINA-WS')];
    cadena.forEach((pg, i) => {
      const msg = mensajeEn(pg);
      escribe.push(
        areaB(`WHEN ${i + 1}`, 1),
        ...(msg ? [areaB(`MOVE MENSAJE-WS TO ${msg.nombre} OF ${pg.nombre}-OO`, 2)] : []),
        ...(indProt !== null && conIndicadores(pg)
          ? [
              areaB('IF MODO-WS = "C"', 2),
              areaB(`MOVE I-ON  TO IN${ind2(indProt)} OF ${pg.nombre}-O-INDIC`, 3),
              areaB('ELSE', 2),
              areaB(`MOVE I-OFF TO IN${ind2(indProt)} OF ${pg.nombre}-O-INDIC`, 3),
              areaB('END-IF', 2),
            ]
          : []),
        ...escribir(pg, 2),
      );
    });
    escribe.push(areaB('END-EVALUATE'), areaB('MOVE SPACES TO MENSAJE-WS'));
    o.push(...parrafo(`ESCRIBE-PAGINA-${f}`), ...cierra(escribe), comentario());
    // LEE-PAGINA: lee la página y deja en PAG-TECLA-WS si se pidió AvPág ("A") o RePág ("R").
    const lee: string[] = [areaB('MOVE SPACE TO PAG-TECLA-WS'), areaB('EVALUATE PAGINA-WS')];
    cadena.forEach((pg, i) => {
      const sig = indicadorDeRoll(pg, 'ROLLUP');
      const ant = indicadorDeRoll(pg, 'ROLLDOWN');
      lee.push(
        areaB(`WHEN ${i + 1}`, 1),
        ...leer(pg, 2),
        ...(sig !== null && i < total - 1
          ? [areaB(`IF IN${ind2(sig)} OF ${pg.nombre}-I-INDIC = I-ON`, 2), areaB('MOVE "A" TO PAG-TECLA-WS', 3), areaB('END-IF', 2)]
          : []),
        ...(ant !== null && i > 0
          ? [areaB(`IF IN${ind2(ant)} OF ${pg.nombre}-I-INDIC = I-ON`, 2), areaB('MOVE "R" TO PAG-TECLA-WS', 3), areaB('END-IF', 2)]
          : []),
      );
    });
    lee.push(areaB('END-EVALUATE'));
    o.push(...parrafo(`LEE-PAGINA-${f}`), comentario(' AvPag y RePag llegan por su indicador (ROLLUP y ROLLDOWN).'), ...cierra(lee), comentario());
    // GUARDA-PAGINA y CARGA-PAGINA: de la página al archivo y del archivo a la página.
    const campo = (c: { pantalla: Campo; archivo: CampoDeArchivo; formato?: string }, haciaArchivo: boolean) => {
      const a = u!.archivo;
      const archivo = sql ? hv(c.archivo, a) : `${c.archivo.nombre} OF REG-${a}`;
      return haciaArchivo ? areaB(`MOVE ${c.pantalla.nombre} OF ${c.formato}-II TO ${archivo}`, 2) : areaB(`MOVE ${archivo} TO ${c.pantalla.nombre} OF ${c.formato}-OO`, 2);
    };
    const porPagina = (haciaArchivo: boolean): string[] => {
      const l: string[] = [areaB('EVALUATE PAGINA-WS')];
      cadena.forEach((pg, i) => {
        const campos = u ? u.campos.filter((c) => c.formato === pg.nombre && (haciaArchivo ? usoEntrada(c.pantalla) : usoSalida(c.pantalla))) : [];
        l.push(areaB(`WHEN ${i + 1}`, 1), ...(campos.length > 0 ? campos.map((c) => campo(c, haciaArchivo)) : [areaB('CONTINUE', 2)]));
      });
      l.push(areaB('END-EVALUATE'));
      return l;
    };
    o.push(
      ...parrafo(`GUARDA-PAGINA-${f}`),
      comentario(' Lo escrito en la pagina actual pasa a los datos del archivo.'),
      ...cierra(porPagina(true)),
      comentario(),
      ...parrafo(`CARGA-PAGINA-${f}`),
      comentario(' Los datos del archivo pasan a la pagina actual.'),
      ...cierra(porPagina(false)),
      comentario(),
    );
    // Al cambiar de página se guarda lo escrito (solo al modificar) y se vuelve a cargar la página nueva.
    const cambiar = (nombre: string, ajuste: string[]): string[] => [
      ...parrafo(nombre),
      ...cierra([
        areaB('IF MODO-WS = "M"'),
        areaB(`PERFORM GUARDA-PAGINA-${f}`, 1),
        areaB('END-IF'),
        ...ajuste.map((x) => areaB(x)),
        areaB('IF MODO-WS = "M"'),
        areaB(`PERFORM CARGA-PAGINA-${f}`, 1),
        areaB('END-IF'),
      ]),
      comentario(),
    ];
    o.push(
      ...cambiar(`PAGINA-SIGUIENTE-${f}`, [`IF PAGINA-WS < ${total}`, '   ADD 1 TO PAGINA-WS', 'END-IF']),
      ...cambiar(`PAGINA-ANTERIOR-${f}`, ['IF PAGINA-WS > 1', '   SUBTRACT 1 FROM PAGINA-WS', 'END-IF']),
    );
    return o;
  }

  // --- Acceso a datos por la llave (formato normal) ---
  function accesoPorLlave(u: UsoArchivo, f: string): string[] {
    const a = u.archivo;
    const o: string[] = [];
    const deArchivoAPantalla = u.campos
      .filter((c) => usoSalida(c.pantalla))
      .map((c) => (sql ? areaB(`MOVE ${hv(c.archivo, a)} TO ${c.pantalla.nombre} OF ${c.formato ?? f}-OO`, 1) : areaB(`MOVE ${c.archivo.nombre} OF REG-${a} TO ${c.pantalla.nombre} OF ${c.formato ?? f}-OO`, 1)));
    // Con varias páginas lo escrito se pasa al archivo página por página (GUARDA-PAGINA), no aquí.
    const conPaginas = u.campos.some((c) => c.formato !== undefined);
    const dePantallaAArchivo = (nivel: number) =>
      conPaginas
        ? []
        : u.campos
            .filter((c) => usoEntrada(c.pantalla))
            .map((c) => (sql ? areaB(`MOVE ${c.pantalla.nombre} OF ${f}-II TO ${hv(c.archivo, a)}`, nivel) : areaB(`MOVE ${c.pantalla.nombre} OF ${f}-II TO ${c.archivo.nombre} OF REG-${a}`, nivel)));
    const llavePantalla = (k: CampoDeArchivo) => u.campos.find((c) => c.archivo.nombre === k.nombre)!.pantalla.nombre;
    o.push(...parrafo(`LEER-${a}-${f}`), comentario(` Lee ${a} por su llave y muestra sus datos en ${f}.`));
    // Con la llave de salida (detalle de una opción del subfile) la deja quien llama, ya en el archivo.
    const llaveDeLaOpcion = !llavesEnEntrada(u);
    if (llaveDeLaOpcion) o.push(comentario(' La llave ya viene cargada por la opcion del subfile.'));
    if (sql) {
      if (!llaveDeLaOpcion) for (const k of u.llaves) o.push(areaB(`MOVE ${llavePantalla(k)} OF ${f}-II TO ${hv(k, a)}`));
      const unicos = sinRepetir(u.campos);
      const columnas = unicos.map((c) => c.archivo.nombre);
      o.push(
        areaB('EXEC SQL'),
        ...envolver(columnas.map((c, i) => `${c}${i < columnas.length - 1 ? ',' : ''}`), 1, 'SELECT'),
        ...envolver(unicos.map((c, i) => `:${hv(c.archivo, a)}${i < unicos.length - 1 ? ',' : ''}`), 2, 'INTO'),
        areaB(`FROM ${tablaSql(a)}`, 1),
        ...u.llaves.map((k, i) => areaB(`${i === 0 ? 'WHERE' : '  AND'} ${k.nombre} = :${hv(k, a)}`, 1)),
        areaB('END-EXEC'),
        areaB('IF SQLCODE = 0'),
        areaB('MOVE "S" TO HAY-REG', 1),
        ...deArchivoAPantalla,
        areaB('ELSE'),
        areaB('MOVE "N" TO HAY-REG', 1),
        areaB('IF SQLCODE = 100', 1),
        areaB(`MOVE "No existe en ${a}." TO MENSAJE-WS`, 2),
        areaB('ELSE', 1),
        areaB('MOVE SQLCODE TO SQLCODE-ED', 2),
        areaB('STRING "Error SQL " SQLCODE-ED DELIMITED BY SIZE', 2),
        areaB('INTO MENSAJE-WS END-STRING', 4),
        areaB('END-IF', 1),
        areaB('END-IF.'),
        comentario(),
      );
      // Agregar y modificar: quedan listos para llamarlos desde PROCESAR-f.
      const enEntrada = sinRepetir(u.campos.filter((c) => usoEntrada(c.pantalla)));
      if (enEntrada.length > 0) {
        o.push(
          ...parrafo(`AGREGAR-${a}-${f}`),
          ...dePantallaAArchivo(0),
          areaB('EXEC SQL'),
          areaB(`INSERT INTO ${tablaSql(a)}`, 1),
          ...envolver(enEntrada.map((c, i) => `${c.archivo.nombre}${i < enEntrada.length - 1 ? ',' : ')'}`), 2, '('),
          ...envolver(enEntrada.map((c, i) => `:${hv(c.archivo, a)}${i < enEntrada.length - 1 ? ',' : ')'}`), 2, 'VALUES ('),
          areaB('END-EXEC'),
          areaB('IF SQLCODE NOT = 0'),
          areaB('MOVE SQLCODE TO SQLCODE-ED', 1),
          areaB('STRING "Error SQL " SQLCODE-ED DELIMITED BY SIZE', 1),
          areaB('INTO MENSAJE-WS END-STRING', 3),
          areaB('END-IF.'),
          comentario(),
        );
        const noLlave = enEntrada.filter((c) => !c.archivo.llave);
        if (noLlave.length > 0) {
          o.push(
            ...parrafo(`MODIFICAR-${a}-${f}`),
            ...dePantallaAArchivo(0),
            areaB('EXEC SQL'),
            areaB(`UPDATE ${tablaSql(a)}`, 1),
            ...noLlave.map((c, i) => areaB(`${i === 0 ? '   SET' : '      '} ${c.archivo.nombre} = :${hv(c.archivo, a)}${i < noLlave.length - 1 ? ',' : ''}`, 1)),
            ...u.llaves.map((k, i) => areaB(`${i === 0 ? ' WHERE' : '   AND'} ${k.nombre} = :${hv(k, a)}`, 1)),
            areaB('END-EXEC'),
            areaB('IF SQLCODE NOT = 0'),
            areaB('MOVE SQLCODE TO SQLCODE-ED', 1),
            areaB('STRING "Error SQL " SQLCODE-ED DELIMITED BY SIZE', 1),
            areaB('INTO MENSAJE-WS END-STRING', 3),
            areaB('END-IF.'),
            comentario(),
          );
        }
      }
    } else {
      if (!llaveDeLaOpcion) for (const k of u.llaves) o.push(areaB(`MOVE ${llavePantalla(k)} OF ${f}-II TO ${k.nombre} OF REG-${a}`));
      o.push(
        areaB(`READ ${a} KEY IS EXTERNALLY-DESCRIBED-KEY`),
        areaB('INVALID KEY', 1),
        areaB('MOVE "N" TO HAY-REG', 2),
        areaB(`MOVE "No existe en ${a}." TO MENSAJE-WS`, 2),
        areaB('NOT INVALID KEY', 1),
        areaB('MOVE "S" TO HAY-REG', 2),
        ...deArchivoAPantalla.map((l) => `   ${l}`),
        areaB('END-READ.'),
        comentario(),
      );
      const enEntrada = sinRepetir(u.campos.filter((c) => usoEntrada(c.pantalla)));
      if (enEntrada.length > 0) {
        o.push(
          ...parrafo(`AGREGAR-${a}-${f}`),
          areaB(`INITIALIZE REG-${a}`),
          ...dePantallaAArchivo(0),
          areaB(`WRITE REG-${a}`),
          areaB('INVALID KEY', 1),
          areaB(`MOVE "Ya existe en ${a}." TO MENSAJE-WS`, 2),
          areaB('END-WRITE.'),
          comentario(),
          ...parrafo(`MODIFICAR-${a}-${f}`),
          comentario(` Antes lea con LEER-${a}-${f} (bloquea el registro).`),
          ...dePantallaAArchivo(0),
          areaB(`REWRITE REG-${a}`),
          areaB('INVALID KEY', 1),
          areaB(`MOVE "No se pudo modificar ${a}." TO MENSAJE-WS`, 2),
          areaB('END-REWRITE.'),
          comentario(),
        );
      }
    }
    return o;
  }

  // --- Subfile: carga y opciones ---
  function subfile(ctl: Registro, sfl: Registro): string[] {
    const s = sfl.nombre;
    const maximo = Number(parametroDe(ctl.keywords, 'SFLSIZ') ?? '') || 9999;
    const o: string[] = [...parrafo(`CARGAR-${s}`)];
    // Limpiar: SFLCLR encendido, SFLDSP y SFLDSPCTL apagados.
    o.push(
      ...indicador(ctl, indicadorDe(ctl, 'SFLCLR'), true, 0),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSP'), false, 0),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSPCTL'), false, 0),
      ...escribir(ctl, 0),
      ...indicador(ctl, indicadorDe(ctl, 'SFLCLR'), false, 0),
      areaB('MOVE ZEROES TO NREL'),
    );
    const u = usoDe(sfl)[0];
    if (usoDe(sfl).length > 1) adv.push(`${s}: tiene campos de varios archivos; la carga lee solo ${u.archivo}.`);
    const aSubfile = (nivel: number) =>
      u
        ? u.campos
            .filter((x) => usoSalida(x.pantalla))
            .map((x) => (sql ? areaB(`MOVE ${hv(x.archivo, u.archivo)} TO ${x.pantalla.nombre} OF ${s}-OO`, nivel) : areaB(`MOVE ${x.archivo.nombre} OF REG-${u.archivo} TO ${x.pantalla.nombre} OF ${s}-OO`, nivel)))
        : [];
    const escribirFila = (nivel: number) => [
      areaB('ADD 1 TO NREL', nivel),
      areaB(`WRITE SUBFILE R-PANTALLA${tieneSalida(sfl) ? ` FROM ${s}-OO` : ''} FORMAT "${s}"`, nivel),
      areaB('INVALID KEY CONTINUE', nivel + 2),
      areaB('END-WRITE', nivel + 2),
    ];
    if (u && sql) {
      const a = u.archivo;
      const cursor = `C_${a}`.slice(0, 18);
      o.push(
        areaB('EXEC SQL'),
        areaB(`DECLARE ${cursor} CURSOR FOR`, 1),
        ...envolver(sinRepetir(u.campos).map((x, i, l) => `${x.archivo.nombre}${i < l.length - 1 ? ',' : ''}`), 1, 'SELECT'),
        areaB(`FROM ${tablaSql(a)}`, 1),
        ...(u.llaves.length > 0 ? envolver(u.llaves.map((k, i) => `${k.nombre}${i < u.llaves.length - 1 ? ',' : ''}`), 1, 'ORDER BY') : []),
        areaB('END-EXEC'),
        areaB('EXEC SQL'),
        areaB(`OPEN ${cursor}`, 1),
        areaB('END-EXEC'),
        areaB(`PERFORM UNTIL SQLCODE NOT = 0 OR NREL >= ${maximo}`),
        areaB('EXEC SQL', 1),
        areaB(`FETCH ${cursor}`, 2),
        ...envolver(sinRepetir(u.campos).map((x, i, l) => `:${hv(x.archivo, a)}${i < l.length - 1 ? ',' : ''}`), 3, 'INTO'),
        areaB('END-EXEC', 1),
        areaB('IF SQLCODE = 0', 1),
        ...aSubfile(2),
        ...escribirFila(2),
        areaB('END-IF', 1),
        areaB('END-PERFORM'),
        areaB('EXEC SQL'),
        areaB(`CLOSE ${cursor}`, 1),
        areaB('END-EXEC'),
      );
    } else if (u) {
      const a = u.archivo;
      o.push(
        areaB(`INITIALIZE REG-${a}`),
        areaB(`MOVE "S" TO HAY-REG`),
        ...startPorLlave(a),
        areaB('INVALID KEY MOVE "N" TO HAY-REG', 1),
        areaB('END-START'),
        areaB(`PERFORM UNTIL HAY-REG = "N" OR NREL >= ${maximo}`),
        areaB(`READ ${a} NEXT RECORD`, 1),
        areaB('AT END MOVE "N" TO HAY-REG', 2),
        areaB('END-READ', 1),
        areaB('IF HAY-REG = "S"', 1),
        ...aSubfile(2),
        ...escribirFila(2),
        areaB('END-IF', 1),
        areaB('END-PERFORM'),
      );
    } else {
      o.push(
        comentario(` Cargue aqui las filas de ${s}: por cada una, llene ${s}-OO`),
        comentario(' y escriba la fila:'),
        ...escribirFila(0).map((l) => `      *${l.slice(7)}`),
      );
    }
    // SFLEND: solo si hay filas y ya no quedan datos por cargar.
    const fin = u ? (sql ? 'SQLCODE NOT = 0' : 'HAY-REG = "N"') : null;
    const sflend = indicador(ctl, indicadorDe(ctl, 'SFLEND'), true, fin ? 2 : 1);
    const sflendNo = indicador(ctl, indicadorDe(ctl, 'SFLEND'), false, 2);
    o.push(
      areaB('IF NREL > 0'),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSP'), true, 1),
      ...(campoPosCur(ctl) ? [areaB(`MOVE 1 TO ${campoPosCur(ctl)} OF ${ctl.nombre}-OO`, 1)] : []),
      ...(sflend.length > 0 && fin ? [areaB(`IF ${fin}`, 1), ...sflend, areaB('ELSE', 1), ...sflendNo, areaB('END-IF', 1)] : sflend),
      areaB('ELSE'),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSP'), false, 1),
      areaB(`MOVE "No hay datos para mostrar." TO MENSAJE-WS`, 1),
      areaB('END-IF'),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSPCTL'), true, 0),
    );
    if (o[o.length - 1].trim() === '') o.pop();
    o[o.length - 1] += '.';
    o.push(comentario());
    const leerFila = (nivel: number) => [
      areaB(`READ SUBFILE PANTALLA NEXT MODIFIED${tieneEntrada(sfl) ? ` INTO ${s}-II` : ''}`, nivel),
      areaB(`FORMAT "${s}"`, nivel + 4),
      areaB('END-READ', nivel),
    ];
    const opcion = camposDe(sfl).find(esOpcion);
    if (!opcion) {
      // Sin campo de opción: las filas modificadas, para completar.
      o.push(
        ...parrafo(`PROCESAR-${s}`),
        comentario(` Filas de ${s} que el usuario modifico.`),
        ...leerFila(0),
        areaB('PERFORM UNTIL FS-PANTALLA NOT = "00"'),
        comentario(`    Haga aqui lo que corresponde a la fila (${s}-II).`),
        ...leerFila(1),
        areaB('END-PERFORM.'),
        comentario(),
      );
      return o;
    }
    // Con campo de opción: 2=Modificar, 4=Eliminar, 5=Consultar (como en el CRUD).
    const regRel = campoRegRel(ctl);
    const posCur = campoPosCur(ctl);
    o.push(
      ...parrafo(`PROCESAR-${s}`),
      comentario(` Filas de ${s} con una opcion escrita.`),
      areaB('MOVE "N" TO HAY-OPC'),
      ...leerFila(0),
      areaB('PERFORM UNTIL FS-PANTALLA NOT = "00"'),
      areaB('MOVE "S" TO HAY-OPC', 1),
      areaB(`EVALUATE ${opcion.nombre} OF ${s}-II`, 1),
      ...opcionesDe(u).flatMap((x) => [areaB(`WHEN "${x.valor}"`, 2), areaB(`PERFORM OPCION-${x.valor}-${s}`, 3)]),
      areaB('WHEN SPACES', 2),
      areaB('CONTINUE', 3),
      areaB('WHEN OTHER', 2),
      areaB('MOVE "Opcion no valida." TO MENSAJE-WS', 3),
      areaB('END-EVALUATE', 1),
      ...leerFila(1),
      areaB('END-PERFORM'),
      // Se vuelve a cargar (para limpiar las opciones) y se queda en la página donde estaba el cursor.
      areaB('IF HAY-OPC = "S"'),
      areaB(`PERFORM CARGAR-${s}`, 1),
      ...(regRel && posCur
        ? [
            areaB(`IF ${regRel} OF ${ctl.nombre}-II > 0`, 1),
            areaB(`AND ${regRel} OF ${ctl.nombre}-II <= NREL`, 2),
            areaB(`MOVE ${regRel} OF ${ctl.nombre}-II TO ${posCur} OF ${ctl.nombre}-OO`, 2),
            areaB('END-IF', 1),
          ]
        : []),
      areaB('END-IF.'),
      comentario(),
    );
    o.push(...parrafosDeOpciones(sfl, u));
    return o;
  }

  /** Campo oculto del control con SFLRCDNBR (la página que se muestra). */
  function campoPosCur(ctl: Registro): string | null {
    return camposDe(ctl).find((c) => c.keywords.some((k) => k.nombre === 'SFLRCDNBR'))?.nombre ?? null;
  }

  /** Campo que recibe el registro relativo del cursor (SFLCSRRRN(&CAMPO)). */
  function campoRegRel(ctl: Registro): string | null {
    const p = parametroDe(ctl.keywords, 'SFLCSRRRN')?.trim().replace(/^&/, '').toUpperCase();
    return p && camposDe(ctl).some((c) => c.nombre.toUpperCase() === p) ? p : null;
  }

  /** Después de leer el control: se muestra la página donde quedó el cursor. */
  function posicionDelCursor(ctl: Registro, nivel: number): string[] {
    const regRel = campoRegRel(ctl);
    const posCur = campoPosCur(ctl);
    if (!regRel || !posCur) return [];
    return [
      areaB(`IF ${regRel} OF ${ctl.nombre}-II > 0`, nivel),
      areaB(`MOVE ${regRel} OF ${ctl.nombre}-II TO ${posCur} OF ${ctl.nombre}-OO`, nivel + 1),
      areaB('END-IF', nivel),
    ];
  }

  /** Párrafos de las opciones 2, 4 y 5 de un subfile. Con la llave en la fila, quedan hechos. */
  function parrafosDeOpciones(sfl: Registro, u: UsoArchivo | undefined): string[] {
    const s = sfl.nombre;
    const o: string[] = [];
    // De dónde sale la llave de la fila: un campo de entrada u oculto del subfile con su REFFLD.
    const llaveFila = u
      ? u.llaves.map((k) => ({ k, campo: u.campos.find((c) => c.archivo.nombre === k.nombre && usoEntrada(c.pantalla))?.pantalla.nombre ?? null }))
      : [];
    const conLlave = u !== undefined && llaveFila.length > 0 && llaveFila.every((x) => x.campo !== null);
    if (u && !conLlave) {
      adv.push(`${s}: no tiene la llave de ${u.archivo} como campo oculto o de entrada; las opciones quedan para completar (use «Campos de un archivo…» o agregue HKnn ocultos con REFFLD).`);
    }
    // Formato donde se muestra un registro (el que lee el archivo por la llave).
    const detalle = u && conLlave ? detalleDe(u.archivo) : undefined;
    const usoDetalle = detalle && u ? usoDe(detalle).find((x) => x.archivo === u.archivo) : undefined;
    if (u && conLlave && !detalle) {
      adv.push(`${s}: no hay un formato con los campos de ${u.archivo} (y su llave) para mostrar el registro; 2=Modificar y 5=Consultar quedan para completar (agréguelo con «Detalle de un archivo…» en Pantallas).`);
    }
    for (const x of opcionesDe(u)) {
      o.push(...parrafo(`OPCION-${x.valor}-${s}`), comentario(` ${x.valor}=${x.texto} en una fila de ${s}.`));
      if (!u || !conLlave) {
        o.push(comentario(' Escriba aqui lo que hace la opcion.'), areaB('CONTINUE.'), comentario());
        continue;
      }
      const a = u.archivo;
      if (x.visor) {
        // 7=Ver: lee el texto largo del registro de la fila y lo muestra en su subfile de solo lectura.
        const campo = x.visor.campo;
        o.push(areaB('MOVE SPACES TO TL-TEXTO'));
        if (sql) {
          o.push(
            ...llaveFila.map((l) => areaB(`MOVE ${l.campo} OF ${s}-II TO ${hv(l.k, a)}`)),
            areaB('EXEC SQL'),
            areaB(`SELECT ${campo}`, 1),
            areaB('INTO :TL-TEXTO', 2),
            areaB(`FROM ${tablaSql(a)}`, 1),
            ...llaveFila.map((l, i) => areaB(`${i === 0 ? 'WHERE' : '  AND'} ${l.k.nombre} = :${hv(l.k, a)}`, 1)),
            areaB('END-EXEC'),
            areaB('IF SQLCODE = 0'),
            areaB(`PERFORM MOSTRAR-${x.visor.control.nombre}`, 1),
            areaB('ELSE'),
            areaB('IF SQLCODE = 100', 1),
            areaB(`MOVE "No existe en ${a}." TO MENSAJE-WS`, 2),
            areaB('ELSE', 1),
            areaB('MOVE SQLCODE TO SQLCODE-ED', 2),
            areaB('STRING "Error SQL " SQLCODE-ED DELIMITED BY SIZE', 2),
            areaB('INTO MENSAJE-WS END-STRING', 4),
            areaB('END-IF', 1),
            areaB('END-IF.'),
            comentario(),
          );
        } else {
          o.push(
            ...llaveFila.map((l) => areaB(`MOVE ${l.campo} OF ${s}-II TO ${l.k.nombre} OF REG-${a}`)),
            areaB(`READ ${a} KEY IS EXTERNALLY-DESCRIBED-KEY`),
            areaB('INVALID KEY', 1),
            areaB(`MOVE "No existe en ${a}." TO MENSAJE-WS`, 2),
            areaB('NOT INVALID KEY', 1),
            areaB(`MOVE ${campo} OF REG-${a} TO TL-TEXTO`, 2),
            areaB(`PERFORM MOSTRAR-${x.visor.control.nombre}`, 2),
            areaB('END-READ.'),
            comentario(),
          );
        }
        continue;
      }
      if (x.valor === '4') {
        if (sql) {
          o.push(
            ...llaveFila.map((l) => areaB(`MOVE ${l.campo} OF ${s}-II TO ${hv(l.k, a)}`)),
            areaB('EXEC SQL'),
            areaB(`DELETE FROM ${tablaSql(a)}`, 1),
            ...llaveFila.map((l, i) => areaB(`${i === 0 ? 'WHERE' : '  AND'} ${l.k.nombre} = :${hv(l.k, a)}`, 1)),
            areaB('END-EXEC'),
            areaB('IF SQLCODE = 0'),
            areaB('MOVE "Registro eliminado." TO MENSAJE-WS', 1),
            areaB('ELSE'),
            areaB('MOVE SQLCODE TO SQLCODE-ED', 1),
            areaB('STRING "Error SQL " SQLCODE-ED DELIMITED BY SIZE', 1),
            areaB('INTO MENSAJE-WS END-STRING', 3),
            areaB('END-IF.'),
            comentario(),
          );
        } else {
          o.push(
            ...llaveFila.map((l) => areaB(`MOVE ${l.campo} OF ${s}-II TO ${l.k.nombre} OF REG-${a}`)),
            areaB(`DELETE ${a} RECORD`),
            areaB('INVALID KEY', 1),
            areaB(`MOVE "No se pudo eliminar de ${a}." TO MENSAJE-WS`, 2),
            areaB('NOT INVALID KEY', 1),
            areaB('MOVE "Registro eliminado." TO MENSAJE-WS', 2),
            areaB('END-DELETE.'),
            comentario(),
          );
        }
        continue;
      }
      // 2 y 5: se lee el registro y se muestra en el formato de detalle.
      if (!detalle || !usoDetalle) {
        o.push(
          comentario(` La llave de la fila: ${llaveFila.map((l) => `${l.campo} OF ${s}-II`).join(', ')}.`),
          comentario(' Lea el registro y muestrelo en el formato de detalle.'),
          areaB('CONTINUE.'),
          comentario(),
        );
        continue;
      }
      const f = detalle.nombre;
      const protegible = indicadorProteccion(detalle) !== null;
      if (x.valor === '5' && !protegible) {
        adv.push(`${f}: no tiene campos protegidos con DSPATR(PR) y un indicador: en 5=Consultar los campos se pueden escribir, pero no se graba nada.`);
      }
      o.push(
        ...(x.valor === '2' ? [comentario(` ${f}: con INTRO graba (MODIFICAR-${a}-${f}).`)] : []),
        ...(x.valor === '5' ? [comentario(` ${f}: solo consulta, INTRO vuelve sin grabar.`)] : []),
        areaB(`MOVE "${x.valor === '2' ? 'M' : 'C'}" TO MODO-WS`),
        ...llaveFila.map((l) => {
          // La llave se pone en el detalle si es de entrada; si no, directo en el archivo (el detalle solo la muestra).
          const campoDetalle = usoDetalle.campos.find((c) => c.archivo.nombre === l.k.nombre)!;
          if (usoEntrada(campoDetalle.pantalla)) return areaB(`MOVE ${l.campo} OF ${s}-II TO ${campoDetalle.pantalla.nombre} OF ${f}-II`);
          return areaB(`MOVE ${l.campo} OF ${s}-II TO ${sql ? hv(l.k, a) : `${l.k.nombre} OF REG-${a}`}`);
        }),
        areaB(`PERFORM LEER-${a}-${f}`),
        areaB('IF HAY-REG = "S"'),
        areaB(`PERFORM MOSTRAR-${f}`, 1),
        areaB('END-IF'),
        areaB('MOVE SPACES TO MODO-WS.'),
        comentario(),
      );
    }
    return o;
  }

  // --- Textos largos: el visor de solo lectura (líneas de largo fijo desde la posición 1) ---
  for (const dv of datosVisores) {
    const ctl = dv.visor.control;
    const sflV = dv.visor.subfile;
    const V = ctl.nombre;
    const vlargo = camposDe(ctl).find((c) => c.nombre === 'VLARGO');
    const mensajeV = mensajeEn(ctl);
    t.push(
      ...parrafo(`MOSTRAR-${V}`),
      comentario(` Muestra ${dv.visor.campo} de ${dv.visor.archivo} (en TL-TEXTO), solo para leer.`),
      comentario(' El largo es hasta el ultimo caracter con datos.'),
      areaB(`MOVE ${dv.longitud} TO TL-LARGO`),
      areaB('MOVE "N" TO FIN-VER'),
      areaB('PERFORM UNTIL FIN-VER = "S"'),
      areaB('IF TL-LARGO = 0', 1),
      areaB('MOVE "S" TO FIN-VER', 2),
      areaB('ELSE', 1),
      areaB('IF TL-TEXTO(TL-LARGO:1) = SPACE OR LOW-VALUE', 2),
      areaB('SUBTRACT 1 FROM TL-LARGO', 3),
      areaB('ELSE', 2),
      areaB('MOVE "S" TO FIN-VER', 3),
      areaB('END-IF', 2),
      areaB('END-IF', 1),
      areaB('END-PERFORM'),
      ...indicador(ctl, indicadorDe(ctl, 'SFLCLR'), true, 0),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSP'), false, 0),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSPCTL'), false, 0),
      ...escribir(ctl, 0),
      ...indicador(ctl, indicadorDe(ctl, 'SFLCLR'), false, 0),
      areaB('MOVE ZEROES TO NREL'),
      areaB('MOVE 1 TO TL-I'),
      areaB('PERFORM UNTIL TL-I > TL-LARGO'),
      areaB(`MOVE TL-TEXTO(TL-I:${dv.ancho}) TO ${dv.linea} OF ${sflV.nombre}-OO`, 1),
      areaB('ADD 1 TO NREL', 1),
      areaB(`WRITE SUBFILE R-PANTALLA FROM ${sflV.nombre}-OO FORMAT "${sflV.nombre}"`, 1),
      areaB('INVALID KEY CONTINUE', 2),
      areaB('END-WRITE', 2),
      areaB(`ADD ${dv.ancho} TO TL-I`, 1),
      areaB('END-PERFORM'),
      ...(vlargo ? [areaB(`MOVE TL-LARGO TO ${vlargo.nombre} OF ${V}-OO`)] : []),
      ...(mensajeV ? [areaB(`MOVE SPACES TO ${mensajeV.nombre} OF ${V}-OO`)] : []),
      areaB('IF NREL > 0'),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSP'), true, 1),
      ...(indicador(ctl, indicadorDe(ctl, 'SFLDSP'), true, 1).length === 0 ? [areaB('CONTINUE', 1)] : []),
      areaB('ELSE'),
      ...(mensajeV
        ? [areaB(`MOVE "${dv.visor.campo} no tiene datos." TO ${mensajeV.nombre} OF ${V}-OO`, 1)]
        : [areaB(`MOVE "${dv.visor.campo} no tiene datos." TO MENSAJE-WS`, 1)]),
      areaB('END-IF'),
      ...indicador(ctl, indicadorDe(ctl, 'SFLDSPCTL'), true, 0),
      areaB('MOVE "N" TO FIN-VER'),
      areaB('PERFORM UNTIL FIN-VER = "S"'),
      ...escribir(ctl, 1),
      ...leer(ctl, 1),
      // Solo para leer: cualquier tecla vuelve (F3 además sale del programa). AvPag y RePag los atiende el sistema.
      ...(hayTecla(3) ? [areaB('IF F3', 1), areaB('MOVE "S" TO SALIR-WS', 2), areaB('END-IF', 1)] : []),
      areaB('MOVE "S" TO FIN-VER', 1),
      areaB('END-PERFORM'),
      areaB('MOVE ZEROES TO MDTO.'),
      comentario(),
    );
  }

  const largas = t.filter((l) => l.length > 72);
  if (largas.length > 0) adv.push(`${largas.length} líneas pasan de la columna 72; revíselas en el editor.`);
  return { cobol: `${t.join('\n')}\n`, advertencias: adv };
}

/** Formatos por los que puede partir el programa (normales y controles de subfile). */
export function formatosIniciales(p: PantallaDSPF): string[] {
  const ayuda = formatoDeAyuda(p);
  return p.registros.filter((r) => r.clase !== 'subfile' && r !== ayuda).map((r) => r.nombre);
}

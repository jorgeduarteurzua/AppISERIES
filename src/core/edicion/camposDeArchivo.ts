/**
 * Incorporar campos de un archivo de base de datos (PF o LF) a un formato de pantalla, como SDA:
 * cada campo queda con referencia al archivo (R en la columna 29 y REFFLD(CAMPO ARCHIVO)), con
 * su largo y tipo a la vista y, si se pide, su etiqueta (TEXT o COLHDG) a la izquierda.
 * El generador de programas usa esa referencia para saber de qué archivo viene cada campo.
 */
import { nuevoId } from '../modelo/ids';
import type { Campo, Constante, Keyword, PantallaDSPF, TipoCampo } from '../modelo/pantalla';
import { definicionDe } from '../tablas/generadorSql';
import { camposDe, llavesDe, nombreArchivoTabla, parametroDe, tipoDeTabla } from '../tablas/modelo';
import type { CampoTabla, Tabla } from '../tablas/modelo';
import { encabezadosDe, textoDe } from '../tablas/operacionesTabla';
import { dimensionElemento, marcoDe } from '../render/geometria';
import { agregarRegistro, nombreLibre } from './operaciones';
import { ultimaColumnaConBarra } from './validacion';
import { MAX_TEXTO_LARGO, MAX_VISORES, MIN_TEXTO_LARGO, agregarVisores } from './visorTextoLargo';

export type ResolverArchivo = (nombre: string) => Tabla | null;

export interface CampoDeArchivo {
  nombre: string;
  /** Definición efectiva (resuelve REFFLD dentro del archivo). */
  longitud: number;
  decimales: number;
  tipo: string;
  texto: string;
  encabezado: string;
  llave: boolean;
}

/** El físico de un lógico (primer PFILE), sin biblioteca. */
export function fisicoDe(t: Tabla): string | null {
  for (const r of t.registros) {
    const p = parametroDe(r.keywords, 'PFILE');
    if (p) return p.trim().split(/\s+/)[0].replace(/^.*\//, '').toUpperCase();
  }
  return null;
}

/**
 * Campos de un archivo con su definición. Un lógico sin lista de campos usa los de su físico.
 * Las llaves son las del propio archivo (las de un lógico, si es lógico).
 */
export function camposDelArchivo(tabla: Tabla, resolver?: ResolverArchivo): CampoDeArchivo[] {
  const registro = tabla.registros[0];
  if (!registro) return [];
  let origen = tabla;
  let campos: CampoTabla[] = camposDe(registro);
  if (campos.length === 0 && tipoDeTabla(tabla) === 'LF') {
    const pf = fisicoDe(tabla);
    const fisico = pf ? resolver?.(pf) : null;
    if (fisico?.registros[0]) {
      origen = fisico;
      campos = camposDe(fisico.registros[0]);
    }
  }
  const llaves = new Set(llavesDe(registro).map((k) => k.nombre.toUpperCase()));
  const adv: string[] = [];
  return campos.map((c) => {
    // En un lógico con lista de campos, la definición puede venir del físico.
    let d = definicionDe(c, origen, { resolverArchivo: resolver }, adv);
    if (origen === tabla && tipoDeTabla(tabla) === 'LF' && c.longitud === null && c.tipoDato === '') {
      const fisico = fisicoDe(tabla) ? resolver?.(fisicoDe(tabla)!) : null;
      const enFisico = fisico?.registros[0] ? camposDe(fisico.registros[0]).find((x) => x.nombre === c.nombre) : undefined;
      if (fisico && enFisico) d = definicionDe(enFisico, fisico, { resolverArchivo: resolver }, adv);
    }
    return {
      nombre: c.nombre.toUpperCase(),
      longitud: d.longitud ?? 1,
      decimales: d.decimales ?? 0,
      tipo: d.tipo || 'A',
      texto: textoDe(c),
      encabezado: encabezadosDe(c).join(' ').replace(/\s+/g, ' ').trim(),
      llave: llaves.has(c.nombre.toUpperCase()),
    };
  });
}

export type EtiquetaCampo = 'texto' | 'encabezado' | 'nombre' | 'ninguna';

export interface OpcionesIncorporar {
  /** Nombre del archivo (miembro), sin biblioteca. */
  archivo: string;
  tabla: Tabla;
  resolver?: ResolverArchivo;
  regId: string;
  /** Campos a incorporar, en el orden en que se ubican (uno por fila). */
  campos: string[];
  uso: 'entrada' | 'salida' | 'ambos';
  etiqueta: EtiquetaCampo;
  /** Posición de la primera etiqueta (o del primer campo, sin etiquetas). */
  fila: number;
  columna: number;
  /**
   * En un subfile: agrega como ocultos (HKnn, con REFFLD) los campos de la llave del archivo, para
   * saber a qué registro corresponde la fila elegida. Por defecto sí.
   */
  llavesOcultas?: boolean;
}

/** Tipo de dato con que el campo se ve en la pantalla. Los numéricos de la base se ven como zoned. */
function tipoPantalla(tipo: string): TipoCampo {
  if (tipo === 'P' || tipo === 'B' || tipo === 'S' || tipo === 'F') return 'S';
  if (tipo === 'L' || tipo === 'T' || tipo === 'Z') return tipo as TipoCampo;
  return 'A';
}

function textoEtiqueta(c: CampoDeArchivo, modo: EtiquetaCampo): string {
  const base = modo === 'texto' ? c.texto || c.encabezado : modo === 'encabezado' ? c.encabezado || c.texto : c.nombre;
  return (base || c.nombre).replace(/'/g, '').trim();
}

const kw = (nombre: string, parametros = ''): Keyword => ({ nombre, parametros, indicadores: [] });

/** Agrega los campos al formato. Lanza un Error con el motivo si no se puede. */
export function incorporarCampos(
  p: PantallaDSPF,
  op: OpcionesIncorporar,
): { pantalla: PantallaDSPF; agregados: string[]; avisos: string[] } {
  const registro = p.registros.find((r) => r.id === op.regId);
  if (!registro) throw new Error('El formato elegido no existe.');
  if (op.campos.length === 0) throw new Error('Elija al menos un campo.');
  const archivo = nombreArchivoTabla(op.archivo);
  const disponibles = new Map(camposDelArchivo(op.tabla, op.resolver).map((c) => [c.nombre, c]));
  const elegidos = op.campos.map((n) => {
    const c = disponibles.get(n.toUpperCase());
    if (!c) throw new Error(`El campo ${n} no está en ${archivo}.`);
    return c;
  });
  const existentes = new Set(registro.elementos.flatMap((e) => (e.tipo === 'campo' ? [e.nombre.toUpperCase()] : [])));
  const repetidos = elegidos.filter((c) => existentes.has(c.nombre)).map((c) => c.nombre);
  if (repetidos.length > 0) throw new Error(`El formato ${registro.nombre} ya tiene ${repetidos.join(', ')}.`);

  const etiquetas = elegidos.map((c) => (op.etiqueta === 'ninguna' ? '' : `${textoEtiqueta(c, op.etiqueta)} :`));
  const anchoEtiqueta = Math.max(0, ...etiquetas.map((e) => e.length));
  const columnaCampo = op.etiqueta === 'ninguna' ? op.columna : op.columna + anchoEtiqueta + 1;
  const { filas, columnas } = p.tamano;
  if (op.fila < 1 || op.columna < 1) throw new Error('La fila y la columna empiezan en 1.');
  const ultimaFila = op.fila + elegidos.length - 1;
  if (ultimaFila > filas) throw new Error(`No caben: los ${elegidos.length} campos llegan a la fila ${ultimaFila} y la pantalla tiene ${filas}.`);

  const nueva: PantallaDSPF = structuredClone(p);
  const destino = nueva.registros.find((r) => r.id === op.regId)!;
  const agregados: string[] = [];
  elegidos.forEach((c, i) => {
    const fila = op.fila + i;
    const tipo = tipoPantalla(c.tipo);
    const fecha = tipo === 'L' || tipo === 'T' || tipo === 'Z';
    const largo = fecha ? (tipo === 'L' ? 10 : tipo === 'T' ? 8 : 26) : c.longitud;
    if (columnaCampo + largo - 1 > columnas) {
      throw new Error(`El campo ${c.nombre} (${largo}) no cabe desde la columna ${columnaCampo} en ${columnas} columnas.`);
    }
    if (etiquetas[i]) {
      const cte: Constante = { tipo: 'constante', id: nuevoId('cte'), fila, columna: op.columna, texto: etiquetas[i], keywords: [], indicadores: [] };
      destino.elementos.push(cte);
    }
    const campo: Campo = {
      tipo: 'campo',
      id: nuevoId('campo'),
      nombre: c.nombre,
      longitud: largo,
      decimales: tipo === 'S' ? c.decimales : 0,
      tipoDato: tipo,
      uso: op.uso,
      fila,
      columna: columnaCampo,
      keywords: [kw('REFFLD', `${c.nombre} ${archivo}`), ...(op.uso === 'salida' ? [] : [kw('DSPATR', 'UL')])],
      indicadores: [],
      referencia: true,
      // Fechas y horas: el largo y el tipo no se escriben en el DDS (los da el archivo).
      heredada: fecha,
    };
    destino.elementos.push(campo);
    agregados.push(c.nombre);
  });

  // Subfile: la llave del archivo como campos ocultos (HK01, HK02...), como en el CRUD.
  if (destino.clase === 'subfile' && op.llavesOcultas !== false) {
    const usados = new Set(destino.elementos.flatMap((e) => (e.tipo === 'campo' ? [e.nombre.toUpperCase()] : [])));
    const yaOculta = (campo: string) =>
      destino.elementos.some((e) => e.tipo === 'campo' && e.uso === 'oculto' && archivoDeReferencia(e)?.campo === campo && archivoDeReferencia(e)?.archivo === archivo);
    let n = 1;
    for (const k of [...disponibles.values()].filter((x) => x.llave)) {
      if (yaOculta(k.nombre)) continue;
      while (usados.has(`HK${String(n).padStart(2, '0')}`)) n++;
      const nombre = `HK${String(n).padStart(2, '0')}`;
      usados.add(nombre);
      const tipo = tipoPantalla(k.tipo);
      const fecha = tipo === 'L' || tipo === 'T' || tipo === 'Z';
      destino.elementos.push({
        tipo: 'campo',
        id: nuevoId('campo'),
        nombre,
        longitud: fecha ? (tipo === 'L' ? 10 : tipo === 'T' ? 8 : 26) : k.longitud,
        decimales: tipo === 'S' ? k.decimales : 0,
        tipoDato: tipo,
        uso: 'oculto',
        fila: null,
        columna: null,
        keywords: [kw('REFFLD', `${k.nombre} ${archivo}`)],
        indicadores: [],
        referencia: true,
        heredada: fecha,
      });
      agregados.push(`${nombre} (llave ${k.nombre}, oculto)`);
    }
  }

  // Con SFLEND(*SCRBAR) se avisa (no se acomoda) si algún campo llega a la barra de desplazamiento.
  const avisos: string[] = [];
  if (destino.clase === 'subfile') {
    const control = nueva.registros.find((r) => r.clase === 'control-subfile' && r.subfileControlado === destino.nombre);
    if (control?.keywords.some((k) => k.nombre === 'SFLEND' && /\*SCRBAR/i.test(k.parametros))) {
      const marco = marcoDe(nueva, destino);
      const limite = ultimaColumnaConBarra(marco);
      for (const e of destino.elementos) {
        if (e.fila === null || e.columna === null || !agregados.includes(e.tipo === 'campo' ? e.nombre : '')) continue;
        const fin = e.columna + dimensionElemento(e, marco).ancho - 1;
        if (fin > limite) {
          avisos.push(`${e.tipo === 'campo' ? e.nombre : 'Un texto'} termina en la columna ${fin}: con SFLEND(*SCRBAR) debe terminar en la ${limite} o antes (CPD8186).`);
        }
      }
    }
  }
  return { pantalla: nueva, agregados, avisos };
}

/** De qué archivo viene un campo de pantalla (su REFFLD), o null. */
export function archivoDeReferencia(c: Campo): { campo: string; archivo: string } | null {
  if (!c.referencia) return null;
  const p = parametroDe(c.keywords, 'REFFLD');
  if (!p) return null;
  const [campo, archivo] = p.trim().split(/\s+/);
  if (!campo || !archivo || archivo === '*SRC') return null;
  return { campo: campo.replace(/^.*\//, '').toUpperCase(), archivo: archivo.replace(/^.*\//, '').toUpperCase() };
}

// ---------------------------------------------------------------------------
// Detalle de un archivo (para las opciones 2=Modificar y 5=Consultar de un subfile)
// ---------------------------------------------------------------------------

export interface OpcionesDetalle {
  /** Nombre del archivo (miembro), sin biblioteca. */
  archivo: string;
  tabla: Tabla;
  resolver?: ResolverArchivo;
  /** Nombre del formato; por defecto el primero libre de la forma DT01. */
  nombre?: string;
  etiqueta?: Exclude<EtiquetaCampo, 'ninguna'>;
}

/** Fila de los campos de texto largos: el mayor divisor exacto del largo que quepa (y no sea menor que 20), o el ancho. */
function segmentoCntfld(largo: number, disponible: number): number {
  for (let d = Math.min(disponible, largo - 1); d >= 20; d--) if (largo % d === 0) return d;
  return disponible;
}

/** Páginas del detalle de un archivo como máximo. */
const MAX_PAGINAS_DETALLE = 9;

/** Los primeros `cantidad` indicadores desde el 41 que ningún formato de la pantalla usa (ni como condición ni en ROLLUP/ROLLDOWN). */
function indicadoresLibresDesde41(p: PantallaDSPF, cantidad: number): number[] {
  const usados = new Set<number>();
  const ver = (l: Array<{ numero: number }>) => l.forEach((i) => usados.add(i.numero));
  for (const r of p.registros) {
    ver(r.indicadores);
    r.keywords.forEach((k) => {
      ver(k.indicadores);
      if (k.nombre === 'ROLLUP' || k.nombre === 'ROLLDOWN') usados.add(Number(k.parametros.trim()));
    });
    for (const e of r.elementos) {
      ver(e.indicadores);
      if (e.tipo === 'campo') e.keywords.forEach((k) => ver(k.indicadores));
    }
  }
  const libres: number[] = [];
  for (let n = 41; n <= 99 && libres.length < cantidad; n++) if (!usados.has(n)) libres.push(n);
  while (libres.length < cantidad) libres.push(libres[libres.length - 1] ?? 99);
  return libres;
}

/**
 * Agrega un formato de detalle de un archivo, como el del CRUD: una ventana con una línea por campo
 * (con REFFLD), la llave solo para mostrar, los demás campos de entrada y salida, protegidos con
 * DSPATR(PR) cuando un indicador está encendido (la opción 5=Consultar), y una línea de mensajes.
 * Lo que no cabe se avisa: los textos largos se parten con CNTFLD y lo demás se deja fuera.
 */
export function agregarDetalleDeArchivo(
  p: PantallaDSPF,
  op: OpcionesDetalle,
): { pantalla: PantallaDSPF; registroId: string; agregados: string[]; avisos: string[]; indicadorProteccion: number; paginas: string[] } {
  const archivo = nombreArchivoTabla(op.archivo);
  const campos = camposDelArchivo(op.tabla, op.resolver);
  if (campos.length === 0) throw new Error(`${archivo} no tiene campos.`);
  const avisos: string[] = [];
  if (!campos.some((c) => c.llave)) avisos.push(`${archivo} no tiene llave: las opciones 2 y 5 necesitan una para encontrar el registro.`);
  const nombre = (op.nombre ?? nombreLibre(p.registros.map((r) => r.nombre), 'DT')).toUpperCase();
  const modo = op.etiqueta ?? 'texto';

  const etiquetas = campos.map((c) => `${textoEtiqueta(c, modo)} :`.slice(0, 20));
  const anchoEtiqueta = Math.max(...etiquetas.map((e) => e.length));
  const columnaCampo = 2 + anchoEtiqueta + 1;
  const anchoMaximo = p.tamano.columnas - 6;
  const disponible = anchoMaximo - columnaCampo - 1;
  const filasMax = Math.max(4, p.tamano.filas - 8);

  interface Plan {
    campo: CampoDeArchivo;
    etiqueta: string;
    largo: number;
    tipo: TipoCampo;
    fecha: boolean;
    cntfld: number | null;
    filas: number;
  }
  const plan: Array<Plan | null> = campos.map((c, i) => {
    const tipo = tipoPantalla(c.tipo);
    const fecha = tipo === 'L' || tipo === 'T' || tipo === 'Z';
    const largo = fecha ? (tipo === 'L' ? 10 : tipo === 'T' ? 8 : 26) : c.longitud;
    if (largo <= disponible) return { campo: c, etiqueta: etiquetas[i], largo, tipo, fecha, cntfld: null, filas: 1 };
    if (tipo === 'A' && !c.llave) {
      const seg = segmentoCntfld(largo, disponible);
      return { campo: c, etiqueta: etiquetas[i], largo, tipo, fecha, cntfld: seg, filas: Math.ceil(largo / seg) };
    }
    avisos.push(`${c.nombre} (${largo}) no cabe en la ventana: no se agregó.`);
    return null;
  });
  // Las llaves entran siempre (y se repiten en cada página). Los demás campos se reparten en el orden del archivo:
  // si caben en una ventana va una sola; si no, se agregan páginas (AvPág y RePág). Un campo que no cabe ni solo
  // en una página: si es un texto largo se ve aparte, en un subfile de solo lectura (opciones 7, 8 y 9).
  const llavesPlan = plan.filter((x): x is Plan => x !== null && x.campo.llave);
  const filasLlaves = llavesPlan.reduce((a, x) => a + x.filas, 0);
  const noLlaves = plan.filter((x): x is Plan => x !== null && !x.campo.llave);
  const repartir = (libres: number): { paginas: Plan[][]; fuera: Plan[] } => {
    const paginas: Plan[][] = [[]];
    const fuera: Plan[] = [];
    let usadas = 0;
    for (const x of noLlaves) {
      if (x.filas > libres) {
        fuera.push(x);
        continue;
      }
      if (usadas + x.filas > libres) {
        paginas.push([]);
        usadas = 0;
      }
      paginas[paginas.length - 1].push(x);
      usadas += x.filas;
    }
    return { paginas, fuera };
  };
  let reparto = repartir(filasMax - filasLlaves);
  // Con varias páginas cada ventana lleva una línea más: «Pagina n de N».
  if (reparto.paginas.length > 1) reparto = repartir(filasMax - 1 - filasLlaves);
  while (reparto.paginas.length > MAX_PAGINAS_DETALLE) {
    for (const x of reparto.paginas.pop() ?? []) avisos.push(`${x.campo.nombre} no cabe: el detalle llega a ${MAX_PAGINAS_DETALLE} páginas.`);
  }
  const largos: Plan[] = [];
  for (const x of reparto.fuera) {
    if (x.tipo === 'A' && x.largo >= MIN_TEXTO_LARGO && x.largo <= MAX_TEXTO_LARGO && largos.length < MAX_VISORES) largos.push(x);
    else avisos.push(`${x.campo.nombre} no cabe: la ventana llega a ${filasMax} filas de campos.`);
  }
  const conPaginas = reparto.paginas.length > 1;
  // Una sola página: los campos en el orden del archivo. Con varias: las llaves arriba y después los campos de la página.
  const incluidos = new Set(reparto.paginas.flat().map((x) => x.campo.nombre));
  const contenidoPaginas: Plan[][] = conPaginas
    ? reparto.paginas.map((pg) => [...llavesPlan, ...pg])
    : [plan.filter((x): x is Plan => x !== null && (x.campo.llave || incluidos.has(x.campo.nombre)))];
  const elegidos = contenidoPaginas.flat();
  if (elegidos.length === 0) throw new Error('Ningún campo cabe en la ventana.');

  const filasPagina = (pg: Plan[]) => pg.reduce((a, x) => a + x.filas, 0);
  const filasCampos = Math.max(...contenidoPaginas.map(filasPagina));
  const largoMax = Math.max(...elegidos.map((x) => (x.cntfld ?? x.largo)));
  const titulo = `Detalle de ${archivo}`;
  // Teclas de la ventana: con la opción 2 (campos sin proteger) Intro graba; con la 5 solo vuelve.
  // Más cortos que 33 caracteres: así el texto cabe en la línea del DDS sin continuarlo.
  const teclasModificar = 'Intro=Grabar F12=Volver F3=Salir';
  const teclasConsultar = 'Intro/F12=Volver F3=Salir';
  const textoPagina = (n: number) => `Pagina ${n} de ${contenidoPaginas.length}  AvPag/RePag`;
  const ancho = Math.min(
    anchoMaximo,
    Math.max(columnaCampo + largoMax + 1, titulo.length + 4, teclasModificar.length + 4, conPaginas ? textoPagina(contenidoPaginas.length).length + 4 : 0),
  );
  // Debajo de los campos: MENSAJE, «Pagina n de N» (si hay varias) y las teclas. La última línea de una ventana es la de mensajes del sistema.
  const filaMensaje = 2 + filasCampos + (filasCampos < filasMax - (conPaginas ? 1 : 0) ? 1 : 0);
  const filaPagina = conPaginas ? filaMensaje + 1 : null;
  const filaTeclas = (filaPagina ?? filaMensaje) + 1;
  const alto = filaTeclas + 1;
  const fila = Math.max(2, Math.floor((p.tamano.filas - alto - 2) / 2));
  const columna = Math.max(2, Math.floor((p.tamano.columnas - ancho - 4) / 2));
  // Indicadores: el de protección (opción 5) y, con varias páginas, los de AvPág y RePág.
  const [indicador, indAvPag, indRePag] = indicadoresLibresDesde41(p, conPaginas ? 3 : 1);
  const agregados: string[] = [];
  const nombresPaginas: string[] = [];
  let base = p;
  let registroId = '';

  contenidoPaginas.forEach((contenido, n) => {
    const nombrePagina = n === 0 ? nombre : nombreLibre(base.registros.map((r) => r.nombre), 'DT').toUpperCase();
    const agregado = agregarRegistro(base, { tipo: 'normal', nombre: nombrePagina, ventana: { fila, columna, alto, ancho }, tituloArriba: titulo });
    base = agregado.pantalla;
    if (n === 0) registroId = agregado.registroId;
    nombresPaginas.push(nombrePagina);
    const reg = base.registros.find((r) => r.id === agregado.registroId)!;
    // AvPág y RePág devuelven los datos escritos y encienden su indicador, como una tecla de función.
    if (conPaginas && n < contenidoPaginas.length - 1) reg.keywords.push(kw('ROLLUP', String(indAvPag)));
    if (conPaginas && n > 0) reg.keywords.push(kw('ROLLDOWN', String(indRePag)));
    let f = 2;
    for (const x of contenido) {
      reg.elementos.push({ tipo: 'constante', id: nuevoId('cte'), fila: f, columna: 2, texto: x.etiqueta, keywords: [], indicadores: [] });
      const llave = x.campo.llave;
      reg.elementos.push({
        tipo: 'campo',
        id: nuevoId('campo'),
        nombre: x.campo.nombre,
        longitud: x.largo,
        decimales: x.tipo === 'S' ? x.campo.decimales : 0,
        tipoDato: x.tipo,
        uso: llave ? 'salida' : 'ambos',
        fila: f,
        columna: columnaCampo,
        keywords: [
          kw('REFFLD', `${x.campo.nombre} ${archivo}`),
          ...(llave ? [kw('DSPATR', 'HI')] : [kw('DSPATR', 'UL'), { nombre: 'DSPATR', parametros: 'PR', indicadores: [{ numero: indicador, negado: false }] }]),
          ...(x.cntfld ? [kw('CNTFLD', String(x.cntfld).padStart(3, '0'))] : []),
        ],
        indicadores: [],
        referencia: true,
        heredada: x.fecha,
      });
      if (n === 0) agregados.push(`${x.campo.nombre}${llave ? ' (llave, solo se muestra)' : ''}`);
      else if (!llave) agregados.push(x.campo.nombre);
      f += x.filas;
    }
    const mensaje: Campo = {
      tipo: 'campo',
      id: nuevoId('campo'),
      nombre: 'MENSAJE',
      longitud: Math.max(10, ancho - 2),
      decimales: 0,
      tipoDato: 'A',
      uso: 'salida',
      fila: filaMensaje,
      columna: 2,
      keywords: [kw('DSPATR', 'HI')],
      indicadores: [],
      referencia: false,
    };
    reg.elementos.push(mensaje);
    if (n === 0) agregados.push('MENSAJE');
    if (filaPagina !== null) {
      reg.elementos.push({ tipo: 'constante', id: nuevoId('cte'), fila: filaPagina, columna: 2, texto: textoPagina(n + 1), keywords: [kw('DSPATR', 'HI')], indicadores: [] });
    }
    for (const [texto, negado] of [[teclasModificar, true], [teclasConsultar, false]] as const) {
      reg.elementos.push({
        tipo: 'constante',
        id: nuevoId('cte'),
        fila: filaTeclas,
        columna: 2,
        texto,
        keywords: [kw('COLOR', 'BLU')],
        indicadores: [{ numero: indicador, negado }],
      });
    }
  });
  agregarVisores(
    base,
    archivo,
    largos.map((x) => ({ nombre: x.campo.nombre, longitud: x.largo, titulo: x.campo.encabezado || x.campo.texto })),
    [indicador],
    agregados,
    avisos,
  );
  return { pantalla: base, registroId, agregados, avisos, indicadorProteccion: indicador, paginas: nombresPaginas };
}
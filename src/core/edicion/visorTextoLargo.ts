/**
 * Visor de un texto largo en el editor de pantallas: un subfile de solo lectura que muestra un campo de texto que no
 * cabe en el detalle (como un XML de 20000), en líneas de largo fijo desde la posición 1. Lo agrega «Detalle de un
 * archivo…» y lo usa el generador de programas para la opción 7 (8 y 9) del subfile del archivo.
 *
 * El control lleva TEXT('Ver CAMPO de ARCHIVO'): así el generador sabe qué campo de qué archivo muestra.
 */
import { nuevoId } from '../modelo/ids';
import type { Constante, Keyword, PantallaDSPF, Registro } from '../modelo/pantalla';
import { parametroDe } from '../tablas/modelo';
import { nombreLibre } from './operaciones';

/** Un texto se ve aparte (en un subfile de solo lectura) desde este largo. */
export const MIN_TEXTO_LARGO = 100;
/** Lo que admite una variable de SQL. */
export const MAX_TEXTO_LARGO = 32000;
/** Textos largos por archivo como máximo: opciones 7, 8 y 9. */
export const MAX_VISORES = 3;

export interface CampoTextoLargo {
  nombre: string;
  longitud: number;
  /** Encabezado (COLHDG) o texto del campo: la opción dice «Ver» y esto. */
  titulo: string;
}

/** Qué muestra un visor: el campo, el archivo y el subfile. */
export interface Visor {
  campo: string;
  archivo: string;
  control: Registro;
  subfile: Registro;
}

const kw = (nombre: string, parametros = '', indicadores: number[] = []): Keyword => ({
  nombre,
  parametros,
  indicadores: indicadores.map((numero) => ({ numero, negado: false })),
});

const RE_MARCA = /^'?Ver ([A-Z0-9$#@_]+) de ([A-Z0-9$#@_]+)'?$/i;

/** Los visores de texto largo de una pantalla (por la marca TEXT del control). */
export function visoresDe(p: PantallaDSPF): Visor[] {
  const salida: Visor[] = [];
  for (const r of p.registros) {
    if (r.clase !== 'control-subfile') continue;
    const m = RE_MARCA.exec((parametroDe(r.keywords, 'TEXT') ?? '').trim());
    const sfl = p.registros.find((x) => x.clase === 'subfile' && x.nombre === r.subfileControlado);
    if (m && sfl) salida.push({ campo: m[1].toUpperCase(), archivo: m[2].toUpperCase(), control: r, subfile: sfl });
  }
  return salida;
}

/** Indicadores libres de la pantalla (desde `desde`), sin los que se pasan en `ocupados`. */
function indicadoresLibres(p: PantallaDSPF, cantidad: number, desde: number, ocupados: number[]): number[] {
  const usados = new Set<number>(ocupados);
  const ver = (l: Array<{ numero: number }>, a?: Array<Array<{ numero: number }>>) => {
    l.forEach((i) => usados.add(i.numero));
    a?.forEach((g) => g.forEach((i) => usados.add(i.numero)));
  };
  for (const r of p.registros) {
    ver(r.indicadores, r.alternativas);
    r.keywords.forEach((k) => ver(k.indicadores, k.alternativas));
    for (const e of r.elementos) {
      ver(e.indicadores, e.alternativas);
      if (e.tipo === 'campo') e.keywords.forEach((k) => ver(k.indicadores, k.alternativas));
    }
  }
  p.teclasFuncion.forEach((t) => usados.add(t.respuestaInd ?? t.numero));
  const libres: number[] = [];
  for (let n = desde; n <= 99 && libres.length < cantidad; n++) if (!usados.has(n)) libres.push(n);
  if (libres.length < cantidad) throw new Error('No quedan indicadores libres para el subfile del texto largo.');
  return libres;
}

/**
 * Agrega a la pantalla un visor por cada texto largo del archivo (en la misma pantalla, que ya se clonó): una ventana
 * con el largo con datos, una línea de mensajes y el subfile, con «Más...» debajo. Si el subfile del archivo tiene
 * una línea «Opciones:», se le agrega «7=Ver ...»; si no cabe, se avisa.
 */
export function agregarVisores(
  pantalla: PantallaDSPF,
  archivo: string,
  campos: CampoTextoLargo[],
  ocupados: number[],
  agregados: string[],
  avisos: string[],
): void {
  if (campos.length === 0) return;
  const { filas, columnas } = pantalla.tamano;
  // El borde inferior queda en fila + alto + 1 y el derecho en columna + ancho + 3.
  const ventana = { fila: 2, columna: 2, alto: filas - 4, ancho: columnas - 6 };
  const anchoLinea = ventana.ancho - 4;
  // La última línea de la ventana es la de mensajes del sistema y la anterior queda para «Más...».
  const pagina = ventana.alto - 4;
  const [dsp, ctlInd, clr] = indicadoresLibres(pantalla, 3, 60, ocupados);
  const yaHay = visoresDe(pantalla).filter((v) => v.archivo === archivo).length;
  campos.slice(0, Math.max(0, MAX_VISORES - yaHay)).forEach((c, i) => {
    const nombres = pantalla.registros.map((r) => r.nombre);
    const sfl = nombreLibre(nombres, 'VS');
    const ctl = nombreLibre([...nombres, sfl], 'VC');
    const opcion = String(7 + yaHay + i);
    const texto = `Ver ${(c.titulo || c.nombre).replace(/'/g, '').trim()}`.slice(0, 30);
    const lineas = Math.ceil(c.longitud / anchoLinea);
    const subfile: Registro = {
      id: nuevoId('reg'),
      nombre: sfl,
      clase: 'subfile',
      keywords: [kw('SFL')],
      indicadores: [],
      elementos: [
        {
          tipo: 'campo',
          id: nuevoId('campo'),
          nombre: 'VLINEA',
          longitud: anchoLinea,
          decimales: 0,
          tipoDato: 'A',
          uso: 'salida',
          fila: 3,
          columna: 2,
          keywords: [],
          indicadores: [],
          referencia: false,
        },
      ],
    };
    const control: Registro = {
      id: nuevoId('reg'),
      nombre: ctl,
      clase: 'control-subfile',
      subfileControlado: sfl,
      keywords: [
        kw('SFLCTL', sfl),
        kw('SFLSIZ', String(Math.min(9999, Math.max(pagina + 1, lineas))).padStart(4, '0')),
        kw('SFLPAG', String(pagina).padStart(4, '0')),
        kw('OVERLAY'),
        kw('SFLDSP', '', [dsp]),
        kw('SFLDSPCTL', '', [ctlInd]),
        kw('SFLCLR', '', [clr]),
        kw('SFLEND', '*MORE', [dsp]),
        kw('WINDOW', `${ventana.fila} ${ventana.columna} ${ventana.alto} ${ventana.ancho}`),
        kw('WDWBORDER', "(*COLOR BLU) (*DSPATR RI) (*CHAR '        ')"),
        kw('WDWTITLE', `(*TEXT '${texto}') (*COLOR WHT)`),
        kw('USRRSTDSP'),
        kw('TEXT', `'Ver ${c.nombre} de ${archivo}'`),
      ],
      indicadores: [],
      elementos: [
        { tipo: 'constante', id: nuevoId('cte'), fila: 1, columna: 2, texto: 'Largo con datos :', keywords: [], indicadores: [] },
        {
          tipo: 'campo',
          id: nuevoId('campo'),
          nombre: 'VLARGO',
          longitud: 5,
          decimales: 0,
          // EDTCDE solo vale con tipo Y (numérico editado) o en blanco: con S da CPD7554.
          tipoDato: 'Y',
          uso: 'salida',
          fila: 1,
          columna: 20,
          keywords: [kw('EDTCDE', 'Z')],
          indicadores: [],
          referencia: false,
        },
        { tipo: 'constante', id: nuevoId('cte'), fila: 1, columna: 28, texto: 'Intro/F12=Volver  F3=Salir', keywords: [kw('COLOR', 'BLU')], indicadores: [] },
        {
          tipo: 'campo',
          id: nuevoId('campo'),
          nombre: 'MENSAJE',
          longitud: anchoLinea,
          decimales: 0,
          tipoDato: 'A',
          uso: 'salida',
          fila: 2,
          columna: 2,
          keywords: [kw('DSPATR', 'HI')],
          indicadores: [],
          referencia: false,
        },
      ],
    };
    pantalla.registros.push(subfile, control);
    agregados.push(`${c.nombre} (texto largo: ${opcion}=${texto}, en ${ctl})`);

    // La opción en la línea «Opciones:» del control del subfile del archivo, si cabe.
    const delArchivo = pantalla.registros.filter(
      (r) =>
        r.clase === 'subfile' &&
        r.elementos.some(
          (e) => e.tipo === 'campo' && e.keywords.some((k) => k.nombre === 'REFFLD' && k.parametros.trim().toUpperCase().split(/\s+/)[1]?.replace(/^.*\//, '') === archivo),
        ),
    );
    let puesta = false;
    for (const s of delArchivo) {
      const ctlLista = pantalla.registros.find((r) => r.clase === 'control-subfile' && r.subfileControlado === s.nombre);
      const linea = ctlLista?.elementos.find((e): e is Constante => e.tipo === 'constante' && /^Opciones/i.test(e.texto.trim()));
      if (!linea) continue;
      if (new RegExp(`\\b${opcion}=`).test(linea.texto)) {
        puesta = true;
        continue;
      }
      const nueva = `${linea.texto.trimEnd()}   ${opcion}=${texto}`;
      if (linea.columna + nueva.length - 1 <= columnas - 1) {
        linea.texto = nueva;
        puesta = true;
      }
    }
    if (!puesta) avisos.push(`Agregue «${opcion}=${texto}» a la línea de opciones del subfile de ${archivo}.`);
  });
}

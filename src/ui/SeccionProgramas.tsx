import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { MensajeListado } from '@core/as400/listado';
import { estructuraDe } from '@core/fuentes/estructura';
import type { ElementoEstructura } from '@core/fuentes/estructura';
import { TIPOS_PROGRAMA, secuenciaDeLinea } from '@core/fuentes/lenguaje';
import { revisarFuente } from '@core/fuentes/revision';
import type { ProblemaFuente } from '@core/fuentes/revision';
import type { ModoArchivo } from '@core/generador/accesoArchivos';
import { generarProgramaConArchivos } from '@core/generador/programaConArchivos';
import type { TipoProgramaArchivos } from '@core/generador/programaConArchivos';
import { parsearDspf } from '@core/parser/parserDspf';
import { llavesDe, tipoDeTabla } from '@core/tablas/modelo';
import type { TipoFuente } from '@core/as400/tipos';
import { BotonAs400 } from './as400/BotonAs400';
import { AccionesFuentes } from './componentes/AccionesFuentes';
import { BotonesGuardar } from './componentes/BotonesGuardar';
import type { FuenteEnvio } from './estado/as400';
import { useConjuntoCrud } from './estado/conjuntoCrud';
import { guardarPrograma, useGuardado } from './estado/guardado';
import { nombreCortoPantalla } from './estado/nombres';
import { useProgramas } from './estado/storeProgramas';
import { DialogoRelaciones } from './relaciones/DialogoRelaciones';
import { useRelaciones } from './estado/storeRelaciones';
import { clasificarRelacion } from '@core/relaciones/clasificar';
import { useStore } from './estado/store';
import { resolverDesde, useTablas } from './estado/storeTablas';
import { EditorPrograma } from './programas/EditorPrograma';
import type { MarcaEditor, ResolverPantalla } from './programas/EditorPrograma';

const ETIQUETA_ESTRUCTURA: Record<ElementoEstructura['tipo'], string> = {
  division: 'División',
  seccion: 'Sección',
  parrafo: 'Párrafo',
  copy: 'COPY',
  programa: 'Programa',
  variable: 'Variable',
  etiqueta: 'Etiqueta',
  subrutina: 'Subrutina',
};

const NIVEL: Record<MensajeListado['nivel'], string> = { error: 'Error', aviso: 'Aviso', info: 'Info' };

/** La pantalla de un COPY DDS: la del editor de pantallas o la del CRUD, si se llama así. */
const resolverPantalla: ResolverPantalla = (nombre) => {
  const { pantalla, nombreArchivoActual } = useStore.getState();
  if (pantalla) {
    const n = nombreCortoPantalla(nombreArchivoActual ?? pantalla.nombre).replace(/\.[A-Za-z]+$/, '').toUpperCase();
    if (!nombre || n === nombre) return pantalla;
  }
  const c = useConjuntoCrud.getState().conjunto;
  if (c && (!nombre || c.nombrePantalla.toUpperCase() === nombre)) {
    try {
      return parsearDspf(c.ddsEditada ?? c.ddsPantalla, c.nombrePantalla);
    } catch {
      return null;
    }
  }
  return null;
};

/** El programa abierto, para el diálogo de envío. Al terminar, el listado vuelve al editor. */
function fuentesDelPrograma(): FuenteEnvio[] | null {
  const s = useProgramas.getState();
  if (s.texto === null || !s.info) return null;
  if (!s.info.envio) throw new Error(`los programas ${s.info.tipo} todavía no se compilan desde la aplicación`);
  if (s.miembro.trim() === '') throw new Error('falta el nombre del miembro');
  const lenguaje = s.info.lenguaje;
  const permitidos = Object.values(TIPOS_PROGRAMA)
    .filter((t) => t.lenguaje === lenguaje && t.envio)
    .map((t) => t.envio as TipoFuente);
  return [
    {
      clave: 'programa',
      etiqueta: 'Programa',
      tipo: s.info.envio,
      tiposPermitidos: permitidos,
      miembro: s.miembro,
      texto: s.texto,
      descripcion: '',
      incluido: true,
      alTerminar: (r) => useProgramas.getState().registrarCompilacion(r.listado),
    },
  ];
}

const TIPOS_COBOL = ['CBL', 'CBLLE', 'SQLCBL', 'SQLCBLLE'] as const;
const CLAVE_AUTOR = 'appiseries.autor';

function autorGuardado(): string {
  try {
    return window.localStorage.getItem(CLAVE_AUTOR) ?? '';
  } catch {
    return '';
  }
}

function FormularioNuevoPrograma({ onCerrar }: { onCerrar: () => void }) {
  const nuevo = useProgramas((s) => s.nuevo);
  const abrirGenerado = useProgramas((s) => s.abrirGenerado);
  const carpetaProgramas = useProgramas((s) => s.carpeta);
  const catalogo = useTablas((s) => s.catalogo);
  const biblioteca = useTablas((s) => s.biblioteca);
  const [tipo, setTipo] = useState('SQLCBL');
  const [miembro, setMiembro] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const [modos, setModos] = useState<Record<string, ModoArchivo>>({});
  const [bibliotecaDatos, setBibliotecaDatos] = useState(biblioteca);
  const [autor, setAutor] = useState(autorGuardado);
  const [busqueda, setBusqueda] = useState<string | null>(null);
  const [relacionesAbiertas, setRelacionesAbiertas] = useState(false);
  const guardadas = useRelaciones((s) => s.guardadas);
  const cargarRelaciones = useRelaciones((s) => s.cargar);
  /** Relaciones guardadas que el usuario no quiere generar (por defecto se generan todas). */
  const [sinGenerar, setSinGenerar] = useState<string[]>([]);
  useEffect(() => {
    void cargarRelaciones();
  }, [cargarRelaciones]);
  const valido = /^[A-Za-z$#@][A-Za-z0-9$#@_]{0,9}$/.test(miembro.trim());
  const esCobol = (TIPOS_COBOL as readonly string[]).includes(tipo);
  const tipoSql = tipo === 'SQLCBL' || tipo === 'SQLCBLLE';
  const archivos = useMemo(() => Object.keys(catalogo).sort(), [catalogo]);
  const elegidos = esCobol ? archivos.filter((a) => marcados.includes(a)) : [];
  /** Sin SQL en el tipo del programa, todo es nativo; con SQL, SQL salvo que se elija otra cosa. */
  const modoDe = (a: string): ModoArchivo => (tipoSql ? (modos[a] ?? 'sql') : 'nativo');
  const usaSql = elegidos.some((a) => modoDe(a) === 'sql');
  /** Las relaciones guardadas cuyos dos archivos están marcados. */
  const relacionesPosibles = useMemo(
    () => guardadas.relaciones.filter((r) => elegidos.includes(r.origen) && elegidos.includes(r.destino)),
    // elegidos se calcula en cada vuelta: su contenido es lo que cuenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guardadas, elegidos.join(',')],
  );
  const relacionesAGenerar = relacionesPosibles.filter((r) => !sinGenerar.includes(r.id));

  const resultado = useMemo(() => {
    if (elegidos.length === 0 || !valido) return null;
    try {
      return {
        ...generarProgramaConArchivos({
          nombrePrograma: miembro.trim(),
          tipo: tipo as TipoProgramaArchivos,
          autor,
          archivos: elegidos.map((a) => ({ nombre: a, tabla: catalogo[a], modo: modoDe(a) })),
          resolverArchivo: resolverDesde(catalogo),
          bibliotecaDatos: usaSql ? bibliotecaDatos : '',
          relaciones: relacionesAGenerar,
          catalogo,
        }),
        error: null as string | null,
      };
    } catch (e) {
      return { cobol: '', advertencias: [] as string[], error: e instanceof Error ? e.message : String(e) };
    }
    // modoDe depende de tipoSql y modos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elegidos.join(','), valido, miembro, tipo, autor, catalogo, modos, bibliotecaDatos, usaSql, relacionesPosibles, sinGenerar]);

  const buscar = async (propia: boolean) => {
    setBusqueda(null);
    const tablas = useTablas.getState();
    if (propia && carpetaProgramas) await tablas.abrirCarpetaEn(carpetaProgramas);
    else await tablas.abrirCarpeta();
    const n = Object.keys(useTablas.getState().catalogo).length;
    setBusqueda(n > 0 ? `${n} archivos encontrados.` : 'No se encontraron archivos PF o LF en esa carpeta.');
  };

  const crear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valido) return;
    if (resultado) {
      if (resultado.error) return;
      try {
        window.localStorage.setItem(CLAVE_AUTOR, autor);
      } catch {
        // Sin almacenamiento: no se recuerda el autor.
      }
      if (!abrirGenerado(resultado.cobol, tipo, miembro)) return;
      // Un uso por relación, una tras otra: cada una guarda el catálogo completo.
      const usadas = relacionesAGenerar;
      void (async () => {
        for (const r of usadas) await useRelaciones.getState().registrarUso(r);
      })();
    } else {
      nuevo(tipo, miembro);
    }
    onCerrar();
  };

  return (
    <form className="formulario-flotante dialogo-nuevo-programa" role="dialog" aria-label="Nuevo programa" onSubmit={crear}>
      <h3>Nuevo programa</h3>
      <label className="form-fila">
        <span className="form-etiqueta">Tipo</span>
        <select className="form-entrada" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {Object.values(TIPOS_PROGRAMA).map((t) => (
            <option key={t.tipo} value={t.tipo}>
              {t.tipo}
            </option>
          ))}
        </select>
      </label>
      <label className="form-fila">
        <span className="form-etiqueta">Miembro</span>
        <input className="form-entrada" maxLength={10} value={miembro} onChange={(e) => setMiembro(e.target.value.toUpperCase())} autoFocus />
      </label>

      {esCobol && (
        <section aria-label="Archivos del programa" className="nuevo-programa-archivos">
          <h4>Archivos del programa</h4>
          <p className="tenue">
            Cada archivo marcado trae sus definiciones y sus párrafos (leer, agregar, modificar, eliminar y recorrer). Cada uno usa un solo
            modo{tipoSql ? ': E/S nativa o SQL.' : ' (este tipo de programa no admite SQL).'}
          </p>
          {archivos.length === 0 ? (
            <p>No hay archivos abiertos: abra la carpeta con los fuentes PF y LF (la de la sección Tablas).</p>
          ) : (
            <div className="crud-tabla-scroll campos-archivo-lista">
              <table className="crud-campos">
                <thead>
                  <tr>
                    <th />
                    <th>Archivo</th>
                    <th>Tipo</th>
                    <th>Llave</th>
                    <th>Modo</th>
                  </tr>
                </thead>
                <tbody>
                  {archivos.map((a) => {
                    const t = catalogo[a];
                    const llaves = llavesDe(t.registros[0]).map((k) => k.nombre).join(', ');
                    const marcado = marcados.includes(a);
                    return (
                      <tr key={a}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Incluir ${a}`}
                            checked={marcado}
                            onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, a] : m.filter((x) => x !== a)))}
                          />
                        </td>
                        <td>{a}</td>
                        <td>{tipoDeTabla(t)}</td>
                        <td className="tenue">{llaves}</td>
                        <td>
                          {marcado && (
                            <select
                              className="form-entrada"
                              aria-label={`Modo de ${a}`}
                              value={modoDe(a)}
                              disabled={!tipoSql}
                              onChange={(e) => setModos((m) => ({ ...m, [a]: e.target.value as ModoArchivo }))}
                            >
                              <option value="nativo">Nativo</option>
                              <option value="sql">SQL</option>
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="tenue">
            {carpetaProgramas && (
              <button type="button" className="boton-secundario" onClick={() => void buscar(true)}>
                Buscar en la carpeta de programas
              </button>
            )}{' '}
            <button type="button" className="boton-secundario" onClick={() => void buscar(false)}>
              Abrir carpeta de archivos…
            </button>{' '}
            {busqueda}
          </p>
          {elegidos.length >= 2 && (
            <p className="tenue">
              <button type="button" className="boton-secundario" onClick={() => setRelacionesAbiertas(true)} title="Ver cómo se relacionan los archivos marcados y unir sus campos">
                Relacionar archivos…
              </button>{' '}
              Los {elegidos.length} archivos marcados se pueden relacionar por sus campos.
            </p>
          )}
          {relacionesAbiertas && <DialogoRelaciones archivos={elegidos} onCerrar={() => setRelacionesAbiertas(false)} />}
          {elegidos.length >= 2 && (
            <fieldset className="nuevo-programa-relaciones" aria-label="Lectura relacionada">
              <legend>Lectura relacionada</legend>
              {relacionesPosibles.length === 0 ? (
                <p className="tenue">Guarde las relaciones en el diagrama (Relacionar archivos…) para generar su lectura en el programa.</p>
              ) : (
                <>
                  <p className="tenue">Con el archivo de origen cargado, cada relación marcada lee el de destino (nativo o SQL, según el modo de cada archivo).</p>
                  <ul className="lista-compacta">
                    {relacionesPosibles.map((r) => {
                      const c = clasificarRelacion(r, catalogo);
                      const campos = r.pares.map((x) => (x.origen === x.destino ? x.origen : `${x.origen}=${x.destino}`)).join(', ');
                      return (
                        <li key={r.id}>
                          <label>
                            <input
                              type="checkbox"
                              aria-label={`Generar lectura de ${r.origen} a ${r.destino} (${campos})`}
                              checked={!sinGenerar.includes(r.id)}
                              onChange={(e) => setSinGenerar((l) => (e.target.checked ? l.filter((x) => x !== r.id) : [...l, r.id]))}
                            />{' '}
                            {r.origen} → {r.destino} ({campos}) <span className="tenue">{c.problemas.some((p) => p.nivel === 'error') ? 'con errores' : c.cardinalidad}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </fieldset>
          )}
          {elegidos.length > 0 && (
            <>
              {usaSql && (
                <label className="form-fila">
                  <span className="form-etiqueta">Biblioteca de datos</span>
                  <input
                    className="form-entrada"
                    maxLength={10}
                    placeholder="Opcional: si no, la lista de bibliotecas"
                    value={bibliotecaDatos}
                    onChange={(e) => setBibliotecaDatos(e.target.value.toUpperCase())}
                  />
                </label>
              )}
              <label className="form-fila">
                <span className="form-etiqueta">Autor</span>
                <input className="form-entrada" value={autor} onChange={(e) => setAutor(e.target.value)} />
              </label>
              {resultado?.error && (
                <p className="form-error" role="alert">
                  {resultado.error}
                </p>
              )}
              {resultado && !resultado.error && resultado.advertencias.length > 0 && (
                <ul className="lista-compacta" aria-label="Avisos del programa">
                  {resultado.advertencias.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      <div className="form-acciones">
        <button type="submit" disabled={!valido || !!resultado?.error}>
          Crear
        </button>
        <button type="button" className="boton-secundario" onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
/** Editor de programas: COBOL y CL (y RPG, solo para editar), con envío y compilación en el AS400. */
export function SeccionProgramas() {
  const carpeta = useProgramas((s) => s.carpeta);
  const archivos = useProgramas((s) => s.archivos);
  const error = useProgramas((s) => s.error);
  const texto = useProgramas((s) => s.texto);
  const info = useProgramas((s) => s.info);
  const miembro = useProgramas((s) => s.miembro);
  const nombreArchivo = useProgramas((s) => s.nombreArchivo);
  const ruta = useProgramas((s) => s.ruta);
  const origen = useProgramas((s) => s.origen);
  const modificado = useProgramas((s) => s.modificado);
  const mensajes = useProgramas((s) => s.mensajes);
  const listado = useProgramas((s) => s.listado);
  const irA = useProgramas((s) => s.irA);
  const conjunto = useConjuntoCrud((s) => s.conjunto);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  // El panel de problemas (formato y compilación) ocupa 340 px: en una ventana angosta tapa el fuente, así que
  // parte cerrado y se abre con el botón o cuando llega un listado del compilador.
  const [panelAbierto, setPanelAbierto] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1280);
  useEffect(() => {
    if (listado !== null) setPanelAbierto(true);
  }, [listado]);

  // La estructura y la revisión se calculan con un poco de retraso al escribir.
  const textoDiferido = useDeferredValue(texto ?? '');
  const lenguaje = info?.lenguaje ?? 'cobol';
  const estructura = useMemo(() => estructuraDe(textoDiferido, lenguaje), [textoDiferido, lenguaje]);
  const revision = useMemo(() => revisarFuente(textoDiferido, lenguaje), [textoDiferido, lenguaje]);
  const marcas: MarcaEditor[] = useMemo(
    () => [
      ...revision,
      ...mensajes.flatMap((m) => (m.linea ? [{ linea: m.linea, columna: 1, hasta: 200, nivel: m.nivel, mensaje: `${m.id} (${m.gravedad}): ${m.texto}` }] : [])),
    ],
    [revision, mensajes],
  );

  const problemas = revision.length + mensajes.filter((m) => m.nivel === 'error').length;
  const st = useProgramas.getState;
  const titulo = texto === null ? '' : origen === 'crud' ? `${miembro} (programa del CRUD)` : (nombreArchivo ?? `${miembro} (nuevo)`);

  return (
    <div className="app">
      <header className="app-barra">
        <span className="app-titulo">Programas (COBOL / CL)</span>
        {conjunto && (
          <button
            type="button"
            className="boton-secundario"
            title={`Abrir el programa ${conjunto.nombrePrograma} del último CRUD; lo que se edite se envía y se guarda con el CRUD`}
            onClick={() => st().abrirDelCrud()}
          >
            Programa del CRUD
          </button>
        )}
        <span className="barra-separador" aria-hidden="true" />
        <BotonesGuardar hayObjeto={texto !== null} modificado={modificado} tieneRuta={ruta !== null} alGuardar={(como) => void guardarPrograma(como)} />
        <span className="barra-separador" aria-hidden="true" />
        <BotonAs400
          hayObjeto={texto !== null && !!info?.envio}
          obtenerFuentes={fuentesDelPrograma}
          etiquetaEnviar="Enviar programa…"
          archivoTraer={info?.archivoFuente ?? 'QCBLSRC'}
        />
        {texto !== null && (
          <>
            <label className="programa-dato">
              <span className="tenue">Miembro</span>
              <input
                className="form-entrada"
                aria-label="Miembro"
                maxLength={10}
                value={miembro}
                onChange={(e) => st().cambiarMiembro(e.target.value)}
              />
            </label>
            <label className="programa-dato">
              <span className="tenue">Tipo</span>
              <select className="form-entrada" aria-label="Tipo del programa" value={info?.tipo ?? ''} onChange={(e) => st().cambiarTipo(e.target.value)}>
                {Object.values(TIPOS_PROGRAMA).map((t) => (
                  <option key={t.tipo} value={t.tipo}>
                    {t.tipo}
                  </option>
                ))}
              </select>
            </label>
            <span className="app-archivo" title={ruta ?? titulo}>
              {modificado && <span aria-label="con cambios sin guardar">● </span>}
              {titulo}
            </span>
          </>
        )}
      </header>

      {error && (
        <div className="app-error" role="alert">
          <span>{error}</span>
          <button type="button" className="boton-secundario" onClick={() => st().limpiarError()}>
            Cerrar
          </button>
        </div>
      )}
      {nuevoAbierto && <FormularioNuevoPrograma onCerrar={() => setNuevoAbierto(false)} />}

      <div className={`app-cuerpo app-cuerpo-edicion app-cuerpo-programas${panelAbierto ? '' : ' panel-cerrado'}`}>
        <aside className="app-lateral">
          <section className="lateral-seccion lateral-archivos">
            <h3>
              {carpeta ? 'Programas en carpeta' : 'Programas'} ({archivos.length})
            </h3>
            <AccionesFuentes
              acciones={[
                { texto: 'Abrir…', nombre: 'Abrir carpeta…', titulo: 'Abrir una carpeta con fuentes (QCBLSRC, QCLSRC)', alPulsar: () => void st().abrirCarpeta() },
                { texto: 'Nuevo…', nombre: 'Nuevo programa…', titulo: 'Crear un programa nuevo', alPulsar: () => setNuevoAbierto(true) },
              ]}
            />
            {archivos.length === 0 ? (
              <p className="tenue">Abre la carpeta con los fuentes (QCBLSRC, QCLSRC) o crea un programa nuevo.</p>
            ) : (
              <ul className="lista-archivos">
                {archivos.map((a) => (
                  <li key={a.ruta} className={a.nombre === nombreArchivo ? 'activo' : ''} onClick={() => void st().cargarArchivo(a)} title={a.nombre}>
                    <span className="archivo-nombre">{a.miembro}</span>
                    <span className="etq">{a.info.tipo}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {texto !== null && (
            <section className="lateral-seccion lateral-formatos" aria-label="Estructura">
              <h3>Estructura</h3>
              {estructura.length === 0 ? (
                <p className="tenue">Sin divisiones, párrafos ni etiquetas.</p>
              ) : (
                <ul className="lista-archivos programa-estructura">
                  {estructura.map((e, i) => (
                    <li
                      key={`${e.linea}-${i}`}
                      className={`estructura-${e.tipo}`}
                      title={`${ETIQUETA_ESTRUCTURA[e.tipo]} en la línea ${secuenciaDeLinea(e.linea)}`}
                      onClick={() => st().irALinea(e.linea)}
                    >
                      <span className="archivo-nombre">{e.nombre}</span>
                      <span className="tenue">{secuenciaDeLinea(e.linea)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>

        <main className="app-centro app-centro-programas">
          {texto !== null && info ? (
            <EditorPrograma
              texto={texto}
              lenguaje={info.lenguaje}
              marcas={marcas}
              irA={irA}
              alCambiar={(t) => st().cambiarTexto(t)}
              resolverPantalla={resolverPantalla}
              alAvisar={(mensaje) => useGuardado.setState({ mensaje, tipo: 'error' })}
            />
          ) : (
            <p className="app-vacio tenue">Abre un programa de la lista, crea uno nuevo o abre el programa del CRUD.</p>
          )}
        </main>

        <aside className="app-derecha">
          <button
            type="button"
            className="boton-chico panel-conmutador"
            aria-expanded={panelAbierto}
            aria-label={panelAbierto ? 'Ocultar el panel de formato y compilación' : 'Mostrar el panel de formato y compilación'}
            title={panelAbierto ? 'Ocultar el panel (deja más ancho al fuente)' : `Formato y compilación${problemas > 0 ? `: ${problemas} ${problemas === 1 ? 'problema' : 'problemas'}` : ''}`}
            onClick={() => setPanelAbierto((a) => !a)}
          >
            {panelAbierto ? '▸' : '◂'}
            {!panelAbierto && problemas > 0 && <span className="panel-contador">{problemas}</span>}
          </button>
          {panelAbierto && texto !== null && (
            <PanelProblemasPrograma
              revision={revision}
              mensajes={mensajes}
              listado={listado}
              ir={(linea, columna) => st().irALinea(linea, columna)}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function PanelProblemasPrograma({
  revision,
  mensajes,
  listado,
  ir,
}: {
  revision: ProblemaFuente[];
  mensajes: MensajeListado[];
  listado: string | null;
  ir: (linea: number, columna: number) => void;
}) {
  const errores = mensajes.filter((m) => m.nivel === 'error').length;
  return (
    <section className="lateral-seccion" aria-label="Problemas del programa">
      <h3>Formato</h3>
      {revision.length === 0 ? (
        <p className="problemas-resumen problemas-ok" role="status">
          Sin problemas de columnas ni caracteres.
        </p>
      ) : (
        <ul className="problemas-lista">
          {revision.map((p, i) => (
            <li key={i}>
              <button type="button" className={`problema problema-${p.nivel}`} onClick={() => ir(p.linea, p.columna)}>
                <span className="problema-nivel">{NIVEL[p.nivel]}</span> {secuenciaDeLinea(p.linea)}: {p.mensaje}
              </button>
            </li>
          ))}
        </ul>
      )}
      <h3>Compilación</h3>
      {listado === null ? (
        <p className="tenue">Envíe y compile el programa para ver aquí los mensajes del compilador.</p>
      ) : mensajes.length === 0 ? (
        <p className="problemas-resumen problemas-ok" role="status">
          El listado no tiene mensajes.
        </p>
      ) : (
        <>
          <p className="problemas-resumen" role="status">
            {errores > 0 ? (
              <strong className="problema-error">
                {errores} {errores === 1 ? 'error' : 'errores'} (gravedad 30 o más)
              </strong>
            ) : (
              'Sin errores graves.'
            )}
          </p>
          <ul className="problemas-lista" aria-label="Mensajes del compilador">
            {mensajes.map((m, i) => (
              <li key={i}>
                <button
                  type="button"
                  className={`problema problema-${m.nivel}`}
                  disabled={m.linea === null}
                  onClick={() => m.linea && ir(m.linea, 1)}
                >
                  <span className="problema-nivel">
                    {m.id} {m.gravedad}
                  </span>{' '}
                  {m.linea ? `${secuenciaDeLinea(m.linea)}: ` : ''}
                  {m.texto}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {listado && (
        <details>
          <summary>Listado del compilador</summary>
          <pre className="as400-listado">{listado}</pre>
        </details>
      )}
    </section>
  );
}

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
import { BotonEliminarFila } from './componentes/BotonEliminarFila';
import { eliminarPrograma } from './estado/eliminar';
import { BotonesGuardar } from './componentes/BotonesGuardar';
import type { FuenteEnvio } from './estado/as400';
import { useConjuntoCrud } from './estado/conjuntoCrud';
import { guardarPrograma, useGuardado } from './estado/guardado';
import { nombreCortoPantalla } from './estado/nombres';
import { useProgramas } from './estado/storeProgramas';
import type { DatosGeneracion } from './estado/storeProgramas';
import { AVISO_PERDIDA, TIPOS_COBOL, conTipo, esTipoCobol, esTipoSql, regenerar } from './estado/regenerar';
import { useGeneraciones } from './estado/storeGeneraciones';
import type { Relacion } from '@core/relaciones/modelo';
import type { RelacionGuardada } from '@core/relaciones/guardadas';
import { candidatasDe, clavePareja, parejasDe } from '@core/relaciones/diagrama';
import { relacionesEntre } from '@core/relaciones/detectar';
import { textoOrigen } from './relaciones/PanelRelacion';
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
      alTerminar: (r) => useProgramas.getState().registrarCompilacion(r.listado, r.mensajesTrabajo),
    },
  ];
}

const CLAVE_AUTOR = 'appiseries.autor';

function autorGuardado(): string {
  try {
    return window.localStorage.getItem(CLAVE_AUTOR) ?? '';
  } catch {
    return '';
  }
}

/**
 * El formulario de un programa nuevo con archivos. Con 
egenerarDe es el de un programa ya generado:
 * muestra sus archivos, modos y relaciones, deja cambiarlos y vuelve a generar el programa abierto
 * (después de confirmar que se pierde lo que tiene).
 */
function FormularioNuevoPrograma({ onCerrar, regenerarDe }: { onCerrar: () => void; regenerarDe?: DatosGeneracion }) {
  const nuevo = useProgramas((s) => s.nuevo);
  const abrirGenerado = useProgramas((s) => s.abrirGenerado);
  const reemplazarGenerado = useProgramas((s) => s.reemplazarGenerado);
  const carpetaProgramas = useProgramas((s) => s.carpeta);
  const catalogo = useTablas((s) => s.catalogo);
  const biblioteca = useTablas((s) => s.biblioteca);
  const [tipo, setTipo] = useState(regenerarDe?.tipo ?? 'SQLCBL');
  const [miembro, setMiembro] = useState(regenerarDe?.miembro ?? '');
  const [marcados, setMarcados] = useState<string[]>(() => regenerarDe?.archivos.map((a) => a.nombre) ?? []);
  const [modos, setModos] = useState<Record<string, ModoArchivo>>(() => Object.fromEntries((regenerarDe?.archivos ?? []).map((a) => [a.nombre, a.modo])));
  const [bibliotecaDatos, setBibliotecaDatos] = useState(regenerarDe?.bibliotecaDatos || biblioteca);
  const [autor, setAutor] = useState(() => regenerarDe?.autor || autorGuardado());
  const [busqueda, setBusqueda] = useState<string | null>(null);
  const [relacionesAbiertas, setRelacionesAbiertas] = useState(false);
  const guardadas = useRelaciones((s) => s.guardadas);
  const cargarRelaciones = useRelaciones((s) => s.cargar);
  /** Lo que el usuario marcó o desmarcó a mano en la lista de relaciones, por id. */
  const [forzadas, setForzadas] = useState<Record<string, boolean>>({});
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
  /** Las relaciones (guardadas, o con las que se generó el programa) cuyos dos archivos están marcados. */
  const relacionesPosibles = useMemo((): Relacion[] => {
    const ids = new Set(guardadas.relaciones.map((r) => r.id));
    const todas: Relacion[] = [...guardadas.relaciones, ...(regenerarDe?.relaciones ?? []).filter((r) => !ids.has(r.id))];
    return todas.filter((r) => elegidos.includes(r.origen) && elegidos.includes(r.destino));
    // elegidos se calcula en cada vuelta: su contenido es lo que cuenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guardadas, regenerarDe, elegidos.join(',')]);
  /**
   * Sin tocarla: una relación por pareja de archivos (la más usada), para no leer dos veces lo mismo.
   * Al regenerar, las que ya tenía el programa; y entre archivos que ya estaban, las guardadas después no.
   */
  const porDefecto = useMemo(() => {
    const res = new Map<string, boolean>();
    const deAntes = new Set((regenerarDe?.relaciones ?? []).map((r) => r.id));
    const archivosDeAntes = new Set((regenerarDe?.archivos ?? []).map((a) => a.nombre));
    const conMarcada = new Set<string>();
    for (const r of relacionesPosibles) {
      if (deAntes.has(r.id)) {
        res.set(r.id, true);
        conMarcada.add(clavePareja(r.origen, r.destino));
      }
    }
    const masUsadasPrimero = [...relacionesPosibles].sort((a, b) => ((b as Partial<RelacionGuardada>).usos ?? 0) - ((a as Partial<RelacionGuardada>).usos ?? 0));
    for (const r of masUsadasPrimero) {
      if (res.has(r.id)) continue;
      const k = clavePareja(r.origen, r.destino);
      const marcar = !(regenerarDe && archivosDeAntes.has(r.origen) && archivosDeAntes.has(r.destino)) && !conMarcada.has(k);
      res.set(r.id, marcar);
      if (marcar) conMarcada.add(k);
    }
    return res;
  }, [relacionesPosibles, regenerarDe]);
  const marcada = (r: Relacion): boolean => forzadas[r.id] ?? porDefecto.get(r.id) ?? false;
  /** Cuántas relaciones guardadas hay entre cada pareja de archivos marcados. */
  const porPareja = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of relacionesPosibles) m.set(clavePareja(r.origen, r.destino), (m.get(clavePareja(r.origen, r.destino)) ?? 0) + 1);
    return m;
  }, [relacionesPosibles]);
  /** Parejas de archivos marcados que se pueden relacionar y todavía no tienen una relación guardada: no se generan. */
  const sinGuardar = useMemo(() => {
    if (elegidos.length < 2) return [];
    const parejas = parejasDe(candidatasDe(relacionesEntre(elegidos, catalogo, guardadas)), catalogo);
    return parejas.filter((p) => !porPareja.has(p.clave) && p.clasificacion.problemas.every((x) => x.nivel !== 'error'));
    // elegidos se calcula en cada vuelta: su contenido es lo que cuenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elegidos.join(','), catalogo, guardadas, porPareja]);
  const relacionesAGenerar = relacionesPosibles.filter(marcada);
  /** Archivos del programa que no están abiertos en Tablas (al regenerar). */
  const faltan = regenerarDe ? marcados.filter((a) => !catalogo[a]) : [];

  const resultado = useMemo(() => {
    if (faltan.length > 0) {
      return { cobol: '', advertencias: [] as string[], error: `Faltan en Tablas: ${faltan.join(', ')}. Abra la carpeta con sus fuentes PF y LF.` };
    }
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
  }, [elegidos.join(','), valido, miembro, tipo, autor, catalogo, modos, bibliotecaDatos, usaSql, relacionesPosibles, forzadas, faltan.join(',')]);

  /** Cómo se genera el programa, para recordarlo. */
  const datosDeGeneracion = (): DatosGeneracion => ({
    miembro: miembro.trim().toUpperCase(),
    tipo,
    autor,
    bibliotecaDatos: usaSql ? bibliotecaDatos : '',
    archivos: elegidos.map((a) => ({ nombre: a, modo: modoDe(a) })),
    relaciones: relacionesAGenerar.map(({ id, origen, destino, pares, fuente, filtros, lectura }) => ({ id, origen, destino, pares, fuente, ...(filtros ? { filtros } : {}), ...(lectura ? { lectura } : {}) })),
  });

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
      if (regenerarDe) {
        if (typeof window.confirm === 'function' && !window.confirm(`¿Volver a generar ${miembro}?\n\n${AVISO_PERDIDA}`)) return;
        reemplazarGenerado(resultado.cobol, datosDeGeneracion());
      } else if (!abrirGenerado(resultado.cobol, tipo, miembro, datosDeGeneracion())) return;
      // Un uso por relación, una tras otra: cada una guarda el catálogo completo.
      const usadas = relacionesAGenerar;
      void (async () => {
        for (const r of usadas) await useRelaciones.getState().registrarUso(r);
      })();
    } else if (!regenerarDe) {
      nuevo(tipo, miembro);
    } else return;
    onCerrar();
  };

  return (
    <form className="formulario-flotante dialogo-nuevo-programa" role="dialog" aria-label={regenerarDe ? 'Archivos y relaciones del programa' : 'Nuevo programa'} onSubmit={crear}>
      <h3>{regenerarDe ? `Archivos y relaciones de ${regenerarDe.miembro}` : 'Nuevo programa'}</h3>
      {regenerarDe && <p className="tenue">Cambie los archivos, sus modos o las relaciones y pulse «Regenerar»: el programa se genera de nuevo y se pierde lo que tiene ahora.</p>}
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
        <input className="form-entrada" maxLength={10} value={miembro} readOnly={!!regenerarDe} onChange={(e) => setMiembro(e.target.value.toUpperCase())} autoFocus={!regenerarDe} />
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
          {faltan.length > 0 && (
            <p className="form-error" role="alert">
              {resultado?.error}
            </p>
          )}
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
                  <p className="tenue">
                    Con el archivo padre (el de origen) cargado, cada relación marcada lee el hijo (nativo o SQL, según el modo de cada archivo). El programa trae
                    RECORRER-RELACIONES, que las encadena.
                  </p>
                  <ul className="lista-compacta">
                    {relacionesPosibles.map((r) => {
                      const c = clasificarRelacion(r, catalogo);
                      const campos = r.pares.map((x) => (x.origen === x.destino ? x.origen : `${x.origen}=${x.destino}`)).join(', ');
                      const lectura = r.lectura ?? (c.cardinalidad === '1:1' ? 'uno' : 'varios');
                      const otras = (porPareja.get(clavePareja(r.origen, r.destino)) ?? 0) > 1;
                      return (
                        <li key={r.id}>
                          <label>
                            <input
                              type="checkbox"
                              aria-label={`Generar lectura de ${r.origen} a ${r.destino} (${campos})`}
                              checked={marcada(r)}
                              onChange={(e) => setForzadas((f) => ({ ...f, [r.id]: e.target.checked }))}
                            />{' '}
                            {r.origen} → {r.destino} ({campos}){' '}
                            <span className="tenue">
                              {c.problemas.some((p) => p.nivel === 'error') ? 'con errores' : lectura === 'uno' ? '1:1' : '1:N'}
                              {otras ? ' · hay otra relación entre estos archivos: marque solo la que necesite' : ''}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {sinGuardar.length > 0 && (
                <>
                  <p className="tenue">Sin guardar (no se generan hasta guardarlas):</p>
                  <ul className="lista-compacta" aria-label="Relaciones sin guardar">
                    {sinGuardar.map((p) => {
                      const r = p.elegida.relacion;
                      const campos = r.pares.map((x) => (x.origen === x.destino ? x.origen : `${x.origen}=${x.destino}`)).join(', ');
                      return (
                        <li key={p.clave}>
                          {r.origen} → {r.destino} ({campos}) <span className="tenue">{textoOrigen(p.elegida)}</span>{' '}
                          <button
                            type="button"
                            className="boton-chico"
                            aria-label={`Guardar la relación de ${r.origen} a ${r.destino}`}
                            onClick={() =>
                              void useRelaciones
                                .getState()
                                .guardar(r)
                                .then((ok) => ok && setForzadas((f) => ({ ...f, [r.id]: true })))
                            }
                          >
                            Guardar
                          </button>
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
              {resultado?.error && faltan.length === 0 && (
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
        <button type="submit" disabled={!valido || !!resultado?.error || (!!regenerarDe && elegidos.length === 0)}>
          {regenerarDe ? 'Regenerar' : 'Crear'}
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
  const generacion = useProgramas((s) => s.generacion);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [regenerarAbierto, setRegenerarAbierto] = useState(false);
  const cargarGeneraciones = useGeneraciones((s) => s.cargar);
  useEffect(() => {
    void cargarGeneraciones();
  }, [cargarGeneraciones]);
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

  /**
   * Un programa generado con archivos no cambia de tipo a ciegas: el texto depende del tipo (con SQL o sin él).
   * Se ofrece volver a generarlo; si no, se puede cambiar solo el tipo.
   */
  const cambiarTipoPrograma = (nuevo: string) => {
    const s = st();
    const g = s.generacion;
    if (!g || !esTipoCobol(nuevo) || nuevo === s.info?.tipo) {
      s.cambiarTipo(nuevo);
      return;
    }
    const aGenerar = conTipo({ ...g, miembro: s.miembro }, nuevo);
    if (window.confirm(`Este programa se generó con archivos y su texto depende del tipo.\n\n¿Volver a generarlo como ${nuevo}${esTipoSql(g.tipo) && !esTipoSql(nuevo) ? ' (los archivos pasan a E/S nativa)' : ''}?\n\n${AVISO_PERDIDA}`)) {
      const r = regenerar(aGenerar, useTablas.getState().catalogo);
      if (r.error) {
        useProgramas.setState({ error: `No se pudo regenerar como ${nuevo}: ${r.error}` });
        return;
      }
      s.reemplazarGenerado(r.cobol, aGenerar);
      useGuardado.setState({
        mensaje: `Programa generado de nuevo como ${nuevo}.${r.advertencias.length > 0 ? ` Avisos: ${r.advertencias.join(' ')}` : ''}`,
        tipo: 'ok',
      });
    } else if (window.confirm(`¿Cambiar solo el tipo a ${nuevo}, sin volver a generar?\n\nEl texto queda igual y puede no compilar con ese tipo (por ejemplo, con EXEC SQL en un tipo sin SQL).`)) {
      s.cambiarTipo(nuevo);
    }
  };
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
              <select className="form-entrada" aria-label="Tipo del programa" value={info?.tipo ?? ''} onChange={(e) => cambiarTipoPrograma(e.target.value)}>
                {Object.values(TIPOS_PROGRAMA).map((t) => (
                  <option key={t.tipo} value={t.tipo}>
                    {t.tipo}
                  </option>
                ))}
              </select>
            </label>
            {generacion && (
              <button
                type="button"
                className="boton-secundario"
                title="Ver los archivos y las relaciones con que se generó este programa, cambiarlos y volver a generarlo"
                onClick={() => setRegenerarAbierto(true)}
              >
                Archivos y relaciones…
              </button>
            )}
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
      {regenerarAbierto && generacion && <FormularioNuevoPrograma regenerarDe={{ ...generacion, miembro }} onCerrar={() => setRegenerarAbierto(false)} />}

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
                    <BotonEliminarFila nombre={a.nombre} alEliminar={() => void eliminarPrograma(a)} />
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

import { useEffect, useState } from 'react';
import { registroDe, useStore } from './estado/store';
import { VisorPantalla } from './componentes/VisorPantalla';
import { PanelDetalle } from './componentes/PanelDetalle';
import { PanelDds } from './componentes/PanelDds';
import { EditorPantalla } from './componentes/EditorPantalla';
import { BarraEdicion } from './componentes/BarraEdicion';
import { FormularioNuevaPantalla } from './componentes/FormularioNuevaPantalla';
import { FormularioNuevoRegistro } from './componentes/FormularioNuevoRegistro';
import { PanelPropiedades } from './componentes/propiedades/PanelPropiedades';
import { BotonesGuardar } from './componentes/BotonesGuardar';
import { guardarPantalla } from './estado/guardado';
import { AccionesFuentes } from './componentes/AccionesFuentes';
import { BotonEliminarFila } from './componentes/BotonEliminarFila';
import { eliminarPantalla } from './estado/eliminar';
import { BotonAs400 } from './as400/BotonAs400';
import { fuentesDePantalla } from './estado/fuentesEnvio';
import { nombreCortoPantalla as nombreCorto } from './estado/nombres';
import { ID_TODOS } from '@core/render/lienzo';
import { DialogoCamposArchivo } from './componentes/DialogoCamposArchivo';
import { DialogoDetalleArchivo } from './componentes/DialogoDetalleArchivo';
import { asegurarTeclasYAyuda } from '@core/edicion/operaciones';
import { useGuardado } from './estado/guardado';
import { CamposSinPosicion } from './componentes/CamposSinPosicion';
import { DialogoGenerarPrograma } from './componentes/DialogoGenerarPrograma';

/** Sección de pantallas (DSPF): ver, editar y generar el DDS. */
export function SeccionPantallas() {
  const {
    carpeta,
    archivos,
    pantalla,
    nombreArchivoActual,
    rutaActual,
    registroSeleccionado,
    seleccionElemento,
    modoEdicion,
    modificado,
    error,
    vista,
    abrirCarpeta,
    importarArchivos,
    cargarArchivo,
    seleccionarRegistro,
    cambiarVista,
    limpiarError,
  } = useStore();

  const [nuevaPantallaAbierta, setNuevaPantallaAbierta] = useState(false);
  const [nuevoRegistroAbierto, setNuevoRegistroAbierto] = useState(false);
  const [camposArchivoAbierto, setCamposArchivoAbierto] = useState(false);
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [generarAbierto, setGenerarAbierto] = useState(false);

  /** F1, F3 y F12 si faltan; AYUDA y PIE de nuevo, con las teclas que tenga la pantalla. */
  const teclasYAyuda = () => {
    if (!pantalla) return;
    const r = asegurarTeclasYAyuda(pantalla);
    if (r.reemplazados.length > 0 && !window.confirm(`Ya existe ${r.reemplazados.join(' y ')} y quedaria distinto: se reemplaza por uno armado con las teclas de la pantalla. ¿Continuar?`)) return;
    useStore.getState().aplicar(r.pantalla);
    const avisos = r.avisos.length > 0 ? ` Aviso: ${r.avisos.join(' ')}` : '';
    useGuardado.setState({ mensaje: `Teclas y ayuda: ${r.agregados.join(', ')}.${avisos}`, tipo: 'ok' });
  };

  const registro = registroDe(pantalla, registroSeleccionado);
  const verTodos = registroSeleccionado === ID_TODOS;

  // Atajos de deshacer/rehacer en modo edición.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const estado = useStore.getState();
      if (!estado.modoEdicion || !(e.ctrlKey || e.metaKey)) return;
      const tecla = e.key.toLowerCase();
      if (tecla === 'z' && !e.shiftKey) {
        e.preventDefault();
        estado.deshacer();
      } else if (tecla === 'y' || (tecla === 'z' && e.shiftKey)) {
        e.preventDefault();
        estado.rehacer();
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);

  // Al salir del modo edición se cierra el formulario de registro.
  useEffect(() => {
    if (!modoEdicion) setNuevoRegistroAbierto(false);
  }, [modoEdicion]);

  return (
    <div className="app">
      <header className="app-barra">
        <span className="app-titulo">Pantallas DSPF</span>
        <button
          type="button"
          className="boton-secundario"
          disabled={!pantalla}
          title="Agrega F1 (ayuda), F3 (salir) y F12 (volver) si faltan, y arma de nuevo la ayuda AYUDA y el pie PIE con las teclas de la pantalla"
          onClick={teclasYAyuda}
        >
          Teclas y ayuda
        </button>
        <button
          type="button"
          className="boton-secundario"
          disabled={!pantalla}
          title="Agregar a un formato campos de un archivo PF o LF (con REFFLD)"
          onClick={() => setCamposArchivoAbierto(true)}
        >
          Campos de un archivo…
        </button>
        <button
          type="button"
          className="boton-secundario"
          disabled={!pantalla}
          title="Agregar el formato de detalle de un archivo: lo que muestran las opciones 2=Modificar y 5=Consultar del subfile"
          onClick={() => setDetalleAbierto(true)}
        >
          Detalle de un archivo…
        </button>
        <button
          type="button"
          className="boton-secundario"
          disabled={!pantalla}
          title="Generar el programa COBOL que atiende esta pantalla"
          onClick={() => setGenerarAbierto(true)}
        >
          Generar programa…
        </button>
        <span className="barra-separador" aria-hidden="true" />
        <BotonesGuardar
          hayObjeto={pantalla !== null}
          modificado={modificado}
          tieneRuta={rutaActual !== null}
          alGuardar={(como) => void guardarPantalla(como)}
        />
        <span className="barra-separador" aria-hidden="true" />
        <BotonAs400
          hayObjeto={pantalla !== null}
          obtenerFuentes={fuentesDePantalla}
          etiquetaEnviar="Enviar pantalla…"
          archivoTraer="QDSPSRC"
        />
        {nombreArchivoActual && (
          <span className="app-archivo" title={nombreArchivoActual}>
            {modificado && <span aria-label="con cambios sin guardar">● </span>}
            {nombreCorto(nombreArchivoActual)}
          </span>
        )}
      </header>

      {error && (
        <div className="app-error" role="alert">
          <span>{error}</span>
          <button type="button" className="boton-icono" aria-label="Cerrar el aviso" onClick={limpiarError}>
            ×
          </button>
        </div>
      )}

      {camposArchivoAbierto && <DialogoCamposArchivo onCerrar={() => setCamposArchivoAbierto(false)} />}
      {detalleAbierto && <DialogoDetalleArchivo onCerrar={() => setDetalleAbierto(false)} />}
      {generarAbierto && <DialogoGenerarPrograma onCerrar={() => setGenerarAbierto(false)} />}
      {nuevaPantallaAbierta && (
        <FormularioNuevaPantalla onCerrar={() => setNuevaPantallaAbierta(false)} />
      )}

      <div className={modoEdicion ? 'app-cuerpo app-cuerpo-edicion' : 'app-cuerpo'}>
        <aside className="app-lateral">
          <section className="lateral-seccion lateral-archivos">
            <h3>
              {carpeta ? 'Fuentes en carpeta' : 'Fuentes'} ({archivos.length})
            </h3>
            <AccionesFuentes
              acciones={[
                { texto: 'Abrir…', nombre: 'Abrir carpeta…', titulo: 'Abrir una carpeta con fuentes DSPF (por ejemplo QDSPSRC)', alPulsar: () => void abrirCarpeta() },
                { texto: 'Importar…', nombre: 'Importar fuentes…', titulo: 'Importar uno o más fuentes DDS', alPulsar: () => void importarArchivos() },
                { texto: 'Nueva…', nombre: 'Nueva pantalla…', titulo: 'Crear una pantalla nueva', alPulsar: () => setNuevaPantallaAbierta(true) },
              ]}
            />
            {archivos.length === 0 ? (
              <p className="tenue">
                Abre la carpeta QDSPSRC, importa fuentes DDS o crea una pantalla nueva.
              </p>
            ) : (
              <ul className="lista-archivos">
                {archivos.map((a) => (
                  <li
                    key={a.ruta}
                    className={a.nombre === nombreArchivoActual ? 'activo' : ''}
                    onClick={() => cargarArchivo(a.ruta, a.nombre)}
                    title={a.nombre}
                  >
                    <span className="archivo-nombre">{nombreCorto(a.nombre)}</span>
                    <BotonEliminarFila nombre={a.nombre} alEliminar={() => void eliminarPantalla(a)} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {pantalla && (
            <section className="lateral-seccion lateral-formatos">
              <div className="lateral-encabezado">
                <h3>Formatos ({pantalla.registros.length})</h3>
                {modoEdicion && (
                  <button
                    type="button"
                    className="boton-chico"
                    aria-expanded={nuevoRegistroAbierto}
                    onClick={() => setNuevoRegistroAbierto((a) => !a)}
                  >
                    + Registro
                  </button>
                )}
              </div>
              {modoEdicion && nuevoRegistroAbierto && (
                <FormularioNuevoRegistro
                  pantalla={pantalla}
                  onCerrar={() => setNuevoRegistroAbierto(false)}
                />
              )}
              <ul className="lista-formatos">
                {!modoEdicion && (
                  <li
                    className={verTodos ? 'activo' : ''}
                    onClick={() => seleccionarRegistro(ID_TODOS)}
                  >
                    <span className="formato-nombre">Todos los formatos</span>
                  </li>
                )}
                {pantalla.registros.map((r) => (
                  <li
                    key={r.id}
                    className={r.id === registroSeleccionado ? 'activo' : ''}
                    onClick={() => seleccionarRegistro(r.id)}
                  >
                    <span className="formato-nombre">{r.nombre}</span>
                    <span className={`etq etq-${r.clase}`}>{r.clase}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        <main className="app-centro">
          {pantalla ? (
            <div className="centro-contenido">
              <div className="pestanas" role="tablist">
                <button
                  role="tab"
                  aria-selected={vista === 'pantalla'}
                  className={vista === 'pantalla' ? 'pestana activa' : 'pestana'}
                  onClick={() => cambiarVista('pantalla')}
                >
                  Pantalla
                </button>
                <button
                  role="tab"
                  aria-selected={vista === 'dds'}
                  className={vista === 'dds' ? 'pestana activa' : 'pestana'}
                  onClick={() => cambiarVista('dds')}
                >
                  Fuente DDS
                </button>
              </div>

              {vista === 'pantalla' ? (
                <>
                  <BarraEdicion hayRegistro={registro !== null} alAbrirCamposArchivo={() => setCamposArchivoAbierto(true)} />
                  {modoEdicion ? (
                    registro ? (
                      <>
                        <EditorPantalla pantalla={pantalla} registro={registro} />
                        <CamposSinPosicion registro={registro} />
                      </>
                    ) : (
                      <p className="tenue">
                        {pantalla.registros.length === 0
                          ? 'La pantalla no tiene registros. Usa «+ Registro» para agregar uno.'
                          : 'Selecciona un formato de la lista para editarlo.'}
                      </p>
                    )
                  ) : (
                    <VisorPantalla pantalla={pantalla} registro={registro} />
                  )}
                </>
              ) : (
                <PanelDds pantalla={pantalla} />
              )}
            </div>
          ) : (
            <div className="app-vacio">
              <p>Selecciona una fuente DDS para visualizar la pantalla, o crea una nueva.</p>
            </div>
          )}
        </main>

        {pantalla && (
          <aside className="app-derecha">
            {modoEdicion ? (
              <PanelPropiedades
                pantalla={pantalla}
                registro={registro}
                seleccionElemento={seleccionElemento}
              />
            ) : (
              <PanelDetalle pantalla={pantalla} registro={registro} />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

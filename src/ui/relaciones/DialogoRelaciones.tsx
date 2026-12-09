import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { candidatasDe, clavePareja, disenarDiagrama, parejasDe } from '@core/relaciones/diagrama';
import type { Candidata } from '@core/relaciones/diagrama';
import { relacionesEntre } from '@core/relaciones/detectar';
import { agregarFiltro, comoDelUsuario, quitarFiltro, quitarPar, unirCampos } from '@core/relaciones/edicion';
import type { CampoElegido } from '@core/relaciones/edicion';
import { conCambios, invertirRelacion } from '@core/relaciones/modelo';
import type { FiltroRelacion, ParCampos, Relacion } from '@core/relaciones/modelo';
import { archivosJuntos, relacionesDeProgramas } from '@core/relaciones/programas';
import { useProgramas } from '../estado/storeProgramas';
import { useRelaciones } from '../estado/storeRelaciones';
import { useTablas } from '../estado/storeTablas';
import { DiagramaRelaciones } from './DiagramaRelaciones';
import { PanelRelacion } from './PanelRelacion';

const mensajeDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Las relaciones entre los archivos elegidos, dibujadas: una caja por archivo y una línea por pareja.
 * Se pueden unir más campos (clic en uno y en otro), agregar filtros, elegir el archivo padre y si se lee un registro o varios, y guardar la
 * relación en el catálogo de la aplicación.
 */
export function DialogoRelaciones({ archivos, onCerrar }: { archivos: string[]; onCerrar: () => void }) {
  const catalogo = useTablas((s) => s.catalogo);
  const carpetaProgramas = useProgramas((s) => s.carpeta);
  const programas = useProgramas((s) => s.archivos);
  const { guardadas, usos, aprendiendo, omitidos, carpetaAprendida, error } = useRelaciones();

  // Lo que el usuario cambió y todavía no guardó: una relación por pareja de archivos.
  const [trabajo, setTrabajo] = useState<Relacion[]>([]);
  const [expandidos, setExpandidos] = useState<ReadonlySet<string>>(new Set());
  const [posiciones, setPosiciones] = useState<Record<string, { x: number; y: number }>>({});
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<CampoElegido | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const nombres = useMemo(() => [...new Set(archivos.map((a) => a.toUpperCase()))].filter((a) => catalogo[a]), [archivos, catalogo]);
  const conocidos = useMemo(() => new Set(Object.keys(catalogo)), [catalogo]);
  const programasCobol = useMemo(
    () => programas.filter((p) => p.info.lenguaje === 'cobol').map((p) => ({ nombre: p.nombre, ruta: p.ruta, miembro: p.miembro })),
    [programas],
  );

  // Al abrir: las relaciones guardadas y lo que enseñan los programas de la carpeta abierta en Programas.
  useEffect(() => {
    void useRelaciones.getState().cargar();
    if (carpetaProgramas && programasCobol.length > 0) void useRelaciones.getState().aprender(carpetaProgramas, programasCobol, conocidos);
    // Solo al abrir el diálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const aprendidas = useMemo(() => relacionesDeProgramas(usos, catalogo), [usos, catalogo]);
  const juntos = useMemo(() => archivosJuntos(usos), [usos]);
  const parejas = useMemo(() => {
    const entre = relacionesEntre(nombres, catalogo, guardadas, { aprendidas, juntos });
    return parejasDe(candidatasDe(entre, trabajo), catalogo);
  }, [nombres, catalogo, guardadas, aprendidas, juntos, trabajo]);
  const diagrama = useMemo(() => disenarDiagrama(nombres, catalogo, parejas, { expandidos, posiciones }), [nombres, catalogo, parejas, expandidos, posiciones]);

  // Al abrir se elige la primera pareja, para que el detalle se vea de entrada.
  useEffect(() => {
    if (seleccion === null && parejas.length > 0) setSeleccion(parejas[0].clave);
  }, [seleccion, parejas]);

  const elegida = parejas.find((p) => p.clave === seleccion) ?? null;
  const rel = elegida?.elegida.relacion ?? null;
  const conCambiosSinGuardar = !!rel && trabajo.some((t) => t.id === rel.id);
  const estaGuardada = !!rel && guardadas.relaciones.some((g) => g.id === rel.id);

  const poner = useCallback((nueva: Relacion) => {
    const clave = clavePareja(nueva.origen, nueva.destino);
    setTrabajo((t) => [...t.filter((r) => clavePareja(r.origen, r.destino) !== clave), nueva]);
    setSeleccion(clave);
    setMensaje(null);
  }, []);

  /** Aplica un cambio a la relación elegida; si no se puede, deja el motivo a la vista. */
  const editar = (cambio: (r: Relacion) => Relacion) => {
    if (!rel) return;
    try {
      poner(cambio(rel));
    } catch (e) {
      setMensaje(mensajeDe(e));
    }
  };

  const elegirCampo = (archivo: string, campo: string) => {
    setMensaje(null);
    if (!pendiente || pendiente.archivo === archivo) {
      setPendiente(pendiente?.archivo === archivo && pendiente.campo === campo ? null : { archivo, campo });
      return;
    }
    const existente = parejas.find((p) => p.clave === clavePareja(pendiente.archivo, archivo));
    try {
      poner(unirCampos(existente?.elegida.relacion ?? null, pendiente, { archivo, campo }));
    } catch (e) {
      setMensaje(mensajeDe(e));
    }
    setPendiente(null);
  };

  const quitarTrabajo = (clave: string) => setTrabajo((t) => t.filter((r) => clavePareja(r.origen, r.destino) !== clave));

  const guardar = async () => {
    if (!rel) return;
    if (await useRelaciones.getState().guardar(rel)) {
      // Guardada: deja de ser un cambio en curso y la pareja pasa a mostrar la guardada.
      setTrabajo((t) => t.filter((r) => r.id !== rel.id));
      setMensaje(null);
    }
  };

  const quitarGuardada = async () => {
    if (!rel) return;
    await useRelaciones.getState().quitar(rel.id);
    setTrabajo((t) => t.filter((r) => r.id !== rel.id));
  };

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendiente) setPendiente(null);
      else onCerrar();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [pendiente, onCerrar]);

  const estado = aprendiendo
    ? 'Leyendo los programas de la carpeta…'
    : carpetaAprendida
      ? `Se leyeron ${usos.length} programas de la carpeta${omitidos > 0 ? ` (${omitidos} más no se leyeron)` : ''}.`
      : 'Abra la carpeta de programas en la sección Programas para que se aprenda de ellos.';

  // En el cuerpo de la página: dentro de «Nuevo programa» (que está desplazado con transform) quedaría mal puesto,
  // y un Intro en un campo del diálogo enviaría ese formulario.
  return createPortal(
    <div className="dialogo-fondo" role="presentation">
      <div className="formulario-flotante dialogo-relaciones" role="dialog" aria-label="Relaciones entre archivos">
        <div className="rel-encabezado-dialogo">
          <h3>Relaciones entre archivos</h3>
          <button type="button" className="boton-secundario" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
        <p className="tenue rel-estado" role="status">
          {nombres.length} archivos. {estado}
          {pendiente ? ` Unir: ${pendiente.archivo}.${pendiente.campo} con un campo de otro archivo (Esc cancela).` : ''}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {nombres.length < 2 ? (
          <p>Marque al menos dos archivos abiertos en Tablas para relacionarlos.</p>
        ) : (
          <div className="rel-cuerpo">
            <div className="rel-lienzo">
              <DiagramaRelaciones
                diagrama={diagrama}
                seleccion={seleccion}
                pendiente={pendiente}
                alMoverCaja={(a, x, y) => setPosiciones((p) => ({ ...p, [a]: { x, y } }))}
                alAlternarCaja={(a) =>
                  setExpandidos((s) => {
                    const n = new Set(s);
                    if (n.has(a)) n.delete(a);
                    else n.add(a);
                    return n;
                  })
                }
                alElegirCampo={elegirCampo}
                alElegirLinea={(clave) => {
                  setSeleccion(clave);
                  setPendiente(null);
                  setMensaje(null);
                }}
              />
              {parejas.length === 0 && <p className="rel-sin-relaciones tenue">Estos archivos no comparten campos de llave. Una campos haciendo clic en uno y después en otro.</p>}
            </div>
            <aside className="rel-lateral" aria-label="Detalle de la relación">
              <PanelRelacion
                pareja={elegida}
                catalogo={catalogo}
                guardada={estaGuardada}
                conCambios={conCambiosSinGuardar}
                mensaje={mensaje}
                alAgregarPar={(par: ParCampos) => editar((r) => unirCampos(r, { archivo: r.origen, campo: par.origen }, { archivo: r.destino, campo: par.destino }))}
                alQuitarPar={(i) => editar((r) => quitarPar(r, i))}
                alAgregarFiltro={(f: FiltroRelacion) => editar((r) => agregarFiltro(r, f))}
                alQuitarFiltro={(i) => editar((r) => quitarFiltro(r, i))}
                alCambiarPadre={() => editar((r) => conCambios(invertirRelacion(r), { fuente: 'usuario' }))}
                alCambiarLectura={(lectura) => editar((r) => conCambios(r, { lectura, fuente: 'usuario' }))}
                alGuardar={() => void guardar()}
                alQuitarGuardada={() => void quitarGuardada()}
                alDescartar={() => {
                  if (elegida) quitarTrabajo(elegida.clave);
                  setMensaje(null);
                }}
                alUsar={(c: Candidata) => editar(() => comoDelUsuario(c.relacion))}
              />
            </aside>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

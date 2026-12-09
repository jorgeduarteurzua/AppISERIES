/**
 * Eliminar un fuente del disco desde Pantallas, Tablas o Programas. Siempre pide confirmación y el
 * archivo va a la papelera de Windows (se puede recuperar). Solo actúa sobre el archivo del disco y
 * sobre las listas de la aplicación: no toca nada en el AS400.
 */
import { refrescarCarpetaDeArchivo } from './carpetas';
import { historialVacio } from '@core/edicion/historial';
import type { PantallaDSPF } from '@core/modelo/pantalla';
import type { Tabla } from '@core/tablas/modelo';
import { useStore } from './store';
import { useTablas } from './storeTablas';
import { useProgramas } from './storeProgramas';
import { useGeneraciones } from './storeGeneraciones';

const mismaRuta = (a: string | null, b: string): boolean => a !== null && a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();

/** Pide confirmación y manda el archivo a la papelera. Devuelve true si se eliminó; si falla, avisa con `alError`. */
async function enviarAPapelera(que: string, nombre: string, ruta: string, abierto: boolean, modificado: boolean, alError: (m: string) => void): Promise<boolean> {
  const aviso =
    `¿Eliminar ${que} ${nombre}?\n\n${ruta}\n\n` +
    'El archivo se manda a la papelera de Windows (se puede recuperar desde ahí). No se hace nada en el AS400.' +
    (abierto ? `\n\n${que[0].toUpperCase()}${que.slice(1)} está abierto${modificado ? ' y tiene cambios sin guardar, que se perderán' : ''}.` : '');
  if (typeof window.confirm === 'function' && !window.confirm(aviso)) return false;
  try {
    await window.api.eliminarFuente(ruta);
    return true;
  } catch (e) {
    alError(`No se pudo eliminar ${nombre}: ${e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e)}`);
    return false;
  }
}

export async function eliminarPantalla(a: { nombre: string; ruta: string }): Promise<boolean> {
  const s = useStore.getState();
  const abierto = mismaRuta(s.rutaActual, a.ruta);
  if (!(await enviarAPapelera('la pantalla', a.nombre, a.ruta, abierto, abierto && s.modificado, (m) => useStore.setState({ error: m })))) return false;
  useStore.setState((e) => ({
    archivos: e.archivos.filter((x) => !mismaRuta(x.ruta, a.ruta)),
    ...(abierto
      ? { pantalla: null, nombreArchivoActual: null, rutaActual: null, registroSeleccionado: null, textoFuente: null, seleccionElemento: null, historial: historialVacio<PantallaDSPF>(), modificado: false }
      : {}),
    error: null,
  }));
  await refrescarCarpetaDeArchivo(a.ruta);
  return true;
}

export async function eliminarTabla(a: { nombre: string; ruta: string; clave: string }): Promise<boolean> {
  const s = useTablas.getState();
  const abierta = mismaRuta(s.rutaActual, a.ruta);
  if (!(await enviarAPapelera('el archivo', a.nombre, a.ruta, abierta, abierta && s.modificado, (m) => useTablas.setState({ error: m })))) return false;
  useTablas.setState((e) => {
    const { [a.clave]: _quitada, ...catalogo } = e.catalogo;
    return {
      archivos: e.archivos.filter((x) => !mismaRuta(x.ruta, a.ruta)),
      catalogo,
      ...(abierta
        ? { tabla: null, nombreArchivoActual: null, rutaActual: null, registroId: null, seleccion: null, historial: historialVacio<Tabla>(), modificado: false }
        : {}),
      error: null,
    };
  });
  await refrescarCarpetaDeArchivo(a.ruta);
  return true;
}

export async function eliminarPrograma(a: { nombre: string; ruta: string; miembro: string }): Promise<boolean> {
  const s = useProgramas.getState();
  const abierto = mismaRuta(s.ruta, a.ruta);
  if (!(await enviarAPapelera('el programa', a.nombre, a.ruta, abierto, abierto && s.modificado, (m) => useProgramas.setState({ error: m })))) return false;
  useProgramas.setState((e) => ({
    archivos: e.archivos.filter((x) => !mismaRuta(x.ruta, a.ruta)),
    ...(abierto
      ? { texto: null, info: null, miembro: '', nombreArchivo: null, ruta: null, origen: 'nuevo' as const, modificado: false, mensajes: [], listado: null, generacion: null }
      : {}),
    error: null,
  }));
  void useGeneraciones.getState().olvidar(a.miembro);
  await refrescarCarpetaDeArchivo(a.ruta);
  return true;
}

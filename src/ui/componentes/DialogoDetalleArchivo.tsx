import { useMemo, useState } from 'react';
import { agregarDetalleDeArchivo, camposDelArchivo } from '@core/edicion/camposDeArchivo';
import type { EtiquetaCampo } from '@core/edicion/camposDeArchivo';
import { tipoDeTabla } from '@core/tablas/modelo';
import { useGuardado } from '../estado/guardado';
import { useStore } from '../estado/store';
import { resolverDesde, useTablas } from '../estado/storeTablas';

/**
 * Agrega a la pantalla el formato de detalle de un archivo: lo que muestran las opciones 2=Modificar y
 * 5=Consultar de un subfile. Es una ventana con los campos del archivo (REFFLD) y una línea de mensajes.
 */
export function DialogoDetalleArchivo({ onCerrar }: { onCerrar: () => void }) {
  const pantalla = useStore((s) => s.pantalla);
  const catalogo = useTablas((s) => s.catalogo);
  const resolver = useMemo(() => resolverDesde(catalogo), [catalogo]);
  const archivos = useMemo(() => Object.keys(catalogo).sort(), [catalogo]);
  const [archivo, setArchivo] = useState(archivos[0] ?? '');
  const [etiqueta, setEtiqueta] = useState<Exclude<EtiquetaCampo, 'ninguna'>>('texto');
  const [error, setError] = useState<string | null>(null);
  const tabla = archivo ? catalogo[archivo] : undefined;
  const campos = useMemo(() => (tabla ? camposDelArchivo(tabla, resolver) : []), [tabla, resolver]);

  if (!pantalla) return null;

  const crear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tabla) return;
    try {
      const r = agregarDetalleDeArchivo(pantalla, { archivo, tabla, resolver, etiqueta });
      useStore.getState().aplicar(r.pantalla, { registro: r.registroId, seleccionar: null });
      const nombre = r.pantalla.registros.find((x) => x.id === r.registroId)?.nombre ?? '';
      const avisos = r.avisos.length > 0 ? ` Atención: ${r.avisos.join(' ')}` : '';
      useGuardado.setState({
        mensaje: `Detalle ${r.paginas.length > 1 ? `${r.paginas.join(', ')} agregado (${r.paginas.length} páginas: AvPag y RePag pasan de una a otra; déjelas seguidas en la pantalla)` : `${nombre} agregado`} (${r.agregados.length - 1} campos). En 5=Consultar los campos se protegen con el indicador ${r.indicadorProteccion}.${avisos}`,
        tipo: r.avisos.length > 0 ? 'error' : 'ok',
      });
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form className="formulario-flotante" role="dialog" aria-label="Detalle de un archivo" onSubmit={crear}>
      <h3>Detalle de un archivo</h3>
      <p className="tenue">
        Agrega una ventana con los campos del archivo (REFFLD). La llave solo se muestra y los demás campos se pueden modificar. Es lo que
        el programa muestra con 2=Modificar y 5=Consultar.
      </p>
      {archivos.length === 0 ? (
        <div className="form-fila">
          <p>No hay archivos abiertos. Abra la carpeta con los fuentes PF y LF (la de la sección Tablas).</p>
          <button type="button" onClick={() => void useTablas.getState().abrirCarpeta()}>
            Abrir carpeta de archivos…
          </button>
        </div>
      ) : (
        <>
          <label className="form-fila">
            <span className="form-etiqueta">Archivo</span>
            <select className="form-entrada" aria-label="Archivo" value={archivo} onChange={(e) => setArchivo(e.target.value)}>
              {archivos.map((a) => (
                <option key={a} value={a}>
                  {a} ({tipoDeTabla(catalogo[a])})
                </option>
              ))}
            </select>
          </label>
          <label className="form-fila">
            <span className="form-etiqueta">Etiqueta</span>
            <select className="form-entrada" aria-label="Etiqueta de los campos" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value as typeof etiqueta)}>
              <option value="texto">Texto del campo (TEXT)</option>
              <option value="encabezado">Encabezado de columna (COLHDG)</option>
              <option value="nombre">Nombre del campo</option>
            </select>
          </label>
          <p className="tenue">
            {campos.length} campos, llave: {campos.filter((c) => c.llave).map((c) => c.nombre).join(', ') || 'ninguna'}.
          </p>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-acciones">
        <button type="submit" disabled={!tabla}>
          Agregar el detalle
        </button>
        <button type="button" className="boton-secundario" onClick={onCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

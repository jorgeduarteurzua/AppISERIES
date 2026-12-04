export interface AccionFuente {
  /** Texto corto del botón. */
  texto: string;
  /** Nombre completo (lector de pantalla y pruebas): «Abrir carpeta…». */
  nombre: string;
  titulo: string;
  alPulsar: () => void;
}

/** Botones del panel de fuentes: abrir una carpeta, importar o crear un fuente. */
export function AccionesFuentes({ acciones }: { acciones: AccionFuente[] }) {
  return (
    <div className="lateral-acciones" role="group" aria-label="Fuentes">
      {acciones.map((a) => (
        <button key={a.nombre} type="button" className="boton-chico" aria-label={a.nombre} title={a.titulo} onClick={a.alPulsar}>
          {a.texto}
        </button>
      ))}
    </div>
  );
}

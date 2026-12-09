/** Botón «✕» de una fila de una lista de fuentes: elimina el archivo (el que lo usa pide la confirmación). */
export function BotonEliminarFila({ nombre, alEliminar }: { nombre: string; alEliminar: () => void }) {
  return (
    <button
      type="button"
      className="boton-eliminar-fila"
      aria-label={`Eliminar ${nombre}`}
      title={`Eliminar ${nombre} (va a la papelera de Windows)`}
      onClick={(e) => {
        e.stopPropagation();
        alEliminar();
      }}
    >
      ✕
    </button>
  );
}

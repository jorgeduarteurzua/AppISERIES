import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { ALTO_ENCABEZADO, ALTO_FILA } from '@core/relaciones/diagrama';
import type { Diagrama } from '@core/relaciones/diagrama';
import type { CampoElegido } from '@core/relaciones/edicion';

interface Props {
  diagrama: Diagrama;
  /** Clave de la pareja elegida (`A|B`). */
  seleccion: string | null;
  /** El primer campo de una unión en curso: falta elegir el del otro archivo. */
  pendiente: CampoElegido | null;
  alMoverCaja: (archivo: string, x: number, y: number) => void;
  alAlternarCaja: (archivo: string) => void;
  alElegirCampo: (archivo: string, campo: string) => void;
  alElegirLinea: (clave: string) => void;
}

/** Enter y espacio hacen lo mismo que un clic en lo que se maneja con el teclado. */
const conTeclado = (accion: () => void) => (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    accion();
  }
};

/** Pasos del puntero a partir de los cuales un clic en el encabezado se toma como arrastre. */
const UMBRAL_ARRASTRE = 4;

/** El diagrama dibujado: cajas (archivos) con sus campos y una línea por pareja de archivos. */
export function DiagramaRelaciones({ diagrama, seleccion, pendiente, alMoverCaja, alAlternarCaja, alElegirCampo, alElegirLinea }: Props) {
  const lienzo = useRef<SVGSVGElement>(null);
  const arrastre = useRef<{ archivo: string; dx: number; dy: number; x0: number; y0: number; movido: boolean } | null>(null);

  const punto = (e: PointerEvent): { x: number; y: number } => {
    const r = lienzo.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };

  const empezar = (e: PointerEvent, archivo: string, x: number, y: number) => {
    const p = punto(e);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    arrastre.current = { archivo, dx: p.x - x, dy: p.y - y, x0: p.x, y0: p.y, movido: false };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const mover = (e: PointerEvent) => {
    const a = arrastre.current;
    if (!a) return;
    const p = punto(e);
    if (!a.movido && Math.hypot(p.x - a.x0, p.y - a.y0) < UMBRAL_ARRASTRE) return;
    a.movido = true;
    alMoverCaja(a.archivo, p.x - a.dx, p.y - a.dy);
  };
  const terminar = (e: PointerEvent) => {
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    arrastre.current = null;
  };

  return (
    <svg
      ref={lienzo}
      className="rel-svg"
      width={Math.max(diagrama.ancho, 640)}
      height={Math.max(diagrama.alto, 320)}
      role="group"
      aria-label="Diagrama de relaciones"
    >
      <g className="rel-lineas">
        {/* La elegida se dibuja al final: queda por encima de las demás. */}
        {[...diagrama.lineas].sort((a, b) => Number(a.clave === seleccion) - Number(b.clave === seleccion)).map((l) => {
          const r = l.pareja.elegida.relacion;
          const otras = l.pareja.otras.length;
          const elegida = l.clave === seleccion;
          // Solo la línea elegida lleva el rótulo completo: con varias líneas juntas el texto largo las tapa a todas.
          const texto = elegida ? l.rotulo : l.pareja.clasificacion.cardinalidad;
          const ancho = texto.length * 6.6 + 14 + (otras > 0 ? 22 : 0);
          return (
            <g key={l.clave} className={`rel-linea rel-origen-${l.pareja.elegida.origen}${elegida ? ' rel-elegida' : ''}`}>
              <path d={l.camino} className="rel-trazo" />
              <path
                d={l.camino}
                className="rel-zona"
                role="button"
                tabIndex={0}
                aria-label={`Relación de ${r.origen} a ${r.destino}: ${l.rotulo}`}
                aria-pressed={elegida}
                onClick={() => alElegirLinea(l.clave)}
                onKeyDown={conTeclado(() => alElegirLinea(l.clave))}
              />
              <g transform={`translate(${l.medio.x - ancho / 2}, ${l.medio.y - 10})`} className="rel-rotulo" onClick={() => alElegirLinea(l.clave)}>
                <rect width={ancho} height={20} rx={4} />
                <text x={7} y={14}>
                  {texto}
                </text>
                <title>{l.rotulo}</title>
                {otras > 0 && (
                  <text x={ancho - 18} y={14} className="rel-otras">
                    +{otras}
                  </text>
                )}
              </g>
            </g>
          );
        })}
      </g>

      <g className="rel-cajas">
        {diagrama.cajas.map((c) => (
          <g key={c.archivo} transform={`translate(${c.x}, ${c.y})`} className={`rel-caja-grupo rel-tipo-${c.tipo}`}>
            <rect className="rel-caja" width={c.ancho} height={c.alto} rx={6} />
            <g
              className="rel-encabezado"
              onPointerDown={(e) => empezar(e, c.archivo, c.x, c.y)}
              onPointerMove={mover}
              onPointerUp={terminar}
              onPointerCancel={terminar}
            >
              <rect width={c.ancho} height={ALTO_ENCABEZADO} rx={6} />
              <text x={10} y={19} className="rel-nombre">
                {c.archivo}
              </text>
              <text x={c.ancho - 10} y={19} textAnchor="end" className="rel-tipo">
                {c.tipo}
              </text>
              <title>Arrastre para mover {c.archivo}</title>
            </g>
            {c.filas.map((f) => {
              const activo = pendiente?.archivo === c.archivo && pendiente.campo === f.campo;
              return (
                <g
                  key={f.campo}
                  className={`rel-fila${f.llave ? ' rel-llave' : ''}${f.relacionado ? ' rel-relacionado' : ''}${activo ? ' rel-pendiente' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Campo ${f.campo} de ${c.archivo}`}
                  aria-pressed={activo}
                  onClick={() => alElegirCampo(c.archivo, f.campo)}
                  onKeyDown={conTeclado(() => alElegirCampo(c.archivo, f.campo))}
                >
                  <rect x={1} y={f.y - ALTO_FILA / 2} width={c.ancho - 2} height={ALTO_FILA} />
                  <text x={10} y={f.y + 4}>
                    {f.llave ? '🔑 ' : ''}
                    {f.campo}
                  </text>
                  <text x={c.ancho - 10} y={f.y + 4} textAnchor="end" className="rel-definicion">
                    {f.definicion}
                  </text>
                </g>
              );
            })}
            {c.conPie && (
              <g
                className="rel-pie"
                role="button"
                tabIndex={0}
                aria-label={c.expandida ? `Ver menos campos de ${c.archivo}` : `Ver todos los campos de ${c.archivo} (${c.ocultos} más)`}
                aria-expanded={c.expandida}
                onClick={() => alAlternarCaja(c.archivo)}
                onKeyDown={conTeclado(() => alAlternarCaja(c.archivo))}
              >
                <text x={c.ancho / 2} y={c.alto - 7} textAnchor="middle">
                  {c.expandida ? '▲ ver menos' : `▼ ver todos (${c.ocultos} más)`}
                </text>
              </g>
            )}
          </g>
        ))}
      </g>
    </svg>
  );
}

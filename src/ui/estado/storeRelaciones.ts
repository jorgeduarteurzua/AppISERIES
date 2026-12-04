import { create } from 'zustand';
import { catalogoRelacionesVacio, guardarRelacion, quitarRelacion, registrarUso } from '@core/relaciones/guardadas';
import type { CatalogoRelaciones } from '@core/relaciones/guardadas';
import type { Relacion } from '@core/relaciones/modelo';
import { analizarPrograma } from '@core/relaciones/programas';
import type { UsoPrograma } from '@core/relaciones/programas';

/** No se leen más programas que estos al aprender de una carpeta: es solo una ayuda, no debe tardar. */
export const MAX_PROGRAMAS_A_LEER = 300;
const CODIFICACION = 'windows-1252';
const LOTE = 8;

/** Un programa de la carpeta: lo mínimo para leerlo. */
export interface ProgramaALeer {
  nombre: string;
  ruta: string;
  /** Nombre del miembro (el del programa). */
  miembro: string;
}

interface EstadoRelaciones {
  /** Las relaciones que el usuario guardó (un catálogo para toda la aplicación). */
  guardadas: CatalogoRelaciones;
  cargadas: boolean;
  /** Mensaje del último problema al leer o guardar. */
  error: string | null;

  /** Lo que se aprendió de los programas de la carpeta (usos de archivos y uniones). */
  usos: UsoPrograma[];
  /** De qué carpeta salen los usos. */
  carpetaAprendida: string | null;
  aprendiendo: boolean;
  /** Programas que no se leyeron por pasarse del máximo. */
  omitidos: number;

  cargar: () => Promise<void>;
  guardar: (relacion: Relacion) => Promise<boolean>;
  quitar: (id: string) => Promise<void>;
  registrarUso: (relacion: Relacion) => Promise<void>;
  /** Lee los programas de una carpeta y aprende qué archivos usan y cómo los unen. */
  aprender: (carpeta: string, programas: ProgramaALeer[], conocidos: ReadonlySet<string>) => Promise<void>;
  limpiarError: () => void;
}

/** Texto de los programas ya leídos (por ruta): leerlos de nuevo para cada diálogo sería lento. */
const textos = new Map<string, string>();
/** Para no dejar que una lectura vieja pise a una más nueva. */
let generacion = 0;

const mensaje = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const useRelaciones = create<EstadoRelaciones>((set, get) => {
  /** Guarda en el disco y deja en pantalla lo que quedó guardado (ya limpio). */
  async function persistir(catalogo: CatalogoRelaciones): Promise<boolean> {
    const api = typeof window === 'undefined' ? undefined : window.api?.relaciones;
    if (!api) {
      // Sin almacenamiento (pruebas, navegador): solo en memoria.
      set({ guardadas: catalogo, error: null });
      return true;
    }
    try {
      const r = await api.guardar(catalogo);
      if (r.error) {
        set({ error: `No se pudieron guardar las relaciones: ${r.error}` });
        return false;
      }
      set({ guardadas: r.catalogo, error: null });
      return true;
    } catch (e) {
      set({ error: `No se pudieron guardar las relaciones: ${mensaje(e)}` });
      return false;
    }
  }

  return {
    guardadas: catalogoRelacionesVacio(),
    cargadas: false,
    error: null,
    usos: [],
    carpetaAprendida: null,
    aprendiendo: false,
    omitidos: 0,

    cargar: async () => {
      if (get().cargadas) return;
      const api = typeof window === 'undefined' ? undefined : window.api?.relaciones;
      if (!api) {
        set({ cargadas: true });
        return;
      }
      try {
        const r = await api.leer();
        set({ guardadas: r.catalogo, cargadas: true, error: r.error ? `No se pudieron leer las relaciones guardadas: ${r.error}` : null });
      } catch (e) {
        set({ cargadas: true, error: `No se pudieron leer las relaciones guardadas: ${mensaje(e)}` });
      }
    },

    guardar: async (relacion) => {
      try {
        return await persistir(guardarRelacion(get().guardadas, relacion, new Date().toISOString()));
      } catch (e) {
        set({ error: mensaje(e) });
        return false;
      }
    },

    quitar: async (id) => {
      await persistir(quitarRelacion(get().guardadas, id));
    },

    registrarUso: async (relacion) => {
      try {
        await persistir(registrarUso(get().guardadas, relacion, new Date().toISOString()));
      } catch (e) {
        set({ error: mensaje(e) });
      }
    },

    aprender: async (carpeta, programas, conocidos) => {
      const mia = ++generacion;
      const lista = programas.slice(0, MAX_PROGRAMAS_A_LEER);
      set({ aprendiendo: true, omitidos: Math.max(0, programas.length - lista.length) });
      const faltan = lista.filter((p) => !textos.has(p.ruta));
      for (let i = 0; i < faltan.length; i += LOTE) {
        await Promise.all(
          faltan.slice(i, i + LOTE).map(async (p) => {
            try {
              textos.set(p.ruta, await window.api.leerFuente(p.ruta, CODIFICACION));
            } catch {
              // Un programa que no se puede leer no impide aprender de los demás.
            }
          }),
        );
        if (mia !== generacion) return;
      }
      if (mia !== generacion) return;
      const usos = lista.flatMap((p) => {
        const t = textos.get(p.ruta);
        return t === undefined ? [] : [analizarPrograma(p.miembro, t, conocidos)];
      });
      set({ usos, carpetaAprendida: carpeta, aprendiendo: false });
    },

    limpiarError: () => set({ error: null }),
  };
});

/** Solo para las pruebas: vacía lo que se leyó de los programas. */
export function olvidarProgramasLeidos(): void {
  textos.clear();
  generacion++;
}

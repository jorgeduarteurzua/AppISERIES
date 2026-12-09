import { create } from 'zustand';
import { generacionDe, generacionesVacias, guardarGeneracion, quitarGeneracion } from '@core/generador/generaciones';
import type { CatalogoGeneraciones, GeneracionPrograma } from '@core/generador/generaciones';

interface EstadoGeneraciones {
  /** Cómo se generó cada programa nuevo, por miembro. */
  catalogo: CatalogoGeneraciones;
  cargadas: boolean;
  error: string | null;
  cargar: () => Promise<void>;
  /** Recuerda cómo se generó un programa (reemplaza lo anterior del mismo miembro). */
  guardar: (g: Omit<GeneracionPrograma, 'actualizada'>) => Promise<void>;
  olvidar: (miembro: string) => Promise<void>;
  de: (miembro: string) => GeneracionPrograma | null;
}

const mensaje = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const useGeneraciones = create<EstadoGeneraciones>((set, get) => {
  async function persistir(catalogo: CatalogoGeneraciones): Promise<void> {
    const api = typeof window === 'undefined' ? undefined : window.api?.generaciones;
    if (!api) {
      // Sin almacenamiento (pruebas, navegador): solo en memoria.
      set({ catalogo, error: null });
      return;
    }
    try {
      const r = await api.guardar(catalogo);
      if (r.error) set({ error: `No se pudo guardar cómo se generó el programa: ${r.error}` });
      else set({ catalogo: r.catalogo, error: null });
    } catch (e) {
      set({ error: `No se pudo guardar cómo se generó el programa: ${mensaje(e)}` });
    }
  }

  return {
    catalogo: generacionesVacias(),
    cargadas: false,
    error: null,

    cargar: async () => {
      if (get().cargadas) return;
      const api = typeof window === 'undefined' ? undefined : window.api?.generaciones;
      if (!api) {
        set({ cargadas: true });
        return;
      }
      try {
        const r = await api.leer();
        set({ catalogo: r.catalogo, cargadas: true, error: r.error ? `No se pudo leer cómo se generaron los programas: ${r.error}` : null });
      } catch (e) {
        set({ cargadas: true, error: `No se pudo leer cómo se generaron los programas: ${mensaje(e)}` });
      }
    },

    guardar: async (g) => {
      // Lo de la pantalla se actualiza ya; el disco, a continuación.
      await persistir(guardarGeneracion(get().catalogo, g, new Date().toISOString()));
    },

    olvidar: async (miembro) => {
      if (!generacionDe(get().catalogo, miembro)) return;
      await persistir(quitarGeneracion(get().catalogo, miembro));
    },

    de: (miembro) => generacionDe(get().catalogo, miembro),
  };
});

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eliminarPantalla, eliminarPrograma, eliminarTabla } from './eliminar';
import { useStore } from './store';
import { useTablas } from './storeTablas';
import { useProgramas } from './storeProgramas';
import { parsearTabla } from '@core/tablas/parserTabla';

const TABLA = parsearTabla(['     A          R RT1', '     A            CODIGO         5S 0', '     A          K CODIGO'].join('\n') + '\n', 'T1.pf');

let eliminarFuente: ReturnType<typeof vi.fn>;
let listar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  eliminarFuente = vi.fn().mockResolvedValue(true);
  listar = vi.fn().mockResolvedValue([]);
  (window as unknown as { api: unknown }).api = { eliminarFuente, listarCarpeta: listar, leerFuente: vi.fn().mockResolvedValue(''), vigilarCarpeta: vi.fn() };
  window.confirm = () => true;
  useStore.setState(useStore.getInitialState(), true);
  useTablas.setState(useTablas.getInitialState(), true);
  useProgramas.setState(useProgramas.getInitialState(), true);
});

describe('eliminar un fuente', () => {
  it('pide confirmación con el nombre y la ruta, y avisa que va a la papelera', async () => {
    const confirmar = vi.fn().mockReturnValue(false);
    window.confirm = confirmar;
    useProgramas.setState({ archivos: [{ nombre: 'P1.TXT', ruta: 'C:/f/P1.TXT', miembro: 'P1', info: { tipo: 'CBL' } as never }] });
    expect(await eliminarPrograma({ nombre: 'P1.TXT', ruta: 'C:/f/P1.TXT', miembro: 'P1' })).toBe(false);
    const texto = String(confirmar.mock.calls[0][0]);
    expect(texto).toContain('P1.TXT');
    expect(texto).toContain('C:/f/P1.TXT');
    expect(texto).toContain('papelera');
    expect(texto).toContain('AS400');
    expect(eliminarFuente).not.toHaveBeenCalled();
    expect(useProgramas.getState().archivos).toHaveLength(1);
  });

  it('un programa: se manda a la papelera y sale de la lista; si estaba abierto, se cierra', async () => {
    useProgramas.setState({
      archivos: [
        { nombre: 'P1.TXT', ruta: 'C:/f/P1.TXT', miembro: 'P1', info: { tipo: 'CBL' } as never },
        { nombre: 'P2.TXT', ruta: 'C:/f/P2.TXT', miembro: 'P2', info: { tipo: 'CBL' } as never },
      ],
      texto: 'x',
      ruta: 'C:/f/P1.TXT',
      miembro: 'P1',
      modificado: true,
    });
    expect(await eliminarPrograma({ nombre: 'P1.TXT', ruta: 'C:/f/P1.TXT', miembro: 'P1' })).toBe(true);
    expect(eliminarFuente).toHaveBeenCalledWith('C:/f/P1.TXT');
    expect(useProgramas.getState().archivos.map((a) => a.miembro)).toEqual(['P2']);
    expect(useProgramas.getState()).toMatchObject({ texto: null, ruta: null, modificado: false });
  });

  it('un programa distinto del abierto no cierra el abierto', async () => {
    useProgramas.setState({
      archivos: [{ nombre: 'P2.TXT', ruta: 'C:/f/P2.TXT', miembro: 'P2', info: { tipo: 'CBL' } as never }],
      texto: 'abierto',
      ruta: 'C:/f/P1.TXT',
    });
    await eliminarPrograma({ nombre: 'P2.TXT', ruta: 'C:/f/P2.TXT', miembro: 'P2' });
    expect(useProgramas.getState().texto).toBe('abierto');
  });

  it('un archivo (tabla) sale de la lista y del catálogo', async () => {
    useTablas.setState({ archivos: [{ nombre: 'T1.pf', ruta: 'C:/f/T1.pf', clave: 'T1', tipo: 'PF' } as never], catalogo: { T1: TABLA, T2: TABLA } });
    expect(await eliminarTabla({ nombre: 'T1.pf', ruta: 'C:/f/T1.pf', clave: 'T1' })).toBe(true);
    expect(useTablas.getState().archivos).toEqual([]);
    expect(Object.keys(useTablas.getState().catalogo)).toEqual(['T2']);
  });

  it('una pantalla sale de la lista', async () => {
    useStore.setState({ archivos: [{ nombre: 'D1.dspf', ruta: 'C:/f/D1.dspf' }] });
    expect(await eliminarPantalla({ nombre: 'D1.dspf', ruta: 'C:/f/D1.dspf' })).toBe(true);
    expect(useStore.getState().archivos).toEqual([]);
  });

  it('si no se puede eliminar, queda en la lista y se muestra el error', async () => {
    eliminarFuente.mockRejectedValue(new Error("Error invoking remote method 'fs:eliminarFuente': Error: Ese archivo no se abrió desde la aplicación: no se elimina."));
    useStore.setState({ archivos: [{ nombre: 'D1.dspf', ruta: 'C:/f/D1.dspf' }] });
    expect(await eliminarPantalla({ nombre: 'D1.dspf', ruta: 'C:/f/D1.dspf' })).toBe(false);
    expect(useStore.getState().archivos).toHaveLength(1);
    expect(useStore.getState().error).toBe('No se pudo eliminar D1.dspf: Ese archivo no se abrió desde la aplicación: no se elimina.');
  });
});

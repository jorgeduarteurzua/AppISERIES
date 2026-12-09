// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { catalogoRelacionesVacio, guardarRelacion } from '@core/relaciones/guardadas';
import { crearRelacion } from '@core/relaciones/modelo';
import { parsearTabla } from '@core/tablas/parserTabla';
import { useProgramas } from '../estado/storeProgramas';
import { olvidarProgramasLeidos, useRelaciones } from '../estado/storeRelaciones';
import { useTablas } from '../estado/storeTablas';
import { DialogoRelaciones } from './DialogoRelaciones';

const fuente = (...lineas: string[]) => `${lineas.join('\n')}\n`;
const CLIENTES = parsearTabla(
  fuente('     A                                      UNIQUE', '     A          R RCLIENTE', '     A            RUT           10S 0', '     A            NOMBRES       30A', '     A            SALDO          9P 2', '     A          K RUT'),
  'CLIENTES.pf',
);
const MOVIM = parsearTabla(
  fuente('     A                                      UNIQUE', '     A          R RMOV', '     A            CUENTA         8S 0', '     A            RUT           10S 0', '     A            MONTO          9P 2', '     A          K CUENTA'),
  'MOVIM.pf',
);
const DIRECCION = parsearTabla(fuente('     A          R RDIREC', '     A            RUT           10S 0', '     A            TIPO           1A', '     A          K RUT', '     A          K TIPO'), 'DIRECCION.pf');

let almacen = catalogoRelacionesVacio();
let guardar: ReturnType<typeof vi.fn>;
const onCerrar = vi.fn();

beforeEach(() => {
  almacen = catalogoRelacionesVacio();
  guardar = vi.fn(async (c) => {
    almacen = c;
    return { catalogo: c, error: null };
  });
  (window as unknown as { api: unknown }).api = {
    relaciones: { leer: vi.fn(async () => ({ catalogo: almacen, error: null })), guardar },
    leerFuente: vi.fn(),
  };
  olvidarProgramasLeidos();
  useRelaciones.setState(useRelaciones.getInitialState(), true);
  useProgramas.setState(useProgramas.getInitialState(), true);
  useTablas.setState({ ...useTablas.getInitialState(), catalogo: { CLIENTES, MOVIM, DIRECCION } }, true);
  onCerrar.mockClear();
});
afterEach(() => cleanup());

/** jsdom no trae PointerEvent: se manda un evento de puntero con las coordenadas de un MouseEvent. */
const puntero = (el: Element, tipo: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number) =>
  fireEvent(el, new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: y }));

const abrir = (archivos = ['CLIENTES', 'MOVIM']) => render(<DialogoRelaciones archivos={archivos} onCerrar={onCerrar} />);
const panel = () => screen.getByRole('complementary', { name: 'Detalle de la relación' });
const clic = (nombre: string) => fireEvent.click(screen.getByRole('button', { name: nombre }));

describe('diagrama de relaciones', () => {
  it('dibuja una caja por archivo con sus llaves, la línea de la pareja y el detalle de la elegida', () => {
    abrir();
    expect(screen.getByRole('dialog', { name: 'Relaciones entre archivos' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Diagrama de relaciones' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Campo RUT de CLIENTES' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Campo CUENTA de MOVIM' })).toBeTruthy();
    // MOVIM tiene la llave completa de CLIENTES: la elegida va de MOVIM a CLIENTES y se muestra de entrada.
    expect(screen.getByRole('button', { name: 'Relación de MOVIM a CLIENTES: 1:1 RUT' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(panel()).getByRole('heading', { level: 4 }).textContent).toContain('MOVIM');
    expect(panel().textContent).toMatch(/1:1, por la llave completa \(RUT\)/);
    expect(panel().textContent).toMatch(/Sugerida|tiene la llave completa/);
    expect(screen.getByRole('status').textContent).toMatch(/^2 archivos\./);
  });

  it('con menos de dos archivos pide marcar más', () => {
    abrir(['CLIENTES']);
    expect(screen.getByText(/al menos dos archivos/)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Diagrama de relaciones' })).toBeNull();
  });

  it('«ver todos» muestra los demás campos de una caja y «ver menos» los oculta', () => {
    abrir();
    expect(screen.queryByRole('button', { name: 'Campo NOMBRES de CLIENTES' })).toBeNull();
    clic('Ver todos los campos de CLIENTES (2 más)');
    expect(screen.getByRole('button', { name: 'Campo NOMBRES de CLIENTES' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Campo SALDO de CLIENTES' })).toBeTruthy();
    clic('Ver menos campos de CLIENTES');
    expect(screen.queryByRole('button', { name: 'Campo SALDO de CLIENTES' })).toBeNull();
  });

  it('unir dos campos con dos clics agrega el par a la relación y deja la relación en edición', async () => {
    abrir();
    clic('Ver todos los campos de MOVIM (1 más)');
    clic('Ver todos los campos de CLIENTES (2 más)');
    clic('Campo MONTO de MOVIM');
    expect(screen.getByRole('button', { name: 'Campo MONTO de MOVIM' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toMatch(/Unir: MOVIM\.MONTO/);
    clic('Campo SALDO de CLIENTES');
    const pares = within(panel()).getByRole('list', { name: 'Pares de campos' });
    expect(within(pares).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['MOVIM.RUT = CLIENTES.RUT✕', 'MOVIM.MONTO = CLIENTES.SALDO✕']);
    expect(panel().textContent).toMatch(/En edición/);
    expect(screen.getByRole('button', { name: 'Relación de MOVIM a CLIENTES: 1:1 RUT, MONTO=SALDO' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Descartar cambios' })).toBeTruthy();
    // Un segundo clic en el mismo campo, o en otro del mismo archivo, solo cambia el campo pendiente.
    clic('Campo RUT de CLIENTES');
    clic('Campo RUT de CLIENTES');
    expect(screen.getByRole('button', { name: 'Campo RUT de CLIENTES' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('Escape cancela una unión a medias y, sin ella, cierra el diálogo', () => {
    abrir();
    clic('Campo RUT de CLIENTES');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCerrar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Campo RUT de CLIENTES' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });

  it('agrega un par desde la lista y rechaza el mismo par dos veces con el motivo', () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Campo de MOVIM para el par'), { target: { value: 'RUT' } });
    fireEvent.change(screen.getByLabelText('Campo de CLIENTES para el par'), { target: { value: 'RUT' } });
    clic('Agregar par');
    expect(within(panel()).getByRole('alert').textContent).toBe('Ese par ya está en la relación.');
    fireEvent.change(screen.getByLabelText('Campo de MOVIM para el par'), { target: { value: 'MONTO' } });
    fireEvent.change(screen.getByLabelText('Campo de CLIENTES para el par'), { target: { value: 'SALDO' } });
    clic('Agregar par');
    expect(within(panel()).queryByRole('alert')).toBeNull();
    expect(within(within(panel()).getByRole('list', { name: 'Pares de campos' })).getAllByRole('listitem')).toHaveLength(2);
    // Quitar un par deja el otro; el último no se puede quitar.
    clic('Quitar el par MONTO = SALDO');
    expect(within(within(panel()).getByRole('list', { name: 'Pares de campos' })).getAllByRole('listitem')).toHaveLength(1);
    expect((screen.getByRole('button', { name: 'Quitar el par RUT' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('agrega un filtro con su valor, lo muestra en el rótulo de la línea y lo quita', () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Archivo del filtro'), { target: { value: 'destino' } });
    fireEvent.change(screen.getByLabelText('Campo del filtro'), { target: { value: 'NOMBRES' } });
    fireEvent.change(screen.getByLabelText('Operador del filtro'), { target: { value: '<>' } });
    fireEvent.change(screen.getByLabelText('Valor del filtro'), { target: { value: 'PRUEBA' } });
    clic('Agregar filtro');
    const filtros = within(panel()).getByRole('list', { name: 'Filtros de la relación' });
    expect(filtros.textContent).toContain('CLIENTES.NOMBRES <> PRUEBA');
    expect((screen.getByLabelText('Valor del filtro') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Relación de MOVIM a CLIENTES: 1:1 RUT +filtro' })).toBeTruthy();
    clic('Quitar el filtro CLIENTES.NOMBRES <> PRUEBA');
    expect(within(panel()).queryByRole('list', { name: 'Filtros de la relación' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Relación de MOVIM a CLIENTES: 1:1 RUT' })).toBeTruthy();
  });

  it('un filtro con un valor que no sirve deja el error a la vista y no guarda la relación', () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Archivo del filtro'), { target: { value: 'origen' } });
    fireEvent.change(screen.getByLabelText('Campo del filtro'), { target: { value: 'MONTO' } });
    fireEvent.change(screen.getByLabelText('Valor del filtro'), { target: { value: 'mucho' } });
    clic('Agregar filtro');
    expect(within(panel()).getByRole('list', { name: 'Avisos de la relación' }).textContent).toMatch(/MOVIM\.MONTO es numérico: el valor «mucho» tiene que ser un número/);
    expect((screen.getByRole('button', { name: 'Guardar relación' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('elegir el otro archivo como padre cambia la dirección y la forma de leer', () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Archivo padre'), { target: { value: 'CLIENTES' } });
    expect(within(panel()).getByRole('heading', { level: 4 }).textContent).toMatch(/CLIENTES\s*→\s*MOVIM/);
    expect(panel().textContent).toMatch(/sin ruta de acceso nativa/);
    expect(panel().textContent).toMatch(/no es el comienzo de la llave de MOVIM/);
    fireEvent.change(screen.getByLabelText('Archivo padre'), { target: { value: 'MOVIM' } });
    expect(within(panel()).getByRole('heading', { level: 4 }).textContent).toMatch(/MOVIM\s*→\s*CLIENTES/);
  });

  it('se elige si del hijo se lee un registro o varios, se ve en la línea y se guarda', async () => {
    abrir();
    const lectura = screen.getByLabelText('Lectura del archivo hijo') as HTMLSelectElement;
    expect(lectura.value).toBe('uno');
    fireEvent.change(lectura, { target: { value: 'varios' } });
    expect(panel().textContent).toMatch(/1:N: con MOVIM leído, de CLIENTES se lee cada registro que coincide/);
    expect(panel().textContent).toMatch(/Por las llaves: 1:1/);
    expect(screen.getByRole('button', { name: 'Relación de MOVIM a CLIENTES: 1:N RUT' })).toBeTruthy();
    await act(async () => {
      clic('Guardar relación');
    });
    expect(almacen.relaciones[0]).toMatchObject({ origen: 'MOVIM', destino: 'CLIENTES', lectura: 'varios' });
    // Cambiarla de nuevo y volver a guardar actualiza la misma relación.
    fireEvent.change(screen.getByLabelText('Lectura del archivo hijo'), { target: { value: 'uno' } });
    await act(async () => {
      clic('Guardar relación');
    });
    expect(almacen.relaciones).toHaveLength(1);
    expect(almacen.relaciones[0].lectura).toBe('uno');
  });

  it('guarda la relación en el catálogo y después se puede quitar', async () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Campo de MOVIM para el par'), { target: { value: 'MONTO' } });
    fireEvent.change(screen.getByLabelText('Campo de CLIENTES para el par'), { target: { value: 'SALDO' } });
    clic('Agregar par');
    await act(async () => {
      clic('Guardar relación');
    });
    expect(guardar).toHaveBeenCalledTimes(1);
    expect(almacen.relaciones).toHaveLength(1);
    expect(almacen.relaciones[0]).toMatchObject({ origen: 'MOVIM', destino: 'CLIENTES', usos: 0 });
    expect(almacen.relaciones[0].pares).toEqual([{ origen: 'RUT', destino: 'RUT' }, { origen: 'MONTO', destino: 'SALDO' }]);
    // Ya guardada: sin cambios en curso y con la opción de quitarla.
    expect((screen.getByRole('button', { name: 'Guardada' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Descartar cambios' })).toBeNull();
    await act(async () => {
      clic('Quitar de las guardadas');
    });
    expect(almacen.relaciones).toEqual([]);
  });

  it('una relación guardada antes se dibuja de entrada con su origen', async () => {
    almacen = guardarRelacion(catalogoRelacionesVacio(), crearRelacion('DIRECCION', 'CLIENTES', [{ origen: 'RUT', destino: 'RUT' }], 'usuario'), '2026-12-01T10:00:00.000Z');
    abrir(['CLIENTES', 'DIRECCION']);
    expect(await screen.findByText(/Guardada por usted/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Relación de DIRECCION a CLIENTES: 1:1 RUT' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Quitar de las guardadas' })).toBeTruthy();
    // La otra dirección, sugerida por los nombres, queda como «otra» y se puede usar.
    const otras = within(panel()).getByRole('list', { name: 'Otras relaciones' });
    expect(otras.textContent).toMatch(/CLIENTES → DIRECCION/);
    fireEvent.click(within(otras).getByRole('button', { name: 'Usar' }));
    expect(within(panel()).getByRole('heading', { level: 4 }).textContent).toMatch(/CLIENTES\s*→\s*DIRECCION/);
  });

  it('las cajas se mueven arrastrando su encabezado', () => {
    abrir();
    const grupo = () => document.querySelector('.rel-caja-grupo')!.getAttribute('transform');
    const antes = grupo();
    const titulo = screen.getAllByText(/^Arrastre para mover /)[0].parentElement as Element;
    puntero(titulo, 'pointerdown', 40, 40);
    puntero(titulo, 'pointermove', 240, 190);
    puntero(titulo, 'pointerup', 240, 190);
    // La caja estaba en (30, 30) con el puntero a 10 px de su esquina: queda en (230, 180).
    expect(antes).toBe('translate(30, 30)');
    expect(grupo()).toBe('translate(230, 180)');
  });

  it('un clic corto en el encabezado no mueve la caja', () => {
    abrir();
    const antes = document.querySelector('.rel-caja-grupo')!.getAttribute('transform');
    const titulo = screen.getAllByText(/^Arrastre para mover /)[0].parentElement as Element;
    puntero(titulo, 'pointerdown', 40, 40);
    puntero(titulo, 'pointermove', 41, 41);
    puntero(titulo, 'pointerup', 41, 41);
    expect(document.querySelector('.rel-caja-grupo')!.getAttribute('transform')).toBe(antes);
  });

  it('un error al guardar se ve y no marca la relación como guardada', async () => {
    guardar.mockResolvedValueOnce({ catalogo: catalogoRelacionesVacio(), error: 'disco lleno' });
    abrir();
    await act(async () => {
      clic('Guardar relación');
    });
    expect((await screen.findByRole('alert')).textContent).toMatch(/disco lleno/);
    expect(screen.getByRole('button', { name: 'Guardar relación' })).toBeTruthy();
  });
});

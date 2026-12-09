// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SeccionProgramas } from '../SeccionProgramas';
import { App } from '../App';
import { useAs400 } from '../estado/as400';
import { fuentesDelConjunto, useConjuntoCrud } from '../estado/conjuntoCrud';
import { leerCrudGuardado } from '../estado/crudGuardado';
import { useNavegacion } from '../estado/navegacion';
import { useProgramas } from '../estado/storeProgramas';
import { useStore } from '../estado/store';
import { useTablas } from '../estado/storeTablas';

const COBOL = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID.  TABLA1P.',
  '       PROCEDURE DIVISION.',
  '       PRINCIPAL.',
  '           PERFORM INICIO',
  '           GOBACK.',
  '       INICIO.',
  '           CONTINUE.',
].join('\r\n');

const LISTADO_CL = [
  '    100-      PGM',
  '    500-         CHGVAR VAR(&MEN) VALUE(1)',
  '* CPD0727 40  Se ha hecho referencia a la variable &MEN pero no se ha declarado.',
  '                       * * * * *   F I N   D E   F U E N T E   * * * * *',
  '* CPD0791 00  No se ha utilizado ninguna etiqueta en el programa.',
].join('\n');

let api: Record<string, ReturnType<typeof vi.fn> | Record<string, ReturnType<typeof vi.fn>>>;

beforeEach(() => {
  localStorage.clear();
  window.confirm = () => true;
  useProgramas.setState(useProgramas.getInitialState(), true);
  useAs400.setState(useAs400.getInitialState(), true);
  useNavegacion.setState(useNavegacion.getInitialState(), true);
  useStore.setState(useStore.getInitialState(), true);
  useTablas.setState(useTablas.getInitialState(), true);
  useConjuntoCrud.setState({ conjunto: null });
  api = {
    abrirCarpeta: vi.fn().mockResolvedValue('C:/fuentes'),
    listarCarpeta: vi.fn().mockResolvedValue([
      { nombre: 'TABLA1P.sqlcbl', ruta: 'C:/fuentes/TABLA1P.sqlcbl' },
      { nombre: 'PGMERR.clp', ruta: 'C:/fuentes/PGMERR.clp' },
      { nombre: 'TABLA1D.dspf', ruta: 'C:/fuentes/TABLA1D.dspf' },
      { nombre: 'VIEJO.rpgle', ruta: 'C:/fuentes/VIEJO.rpgle' },
    ]),
    leerFuente: vi.fn().mockImplementation(async (ruta: string) =>
      ruta.endsWith('.clp') ? '             PGM\r\n             ENDPGM\r\n' : ruta.endsWith('.rpgle') ? '**free\r\n' : COBOL,
    ),
    escribirFuente: vi.fn().mockResolvedValue(null),
    guardarFuente: vi.fn().mockResolvedValue('C:/fuentes/NUEVO.clp'),
    notificarModificado: vi.fn(),
    as400: { leer: vi.fn().mockResolvedValue({ conexion: null, error: null }) },
  };
  (window as unknown as { api: typeof api }).api = api;
});
afterEach(() => cleanup());

const fuente = () => screen.getByLabelText('Fuente del programa') as HTMLTextAreaElement;

async function abrirCarpetaYPrograma(nombre = 'TABLA1P') {
  render(<SeccionProgramas />);
  fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
  fireEvent.click(await screen.findByText(nombre));
  await screen.findByLabelText('Fuente del programa');
}

describe('sección Programas', () => {
  it('la carpeta muestra solo programas (COBOL, CL, RPG) con su tipo', async () => {
    render(<SeccionProgramas />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
    expect(await screen.findByText('TABLA1P')).toBeTruthy();
    expect(screen.getByText('PGMERR')).toBeTruthy();
    expect(screen.getByText('VIEJO')).toBeTruthy();
    expect(screen.queryByText('TABLA1D')).toBeNull();
    expect(screen.getByText('SQLCBL')).toBeTruthy();
    expect(screen.getByText('CLP')).toBeTruthy();
  });

  it('abre el programa: texto, estructura con la secuencia SEU e ir a un párrafo', async () => {
    await abrirCarpetaYPrograma();
    expect(fuente().value).toBe(COBOL.replace(/\r\n/g, '\n'));
    const estructura = screen.getByRole('region', { name: 'Estructura' });
    expect(await within(estructura).findByText('PROCEDURE DIVISION')).toBeTruthy();
    expect(within(estructura).getByText('0007.00')).toBeTruthy();
    fireEvent.click(within(estructura).getByText('INICIO'));
    expect(useProgramas.getState().irA).toMatchObject({ linea: 7 });
    expect((screen.getByLabelText('Miembro') as HTMLInputElement).value).toBe('TABLA1P');
    expect((screen.getByLabelText('Tipo del programa') as HTMLSelectElement).value).toBe('SQLCBL');
  });

  it('al editar queda modificado y «Guardar» sobrescribe el archivo', async () => {
    await abrirCarpetaYPrograma();
    fireEvent.change(fuente(), { target: { value: `${fuente().value}\n      * nuevo` } });
    expect(useProgramas.getState().modificado).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.escribirFuente).toHaveBeenCalled());
    expect((api.escribirFuente as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('C:/fuentes/TABLA1P.sqlcbl');
    expect((api.escribirFuente as ReturnType<typeof vi.fn>).mock.calls[0][1]).toContain('* nuevo');
    await waitFor(() => expect(useProgramas.getState().modificado).toBe(false));
  });

  describe('panel de formato y compilación', () => {
    const abrirPanel = () => fireEvent.click(screen.getByRole('button', { name: 'Mostrar el panel de formato y compilación' }));
    const largo = `           MOVE A TO B.${' '.repeat(49)}XXXX`;

    it('en una ventana angosta parte cerrado para no tapar el fuente, y se abre y se cierra con el botón', async () => {
      await abrirCarpetaYPrograma();
      expect(window.innerWidth).toBeLessThan(1280);
      expect(screen.queryByRole('region', { name: 'Problemas del programa' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Mostrar el panel de formato y compilación' }).getAttribute('aria-expanded')).toBe('false');
      abrirPanel();
      expect(screen.getByRole('region', { name: 'Problemas del programa' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Ocultar el panel de formato y compilación' }));
      expect(screen.queryByRole('region', { name: 'Problemas del programa' })).toBeNull();
    });

    it('cerrado, el botón cuenta los problemas de formato', async () => {
      await abrirCarpetaYPrograma();
      fireEvent.change(fuente(), { target: { value: largo } });
      const boton = screen.getByRole('button', { name: 'Mostrar el panel de formato y compilación' });
      expect(boton.textContent).toMatch(/\d+/);
      expect(boton.getAttribute('title')).toMatch(/\d+ problemas?/);
    });

    it('en una ventana ancha parte abierto', async () => {
      const ancho = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
      try {
        await abrirCarpetaYPrograma();
        expect(screen.getByRole('region', { name: 'Problemas del programa' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Ocultar el panel de formato y compilación' })).toBeTruthy();
      } finally {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: ancho });
      }
    });

    it('se abre solo cuando llega el listado del compilador', async () => {
      await abrirCarpetaYPrograma('PGMERR');
      expect(screen.queryByRole('region', { name: 'Problemas del programa' })).toBeNull();
      act(() => useProgramas.getState().registrarCompilacion(LISTADO_CL));
      expect(screen.getByRole('region', { name: 'Problemas del programa' })).toBeTruthy();
    });
  });

  it('el panel de formato avisa del texto después de la columna 72', async () => {
    await abrirCarpetaYPrograma();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar el panel de formato y compilación' }));
    fireEvent.change(fuente(), { target: { value: `           MOVE A TO B.${' '.repeat(49)}XXXX` } });
    const panel  = screen.getByRole('region', { name: 'Problemas del programa' });
    expect(await within(panel).findByText(/después de la columna 72/)).toBeTruthy();
  });

  it('sin listado, los mensajes del registro del trabajo quedan como mensajes sin línea', () => {
    act(() =>
      useProgramas.getState().registrarCompilacion(null, [
        { id: 'LBL9001', tipo: 'Escape', gravedad: 40, nivel: 'error', texto: 'El programa no se ha creado.' },
      ]),
    );
    const m = useProgramas.getState().mensajes;
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ id: 'LBL9001', nivel: 'error', linea: null });
    expect(m[0].texto).toContain('El programa no se ha creado.');
  });

  it('los mensajes del compilador van a su línea; los generales no tienen línea', async () => {
    await abrirCarpetaYPrograma('PGMERR');
    act(() => useProgramas.getState().registrarCompilacion(LISTADO_CL));
    const lista = screen.getByRole('list', { name: 'Mensajes del compilador' });
    const error = within(lista).getByText(/variable &MEN/).closest('button')!;
    expect(error.textContent).toContain('0005.00');
    fireEvent.click(error);
    expect(useProgramas.getState().irA).toMatchObject({ linea: 5 });
    expect((within(lista).getByText(/ninguna etiqueta/).closest('button') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/1 error \(gravedad 30 o más\)/)).toBeTruthy();
  });

  it('«Enviar programa…» propone el tipo del programa y el listado vuelve al editor', async () => {
    await abrirCarpetaYPrograma('PGMERR');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar programa…' }));
    const envio = useAs400.getState().envio!;
    expect(envio.map((f) => [f.tipo, f.miembro, f.tiposPermitidos])).toEqual([['CLP', 'PGMERR', ['CLP', 'CLLE']]]);
    act(() => envio[0].alTerminar!({ ok: false, pasos: [], listado: LISTADO_CL, rutaMiembro: '' }));
    expect(useProgramas.getState().mensajes.map((m) => m.id)).toEqual(['CPD0727', 'CPD0791']);
  });

  it('RPG se abre y se edita, pero todavía no se envía', async () => {
    await abrirCarpetaYPrograma('VIEJO');
    expect((screen.getByRole('button', { name: 'Enviar programa…' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('un programa nuevo de CL sale con su esqueleto y pide dónde guardarlo', async () => {
    render(<SeccionProgramas />);
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo programa…' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo programa' });
    fireEvent.change(within(dialogo).getByRole('combobox'), { target: { value: 'CLP' } });
    fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'nuevo' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
    expect(fuente().value).toContain('ENDPGM');
    expect(useProgramas.getState()).toMatchObject({ miembro: 'NUEVO', modificado: true });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.guardarFuente).toHaveBeenCalled());
    expect((api.guardarFuente as ReturnType<typeof vi.fn>).mock.calls[0][1]).toBe('NUEVO.clp');
  });

  describe('carpeta de programas exportados como .TXT', () => {
    const SIN_SQL = '       IDENTIFICATION DIVISION.\n       PROGRAM-ID.  ACTCTL.\n       PROCEDURE DIVISION.\n           GOBACK.\n';
    const CON_SQL = '       IDENTIFICATION DIVISION.\n       PROGRAM-ID.  ASQRY03.\n       PROCEDURE DIVISION.\n           EXEC SQL COMMIT END-EXEC.\n           GOBACK.\n';
    const preparar = () => {
      (api.abrirCarpeta as ReturnType<typeof vi.fn>).mockResolvedValue('C:/fuentes/QCBLSRC');
      (api.listarCarpeta as ReturnType<typeof vi.fn>).mockResolvedValue([
        { nombre: 'GXCPSMI_QCBLSRC_120216_142621_ACTCTL.TXT', ruta: 'C:/fuentes/QCBLSRC/GXCPSMI_QCBLSRC_120216_142621_ACTCTL.TXT' },
        { nombre: 'GXCPSMI_QCBLSRC_120216_142622_ASQRY03.TXT', ruta: 'C:/fuentes/QCBLSRC/GXCPSMI_QCBLSRC_120216_142622_ASQRY03.TXT' },
        { nombre: 'GXCPSMI_QCLSRC_120216_142700_CARLIB.TXT', ruta: 'C:/fuentes/QCBLSRC/GXCPSMI_QCLSRC_120216_142700_CARLIB.TXT' },
        { nombre: 'LEEME.TXT', ruta: 'C:/fuentes/QCBLSRC/LEEME.TXT' },
        { nombre: 'GXCPSMI_QDDSSRC_120216_142741_ARCFTP.TXT', ruta: 'C:/fuentes/QCBLSRC/GXCPSMI_QDDSSRC_120216_142741_ARCFTP.TXT' },
      ]);
      (api.leerFuente as ReturnType<typeof vi.fn>).mockImplementation(async (ruta: string) =>
        ruta.includes('ASQRY03') ? CON_SQL : ruta.includes('CARLIB') ? '             PGM\n             ENDPGM\n' : SIN_SQL,
      );
    };

    it('abre los .TXT de QCBLSRC como programas: COBOL con SQL si lleva EXEC SQL, sin SQL si no', async () => {
      preparar();
      render(<SeccionProgramas />);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
      expect(await screen.findByText('ACTCTL')).toBeTruthy();
      const lista = screen.getByText('ACTCTL').closest('ul')!;
      const fila = (m: string) => within(lista).getByText(m).closest('li')!;
      expect(within(fila('ACTCTL')).getByText('CBL')).toBeTruthy();
      expect(within(fila('ASQRY03')).getByText('SQLCBL')).toBeTruthy();
      expect(within(fila('CARLIB')).getByText('CLP')).toBeTruthy();
      // Un .TXT sin prefijo en una carpeta QCBLSRC se toma como COBOL; uno que dice ser de QDDSSRC (un archivo), no.
      expect(within(fila('LEEME')).getByText('CBL')).toBeTruthy();
      expect(screen.queryByText('ARCFTP')).toBeNull();
      expect(useProgramas.getState().error).toBeNull();
      expect(useProgramas.getState().archivos).toHaveLength(4);
    });

    it('al abrir uno queda con su tipo y el texto, y Guardar lo escribe en el mismo archivo .TXT', async () => {
      preparar();
      render(<SeccionProgramas />);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
      fireEvent.click(await screen.findByText('ASQRY03'));
      await screen.findByLabelText('Fuente del programa');
      expect(useProgramas.getState().info?.tipo).toBe('SQLCBL');
      expect(useProgramas.getState().miembro).toBe('ASQRY03');
      expect(fuente().value).toContain('EXEC SQL');
      fireEvent.change(fuente(), { target: { value: `${fuente().value}      * nota\n` } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(api.escribirFuente).toHaveBeenCalled());
      expect((api.escribirFuente as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('C:/fuentes/QCBLSRC/GXCPSMI_QCBLSRC_120216_142622_ASQRY03.TXT');
    });

    it('una carpeta con muchos .TXT no se lee entera al abrirla: el tipo se afina al abrir cada programa', async () => {
      const muchos = Array.from({ length: 301 }, (_, i) => ({ nombre: `GXCPSMI_QCBLSRC_1_2_P${i}.TXT`, ruta: `C:/fuentes/QCBLSRC/GXCPSMI_QCBLSRC_1_2_P${i}.TXT` }));
      (api.abrirCarpeta as ReturnType<typeof vi.fn>).mockResolvedValue('C:/fuentes/QCBLSRC');
      (api.listarCarpeta as ReturnType<typeof vi.fn>).mockResolvedValue(muchos);
      (api.leerFuente as ReturnType<typeof vi.fn>).mockResolvedValue(CON_SQL);
      await useProgramas.getState().abrirCarpeta();
      expect(useProgramas.getState().archivos).toHaveLength(301);
      expect(api.leerFuente).not.toHaveBeenCalled();
      expect(useProgramas.getState().archivos[0].info.tipo).toBe('CBL');
      await useProgramas.getState().cargarArchivo(useProgramas.getState().archivos[0]);
      expect(useProgramas.getState().info?.tipo).toBe('SQLCBL');
    });
  });
  describe('programa nuevo con archivos', () => {
    const PF_TEXTO = [
      '     A                                      UNIQUE',
      '     A          R RTABLA1',
      "     A            RUT           10S 0       TEXT('Rut')",
      "     A            NOMBRES       30A         TEXT('Nombres')",
      '     A          K RUT',
    ].join('\n') + '\n';
    const MOV_TEXTO = ['     A          R RMOV', '     A            CUENTA         8S 0', '     A            MONTO          9P 2', '     A          K CUENTA'].join('\n') + '\n';

    const abrirFormulario = () => {
      render(<SeccionProgramas />);
      fireEvent.click(screen.getByRole('button', { name: 'Nuevo programa…' }));
      return screen.getByRole('dialog', { name: 'Nuevo programa' });
    };
    const cargarCatalogo = async () => {
      const { parsearTabla } = await import('@core/tablas/parserTabla');
      useTablas.setState({ catalogo: { TABLA1: parsearTabla(PF_TEXTO, 'TABLA1.pf'), MOVIM: parsearTabla(MOV_TEXTO, 'MOVIM.pf') } });
    };

    it('marca archivos, elige el modo de cada uno y crea el programa con sus definiciones y párrafos', async () => {
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'clientep' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      fireEvent.click(within(dialogo).getByLabelText('Incluir MOVIM'));
      expect((within(dialogo).getByLabelText('Modo de TABLA1') as HTMLSelectElement).value).toBe('sql');
      fireEvent.change(within(dialogo).getByLabelText('Modo de MOVIM'), { target: { value: 'nativo' } });
      // Sin avisos: TABLA1 es UNIQUE y MOVIM va en nativo.
      expect(within(dialogo).queryByLabelText('Avisos del programa')).toBeNull();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      expect(screen.queryByRole('dialog', { name: 'Nuevo programa' })).toBeNull();
      const texto = fuente().value;
      expect(texto).toContain('PROGRAM-ID.  CLIENTEP.');
      expect(texto).toContain('01 TABLA1-WS.');
      expect(texto).toContain('INSERT INTO TABLA1');
      expect(texto).toContain('SELECT MOVIM');
      expect(texto).toContain('LEER-MOVIM.');
      expect(texto).toContain('INCLUDE SQLCA');
      expect(useProgramas.getState()).toMatchObject({ miembro: 'CLIENTEP', modificado: true });
      expect(useProgramas.getState().info?.tipo).toBe('SQLCBL');
    });

    it('con dos o más archivos marcados ofrece relacionarlos: abre el diagrama sin enviar el formulario', async () => {
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'relprog' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      expect(within(dialogo).queryByRole('button', { name: 'Relacionar archivos…' })).toBeNull();
      fireEvent.click(within(dialogo).getByLabelText('Incluir MOVIM'));
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Relacionar archivos…' }));
      const diagrama = screen.getByRole('dialog', { name: 'Relaciones entre archivos' });
      expect(within(diagrama).getByRole('button', { name: 'Campo CUENTA de MOVIM' })).toBeTruthy();
      expect(within(diagrama).getByRole('button', { name: 'Campo RUT de TABLA1' })).toBeTruthy();
      // Un Intro en un campo del diagrama no crea el programa: el formulario sigue abierto.
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Relaciones entre archivos' })).toBeNull();
      expect(screen.getByRole('dialog', { name: 'Nuevo programa' })).toBeTruthy();
      expect(useProgramas.getState().texto).toBeNull();
    });

    it('las relaciones guardadas entre los archivos marcados se generan, se pueden quitar y cuentan un uso', async () => {
      const { crearRelacion } = await import('@core/relaciones/modelo');
      const { useRelaciones } = await import('../estado/storeRelaciones');
      const rel = crearRelacion('TABLA1', 'MOVIM', [{ origen: 'RUT', destino: 'CUENTA' }], 'usuario');
      useRelaciones.setState({ guardadas: { version: 1, relaciones: [{ ...rel, usos: 0, creada: '2026-01-01T00:00:00.000Z', ultimoUso: null }] }, cargadas: true });
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'relprog' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      expect(within(dialogo).queryByLabelText('Lectura relacionada')).toBeNull();
      fireEvent.click(within(dialogo).getByLabelText('Incluir MOVIM'));
      const casilla = within(dialogo).getByLabelText('Generar lectura de TABLA1 a MOVIM (RUT=CUENTA)') as HTMLInputElement;
      expect(casilla.checked).toBe(true);
      fireEvent.click(casilla);
      expect(casilla.checked).toBe(false);
      fireEvent.click(casilla);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      expect(fuente().value).toContain('INI-MOVIM-DE-TABLA1.');
      expect(fuente().value).toContain('SIG-MOVIM-DE-TABLA1.');
      await waitFor(() => expect(useRelaciones.getState().guardadas.relaciones[0].usos).toBe(1));
      useRelaciones.setState(useRelaciones.getInitialState(), true);
    });

    it('con dos relaciones guardadas entre los mismos archivos marca solo la más usada y lo avisa', async () => {
      const { crearRelacion } = await import('@core/relaciones/modelo');
      const { useRelaciones } = await import('../estado/storeRelaciones');
      const a = crearRelacion('TABLA1', 'MOVIM', [{ origen: 'RUT', destino: 'CUENTA' }], 'usuario');
      const b = crearRelacion('TABLA1', 'MOVIM', [{ origen: 'RUT', destino: 'CUENTA' }], 'usuario', [{ en: 'destino', campo: 'MONTO', operador: '>', valor: '0' }]);
      const g = (r: typeof a, usos: number) => ({ ...r, usos, creada: '2026-01-01T00:00:00.000Z', ultimoUso: null });
      useRelaciones.setState({ guardadas: { version: 1, relaciones: [g(a, 1), g(b, 5)] }, cargadas: true });
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'duprel' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      fireEvent.click(within(dialogo).getByLabelText('Incluir MOVIM'));
      const casillas = within(dialogo).getAllByLabelText(/Generar lectura de TABLA1 a MOVIM/) as HTMLInputElement[];
      expect(casillas.map((c) => c.checked)).toEqual([false, true]);
      expect(within(dialogo).getAllByText(/hay otra relación entre estos archivos/)).toHaveLength(2);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      const ini = fuente().value.match(/^ {7}INI-MOVIM-DE-TABLA1(-2)?\.$/gm) ?? [];
      expect(ini).toHaveLength(1);
      useRelaciones.setState(useRelaciones.getInitialState(), true);
    });

    it('las relaciones sugeridas sin guardar se listan con un botón para guardarlas y entonces se generan', async () => {
      const { useRelaciones } = await import('../estado/storeRelaciones');
      useRelaciones.setState(useRelaciones.getInitialState(), true);
      const { parsearTabla } = await import('@core/tablas/parserTabla');
      const CLI = parsearTabla(['     A                                      UNIQUE', '     A          R RCLI', '     A            CODCLI         5S 0', '     A          K CODCLI'].join('\n') + '\n', 'CLI.pf');
      const PED = parsearTabla(['     A          R RPED', '     A            NUMPED         7S 0', '     A            CODCLI         5S 0', '     A          K NUMPED'].join('\n') + '\n', 'PED.pf');
      useTablas.setState({ catalogo: { CLI, PED } });
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'sugrel' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir CLI'));
      fireEvent.click(within(dialogo).getByLabelText('Incluir PED'));
      const lista = within(dialogo).getByRole('list', { name: 'Relaciones sin guardar' });
      expect(lista.textContent).toContain('CODCLI');
      const guardar = within(lista).getByRole('button', { name: /Guardar la relación de/ });
      await act(async () => {
        fireEvent.click(guardar);
      });
      await waitFor(() => expect(within(dialogo).queryByRole('list', { name: 'Relaciones sin guardar' })).toBeNull());
      expect(within(dialogo).getAllByLabelText(/Generar lectura de/)).toHaveLength(1);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      expect(fuente().value).toContain('RECORRER-RELACIONES.');
      useRelaciones.setState(useRelaciones.getInitialState(), true);
    });

    it('sin relaciones guardadas explica cómo hacerlas y no genera lectura relacionada', async () => {
      const { useRelaciones } = await import('../estado/storeRelaciones');
      useRelaciones.setState(useRelaciones.getInitialState(), true);
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'sinrel' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      fireEvent.click(within(dialogo).getByLabelText('Incluir MOVIM'));
      expect(within(dialogo).getByText(/Guarde las relaciones en el diagrama/)).toBeTruthy();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      expect(fuente().value).not.toContain('-DE-');
    });

    const crearConDosArchivos = async () => {
      const { crearRelacion } = await import('@core/relaciones/modelo');
      const { useRelaciones } = await import('../estado/storeRelaciones');
      const rel = crearRelacion('TABLA1', 'MOVIM', [{ origen: 'RUT', destino: 'CUENTA' }], 'usuario');
      useRelaciones.setState({ guardadas: { version: 1, relaciones: [{ ...rel, usos: 0, creada: '2026-01-01T00:00:00.000Z', ultimoUso: null }] }, cargadas: true });
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'regprog' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      fireEvent.click(within(dialogo).getByLabelText('Incluir MOVIM'));
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
    };

    it('al cambiar el tipo de un programa generado ofrece volver a generarlo: SQLCBL a CBL pasa los archivos a nativo', async () => {
      await crearConDosArchivos();
      expect(fuente().value).toContain('EXEC SQL');
      const confirmar = vi.fn().mockReturnValue(true);
      window.confirm = confirmar;
      fireEvent.change(screen.getByLabelText('Tipo del programa'), { target: { value: 'CBL' } });
      expect(String(confirmar.mock.calls[0][0])).toContain('perderá');
      expect(fuente().value).not.toContain('EXEC SQL');
      expect(fuente().value).toContain('SELECT TABLA1');
      expect(fuente().value).toContain('INI-MOVIM-DE-TABLA1.');
      expect(useProgramas.getState().info?.tipo).toBe('CBL');
      expect(useProgramas.getState().generacion?.archivos.every((a) => a.modo === 'nativo')).toBe(true);
    });

    it('si no se quiere regenerar, pregunta si cambiar solo el tipo; sin respuesta afirmativa el tipo no cambia', async () => {
      await crearConDosArchivos();
      const antes = fuente().value;
      const confirmar = vi.fn().mockReturnValue(false);
      window.confirm = confirmar;
      fireEvent.change(screen.getByLabelText('Tipo del programa'), { target: { value: 'CBL' } });
      expect(confirmar).toHaveBeenCalledTimes(2);
      expect(useProgramas.getState().info?.tipo).toBe('SQLCBL');
      expect(fuente().value).toBe(antes);
      // Solo el tipo: el texto queda igual.
      window.confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
      fireEvent.change(screen.getByLabelText('Tipo del programa'), { target: { value: 'CBL' } });
      expect(useProgramas.getState().info?.tipo).toBe('CBL');
      expect(fuente().value).toBe(antes);
    });

    it('un programa sin archivos cambia de tipo sin preguntar', () => {
      render(<SeccionProgramas />);
      fireEvent.click(screen.getByRole('button', { name: 'Nuevo programa…' }));
      const dialogo = screen.getByRole('dialog', { name: 'Nuevo programa' });
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'vacio' } });
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      const confirmar = vi.fn();
      window.confirm = confirmar;
      fireEvent.change(screen.getByLabelText('Tipo del programa'), { target: { value: 'CBL' } });
      expect(confirmar).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: 'Archivos y relaciones…' })).toBeNull();
    });

    it('«Archivos y relaciones…» muestra lo que se eligió, deja agregar un archivo y regenera tras confirmar', async () => {
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'regprog' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      expect(fuente().value).not.toContain('LEER-MOVIM.');

      fireEvent.click(screen.getByRole('button', { name: 'Archivos y relaciones…' }));
      const form = screen.getByRole('dialog', { name: 'Archivos y relaciones del programa' });
      expect((within(form).getByLabelText('Incluir TABLA1') as HTMLInputElement).checked).toBe(true);
      expect((within(form).getByLabelText('Incluir MOVIM') as HTMLInputElement).checked).toBe(false);
      fireEvent.click(within(form).getByLabelText('Incluir MOVIM'));

      const confirmar = vi.fn().mockReturnValue(false);
      window.confirm = confirmar;
      fireEvent.click(within(form).getByRole('button', { name: 'Regenerar' }));
      expect(String(confirmar.mock.calls[0][0])).toContain('perderá');
      expect(fuente().value).not.toContain('LEER-MOVIM.');
      expect(screen.getByRole('dialog', { name: 'Archivos y relaciones del programa' })).toBeTruthy();

      window.confirm = () => true;
      fireEvent.click(within(form).getByRole('button', { name: 'Regenerar' }));
      expect(screen.queryByRole('dialog', { name: 'Archivos y relaciones del programa' })).toBeNull();
      expect(fuente().value).toContain('LEER-MOVIM.');
      expect(useProgramas.getState().generacion?.archivos.map((a) => a.nombre)).toEqual(['MOVIM', 'TABLA1']);
    });

    it('al regenerar, si falta un archivo en Tablas lo dice y no deja regenerar', async () => {
      await crearConDosArchivos();
      useTablas.setState({ catalogo: {} });
      fireEvent.click(screen.getByRole('button', { name: 'Archivos y relaciones…' }));
      const form = screen.getByRole('dialog', { name: 'Archivos y relaciones del programa' });
      expect(within(form).getByRole('alert').textContent).toContain('Faltan en Tablas: MOVIM, TABLA1');
      expect((within(form).getByRole('button', { name: 'Regenerar' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('«Eliminar» en la lista de programas pide confirmación y manda el archivo a la papelera', async () => {
      const eliminarFuente = vi.fn().mockResolvedValue(true);
      (api as Record<string, unknown>).eliminarFuente = eliminarFuente;
      render(<SeccionProgramas />);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
      await screen.findByText('TABLA1P');
      window.confirm = vi.fn().mockReturnValue(false);
      fireEvent.click(screen.getByRole('button', { name: 'Eliminar TABLA1P.sqlcbl' }));
      expect(eliminarFuente).not.toHaveBeenCalled();
      window.confirm = () => true;
      // Tras eliminarlo, la carpeta ya no lo lista.
      const listar = api.listarCarpeta as ReturnType<typeof vi.fn>;
      const actuales = (await listar.mock.results[0].value) as Array<{ nombre: string }>;
      listar.mockResolvedValue(actuales.filter((a) => a.nombre !== 'TABLA1P.sqlcbl'));
      fireEvent.click(screen.getByRole('button', { name: 'Eliminar TABLA1P.sqlcbl' }));
      await waitFor(() => expect(eliminarFuente).toHaveBeenCalledWith('C:/fuentes/TABLA1P.sqlcbl'));
      await waitFor(() => expect(screen.queryByText('TABLA1P')).toBeNull());
    });

    it('en un tipo sin SQL todos los archivos son nativos y el modo no se puede cambiar', async () => {
      await cargarCatalogo();
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getAllByRole('combobox')[0], { target: { value: 'CBL' } });
      fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'solonat' } });
      fireEvent.click(within(dialogo).getByLabelText('Incluir TABLA1'));
      const modo = within(dialogo).getByLabelText('Modo de TABLA1') as HTMLSelectElement;
      expect(modo.value).toBe('nativo');
      expect(modo.disabled).toBe(true);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear' }));
      expect(fuente().value).toContain('SELECT TABLA1');
      expect(fuente().value).not.toContain('EXEC SQL');
      expect(useProgramas.getState().info?.tipo).toBe('CBL');
    });

    it('un programa de CL no ofrece archivos', () => {
      const dialogo = abrirFormulario();
      fireEvent.change(within(dialogo).getByRole('combobox'), { target: { value: 'CLP' } });
      expect(within(dialogo).queryByLabelText('Archivos del programa')).toBeNull();
    });

    it('sin archivos abiertos los busca en la carpeta de los programas', async () => {
      (api.listarCarpeta as ReturnType<typeof vi.fn>).mockResolvedValue([{ nombre: 'TABLA1.pf', ruta: 'C:/fuentes/TABLA1.pf' }]);
      (api.leerFuente as ReturnType<typeof vi.fn>).mockResolvedValue(PF_TEXTO);
      render(<SeccionProgramas />);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
      await waitFor(() => expect(useProgramas.getState().carpeta).toBe('C:/fuentes'));
      fireEvent.click(screen.getByRole('button', { name: 'Nuevo programa…' }));
      const dialogo = screen.getByRole('dialog', { name: 'Nuevo programa' });
      expect(within(dialogo).getByText(/No hay archivos abiertos/)).toBeTruthy();
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Buscar en la carpeta de programas' }));
      expect(await within(dialogo).findByLabelText('Incluir TABLA1')).toBeTruthy();
      expect(within(dialogo).getByText('1 archivos encontrados.')).toBeTruthy();
    });
  });

  it('el programa del CRUD se edita, se envía editado y se recuerda', async () => {
    useConjuntoCrud.getState().definir({
      tabla: 'TABLA1',
      tipoTabla: 'PF',
      ddsTabla: '',
      nombrePantalla: 'TABLA1D',
      nombrePrograma: 'TABLA1P',
      tipoCobol: 'SQLCBL',
      ddsPantalla: '     A          R R01\n',
      cobol: COBOL.replace(/\r\n/g, '\n'),
      ayudas: [],
    });
    render(<SeccionProgramas />);
    fireEvent.click(screen.getByRole('button', { name: 'Programa del CRUD' }));
    fireEvent.change(fuente(), { target: { value: `${fuente().value}\n      * ajuste a mano` } });
    expect(useProgramas.getState().modificado).toBe(false);
    const programa = fuentesDelConjunto(useConjuntoCrud.getState().conjunto!)[2];
    expect(programa.etiqueta).toBe('Programa (editado)');
    expect(programa.texto).toContain('ajuste a mano');
    expect(leerCrudGuardado('TABLA1')?.cobolEditado).toContain('ajuste a mano');
  });
});

describe('la carpeta se mantiene al día', () => {
  it('un aviso de cambio o un «Guardar como…» en la carpeta abierta agrega el archivo a la lista', async () => {
    render(<SeccionProgramas />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta…' }));
    await screen.findByText('TABLA1P');
    const listar = api.listarCarpeta as ReturnType<typeof vi.fn>;
    const actuales = await listar.mock.results[0].value;
    listar.mockResolvedValue([...actuales, { nombre: 'OTRO.clp', ruta: 'C:/fuentes/OTRO.clp' }]);
    const { refrescarCarpeta } = await import('../estado/carpetas');
    await act(() => refrescarCarpeta('C:\\fuentes\\'));
    expect(await screen.findByText('OTRO')).toBeTruthy();

    // Un programa nuevo guardado en esa carpeta aparece sin volver a abrirla.
    listar.mockResolvedValue([...actuales, { nombre: 'OTRO.clp', ruta: 'C:/fuentes/OTRO.clp' }, { nombre: 'NUEVO.clp', ruta: 'C:/fuentes/NUEVO.clp' }]);
    act(() => useProgramas.getState().nuevo('CLP', 'NUEVO'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('NUEVO', { selector: '.archivo-nombre' })).toBeTruthy();
  });
});

describe('la aplicación tiene la sección Programas', () => {
  it('se elige en la barra de secciones', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Programas' }));
    expect(await screen.findByText('Programas (COBOL / CL)')).toBeTruthy();
  });
});

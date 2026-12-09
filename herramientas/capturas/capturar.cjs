/**
 * Genera las imágenes del manual de usuario (docs/img) con la aplicación real.
 *
 * Uso (después de `vite build`):
 *   $env:ComSpec = "C:\Windows\System32\cmd.exe"
 *   node .\node_modules\electron\cli.js .\herramientas\capturas\capturar.cjs
 *
 * - Usa datos de demostración de `datos/` (nada real) y una carpeta de datos temporal: no toca la
 *   configuración, la contraseña ni los CRUD guardados del usuario.
 * - Los diálogos del sistema se reemplazan por respuestas fijas.
 * - La conexión al AS400 es de mentira: no se llega a conectar.
 */
const { app, dialog, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DATOS = path.join(__dirname, 'datos');
const SALIDA = path.join(RAIZ, 'docs', 'img');
const TEMP = fs.mkdtempSync(path.join(os.tmpdir(), 'appiseries-capturas-'));
app.setPath('userData', path.join(TEMP, 'datos'));
app.setName('AppISERIES');
// Esta entrada no es la de la aplicación: la versión que muestra «Acerca de» es la del paquete.
app.getVersion = () => require(path.join(RAIZ, 'package.json')).version;

let rutaDelDialogo = null;
dialog.showOpenDialog = async () => ({ canceled: rutaDelDialogo === null, filePaths: rutaDelDialogo ? [rutaDelDialogo] : [] });
dialog.showSaveDialog = async () => ({ canceled: true });
dialog.showMessageBoxSync = () => 1;

fs.mkdirSync(SALIDA, { recursive: true });
for (const f of fs.readdirSync(SALIDA)) if (f.endsWith('.png')) fs.unlinkSync(path.join(SALIDA, f));

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
let win = null;
const fallas = [];
const hechas = [];

const AYUDANTES = `
(() => {
  if (window.__h) return;
  const visible = (el) => !!(el.offsetParent || el.getClientRects().length);
  const dialogos = () => [...document.querySelectorAll('[role=dialog]')].filter(visible);
  const raiz = () => { const d = dialogos(); return d.length ? d[d.length - 1] : document; };
  const nombreDe = (el) => (el.getAttribute('aria-label') || '').trim();
  const textoDe = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim();
  window.__h = {
    clic(t, sel, dentro) {
      const ctx = dentro === 'documento' ? document : raiz();
      const cand = [...ctx.querySelectorAll(sel || 'button, [role=tab], summary, a')].filter(visible);
      const el = cand.find((e) => nombreDe(e) === t) || cand.find((e) => textoDe(e) === t) || cand.find((e) => textoDe(e).startsWith(t));
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    clicLi(t) {
      const el = [...document.querySelectorAll('li')].filter(visible).find((e) => textoDe(e).startsWith(t));
      if (!el) return false;
      el.click();
      return true;
    },
    poner(el, valor) {
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    campo(etiqueta, valor) {
      const ctx = raiz();
      const lab = [...ctx.querySelectorAll('label')].filter(visible).find((l) => { const s = l.querySelector('.form-etiqueta'); return s && textoDe(s) === etiqueta; });
      const el = lab && lab.querySelector('input, select, textarea');
      if (!el) return false;
      if (el.tagName === 'SELECT') {
        const op = [...el.options].find((o) => o.value === valor || textoDe(o).includes(valor));
        if (!op) return false;
        valor = op.value;
      }
      this.poner(el, valor);
      return true;
    },
    aria(nombre, valor, ctxDoc) {
      const ctx = ctxDoc ? document : raiz();
      const el = [...ctx.querySelectorAll('input, select, textarea')].find((e) => nombreDe(e) === nombre);
      if (!el) return false;
      if (el.tagName === 'SELECT') {
        const op = [...el.options].find((o) => o.value === valor || textoDe(o) === valor || textoDe(o).includes(valor));
        if (!op) return false;
        valor = op.value;
      }
      this.poner(el, valor);
      return true;
    },
    marcar(nombre, estado) {
      const el = [...raiz().querySelectorAll('input[type=checkbox]')].find((e) => nombreDe(e) === nombre);
      if (!el) return false;
      if (el.checked !== estado) el.click();
      return true;
    },
    hay(texto) {
      return document.body.innerText.includes(texto);
    },
  };
})();
`;

const js = (codigo) => win.webContents.executeJavaScript(codigo, true);
const q = (s) => JSON.stringify(s);

async function clic(texto, { sel, doc } = {}) {
  const ok = await js(`window.__h.clic(${q(texto)}, ${q(sel || null)}, ${q(doc ? 'documento' : null)})`);
  if (!ok) throw new Error(`No se encontró el botón «${texto}»`);
  await pausa(350);
}
async function clicLi(texto) {
  if (!(await js(`window.__h.clicLi(${q(texto)})`))) throw new Error(`No se encontró la fila «${texto}»`);
  await pausa(500);
}
async function campo(etiqueta, valor) {
  if (!(await js(`window.__h.campo(${q(etiqueta)}, ${q(valor)})`))) throw new Error(`No se encontró el campo «${etiqueta}»`);
  await pausa(120);
}
async function aria(nombre, valor, doc) {
  if (!(await js(`window.__h.aria(${q(nombre)}, ${q(valor)}, ${q(!!doc)})`))) throw new Error(`No se encontró el control «${nombre}»`);
  await pausa(120);
}
async function marcar(nombre, estado = true) {
  if (!(await js(`window.__h.marcar(${q(nombre)}, ${q(estado)})`))) throw new Error(`No se encontró la casilla «${nombre}»`);
  await pausa(120);
}
async function foto(nombre, espera = 450) {
  await pausa(espera);
  const imagen = await win.webContents.capturePage();
  fs.writeFileSync(path.join(SALIDA, `${nombre}.png`), imagen.toPNG());
  hechas.push(nombre);
  console.log('  ✔', nombre);
}
async function paso(titulo, fn) {
  try {
    await fn();
  } catch (e) {
    fallas.push(`${titulo}: ${e.message}`);
    console.log('  ✖', titulo, '-', e.message);
  }
}

async function guion() {
  await js(AYUDANTES);

  // --- Ventana principal ---
  await paso('ventana', async () => foto('01-ventana-principal', 800));

  // --- Conexión ---
  await paso('conexion', async () => {
    await clic('Conexión');
    await foto('02-conexion-vacia');
    await campo('Servidor', 'ibmi.miempresa.com');
    await campo('Usuario', 'MIUSUARIO');
    await campo('Contraseña', 'demo');
    await foto('03-conexion-llena');
    await clic('Cerrar');
  });
  // La conexión de demostración se guarda sin probarla.
  await js(`window.api.as400.guardar({ host: 'ibmi.miempresa.com', puerto: 21, usuario: 'MIUSUARIO', password: 'demo', seguro: false })`);
  await js(`window.api.as400.guardarDestino({ bibliotecaFuente: 'MIFUENTES', bibliotecaObjeto: 'MIOBJ', archivoFuente: {}, bibliotecasExtra: [] })`);
  await js(`window.location.reload()`);
  await pausa(1500);
  await js(AYUDANTES);

  // --- Tablas ---
  await paso('tablas vacía', async () => {
    await clic('Tablas', { sel: '.shell-seccion', doc: true });
  });
  await paso('tabla nueva', async () => {
    await clic('Nueva tabla…');
    await campo('Nombre', 'CLIENTES');
    await foto('05-tabla-nueva');
    await clic('Cancelar');
  });
  await paso('abrir carpeta de tablas', async () => {
    rutaDelDialogo = path.join(DATOS, 'QDDSSRC');
    await clic('Abrir carpeta…');
    await pausa(800);
    await foto('06-tablas-lista');
  });
  await paso('tabla campos', async () => {
    await clicLi('CLIENTES');
    await pausa(500);
    await foto('07-tabla-campos');
  });
  await paso('campo seleccionado', async () => {
    await js(`(() => { const f = [...document.querySelectorAll('table tbody tr')].find((r) => r.textContent.includes('EMAIL')); if (f) f.click(); })()`);
    await foto('08-tabla-campo-propiedades');
  });
  await paso('dds y sql', async () => {
    await clic('Fuente DDS', { doc: true });
    await foto('09-tabla-dds');
    await clic('SQL', { doc: true });
    await foto('10-tabla-sql');
    await clic('Campos', { doc: true });
  });
  await paso('indices', async () => {
    await clic('Nuevo índice…', { doc: true });
    await foto('11-tabla-nuevo-indice');
    await clic('Cancelar');
  });

  // --- CRUD ---
  await paso('crud general', async () => {
    await clic('Generar CRUD…', { doc: true });
    await foto('12-crud-general');
  });
  await paso('crud campos', async () => {
    await clic('Campos');
    await foto('13-crud-campos');
  });
  await paso('crud validaciones', async () => {
    await clic('Validaciones');
    await aria('Obligatorio NOMBRE', 'Sí');
    await aria('Validación de EMAIL', 'Email');
    await aria('Validación de ACTIVO', 'Valores permitidos');
    await aria('Valores permitidos de ACTIVO', 'S,N');
    await foto('14-crud-validaciones');
  });
  await paso('crud ayudas', async () => {
    await clic('Ayudas y valores');
    await foto('15-crud-ayudas');
  });
  await paso('crud teclas', async () => {
    await clic('Teclas');
    await foto('16-crud-teclas');
  });
  await paso('crud generar', async () => {
    await clic('General');
    await campo('Autor', 'Su nombre');
    await clic('Generar');
    await pausa(1500);
    await foto('17-crud-resultado-pantalla');
    await clic('Programa (COBOL)');
    await foto('18-crud-resultado-programa');
  });
  await paso('crud cerrar', async () => {
    await clic('Cerrar');
    await foto('19-tablas-con-crud');
  });
  await paso('enviar', async () => {
    await clic('Enviar el CRUD…', { doc: true });
    await pausa(500);
    await foto('20-enviar-dialogo');
    await clic('Cerrar');
  });
  await paso('traer', async () => {
    await clic('Traer del AS400…', { doc: true });
    await campo('Biblioteca', 'MIFUENTES');
    await campo('Archivo fuente', 'QCBLSRC');
    await foto('21-traer-dialogo');
    await clic('Cerrar');
  });

  // --- Pantallas ---
  await paso('pantalla del CRUD', async () => {
    await clic('Generar CRUD…', { doc: true });
    await clic('Resultado');
    await clic('Abrir pantalla en el editor');
    await pausa(800);
    await clicLi('C01');
    await foto('22-pantalla-lista', 700);
    await clicLi('R01');
    await foto('23-pantalla-detalle', 700);
    await clic('Fuente DDS', { doc: true });
    await foto('24-pantalla-dds');
    await clic('Pantalla', { doc: true });
  });
  await paso('pantalla edición', async () => {
    await clic('Editar pantalla', { doc: true });
    await pausa(500);
    await foto('25-pantalla-edicion', 700);
    await clic('+ Registro', { doc: true });
    await foto('26-pantalla-nuevo-registro');
    await clic('Cancelar');
  });
  await paso('campos de un archivo', async () => {
    await clic('Campos de un archivo…', { doc: true });
    await pausa(500);
    await foto('27-pantalla-campos-archivo');
    await clic('Cancelar');
  });
  await paso('detalle de un archivo', async () => {
    await clic('Detalle de un archivo…', { doc: true });
    await pausa(500);
    await foto('28-pantalla-detalle-archivo');
    await clic('Cancelar');
  });
  await paso('generar programa', async () => {
    await clic('Generar programa…', { doc: true });
    await pausa(700);
    await foto('29-pantalla-generar-programa');
    await clic('Cancelar');
  });
  await paso('nueva pantalla', async () => {
    await clic('Nueva pantalla…', { doc: true });
    await foto('30-pantalla-nueva');
    await clic('Cancelar');
  });

  // --- Programas ---
  await paso('programas', async () => {
    await clic('Programas', { sel: '.shell-seccion', doc: true });
    await foto('31-programas-inicio');
    await clic('Programa del CRUD', { doc: true });
    await pausa(3500);
    await foto('32-programas-editor', 800);
  });
  await paso('nuevo programa', async () => {
    await clic('Nuevo programa…', { doc: true });
    await campo('Tipo', 'SQLCBL');
    await campo('Miembro', 'PEDIDOSP');
    await pausa(300);
    await marcar('Incluir CLIENTES');
    await marcar('Incluir PEDIDOS');
    await pausa(500);
    await foto('33-programas-nuevo');
  });
  await paso('relaciones', async () => {
    await clic('Relacionar archivos…');
    await pausa(1500);
    await foto('34-relaciones-diagrama');
    await clic('Cerrar');
    await clic('Cancelar');
  });

  // --- Ayuda ---
  await paso('ayuda', async () => {
    win.webContents.send('menu:ayuda', 'acerca');
    await pausa(600);
    await foto('35-ayuda-acerca');
  });
}

app.on('browser-window-created', (_e, w) => {
  win = w;
  w.setSize(1280, 860);
  w.webContents.on('render-process-gone', (_ev, d) => console.log('  ! proceso de la interfaz terminó:', d.reason, d.exitCode));
  w.webContents.on('console-message', (ev) => {
    const m = ev.message ?? '';
    if ((ev.level === 'error' || ev.level === 3) && m) console.log('  ! consola:', m.slice(0, 300));
  });
  w.webContents.on('did-start-navigation', (_ev, url, _inPlace, main) => {
    if (main) console.log('  ! navegó a', url.slice(0, 100));
  });
  w.webContents.once('did-finish-load', () => {
    setTimeout(async () => {
      try {
        console.log('Generando capturas en', SALIDA);
        await guion();
      } catch (e) {
        fallas.push(`guion: ${e.message}`);
      }
      console.log(`\nListas: ${hechas.length}. Fallas: ${fallas.length}`);
      for (const f of fallas) console.log(' -', f);
      app.exit(fallas.length > 0 ? 1 : 0);
    }, 2000);
  });
});

process.on('exit', () => {
  try {
    fs.rmSync(TEMP, { recursive: true, force: true });
  } catch {
    // Nada que hacer.
  }
});

require(path.join(RAIZ, 'dist-electron', 'main', 'main.cjs'));

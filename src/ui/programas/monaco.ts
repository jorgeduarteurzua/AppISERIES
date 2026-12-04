/**
 * Carga Monaco (el editor de VS Code) y registra COBOL, CL y RPG. Se importa de forma diferida
 * desde el editor de programas; sin red: todo viene de node_modules.
 */
import * as monaco from './monacoNucleo';
// El paquete exporta ./* como ./esm/vs/*.js.
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { CL, COBOL, ID_LENGUAJE, RPG } from './lenguajesMonaco';

// Solo hace falta el trabajador base: no se usan los servicios de TypeScript, CSS, HTML ni JSON.
(self as unknown as { MonacoEnvironment: { getWorker: () => Worker } }).MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

// Qué es una palabra en cada lenguaje (para autocompletar, renombrar e ir a la definición).
const PALABRA: Record<string, RegExp> = {
  cobol: /[A-Za-z0-9][A-Za-z0-9-]*/,
  cl: /&?[A-Za-z@#$][A-Za-z0-9@#]*/,
  rpg: /[A-Za-z@#$][A-Za-z0-9@#]*/,
};

for (const [lenguaje, definicion] of [
  ['cobol', COBOL],
  ['cl', CL],
  ['rpg', RPG],
] as const) {
  const id = ID_LENGUAJE[lenguaje];
  if (!monaco.languages.getLanguages().some((l) => l.id === id)) {
    monaco.languages.register({ id });
    monaco.languages.setMonarchTokensProvider(id, definicion);
    monaco.languages.setLanguageConfiguration(id, { wordPattern: PALABRA[lenguaje] });
  }
}

// Tema de pantalla 5250: fondo negro y letras verdes. Los colores de la terminal (blanco, turquesa,
// amarillo, rosa) solo resaltan lo que hace falta distinguir.
monaco.editor.defineTheme('ibmi-5250', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: '33ff33' },
    { token: 'identifier', foreground: '33ff33' },
    { token: 'comment', foreground: '1f9a1f', fontStyle: 'italic' },
    { token: 'comment.doc', foreground: '168016', fontStyle: '' },
    { token: 'keyword', foreground: 'b8ffb8', fontStyle: 'bold' },
    { token: 'keyword.sql', foreground: '55ffff', fontStyle: 'bold' },
    { token: 'string', foreground: '55ffff' },
    { token: 'number', foreground: 'ffff55' },
    { token: 'type', foreground: 'ff77ff' },
    { token: 'variable', foreground: 'ffff55' },
    { token: 'constant', foreground: '55ffff' },
    { token: 'attribute', foreground: 'ff77ff' },
    { token: 'delimiter', foreground: '33ff33' },
    { token: 'operator', foreground: '33ff33' },
  ],
  colors: {
    'editor.background': '#000000',
    'editorGutter.background': '#000000',
    'editor.foreground': '#33ff33',
    'editorLineNumber.foreground': '#1f9a1f',
    'editorLineNumber.activeForeground': '#b8ffb8',
    'editorRuler.foreground': '#0f4a0f',
    'editor.lineHighlightBackground': '#071a07',
    'editor.selectionBackground': '#0e5a0e',
    'editor.inactiveSelectionBackground': '#093a09',
    'editorCursor.foreground': '#33ff33',
    'editorWhitespace.foreground': '#0f4a0f',
    'editorIndentGuide.background1': '#0f4a0f',
  },
});
export { monaco };

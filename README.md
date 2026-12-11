# AppISERIES

Generador visual para IBM i (AS/400). Permite diseñar y generar programas
COBOL, CLP y DSPF, crear tablas (PF/LF y SQL) de forma gráfica, y dibujar o
importar pantallas tipo SDA.

Aplicación de escritorio construida con **Electron + React + TypeScript + Vite**,
estado con **Zustand** y pruebas con **Vitest**.

## Estado actual

Implementado (Fase 1 y Fase 3):

- Base del proyecto Electron + React + TS + Vite.
- Modelo de datos de pantallas DSPF (`src/core/modelo/pantalla.ts`).
- **Parser de DDS DSPF** (`src/core/parser/`): interpreta fuentes reales
  exportadas de SEU/SDA, con subfiles, ventanas, botones, teclas de función,
  indicadores y validaciones. Probado contra las 32 fuentes de `QDSPSRC`.
- **Visor de pantallas tipo SDA** (`src/ui/componentes/VisorPantalla.tsx`):
  lienzo de caracteres 24x80 / 27x132 que emula un terminal 5250 con colores
  y atributos (HI, UL, RI, BL, ND, PR).
- Importación de fuentes y navegación por carpeta (p.ej. `QDSPSRC`).

También implementado:

- **Generador de DDS** (`src/core/generador/`): convierte la pantalla en fuente DDS con
  columnas exactas y continuaciones. Probado con ida y vuelta sobre los 31 fuentes DDS de
  `QDSPSRC` (se regeneran idénticos).
- **Editor visual de pantallas** (botón «Editar pantalla»): seleccionar, arrastrar, flechas,
  agregar texto y campos, borrar, deshacer/rehacer (Ctrl+Z / Ctrl+Y), panel de propiedades
  (atributos, color, indicadores, keywords), registros (normal, ventana, subfile con su
  control), títulos de ventana arriba y abajo, teclas de función, tamaño 24x80 / 27x132,
  validación con lista de problemas y pantalla nueva desde cero.
- Pestaña **Fuente DDS**: ver, copiar y guardar el fuente generado (Windows-1252, CRLF).

- **Diseñador de tablas** (sección «Tablas»): abre una carpeta de fuentes de archivos (p.ej.
  `QDDSSRC`) o crea una tabla nueva, física (PF) o lógica (LF).
  - Cuadrícula de campos editable en la propia fila: nombre, tipo, longitud, decimales,
    llave, nulos y descripción; subir, bajar, duplicar y eliminar campos.
  - Condiciones de validez por campo: `VALUES`, `RANGE` y `COMP`, además de cabecera
    (`COLHDG`), alias, valor por defecto (`DFT`), `ALWNULL` y cualquier otra keyword.
  - Llave de acceso (ascendente/descendente, orden), `UNIQUE` y, en lógicos, sentencias de
    selección y omisión (S/O).
  - Validación con lista de problemas (límites por tipo, tamaño del registro y de la llave,
    llaves que no existen, campos contra el físico).
  - Pestañas **Fuente DDS** y **SQL** (`CREATE TABLE`, `INDEX`, `VIEW`, `LABEL ON`), con copiar y
    guardar. Los 48 fuentes de `QDDSSRC` se regeneran idénticos.
  - Deshacer y rehacer (Ctrl+Z / Ctrl+Y).

Desde esas fases se agregaron, y están descritas más abajo: los generadores COBOL (CRUD, programas
desde una pantalla y programas con archivos y relaciones), el editor de programas, la conexión al
IBM i por FTP con compilación remota, y «Guardar» sobre el archivo original.

Pendiente:

- Lógicos con unión (`JFILE`/`JOIN`): se leen y se vuelven a escribir como DDS, pero todavía
  no se traducen a SQL.
- Compilar RPG desde la aplicación (hoy solo se edita).
- Nada de lo generado se ha probado en todos sus casos en el IBM i: revise el primer envío de cada tipo.

## Manuales

- [Manual de usuario](docs/manual-usuario.md): todas las opciones, paso a paso.
- [Manual de instalación](docs/manual-instalacion.md): instalador, ejecución desde el código fuente y preparación del IBM i.

## Cómo ejecutar la aplicación

Haz doble clic en **`AppISERIES.lnk`**. Compila la aplicación (unos 2 segundos) y abre la
ventana. Es lo único que necesitas para el uso normal.

- En este equipo `ComSpec` está dañado (ver más abajo), por eso los `.bat` no se abren por doble
  clic ni con `& .\x.bat` en PowerShell ("El sistema no puede encontrar el archivo especificado").
  El `.lnk` llama a `cmd.exe` directamente y lo evita. También sirve:
  `cmd /c "Iniciar AppISERIES.bat"`.
- La primera vez, si faltan las dependencias, las instala solo (necesita Node.js y conexión).
- **`Crear acceso directo.vbs`** (doble clic) vuelve a crear `AppISERIES.lnk` y ofrece ponerlo en el escritorio.
- **`Iniciar AppISERIES (desarrollo).bat`** abre el modo desarrollo, que se recarga al guardar
  cambios en el código. La ventana de consola debe quedar abierta mientras lo uses.

## Guardar

Arriba, junto a «Nueva…», están **Guardar** y **Guardar como…** (en Pantallas y en Tablas). También
`Ctrl+S` y `Ctrl+Mayús+S`.

- **Guardar** escribe en el archivo del que abriste lo que editas. Si es nuevo, pide dónde dejarlo.
  Está desactivado mientras no haya cambios, y el botón se resalta cuando los hay.
- **Guardar como…** siempre pide la ruta, y desde ese momento el archivo actual es el nuevo.
- La primera vez que se sobrescribe un archivo existente se deja una copia **`NOMBRE.TXT.bak`** con
  el original (no se vuelve a tocar en los guardados siguientes). Importante para los fuentes
  exportados de SDA: el DDS se regenera y no conserva sus comentarios `A*%%TS`.
- Se escribe en Windows-1252 con saltos de línea CRLF, igual que los fuentes de origen.
- Si hay errores de validación, la app pregunta antes de guardar.
- La app solo sobrescribe archivos que abrió ella (de una carpeta, de «Importar» o de un diálogo
  de guardado).

## Conexión al AS400 y envío de fuentes

**Conexión** (botón junto a «Guardar», en Pantallas y en Tablas): servidor, puerto, usuario y
contraseña. Se guarda una sola vez en `conexion-as400.json` dentro de la carpeta de datos de la app.

- La contraseña se cifra con el sistema (`safeStorage`, DPAPI en Windows) y nunca vuelve a la
  interfaz. Se puede **cambiar** escribiendo otra y **borrar** con «Borrar contraseña». Si el equipo no
  puede cifrar, solo se conserva mientras la app esté abierta.
- «Guardar y probar» comprueba servidor, usuario, contraseña y si el servidor deja ejecutar comandos
  (`RCMD`), que hace falta para compilar.
- FTP simple envía la contraseña y los fuentes sin cifrar; con «FTP seguro (FTPS)» van cifrados.

**Enviar al AS400…** pide solo lo que cambia: la **biblioteca y el archivo fuente** donde dejar el
fuente y la **biblioteca de compilación** donde queda el objeto. Se recuerdan para la vez siguiente.

- El archivo fuente propuesto depende del tipo (`QDSPSRC`, `QDDSSRC`, `QSQLSRC`, `QCBLSRC`, `QCLSRC`). Si no
  existe, se crea.
- Pantallas se compilan con `CRTDSPF`, archivos con `CRTPF`/`CRTLF`, scripts con `RUNSQLSTM` y los
  programas COBOL con `CRTSQLCBL` (OPM) o `CRTSQLCBLI` (ILE), a elección, y los CL con `CRTCLPGM` (CLP)
  o `CRTBNDCL` (CLLE). Todo lo que usa SQL se compila siempre con `COMMIT(*NONE)`.
- El listado se trae del spool donde lo deja cada compilador: el precompilador SQL escribe en `QSYSPRT`
  y los compiladores COBOL y CL en un spool con el nombre del programa. Si el SQL tiene errores graves, el
  COBOL no llega a compilarse y solo se trae `QSYSPRT`.
- Compilar un PF con «Reemplazar» borra sus datos si ya existe: la app pregunta antes.
- Si la compilación falla se muestra el mensaje y, cuando el servidor lo permite, el listado.
- Los nombres de biblioteca, archivo y miembro se validan (máximo 10 caracteres: A-Z, 0-9, `$ # @ _`)
  antes de armar ningún comando.

## Generar CRUD

En **Tablas**, con un archivo físico abierto, **Generar CRUD…** crea una **pantalla (DSPF)** y un
**programa COBOL con SQL** que la atiende, con el estilo de los programas existentes.

**Pantalla.** Se elige *Normal* o *Window* y 80 o 132 columnas (automático usa 80 si todo cabe).
Los registros siguen esta nomenclatura, con un correlativo:

| Tipo | Normal | Window |
|---|---|---|
| Detalle | `R01` | `W01` |
| Subfile | `S01` | `WS01` |
| Control del subfile | `C01` | `WC01` |
| Mensaje y teclas del control | `FC01` | `FWC01` (`WINDOW(WC01)` y `OVERLAY`: usa la ventana de `WC01`) |
| Ayuda | `W01` | `W02` |

- El subfile tiene siempre **11 líneas por página**. En pantalla normal empieza en la fila 8, con el
  encabezado («Opc» y los títulos) en la 7, y termina en la 18; las filas 5 y 6 del control quedan libres
  (por ejemplo, para más campos de posicionamiento). El mensaje y las teclas están en `FC01`/`FWC01`,
  no en el control, así no se pisan con las filas del subfile (error CPD7812).
- Si las columnas no caben, la lista es una sola línea que se **desplaza con F19/F20** por columnas
  completas, sin volver a leer la base de datos.
- Las llaves se protegen con una sola condición «40 o 41» (`A 40` y `AO 41 DSPATR(PR)`), no con dos
  líneas `DSPATR(PR)`, que no compila.
- En ventanas se agrega el registro ficticio `R99` (`KEEP ASSUME OVERLAY`).

**Teclas** (se pueden cambiar de número y de texto, quitar o agregar): F1 Ayuda, F3 Salir,
F4 Ayuda de campo (solo en el detalle), F5 Renovar, F6 Insertar, F8 Modificar, F9 Grabar, F12 Volver, F19/F20 desplazamiento, F23 Eliminar.
En la lista, F8 y F23 actúan sobre el registro donde está el cursor. En el detalle, F9 graba, F8 pasa
de consulta a modificar y F23 elimina (se pide confirmar con otra F23). Enter no graba.
Una tecla **personalizada** deja en el programa un párrafo `ACCION-Fnn` vacío para que usted escriba
lo que debe hacer, y el `EVALUATE` queda marcado para agregar más teclas.

**Ayuda de campo (F4).** F1 es la ayuda general (la ventana con las teclas). F4 es la ayuda del
campo donde está el cursor, como en los programas existentes que llaman a otro programa para elegir
un valor. En la tabla de campos, la columna **Ayuda (párrafo)** pide el nombre del párrafo que se
genera (siempre empieza con `AYUDA-`, por ejemplo `AYUDA-GENERO`) y **Ayuda (programa)** el programa
que ese párrafo llama (máximo 10 caracteres, sin guiones; puede quedar vacío).
- F4 aparece en la leyenda del detalle solo al **agregar y modificar**, y solo si algún campo tiene
  ayuda. Nunca aparece en la lista. La pantalla pide al sistema el campo del cursor (`RTNCSRLOC`) y
  el programa elige el párrafo según ese campo. Una llave solo tiene ayuda al agregar.
- Todos los programas de ayuda tienen **la misma interfaz**: `CALL "PROGRAMA" USING CODIGO DESCRIPCION`.
  `CODIGO` es `X(30)`: entra el valor actual y vuelve el elegido (en blanco = no se eligió nada).
  `DESCRIPCION` es `X(50)`: vuelve la descripción de lo elegido. Un campo numérico (entero) llega con
  los dígitos a la derecha y debe volver con los dígitos del código. No se admiten fechas, horas,
  decimales ni campos de más de 30 caracteres. El valor elegido se deja en el campo y la descripción
  en la línea de mensajes; si se necesita mostrarla, se agrega un campo en la pantalla.
- Por cada programa de ayuda distinto se genera un **esqueleto COBOL** (pestaña *Ayuda …*) con esa
  interfaz y sin lógica, para completarlo. Se guarda junto con el CRUD y, al enviar, **viene sin
  marcar** para no reemplazar una ayuda que ya exista en el AS400.
- Sin programa, el párrafo deja el `CALL` comentado para completarlo a mano.
- Las teclas guardadas de una versión anterior (F4 = ayuda) pasan a F1, y se agrega F4 de ayuda de campo.

**El CRUD queda guardado.** Al generarlo, el archivo, la pantalla, el programa y los esqueletos de
ayuda quedan disponibles en **Tablas** como **Enviar el CRUD…** y **Guardar el CRUD…**, aunque se
cierre el diálogo. Si la pantalla se abrió en el editor (*Abrir pantalla en el editor*), se envía y se
guarda **la pantalla editada**, no la generada, mientras siga abierta en el editor con el mismo nombre.
Generar el CRUD de nuevo suelta ese vínculo. El conjunto vive mientras la aplicación está abierta;
con **Guardar el CRUD…** queda en archivos (`.pf`, `.dspf`, `.sqlcbl` y la ayuda). Si el programa ya no
coincide con la pantalla editada (por ejemplo, si se cambiaron campos), hay que ajustarlo a mano.
**Fechas y horas.** En la tabla de campos se marca si un campo es *Fecha* u *Hora* y se elige el
formato con que se ve: `DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`, `DD-MM-YYYY`, `DD/MM/YY`, `HH:MM:SS`,
`HH:MM` (Y año, M mes o minutos, D día). **En el archivo se guarda siempre según el tipo del campo:**

| Campo | Se guarda como |
|---|---|
| Numérico de 8 | fecha `YYYYMMDD` · hora `HHMMSSCC` |
| Numérico de 6 | fecha `YYMMDD` · hora `HHMMSS` |
| Numérico de 4 | hora `HHMM` |
| Tipo `L` / `T` | `DATE` / `TIME` (el SQL usa `CHAR(col, ISO)` y `DATE()` / `TIME()`) |
| Texto de 8 / 6 | fecha `YYYYMMDD` / hora `HHMMSS` |

El programa convierte, valida (meses, días, años bisiestos, horas y minutos) y no graba si algo no es
válido. Un año de 2 dígitos de 51 a 99 es 19xx y de 00 a 50 es 20xx. Una fecha en blanco se guarda
como 0 (o `0001-01-01` en un campo `DATE`). Los campos `L` y `T` se editan siempre como fecha y hora.

**Campos que no se muestran.** Los que no están en el detalle (por ejemplo, los de auditoría) toman el
valor por defecto de la tabla, o el que se indique **al agregar** y **al modificar**: fecha actual, hora
actual (con el almacenamiento del campo), usuario o un valor fijo. Va dentro del `INSERT` y del `UPDATE`.

**Guardar en el equipo.** «Guardar los dos…» escribe la pantalla y el programa en una carpeta que se
elige (la recuerda), con copia `.bak` si el archivo existía. También se puede marcar «Guardar también
una copia de los fuentes en mi equipo» al enviar al AS400.

Otras reglas:

- La tabla necesita llave. Si todos sus campos son llave se puede agregar, consultar y eliminar,
  pero no modificar.
- Los campos que no caben en una pantalla (por ejemplo, de 500 caracteres) quedan fuera, con aviso.
- Los timestamps se editan como texto. Los campos de coma flotante no se soportan.
- Los textos generados no llevan acentos (el fuente pasa por una conversión a EBCDIC).
- **No se pudo compilar nada contra un IBM i real.** Revisa el COBOL y la pantalla generados la
  primera vez, sobre todo los nombres de las copias `DDS-<formato>-I/-O/-INDIC`.

**Condiciones OR en el editor de pantallas.** En «Indicadores» un espacio es *Y* y `|` es *O*:
`40 41` activa con los dos; `40 | 41` activa con cualquiera de los dos. El parser y el generador leen y
escriben las líneas `AO` del DDS. El editor ahora marca como error un atributo `DSPATR` repetido en un
campo y un elemento del control del subfile dentro de las filas de la página del subfile.
### Validación de campos

En el diálogo del CRUD, cada campo del detalle tiene dos columnas. Por omisión no se valida nada.

- **Obligatorio**: para texto, «Sí» (distinto de espacios). Para números, «Mayor a 0» o «Distinto de 0». Para fecha u hora, «Sí» (no vacía). Las llaves siempre son obligatorias: las numéricas deben ser mayores a 0 y las de texto o fecha no pueden quedar vacías.
- **Validación** (se revisa solo si el campo tiene valor):
  - Email: una sola `@` que no va al inicio, un punto después de la `@`, sin puntos seguidos ni junto a la `@`, y solo letras, números y `- _ + .`. El campo lleva `CHECK(LC)` para que acepte minúsculas.
  - Rango: mínimo y máximo, para números.
  - Valores permitidos: separados por comas, por ejemplo `S,N`. Los de texto se pasan a mayúsculas, porque la pantalla también lo hace.
  - Existe en tabla: `SELECT COUNT(*)` sobre `TABLA` o `BIBLIOTECA/TABLA`, por la columna indicada. Si no se indica biblioteca, se usa la de la tabla del CRUD.

El programa valida en el párrafo `VALIDAR-DETALLE`, al grabar (F9), antes del INSERT o del UPDATE. Cada campo validado tiene un indicador del 50 al 99 que activa `DSPATR(RI PC)`, así que los campos con error se ven en video inverso, el cursor queda en el primero y el mensaje es el del primer error. Las fechas con formato no válido también se marcan así.

### El CRUD se recuerda por tabla

Lo que se marca en el diálogo, el último CRUD generado y la pantalla tal como quedó en el editor se guardan en el equipo, por tabla, y se recuperan aunque se cierre la aplicación:

- Al abrir de nuevo «Generar CRUD…» quedan las opciones de la última vez y se ve lo último generado.
- Al abrir la tabla, «Enviar el CRUD…» y «Guardar el CRUD…» vuelven a estar disponibles.
- Si la pantalla se editó en el editor, el CRUD la envía y la guarda con esos cambios, y «Abrir pantalla en el editor» la abre como quedó. «Generar de nuevo» pide confirmar antes de reemplazarla.

**Pantalla editada y «Generar de nuevo».** Si la pantalla del CRUD se editó en el editor, al pulsar «Generar de nuevo» el diálogo pregunta qué regenerar: **solo el programa** (con las opciones marcadas ahora, conservando la pantalla editada y avisando lo que el programa nuevo use y la pantalla no tenga, la revisión de LBL1326) o **todo** (se pierden los cambios de la pantalla). Se detecta aunque se hayan cambiado las opciones antes de generar. Si además el programa se editó en Programas, pide confirmar.

### Detalle con campos largos (CNTFLD)

En el detalle del CRUD, un campo de texto que no cabe en el ancho de la pantalla se parte con `CNTFLD`. El ajuste es el mayor divisor exacto de la longitud (mínimo 20 y como máximo el ancho disponible). Si no hay divisor exacto se usa el ancho disponible y la última fila queda más corta, con un aviso. La columna **Ajuste** del diálogo permite fijar otro valor por campo. El programa COBOL sigue tratando el campo completo.

En la lista, los campos largos se muestran hasta 250 caracteres y F19/F20 desplazan por columnas (o por tramos si una columna es más ancha que la pantalla).

### Detalle en varias páginas, lista con los campos principales y registro relativo

- **Páginas.** Si los campos del detalle no caben en una pantalla (24 o 27 líneas, según el ancho), ya no se dejan fuera: se reparten en páginas, cada una un formato DDS (`R01`, `R02`…; en ventana `W01`, `W03`, `W04`…, porque `W02` es la ayuda). Se pasa de una a otra con **AvPág y RePág** (`ROLLUP(42)` y `ROLLDOWN(43)`, que devuelven los datos escritos como una tecla de función). Cada página dice «Pagina n de m» y la leyenda agrega «RePag/AvPag=Paginas». Hay hasta 9 páginas.
- **Reparto automático**, en el orden de la tabla, llenando cada página hasta su capacidad (con `CNTFLD` en los textos largos). La **llave se repite arriba de cada página** como solo salida, para saber de qué registro se trata. En «Campos» hay una columna **Página** para mover un campo a mano; la llave no se puede mover. Con 80 y 132 columnas en «Automático» se elige el tamaño que deje menos páginas (80 si empatan). Un campo que ocupa más filas que una página entera da un error claro.
- **El programa** lee y escribe el formato de la página actual (`ESCRIBE-PAGINA`, `LEE-PAGINA`, `PAGINA-SIGUIENTE`, `PAGINA-ANTERIOR`). Al cambiar de página guarda lo escrito en la actual (si una fecha está mal escrita, no cambia). Al grabar valida todos los campos y, si el error está en otra página, vuelve a ella con el campo marcado.
- **Lista.** Es un subconjunto del detalle y se elige en «Lista» de la pestaña Campos. El orden de las columnas, de izquierda a derecha, se elige en «Orden» (1 es la primera); los campos sin número van después, en el orden de la tabla, y la casilla muestra como sugerencia la columna que tendría cada uno. Sin elegir, la lista automática trae la llave y los primeros campos hasta unas **tres pantallas de ancho**, con aviso de cuántos quedaron fuera; el resto se ve en el detalle. El posicionador es por la llave del archivo, aunque sus campos no estén en las columnas visibles. Con una llave compuesta, la columna **Posicionar** de la pestaña Campos elige con qué campos de la llave se posiciona (desde el primero y en el orden de la llave; de entrada, todos los que caben en la línea). Cada uno es un campo en la línea «Posicionar en :» con su rótulo (`POS1`, `POS2`…), y la lista empieza en el primer registro igual o siguiente a esos valores: `WHERE (K1 > :P1) OR (K1 = :P1 AND K2 >= :P2)`, con `<` y `<=` si la llave es descendente. Si cambia cualquiera, la lista se vuelve a cargar.
- **Registro relativo (RRN).** La llave de un archivo puede repetirse, así que el cursor de la lista trae `RRN(TBL)` y se guarda por fila (campo oculto `HKRRN`, `FL-RRN`, `RRN-LW`). Consultar, modificar y eliminar usan `WHERE RRN(TBL) = :RRN-LW` (con `TBL` como nombre de correlación de la tabla): solo toca la fila elegida, aunque otras tengan la misma llave. Agregar sigue siendo un `INSERT`. Después de cada acción la lista se vuelve a cargar, y el número relativo puede cambiar si el archivo se reorganiza.
- **Programa y pantalla de la misma generación.** Al enviar, si el programa no corresponde a la pantalla (un campo, un formato o un indicador que el programa usa y la pantalla no tiene, lo que en el AS400 da LBL1326), el diálogo lo muestra y pide confirmar. Al abrir el CRUD de una tabla, si lo guardado no coincide con lo que se generaría hoy (cambió la tabla o el generador), avisa que hay que generarlo de nuevo.
- Los CRUD ya generados no cambian solos: hay que generarlos de nuevo. Nada de esto se ha compilado ni probado en el IBM i; `ROLLUP` con `INDARA` y los indicadores de respuesta en cada formato necesitan una prueba real.

### Textos largos (por ejemplo un XML de 20000)

- Un texto que no cabe ni solo en una página del detalle ya no impide generar: en el detalle automático queda fuera, con un aviso. Si se marca en el detalle, el error explica qué hacer.
- **CRUD.** En la pestaña Campos, el tipo **«Texto largo (subfile)»** (para textos de 100 o más) lo saca del detalle y de la lista y lo muestra aparte, **solo para leer**, con la **opción 7** de la lista (8 y 9 para un segundo y un tercero), que se llama «Ver» y el encabezado del campo. El diálogo lo propone solo para los campos que no caben. La pantalla agrega un subfile `V01` y su control `VC01` con líneas de largo fijo desde la posición 1 (76 en 80 columnas), el «Largo con datos» y «Más...» abajo (`SFLEND(*MORE)`); AvPág y RePág los atiende el sistema. El programa lee el campo del registro elegido por su número relativo (`RRN`) y calcula el largo **hasta el último carácter con datos** (sin contar blancos ni nulos del final): un campo de 20000 con `1234567890` tiene largo 10 y una sola línea.
- **Editor de pantallas.** «Detalle de un archivo…» hace lo mismo con los textos de 100 o más que no caben en la ventana: agrega un subfile de solo lectura `VSnn`/`VCnn` en una ventana (marcado con `TEXT('Ver CAMPO de ARCHIVO')`) y agrega «7=Ver ...» a la línea de opciones del subfile del archivo, si cabe (si no, lo avisa). El generador de programas atiende la opción 7: lee el campo por la llave de la fila (SQL o E/S nativa) y lo muestra.
- Nada de esto se ha compilado en el IBM i.

### Traer fuentes del AS400

El botón **Traer del AS400…** pide biblioteca y archivo de fuentes, lista los miembros (con fecha si el servidor la da) y descarga los que se marquen a una carpeta. La lista muestra el **Tipo** (CBLLE, DSPF, PF, LF…) y el **Texto** de cada miembro, como PDM. El servidor los entrega con `RCMD DSPFD ... TYPE(*MBRLIST)` hacia QTEMP y una tabla de solo texto (`RUNSQL`), que se baja en ASCII; solo escribe en QTEMP, que se vacía al cerrar la sesión. La extensión local sale de ese tipo en minúsculas (`DSPF` → `.dspf`, `SQLCBLLE` → `.sqlcblle`). Si el servidor no permite `RCMD`, el tipo se deduce del contenido: `.dspf` por `DSPSIZ`, campos con uso y posición o teclas como `CF03`; `.lf` por `PFILE(` o `JFILE(`; y sin marcas, por el nombre del archivo fuente. Esa deducción puede equivocarse en un miembro atípico. Si el archivo ya existe se omite, salvo que se marque reemplazar, y en ese caso queda una copia `.bak`. Un miembro que falla no detiene a los demás.

### Botones de envío por tipo

Pantallas: **Enviar pantalla…**. Tablas: **Enviar archivo…** (DDS y SQL opcional). CRUD: **Enviar pantalla…**, **Enviar programa…** y **Enviar los dos…**. En cada envío se indican biblioteca y archivo fuente por tipo.

### Sondeo del servidor FTP

`node herramientas/sondeo-ftp.mjs` hace consultas de solo lectura al servidor y escribe `sondeo-ftp-resultado.txt` (contiene servidor y usuario; está en `.gitignore`).
## Uso general

- **Carpetas al día:** la lista de archivos de Pantallas, Tablas y Programas se actualiza sola cuando cambia un archivo de la carpeta abierta, incluso si se copia o se borra desde el Explorador de Windows. También se actualiza al guardar, al guardar el CRUD y al traer fuentes del AS400.
- **Índices del físico:** con un PF abierto, el panel «Índices de este archivo» muestra los lógicos de la carpeta que lo usan (PFILE), con su llave. Un clic abre cada uno. «Nuevo índice…» arma el LF (nombre, texto, UNIQUE, llave en orden con ascendente o descendente, y todos los campos o solo algunos) y muestra a la vez el DDS y el SQL (`CREATE INDEX`). El índice se abre como archivo nuevo y «Guardar» propone dejarlo en la misma carpeta.
- **CRUD en pestañas:** General · Campos · Validaciones · Ayudas y valores · Teclas · Resultado. El diálogo ocupa casi toda la ventana, y en las tablas la fila de títulos y la columna del campo quedan fijas al desplazarse.
- **Menú en español:** Archivo, Editar, Ver y Ayuda. Ayuda tiene «Acerca de AppISERIES», «Desarrollado por», «Referencias de COBOL» y «Repositorio en GitHub». Los enlaces se abren en el navegador, y solo los de esa lista.
- **Tema «IBM i oscuro»:** azules de IBM, títulos en turquesa 5250 y contraste suficiente para leer cómodo. El editor de programas usa el mismo tema.

## Programas desde una pantalla

- **Campos de un archivo…** (en Pantallas): elige un archivo PF o LF de los que están abiertos en Tablas, el formato de la pantalla, los campos, el uso (entrada, salida o ambos), la etiqueta (TEXT, COLHDG, el nombre o ninguna) y desde qué fila y columna se ubican. Cada campo queda con `R` en la columna 29 y `REFFLD(CAMPO ARCHIVO)`, así hereda el largo y el tipo y el generador sabe de dónde leerlo. Las etiquetas se alinean y los campos de entrada van subrayados. En fechas y horas no se escribe el largo ni el tipo: los da el archivo.
- **Generar programa…** (en Pantallas): se elige el nombre, el formato por el que parte el programa y cómo se genera: COBOL con E/S nativa (CBL o CBLLE) o COBOL con SQL (SQLCBL o SQLCBLLE). El programa se abre en Programas para completarlo y compilarlo.
  - **Esqueleto:** la pantalla con sus copias DDS, un párrafo `MOSTRAR-<formato>` por formato con su ciclo y el `EVALUATE` de las teclas del DSPF (F3 sale, F12 vuelve, las demás dejan un párrafo `TECLA-Fnn-<formato>` para completar). Los formatos que solo se escriben, con OVERLAY y sin entrada, se escriben antes del formato inicial, o después si usan su ventana.
  - **Subfiles:** `CARGAR-<sfl>` usa los indicadores de SFLCLR, SFLDSP, SFLDSPCTL y SFLEND del control, y respeta el SFLSIZ. `PROCESAR-<sfl>` lee las filas modificadas.
  - **Datos:** para los campos con REFFLD, en un formato normal se genera `LEER-<archivo>-<formato>` por la llave del archivo (si la pantalla tiene como entrada todos sus campos), más `AGREGAR-` y `MODIFICAR-`. En un subfile, la carga lee los registros del archivo. Con E/S nativa se usa `SELECT … ASSIGN TO DATABASE-…`, `COPY DDS-ALL-FORMATS`, `READ`, `START`, `WRITE` y `REWRITE`. Con SQL se usan variables de trabajo con la definición del archivo, `SELECT INTO`, un cursor, `INSERT` y `UPDATE`.
  - **Avisos:** si un archivo no está abierto en Tablas, si la pantalla no tiene INDARA, o si un formato no tiene la llave como entrada.
- **Subfiles como los del CRUD:** al crear un subfile con «+ Registro» (opción «Como el CRUD», marcada por defecto), el control lleva `OVERLAY`, `SFLCSRRRN(&REGREL)` con el oculto `REGREL 5S 0H` (registro relativo del cursor) y `POSCUR 4S 0H` con `SFLRCDNBR(CURSOR)` (la página donde quedó). El subfile lleva `OPCION 1A B` en la columna 2, el encabezado «Opc» y la línea «Opciones: 2=Modificar 4=Eliminar 5=Consultar», que se puede cambiar. En una pantalla que ya existe, **Completar subfile** (en la barra de edición) agrega lo que falte. No mueve nada: si no hay lugar, lo avisa.
- **Llave oculta:** al incorporar campos de un archivo en un subfile, los campos de la llave se agregan como ocultos (`HK01`, `HK02`…, con `REFFLD`). Así el programa sabe a qué registro corresponde la fila elegida.
- **Barra de desplazamiento:** con `SFLEND(*SCRBAR)`, el editor marca como error el campo del subfile que llegue al borde derecho. A pantalla completa debe terminar en la columna 77 o antes; en una ventana, 2 columnas antes del borde. Si no, el compilador da CPD8186 y, por arrastre, CPD5238. Solo se avisa (también al incorporar campos): no se acomoda nada.
- **Campos de un archivo desde la barra de edición:** «+ Campos de un archivo…» abre el mismo diálogo que el botón de la barra de arriba, con el formato seleccionado. Si las Tablas se abren con el diálogo ya abierto, el archivo que muestra el selector es el que se usa.
- **Campos del sistema:** el selector «+ Campo del sistema…» ofrece `DATE`, `TIME`, `USER` y `SYSNAME`; se elige uno y se hace clic en la pantalla donde va. En el DDS salen como la keyword sola, sin nombre, largo ni asterisco (por ejemplo ` 1 72DATE`), igual que en el CRUD. Un campo así sin su keyword es un error de validación.
- **Campos ocultos:** «+ Campo oculto» agrega un campo sin posición. Debajo del lienzo, «Campos sin posición» lista los ocultos (H) y de programa (P) del formato; un clic los selecciona para editarlos o borrarlos.
- **Programa con opciones:** si el subfile tiene `OPCION` y la llave oculta, `PROCESAR-<sfl>` evalúa la opción de cada fila elegida. La 2 y la 5 llevan la llave al formato de detalle, lo leen con `LEER-` y lo muestran. La 4 elimina (`DELETE` nativo o de SQL). Al terminar se vuelve a cargar el subfile y se queda en la página donde estaba el cursor (`REGREL` y `POSCUR`). Con SQL, la llave visible y oculta no repite columnas.

## Programas (COBOL y CL)

La sección **Programas** edita fuentes COBOL (`.cbl`, `.cblle`, `.sqlcbl`, `.sqlcblle`) y CL (`.clp`, `.clle`) con Monaco, el editor de VS Code, sin conexión a internet. RPG (`.rpg`, `.rpgle`, `.sqlrpgle`) ya se abre y se edita, pero todavía no se compila desde la aplicación.

- **Abrir carpeta…** lista los programas de la carpeta con su tipo. **Nuevo programa…** crea uno con su esqueleto. **Programa del CRUD** abre el programa del último CRUD: lo que se edite se guarda con el CRUD (también al cerrar la aplicación), y «Enviar el CRUD…» lo envía con esos cambios. Si se vuelve a generar el CRUD, la aplicación pide confirmar antes de reemplazarlo.
- **Traer del AS400…** propone `QCBLSRC` o `QCLSRC` según el programa. Al terminar, «Abrir la carpeta en Programas» los muestra.
- **Formato fijo de COBOL:** el margen muestra la secuencia estilo SEU (`0001.00`) sin guardarla en el texto (el FTP numera el miembro de 1,00 en 1,00). Hay guías en las columnas 7, 8, 12, 72 y 80. Comentarios, palabras reservadas, literales, `PIC` y el SQL entre `EXEC SQL` y `END-EXEC` van en colores. En CL se colorean comandos, parámetros, valores `*XXX`, variables `&X`, etiquetas y comentarios.
- **Estructura:** divisiones, secciones, `COPY` y párrafos en COBOL; `PGM`, variables, etiquetas y subrutinas en CL. Un clic lleva a la línea. Con F12 o Ctrl+clic sobre el nombre de un `PERFORM`, `GO TO`, `GOTO` o `CALLSUBR` se va a su definición.
- **COPY DDS:** al pasar el ratón sobre `COPY DDS-C01-I OF TABLA1D` se ven los campos (o los indicadores con `-INDIC`) del formato, si esa pantalla está abierta en Pantallas o es la del CRUD.
- **Formato:** avisa de tabuladores, líneas de más de 80 caracteres, columna 7 no válida, texto después de la columna 72 (el compilador no lo lee) y acentos fuera de los comentarios.
- **Compilación:** «Enviar programa…» envía y compila con el tipo del programa (se puede cambiar entre OPM e ILE). Los mensajes del listado se marcan en su línea: en el precompilador SQL por el registro, en COBOL por `NUMSEC` y en CL por la línea de arriba del mensaje. Los de las referencias cruzadas de CL no tienen línea. Gravedad menor a 10 es información, de 10 a 29 es aviso (el compilador lo acepta) y 30 o más es error.
- **Autocompletar:** al escribir, o con Ctrl+Espacio, el editor propone los datos de la DATA DIVISION (con su nivel y PIC), los párrafos, los campos de las pantallas de los `COPY DDS` y las palabras de COBOL y SQL. En CL propone las variables (al escribir `&`), las etiquetas y los comandos más usados.
- **Renombrar (F2):** cambia un dato, párrafo, variable, etiqueta o subrutina en todo el programa, sin tocar comentarios ni literales. Rechaza nombres no válidos o que ya existen, y avisa si alguna línea COBOL pasa de la columna 72.
- **Sin listado:** si la compilación falla y no hay listado, el aviso dice por qué falló cada copia de spool (la respuesta del servidor, aunque venga en varias líneas). Después la app imprime el registro del trabajo (`DSPJOBLOG OUTPUT(*PRINT)`), copia el spool `QPJOBLOG` y muestra los mensajes desde el último pedido del comando de compilación (por ejemplo `CRTSQLCBL`) hasta el `LBL9001` final. Aparecen en el diálogo de envío y en los mensajes del programa, sin línea.
- **Listado nuevo:** antes de compilar se guarda una copia del spool del listado. Si después de compilar sigue igual, el compilador no dejó un listado nuevo: no se muestra el de una compilación anterior y se avisa.
- Monaco se carga al abrir el primer programa. Si no se puede cargar, el programa se edita en un área de texto simple.

## Seguridad y repositorio

- La versión compilada lleva una política de contenido (CSP) en `index.html`: solo carga lo que viene con la aplicación, sin red y sin `eval`. Monaco necesita estilos en línea y sus trabajadores, y por eso los permite. En desarrollo no se aplica, porque Vite necesita scripts en línea.
- El menú Ayuda abre en el navegador solo los enlaces conocidos (`src/core/acerca.ts`).
- `.gitignore` deja fuera los compilados, las copias `.bak`, los resultados de los sondeos (llevan el servidor y el usuario), los accesos directos y las carpetas con fuentes reales del IBM i (`QCBLSRC`, `QDDSSRC`, `QDSPSRC`, `Fuentes Generador`). Las pruebas que usan `QDDSSRC` y `QDSPSRC` necesitan esas carpetas en el equipo.

## Requisitos

- Node.js 20+ y npm (probado con Node 22). La aplicación usa Electron 45.
- Detalle completo en el [manual de instalación](docs/manual-instalacion.md).

## Instalación

> **Nota para este equipo (Windows):** la variable de entorno `ComSpec` del
> sistema está corrupta (contiene dos rutas unidas por `;`). Eso hace fallar
> `npm install`, `npx` y el postinstall de Electron con `ENOENT ... cmd.exe;...`.
> Mientras no se corrija en el sistema, usa estos comandos, que fijan `ComSpec`
> solo para la sesión actual de PowerShell:

```powershell
# 1) Instalar dependencias sin ejecutar postinstalls problemáticos
npm install --ignore-scripts

# 2) Completar la instalación de Electron con ComSpec correcto
$env:ComSpec = "C:\Windows\System32\cmd.exe"
node .\node_modules\electron\install.js
```

La corrección definitiva es arreglar `ComSpec` en las variables de entorno de
Windows para que valga exactamente `C:\Windows\System32\cmd.exe`.

## Desarrollo

```powershell
$env:ComSpec = "C:\Windows\System32\cmd.exe"
node .\node_modules\vite\bin\vite.js
```

Vite sirve el renderer y `vite-plugin-electron` abre la ventana de escritorio.
Una vez corregido `ComSpec` a nivel de sistema, bastará con `npm run dev`.

## Pruebas

```powershell
$env:ComSpec = "C:\Windows\System32\cmd.exe"
node .\node_modules\vitest\vitest.mjs run
```

Con `ComSpec` corregido en el sistema: `npm test`.

## Estructura

```
electron/            Proceso principal y preload de Electron
  main/main.ts       Ventana, IPC y lectura de fuentes (CP850 vía iconv-lite)
  preload/preload.ts Puente seguro window.api
src/
  core/
    modelo/          Modelo de datos (PantallaDSPF, Registro, Campo, ...)
    parser/          Parser de DDS DSPF + pruebas
    render/          Conversión de modelo a matriz de celdas del lienzo
    fuentes/         Programas: lenguaje por extensión, estructura, revisión de columnas, COPY DDS
    as400/           Comandos, validación y lector de listados de compilación
  ui/
    programas/       Editor de programas (Monaco) y colores de COBOL, CL y RPG
    componentes/     VisorPantalla, PanelDetalle
    estado/          Store de Zustand
    estilos/         CSS
QDSPSRC/             Fuentes DDS de ejemplo (32 pantallas reales)
```

## Uso

1. Arranca la app en modo desarrollo.
2. Pulsa **Abrir carpeta…** y elige `QDSPSRC`, o **Importar fuentes…** para
   elegir archivos sueltos.
3. Selecciona una fuente de la lista y luego un formato de registro para verlo
   dibujado en el visor 5250.

### CRUD: límite de la lista y ventanas

- La lista (subfile) carga como máximo 500 registros (`SFLSIZ(0500)`). Si hay más, el programa avisa y se usa Posicionar para ver los demás.
- En pantallas Window la última línea de la ventana queda libre para mensajes (`*MSGLIN`) y el borde (fila + alto + 1, columna + ancho + 3) debe caber en la pantalla; la validación avisa si no.

## Teclas F1, F3, F12, AYUDA y PIE

- Toda pantalla nueva sale con F1, F3 y F12 declaradas como CF, un formato `AYUDA` (ventana con las teclas, se muestra con F1) y un formato `PIE` (OVERLAY con el pie de teclas).
- El botón «Teclas y ayuda» agrega lo que falte y vuelve a armar AYUDA y PIE con las teclas actuales.
- La validación avisa si falta F1, F3 o F12, si F1 no tiene formato AYUDA o si AYUDA no lista todas las teclas.
- Con `SFLEND(*SCRBAR)` un campo del subfile no puede empezar en la columna 1 (su byte de atributo cae sobre la barra, CPD8186) ni terminar sobre ella. Solo se avisa; los campos no se mueven solos.
- El generador de programas mapea F1 a `MUESTRA-AYUDA`, F3 a la salida del programa y F12 a volver al formato anterior. Los formatos solo de escritura (PIE) se escriben junto con cada formato.
- Nada de lo generado se ha compilado en el IBM i.

## Opciones 2 y 5 de un subfile, detalle y mensajes

- «Detalle de un archivo…» (Pantallas) agrega una ventana `DTnn` con los campos del archivo (REFFLD): la llave solo se muestra, los demás campos son de entrada y salida y se protegen con `DSPATR(PR)` cuando un indicador (el primero libre desde el 41) está encendido. Los textos largos se parten con CNTFLD.
- **Varias páginas.** Si los campos no caben en una ventana, se reparten solos (en el orden del archivo) en formatos seguidos `DT01`, `DT02`… (hasta 9). Todas tienen el mismo tamaño, la llave se repite arriba como solo salida y una línea dice «Pagina n de N  AvPag/RePag». Cada página menos la última lleva `ROLLUP(nn)` y cada una menos la primera `ROLLDOWN(nn)`, con los indicadores libres siguientes al de protección (41, 42 y 43 en una pantalla nueva). Un campo que no cabe ni solo en una página se ve con un visor si es un texto largo, y si no se avisa. Las páginas deben quedar seguidas en la pantalla.
- **Programa de varias páginas.** Solo la primera página es un formato del flujo (`MOSTRAR-DT01`). `ESCRIBE-PAGINA-` y `LEE-PAGINA-` escriben y leen la página actual (`PAGINA-WS`); AvPág y RePág se detectan por `IN42`/`IN43` en el área de indicadores de entrada y llaman a `PAGINA-SIGUIENTE-` y `PAGINA-ANTERIOR-`. `LEER-` carga los campos de todas las páginas; al modificar, `GUARDA-PAGINA-` pasa lo escrito en la página actual a las variables del archivo (al cambiar de página y antes de grabar) y `CARGA-PAGINA-` la vuelve a mostrar, así `MODIFICAR-` graba los campos de todas. Necesita INDARA; sin él, el programa avisa y las páginas quedan como formatos aparte. Nada de esto se ha compilado ni probado en el IBM i.
- «Completar subfile» agrega también el registro `MSG` (OVERLAY) con el campo `MENSAJE`, sobre el pie de teclas. Un campo del control debajo de la página del subfile da el error CPD7812, por eso va aparte.
- El generador de programas conecta las opciones: 2 muestra el detalle y, con Intro, graba (`MODIFICAR-archivo-formato`); 5 lo muestra con los campos protegidos y Intro solo vuelve; 4 elimina. Una variable `MODO-WS` ("M" o "C") distingue los dos casos. La llave sale del campo oculto `HKnn` de la fila.
- Si la pantalla no tiene el detalle, las opciones 2 y 5 quedan para completar y se avisa.
- Nada de esto se ha compilado ni probado en el IBM i.

## Archivos en un programa COBOL nuevo

- En «Nuevo programa», con un tipo COBOL (CBL, CBLLE, SQLCBL, SQLCBLLE), se marcan los archivos (PF o LF) de la carpeta de Tablas. Si no hay ninguno abierto, el formulario los busca en la carpeta de los programas o en la que se elija.
- Cada archivo usa un solo modo: **Nativo** (SELECT, FD, READ, WRITE, REWRITE, DELETE) o **SQL** (variables de trabajo y EXEC SQL). En SQLCBL y SQLCBLLE se pueden mezclar; en CBL y CBLLE todo es nativo. Por defecto, SQL. El SQL siempre se compila con COMMIT(*NONE).
- Por cada archivo A el programa trae sus definiciones y los párrafos `LEER-A`, `AGREGAR-A`, `MODIFICAR-A`, `ELIMINAR-A`, `INICIAR-A` y `SIGUIENTE-A` (y `CERRAR-A` con SQL). Un lógico es de solo lectura; un físico sin llave solo agrega y recorre.
- Los avisos del formulario cubren lo que puede fallar al compilar o ejecutar: un campo con palabra reservada de COBOL en E/S nativa, un archivo que no es UNIQUE leído con SQL, un archivo sin llave.
- **Regenerar un programa**: la aplicación recuerda cómo se generó cada programa nuevo con archivos (tipo, archivos con su modo, biblioteca, autor y las relaciones usadas) en sus datos (`generaciones.json`, por miembro). Con el programa abierto aparece el botón «Archivos y relaciones…»: muestra lo elegido, deja agregar o quitar archivos, cambiar modos y marcar relaciones (también abre el diagrama), y «Regenerar» vuelve a generar el programa después de avisar que se pierde lo que tiene (los cambios a mano incluidos). Si algún archivo no está abierto en Tablas, lo dice y no deja regenerar.
- **Eliminar fuentes**: cada fila de las listas de Pantallas, Tablas y Programas tiene un botón «✕» (aparece al pasar el mouse). Pide confirmación con el nombre y la ruta, y manda el archivo a la papelera de Windows, de donde se puede recuperar. Solo borra el archivo del disco y lo quita de las listas; no hace nada en el AS400. Solo elimina archivos que la aplicación abrió, listó o guardó. Si el archivo está abierto, avisa y lo cierra (los cambios sin guardar se pierden).
- Al cambiar el tipo de un programa generado (por ejemplo SQLCBL a CBL), pregunta si volver a generarlo: con un tipo sin SQL los archivos pasan a E/S nativa. Si no se quiere regenerar, ofrece cambiar solo el tipo, y si tampoco, el tipo no cambia.
- Pendiente (fases siguientes): insertar archivos en un programa que no se generó aquí y usar el mismo módulo en «Generar programa» desde una pantalla.
- Nada de lo generado se ha compilado ni probado en el IBM i.

## Relaciones entre archivos (base, sin interfaz todavía)

- `src/core/relaciones` define una relación como una lista de pares «campo del origen = campo del destino» entre dos archivos de Tablas. Sirve para leer los datos de un archivo a partir de otro.
- `clasificarRelacion` revisa los campos (que existan y sean comparables) y dice cómo se leería el destino: por la llave completa (1:1 si el destino es UNIQUE, si no 1:N), por el comienzo de la llave (llave parcial, 1:N) o sin ruta de acceso. En el último caso avisa que en E/S nativa hace falta un lógico y propone los que ya existen sobre el destino; con SQL no hace falta.
- `detectarExistentes` lee del DDS de los archivos abiertos las uniones de un lógico (JFILE, JOIN y JFLD), cada lógico con su físico (PFILE) y los campos con REFFLD a otro archivo.
- `sugerirRelaciones` propone relaciones cuando un archivo tiene, con el mismo nombre y tipo, la llave (o su comienzo) de otro.
- Las relaciones que el usuario guarde van en un catálogo único para toda la aplicación (`relaciones.json` en los datos del usuario), con cuántas veces se usó cada una. Lo que se lee del disco se limpia antes de usarlo.
- Los programas COBOL que ya existen también enseñan (`programas.ts`): de cada uno se leen los archivos que usa (E/S nativa, copias de registro y SQL), sus pantallas y las uniones con alias del SQL (`FROM A x, B y WHERE x.CAMPO = y.CAMPO`, también las que se arman con STRING). Esas uniones se ofrecen como relaciones ya hechas, con la dirección que mejor se lee por la llave, y los archivos que se usan juntos en varios programas pasan primero en las sugerencias. Solo se lee texto.
- Con los fuentes reales (QDDSSRC y QCBLSRC) hay pruebas que se saltan solas si esas carpetas no están.
- **Diagrama de relaciones**: en «Nuevo programa», con dos o más archivos marcados, el botón «Relacionar archivos…» abre el diagrama. Cada archivo es una caja (se mueve arrastrando su encabezado) con su llave y los campos que se relacionan; «ver todos» muestra el resto. Hay una sola línea por pareja de archivos, con la mejor relación que se conoce: la que usted está armando, la guardada, la que usan los programas de la carpeta abierta en Programas, la del DDS o una sugerida por los nombres. Las demás quedan en «Otras relaciones» y se pueden usar.
- Se pueden unir más campos haciendo clic en uno y después en el de otro archivo, o desde el panel; agregar filtros (`campo operador valor`, por ejemplo `TIPO = 'P'`); elegir qué archivo es el padre (el que ya está leído) y si del hijo se lee un registro (1:1) o varios (1:N); y guardar la relación en el catálogo de la aplicación. El panel dice cómo se leería el archivo (por la llave completa, por el comienzo de la llave o sin ruta de acceso) y avisa lo que no cuadra (tipos distintos, un valor que no es número en un campo numérico).
- **Lectura relacionada en el programa nuevo**: bajo la lista de archivos, «Lectura relacionada» muestra las relaciones guardadas cuyos dos archivos están marcados, cada una con su casilla (todas marcadas al comienzo). Para cada una se generan párrafos que, con el registro del archivo de origen A ya cargado, leen el de destino B:
  - `LEE-B-DE-A` cuando se usa la llave completa de B y B es UNIQUE (1:1): carga la llave con `MOVE`, y lee con `READ … KEY IS EXTERNALLY-DESCRIBED-KEY` (nativo) o `SELECT … INTO` (SQL). Deja `HAY-B` en «S» o «N».
  - `INI-B-DE-A` y `SIG-B-DE-A` (más `CER-B-DE-A` con SQL) cuando puede haber varios (1:N). En nativo, `INI` se posiciona con `START` por la llave completa o por su comienzo, y `SIG` lee mientras la parte compartida de la llave no cambie; los pares fuera de esa parte y los filtros del destino saltan el registro (hace falta `COINCIDE-WS`, que se declara solo). Si no hay ruta de acceso, recorre todo el archivo y filtra, con aviso. En SQL, `INI` abre un cursor `CR01`, `CR02`… con los pares y los filtros en el `WHERE`.
  - Los filtros del origen protegen todo el párrafo. Cada archivo usa su propio modo, y se pueden mezclar nativo y SQL: el valor de A se pasa a B con `MOVE`. Dos relaciones entre los mismos archivos llevan el sufijo `-2`. Los valores de los filtros no pueden pasar de 30 caracteres.
  - Los nombres de párrafo no pasan de 30 caracteres ni la columna 72. Al crear el programa, cada relación usada suma un uso en el catálogo.
  - Mientras se recorre B, el registro de A tiene que seguir cargado. En nativo, `START` supone llaves ascendentes: con una llave `DESCEND` hay un aviso.
  - **Padre y lectura**: en el diagrama se elige el archivo padre y si del hijo se lee «un registro» o «varios registros». Con «un registro» y la llave completa se genera `LEE-B-DE-A`; con «un registro» sin la llave completa, `LEE-B-DE-A` hace el `START` y toma el primero que coincide (en SQL, `FETCH FIRST 1 ROW ONLY`). Con «varios» se generan `INI`/`SIG` (y `CER` con SQL) aunque la llave sea única. Si no se elige, se deduce de las llaves. Si lo elegido contradice las llaves (un registro de un archivo que puede repetir), hay un aviso.
  - **Recorrido**: el programa trae `RECORRER-RELACIONES`, que `PRINCIPAL` ejecuta. Lee cada archivo raíz (el que nunca es hijo) completo y, por cada registro, lee los archivos relacionados uno dentro de otro, con un comentario «Procese aqui» en cada nivel. Un archivo ya leído más arriba no se vuelve a leer, así que un ciclo entre dos archivos no se repite (hay un aviso). Se anidan hasta 5 relaciones seguidas.
  - Los párrafos de relación van justo después de `PRINCIPAL`, `INICIO` y `TERMINO`, antes de los de cada archivo.
  - Por defecto se marca una sola relación por pareja de archivos (la más usada), para no leer dos veces lo mismo. Las relaciones sugeridas que todavía no están guardadas se listan aparte, con un botón «Guardar»; hasta que se guardan no se generan.
  - Nada de esto se ha compilado ni probado en el IBM i; la lectura nativa 1:N con llave parcial en particular necesita una prueba real.

## Programas exportados como .TXT

- En Programas se abren también los .TXT que salen de exportar un archivo fuente del IBM i (por ejemplo GXCPSMI_QCBLSRC_120216_142832_ASQRY03.TXT): no hace falta cambiarles la extensión. El nombre dice de qué archivo fuente salió (QCBLSRC es COBOL, QCLSRC es CL, QRPGLESRC es RPG) y, si no lo dice, sirve el nombre de la carpeta que se abre.
- El tipo exacto se ve en el texto: un COBOL con EXEC SQL en el código (no en un comentario) es SQLCBL y el resto, CBL. Si el programa es ILE o es otro tipo, se cambia en la lista Tipo. Hasta 300 .TXT se revisan al abrir la carpeta; con más, el tipo se afina al abrir cada programa.
- Guardar escribe sobre el mismo .TXT (con su copia .bak).


# AppISERIES: manual de usuario

Para AppISERIES 0.1.0. Para instalar la aplicación y conectarla al IBM i, vea primero el [manual de instalación](manual-instalacion.md).

Cada capítulo es una tarea completa que se puede seguir paso a paso, con la imagen de la pantalla en el momento en que se necesita. Los nombres de botones y pestañas están escritos tal como aparecen en la aplicación, **en negrita**.

> **Sobre las imágenes.** Se tomaron con la aplicación real y con datos de demostración (las tablas `CLIENTES` y `PEDIDOS`, un servidor y un usuario inventados). Las ventanas de «abrir carpeta» y «guardar» de Windows no aparecen porque las dibuja el sistema. Tampoco hay imagen de una compilación real en el IBM i. Los archivos de demostración están en `herramientas/capturas/datos/` y sirven para practicar. Las imágenes se regeneran con `herramientas/capturas/capturar.cjs` (ver `herramientas/capturas/LEEME.md`).

## Contenido

1. [Qué hace AppISERIES y cómo se ve](#1-qué-hace-appiseries-y-cómo-se-ve)
2. [Primeros pasos: conectar con el IBM i](#2-primeros-pasos-conectar-con-el-ibm-i)
3. [Recorrido completo: de una tabla a un mantenedor funcionando](#3-recorrido-completo-de-una-tabla-a-un-mantenedor-funcionando)
4. [Tablas: archivos físicos y lógicos](#4-tablas-archivos-físicos-y-lógicos)
5. [Generar un CRUD](#5-generar-un-crud)
6. [Pantallas: el editor visual](#6-pantallas-el-editor-visual)
7. [Generar un programa desde una pantalla](#7-generar-un-programa-desde-una-pantalla)
8. [Programas: editor COBOL y CL](#8-programas-editor-cobol-y-cl)
9. [Programas con archivos y relaciones](#9-programas-con-archivos-y-relaciones)
10. [Enviar y compilar en el IBM i](#10-enviar-y-compilar-en-el-ibm-i)
11. [Traer fuentes del IBM i](#11-traer-fuentes-del-ibm-i)
12. [Guardar, eliminar y otras funciones comunes](#12-guardar-eliminar-y-otras-funciones-comunes)
13. [Mensajes y errores frecuentes](#13-mensajes-y-errores-frecuentes)
14. [Glosario](#14-glosario)

---

## 1. Qué hace AppISERIES y cómo se ve

AppISERIES permite, sin escribir el código a mano:

- Diseñar **pantallas** (DSPF) con un editor visual parecido a SDA.
- Crear y mantener **archivos** físicos (PF) y lógicos (LF), con su equivalente SQL.
- Generar un **mantenedor completo (CRUD)** de una tabla: la pantalla con lista, alta, modificación, consulta y baja, y el programa COBOL con SQL que la atiende.
- Editar programas **COBOL y CL** con el formato de columnas del IBM i.
- **Enviar** los fuentes al IBM i por FTP, **compilarlos** y ver cada mensaje del compilador en su línea.
- **Traer** fuentes del IBM i a su computador.

### La ventana

![Ventana principal de AppISERIES, sección Pantallas, sin nada abierto](img/01-ventana-principal.png)

*Figura 1. La ventana al abrir la aplicación.*

Arriba hay tres pestañas: **Pantallas**, **Tablas** y **Programas**. Un punto **●** junto al nombre de una pestaña indica que esa sección tiene cambios sin guardar. Al cambiar de pestaña no se pierde nada.

Cada sección tiene la misma forma:

| Zona | Qué contiene |
|---|---|
| Barra superior | los botones de esa sección, **Guardar**, **Guardar como…** y los botones del IBM i: **Enviar…**, **Traer del AS400…** y **Conexión** |
| Panel izquierdo | la lista de archivos de la carpeta abierta, con los botones **Abrir…** y **Nueva…** |
| Centro | el trabajo: el editor, la cuadrícula de campos o el programa |
| Panel derecho | propiedades, problemas y mensajes del compilador |

Si la ventana es angosta, los botones de la barra superior pasan a una segunda fila, como en la Figura 1.

### Menú y atajos

| Menú | Opciones |
|---|---|
| **Archivo** | Salir |
| **Editar** | Deshacer, Rehacer, Cortar, Copiar, Pegar, Seleccionar todo |
| **Ver** | Recargar, Tamaño normal, Acercar, Alejar, Pantalla completa |
| **Ayuda** | Acerca de AppISERIES, Desarrollado por, Referencias de COBOL, Repositorio en GitHub |

| Atajo | Qué hace |
|---|---|
| `Ctrl+S` | guarda lo que se edita en la sección activa |
| `Ctrl+Mayús+S` | **Guardar como…** |
| `Ctrl+Z` / `Ctrl+Y` | deshacer / rehacer (en el editor de pantallas y en Tablas) |
| `F2` | en el editor de programas, renombra un dato, párrafo o variable |
| `F12` o `Ctrl+clic` | en el editor de programas, va a la definición de un párrafo |

Al cerrar la ventana con cambios sin guardar, la aplicación pregunta: **Volver** o **Salir sin guardar**.

![Ventana «Acerca de AppISERIES» abierta desde el menú Ayuda](img/35-ayuda-acerca.png)

*Figura 2. Ayuda > Acerca de AppISERIES. Muestra la versión y tiene las pestañas «Desarrollado por» y «Referencias de COBOL».*

### Lo que la aplicación genera: qué revisar

Todo lo generado (DDS, COBOL, SQL) es código real, pero **revíselo la primera vez de cada tipo**, sobre todo con el compilador del IBM i. La aplicación avisa de los problemas que detecta, pero no sustituye una prueba en su ambiente. Los textos generados no llevan acentos, porque el fuente pasa por una conversión a EBCDIC.

---

## 2. Primeros pasos: conectar con el IBM i

Hágalo una sola vez. Los datos quedan guardados.

**Paso 1.** Pulse **Conexión** en la barra superior (está en las tres secciones).

![Diálogo «Conexión al AS400 (FTP)» vacío](img/02-conexion-vacia.png)

*Figura 3. El diálogo de conexión, antes de escribir nada.*

**Paso 2.** Escriba **Servidor** (nombre o IP), **Puerto** (21 normalmente), **Usuario** y **Contraseña**. Marque **FTP seguro (FTPS)** si el servidor lo tiene; sin esa marca, la contraseña y los fuentes viajan sin cifrar y el diálogo lo avisa.

![Diálogo de conexión con servidor, usuario y contraseña escritos](img/03-conexion-llena.png)

*Figura 4. El diálogo con los datos escritos (en la imagen, un servidor y un usuario de ejemplo).*

**Paso 3.** Pulse **Guardar y probar**. Aparecen tres pasos:

- **Conexión**: llegó al servidor y la clave es correcta.
- **Sistema**: datos del servidor.
- **Comandos remotos (RCMD)**: el servidor deja ejecutar comandos. **Es necesario para compilar.**

**Paso 4.** Pulse **Cerrar**.

Para cambiar la contraseña, escriba otra. Para eliminarla, pulse **Borrar contraseña** (pide confirmar). La contraseña se guarda cifrada con Windows y nunca vuelve a mostrarse.

Si algo falla, vea el [capítulo 13](#13-mensajes-y-errores-frecuentes).

---

## 3. Recorrido completo: de una tabla a un mantenedor funcionando

Este ejemplo usa todo el flujo principal. Dura unos 10 minutos. Los demás capítulos explican cada parte con detalle.

**Objetivo:** crear la tabla `CLIENTES`, generar su mantenedor y dejarlo compilado en el IBM i.

### Paso A. Crear la tabla

**A1.** Pulse la pestaña **Tablas**.

**A2.** En el panel izquierdo pulse **Nueva…**.

![Formulario «Nueva tabla» con el nombre CLIENTES](img/05-tabla-nueva.png)

*Figura 5. El formulario de tabla nueva.*

**A3.** Escriba el nombre `CLIENTES`, deje el tipo **Archivo físico (PF)** y pulse **Crear**.

**A4.** En la pestaña **Campos** pulse **+ Campo** cuatro veces y complete la cuadrícula:

| Nombre | Tipo | Long. | Dec. | Llave | Descripción |
|---|---|---|---|---|---|
| CODIGO | S (numérico) | 9 | 0 | sí | Código de cliente |
| NOMBRE | A (texto) | 40 | | | Nombre del cliente |
| EMAIL | A | 60 | | | Correo electrónico |
| ACTIVO | A | 1 | | | Activo (S/N) |

**A5.** Para marcar `CODIGO` como llave, pulse su celda **Llave** (muestra «·» y pasa a «1»).

![Cuadrícula de campos de la tabla CLIENTES, con CODIGO como llave](img/07-tabla-campos.png)

*Figura 6. La tabla terminada. A la derecha, «Problemas» dice «Sin problemas: el DDS y el SQL se pueden generar».*

**A6.** Mire el panel derecho, sección **Problemas**: debe decir *«Sin problemas: el DDS y el SQL se pueden generar.»*

**A7.** Pulse **Guardar**, elija una carpeta (por ejemplo `QDDSSRC`) y el nombre. Queda `CLIENTES.pf`.

### Paso B. Generar el CRUD

**B1.** Con la tabla abierta, pulse **Generar CRUD…**.

**B2.** En **General** revise los nombres propuestos para la pantalla (`CLIENTESD`) y el programa (`CLIENTESP`); puede cambiarlos. Escriba su nombre en **Autor**.

![Pestaña General del diálogo Generar CRUD](img/12-crud-general.png)

*Figura 7. La pestaña General con los nombres propuestos.*

**B3.** En **Campos** deje marcados los campos que se editan (**Detalle**) y elija cuáles aparecen en la lista (**Lista**). De entrada vienen todos marcados.

**B4.** En **Validaciones** marque `NOMBRE` como obligatorio (**Sí**), `EMAIL` con la validación **Email** y `ACTIVO` con **Valores permitidos** y escriba `S,N`.

![Pestaña Validaciones con NOMBRE obligatorio, EMAIL con validación Email y ACTIVO con valores S,N](img/14-crud-validaciones.png)

*Figura 8. Las validaciones del ejemplo. La pestaña lleva un punto ● cuando hay algo marcado.*

**B5.** Pulse **Generar**. Se abre la pestaña **Resultado**, con la pantalla (DDS) y el programa (COBOL).

![Pestaña Resultado con el DDS de la pantalla generada](img/17-crud-resultado-pantalla.png)

*Figura 9. El resultado: el DDS de la pantalla y los botones para guardar y enviar.*

**B6.** Pulse **Cerrar**. El CRUD queda guardado: aparecen los botones **Enviar el CRUD…** y **Guardar el CRUD…** en la barra de Tablas.

![Barra de Tablas con los botones Enviar el CRUD y Guardar el CRUD](img/19-tablas-con-crud.png)

*Figura 10. Con el CRUD generado, la barra de Tablas ofrece enviarlo o guardarlo completo.*

### Paso C. Enviar y compilar

**C1.** Pulse **Enviar el CRUD…**.

**C2.** Revise la lista: el archivo, la pantalla y el programa vienen marcados.

**C3.** Complete **Biblioteca fuente** (donde quedan los fuentes) y, con **Compilar después de enviar** marcado, **Biblioteca de compilación** (donde quedan los objetos).

![Diálogo Enviar al AS400 con el archivo, la pantalla y el programa del CRUD](img/20-enviar-dialogo.png)

*Figura 11. El diálogo de envío. Las bibliotecas de la imagen son de ejemplo.*

**C4.** Pulse **Enviar y compilar**.

**C5.** Cada fuente muestra ✔ (bien) o ✖ (con errores) y sus pasos. Si hay errores, vea el **Listado del compilador** y vaya al [capítulo 10](#10-enviar-y-compilar-en-el-ibm-i).

### Paso D. Probar

En una sesión 5250 del IBM i: `CALL MIBIB/CLIENTESP`. Aparece la lista de clientes, con las opciones 2=Modificar, 4=Eliminar y 5=Consultar, y las teclas de función (F6 Insertar, F3 Salir, etc.).

---

## 4. Tablas: archivos físicos y lógicos

### 4.1 Abrir tablas existentes

**Paso 1.** Pestaña **Tablas** > **Abrir…** > elija la carpeta con sus fuentes (por ejemplo `QDDSSRC`).

**Paso 2.** La lista muestra cada archivo con la etiqueta **PF** o **LF**. Haga clic en uno para abrirlo.

![Tablas con la carpeta abierta: CLIENTES, CLIENTESL1 y PEDIDOS](img/06-tablas-lista.png)

*Figura 12. La lista de archivos de la carpeta, con sus etiquetas PF y LF.*

Si cambia un archivo de esa carpeta desde fuera (por ejemplo en el Explorador), la lista se actualiza sola.

### 4.2 Crear una tabla nueva

**Paso 1.** Pulse **Nueva…**.

**Paso 2.** Escriba el **Nombre**.

**Paso 3.** Elija **Archivo físico (PF)** o **Archivo lógico (LF)**. Para un lógico, escriba en **Sobre** el archivo físico en que se basa.

**Paso 4.** Pulse **Crear** (Figura 5).

### 4.3 La cuadrícula de campos

En la pestaña **Campos** cada fila es un campo. Se edita en la propia fila (Figura 6).

| Columna | Qué es |
|---|---|
| Nombre | nombre del campo (máx. 10 caracteres) |
| Tipo | tipo de dato DDS (A texto, S numérico con zona, P empaquetado, L fecha, T hora, Z marca de tiempo, etc.) |
| Long. y Dec. | largo y decimales |
| Llave | pulse la celda para agregar el campo a la llave (muestra su posición; «↓» si es descendente) |
| Nulo | permite valores nulos |
| Descripción (TEXT) | texto del campo |
| Validez | resumen de las condiciones de validez |

Botones de la barra **Herramientas de campos**: **+ Campo**, **Duplicar**, **↑ Subir**, **↓ Bajar**, **Eliminar**, **Deshacer** y **Rehacer**. Con una fila seleccionada, las flechas ↑↓ cambian de campo y `Supr` lo elimina.

### 4.4 Propiedades de un campo

Haga clic en una fila: el panel derecho muestra **Campo X** con:

- **Nombre** y **Campo de referencia (REFFLD)**.
- **Textos**: cabecera de columna (hasta 3 líneas).
- **Valores**: **Por defecto**, **Permite nulos (ALWNULL)** y condiciones de validez (`VALUES`, `RANGE`, `COMP`; el botón **+ Comparación** agrega una).
- **Notas**.
- **Otras keywords**, con el botón **Agregar**, para cualquier otra keyword DDS.

![Tabla con el campo EMAIL seleccionado y sus propiedades en el panel derecho](img/08-tabla-campo-propiedades.png)

*Figura 13. El campo EMAIL seleccionado.*

### 4.5 La llave

En el panel derecho, sección **Llave** (en un lógico, **Llave y selección**):

**Paso 1.** Marque **Llave única (UNIQUE)** si no se admiten llaves repetidas.

**Paso 2.** En **Llave de acceso** cada campo tiene botones **Asc./Desc.**, **↑**, **↓** y **×**. Para agregar uno, elíjalo en **Campo para la llave** y pulse **Agregar**.

**Paso 3.** En un lógico, **Selección y omisión** permite **+ Seleccionar** y **+ Omitir** registros según una condición.

### 4.6 Índices (archivos lógicos sobre un físico)

Con un archivo físico abierto, el panel derecho tiene **Índices de este archivo**: los lógicos de la carpeta que lo usan, con su llave. Un clic abre cada uno.

Para crear uno:

**Paso 1.** Pulse **Nuevo índice…**.

**Paso 2.** Escriba el **Nombre** y el **Texto**; marque **Llave única (UNIQUE)** si corresponde.

**Paso 3.** En **Llave**, agregue campos con **+ Agregar campo a la llave…** (casilla **descendente** para el orden contrario).

**Paso 4.** En **Campos**, deje marcado **Todos los campos del físico**, o elija algunos.

**Paso 5.** Revise las pestañas **DDS (LF)** y **SQL (CREATE INDEX)**.

**Paso 6.** Pulse **Crear índice**. Se abre el lógico nuevo; **Guardar** propone la misma carpeta.

![Formulario Nuevo índice de CLIENTES](img/11-tabla-nuevo-indice.png)

*Figura 14. El formulario de índice nuevo. El botón «Crear índice» se activa cuando hay al menos un campo en la llave.*

### 4.7 Fuente DDS y SQL

Pestaña **Fuente DDS**: el DDS generado. Botones **Copiar** y **Guardar como…**.

![Pestaña Fuente DDS de la tabla CLIENTES](img/09-tabla-dds.png)

*Figura 15. El DDS de la tabla.*

Pestaña **SQL**: `CREATE TABLE`, `INDEX`, `VIEW` y `LABEL ON`. Puede escribir una **Biblioteca** para calificar los nombres y marcar **CREATE OR REPLACE**. Botones **Copiar** y **Guardar como…**. Los avisos de conversión aparecen como «N advertencias de la conversión».

![Pestaña SQL de la tabla CLIENTES](img/10-tabla-sql.png)

*Figura 16. El SQL equivalente.*

### 4.8 Revisar los problemas

El panel derecho, **Problemas**, lista lo que impide generar o compilar bien: límites por tipo, tamaño del registro y de la llave, llaves que no existen, campos de un lógico que no están en el físico. Al guardar con errores, la aplicación pregunta antes.

### 4.9 Guardar y enviar

- **Guardar** (`Ctrl+S`) escribe en el archivo abierto. La primera vez que reemplaza un archivo existente deja una copia `NOMBRE.pf.bak` con el original.
- **Enviar archivo…**: ver el [capítulo 10](#10-enviar-y-compilar-en-el-ibm-i).

---

## 5. Generar un CRUD

Un CRUD es un mantenedor de una tabla. Se genera a partir de un archivo **físico** (PF); en un lógico, el botón está desactivado.

Pulse **Generar CRUD…** con la tabla abierta. El diálogo tiene seis pestañas: **General**, **Campos**, **Validaciones**, **Ayudas y valores**, **Teclas** y **Resultado**. Todo lo que marque se recuerda por tabla, también después de cerrar la aplicación.

### 5.1 General

Figura 7. Los campos son:

| Campo | Qué hace |
|---|---|
| **Pantalla (DSPF)** | nombre de la pantalla (máx. 10) |
| **Programa** | nombre del programa (máx. 10) |
| **Compilar como** | **COBOL con SQL, OPM (CRTSQLCBL)** o **COBOL ILE con SQL (CRTSQLCBLI)** |
| **Tipo de pantalla** | **Normal (pantalla completa)** o **Window (ventanas)** |
| **Tamaño** | **Automático**, **80 columnas** o **132 columnas** |
| **Título de pantalla** | texto del título (máx. 40) |
| **Autor** | queda en el programa; se recuerda |
| **Biblioteca de la tabla** | opcional; si no se indica, el programa usa la lista de bibliotecas |

### 5.2 Campos

Cada fila es un campo de la tabla.

![Pestaña Campos del diálogo Generar CRUD](img/13-crud-campos.png)

*Figura 17. La pestaña Campos. Los números grises de «Orden» son la columna que tendría cada campo en la lista.*

| Columna | Qué hace |
|---|---|
| **Detalle** | el campo se muestra y se edita en la pantalla de alta, modificación y consulta |
| **Lista** | además, es una columna de la lista (marque solo los principales) |
| **Orden** | posición de la columna en la lista (1 es la primera de la izquierda). Vacío: va después de las numeradas, en el orden de la tabla |
| **Posicionar** | solo para campos de la llave: con cuáles se posiciona la lista (siempre desde el primer campo de la llave y en su orden) |
| **Tipo** | **Texto o número**, **Fecha**, **Hora** o **Texto largo (subfile)** |
| **Formato** y **Guardado como** | para fechas y horas: cómo se ve y cómo se guarda |
| **Ajuste** | para textos que no caben en una línea: largo de cada fila. Vacío es automático |
| **Página** | página del detalle donde va el campo (1 a 9). Vacío: se reparte solo |

Cosas que conviene saber:

- **Fechas y horas.** Marque **Fecha** u **Hora** y elija el formato visible (`DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`, `DD-MM-YYYY`, `DD/MM/YY`, `HH:MM:SS`, `HH:MM`). En el archivo se guarda según el tipo del campo:

  | Campo | Se guarda como |
  |---|---|
  | numérico de 8 | fecha `YYYYMMDD`; hora `HHMMSSCC` |
  | numérico de 6 | fecha `YYMMDD`; hora `HHMMSS` |
  | numérico de 4 | hora `HHMM` |
  | tipo `L` o `T` | `DATE` o `TIME` |
  | texto de 8 o 6 | fecha `YYYYMMDD`; hora `HHMMSS` |

  El programa valida meses, días, años bisiestos, horas y minutos, y no graba si algo no es válido. Un año de 2 dígitos de 51 a 99 es 19xx y de 00 a 50 es 20xx.
- **Detalle en varias páginas.** Si los campos no caben en una pantalla, el detalle se reparte en páginas (hasta 9). Se pasa de una a otra con **AvPág y RePág**. La llave se repite arriba de cada página. Con **Automático** en el tamaño, se elige 80 o 132 columnas, el que deje menos páginas.
- **Textos largos.** Un texto de 100 caracteres o más que no cabe se puede marcar como **Texto largo (subfile)**: se saca del detalle y se ve aparte, solo para leer, con la **opción 7** de la lista (8 y 9 para un segundo y tercero). Muestra el largo hasta el último carácter con datos.
- **Campos largos en la lista.** Se ven hasta 250 caracteres; **F19 y F20** desplazan por columnas.
- Un campo que no soporta el CRUD (coma flotante, por ejemplo) aparece apagado.

### 5.3 Validaciones

Por defecto no se valida nada (Figura 8). Para cada campo del detalle:

- **Obligatorio**: **No**, **Sí** (texto o fecha no vacío), **Mayor a 0** o **Distinto de 0** (números). Las llaves siempre son obligatorias.
- **Validación** (solo se revisa si el campo tiene valor):
  - **Email**: una sola `@`, un punto después de ella, sin puntos seguidos.
  - **Rango**: mínimo y máximo (números).
  - **Valores permitidos**: separados por comas, por ejemplo `S,N`.
  - **Existe en tabla**: la tabla (`TABLA` o `BIBLIOTECA/TABLA`) y la columna donde debe existir el valor.

Al grabar con F9, el programa revisa todo. Los campos con error se ven en video inverso, el cursor queda en el primero y el mensaje es el del primer error.

### 5.4 Ayudas y valores

![Pestaña Ayudas y valores](img/15-crud-ayudas.png)

*Figura 18. La pestaña Ayudas y valores.*

- **Ayuda (párrafo)** y **Ayuda (programa)**: ayuda de campo con la tecla **F4**. El párrafo siempre empieza con `AYUDA-` (por ejemplo `AYUDA-GENERO`). El programa (máx. 10 caracteres) es el que se llama para elegir un valor. Todos los programas de ayuda reciben `CODIGO` (X(30)) y `DESCRIPCION` (X(50)). Por cada programa de ayuda distinto se genera un esqueleto COBOL para completar, que al enviar **viene sin marcar** para no reemplazar uno que ya exista.
- **Al agregar** y **Al modificar**: valores de los campos que **no** están en el detalle (por ejemplo, de auditoría): **Por defecto**, **Fecha actual**, **Hora actual**, **Usuario** o **Valor fijo**.

### 5.5 Teclas

![Pestaña Teclas con las teclas por defecto](img/16-crud-teclas.png)

*Figura 19. Las teclas por defecto.*

Teclas por defecto: F1 Ayuda, F3 Salir, F4 Ayuda de campo, F5 Renovar, F6 Insertar, F8 Modificar, F9 Grabar, F12 Volver, F19/F20 desplazamiento, F23 Eliminar.

Para cambiarlas: edite el número y el texto, elija la **Acción**, o quite una con **×**. Botones **+ Tecla** y **Teclas por defecto**.

Una acción **personalizada** deja en el programa un párrafo `ACCION-Fnn` vacío para que escriba lo que debe hacer. En **Dónde** elija **Lista y detalle**, **Solo la lista** o **Solo el detalle**.

En el programa generado:

- En la lista, F8 y F23 actúan sobre el registro donde está el cursor. Las opciones 2, 4 y 5 actúan sobre los registros marcados.
- En el detalle, F9 graba, F8 pasa de consulta a modificación, y F23 elimina (pide confirmar con otra F23). **Enter no graba.**

### 5.6 Generar y ver el resultado

**Paso 1.** Pulse **Generar** (o **Generar de nuevo**).

**Paso 2.** En **Resultado** hay subpestañas **Pantalla (DDS)** (Figura 9), **Programa (COBOL)** y una por cada esqueleto de ayuda. Los avisos aparecen en el bloque «N avisos».

![Subpestaña Programa (COBOL) del resultado](img/18-crud-resultado-programa.png)

*Figura 20. El programa COBOL generado.*

**Paso 3.** Botones: **Guardar los dos…** (o **Guardar todo…** con ayudas), **Enviar pantalla…**, **Enviar programa…**, **Enviar los dos…**, **Guardar pantalla…**, **Guardar programa…** y **Abrir pantalla en el editor**.

Después de cerrar el diálogo, el CRUD sigue disponible en la barra de Tablas (Figura 10):

- **Enviar el CRUD…**: envía archivo, pantalla y programa.
- **Guardar el CRUD…**: los guarda en una carpeta del equipo.

### 5.7 Editar la pantalla o el programa del CRUD

- **Pantalla**: pulse **Abrir pantalla en el editor** (cambia a **Pantallas**). Mientras siga abierta con el mismo nombre, **Enviar** y **Guardar el CRUD** usan **la pantalla editada**, no la generada.
- **Programa**: en **Programas**, pulse **Programa del CRUD**. Lo que edite se envía y se guarda con el CRUD.
- **Si la pantalla se editó y pulsa «Generar de nuevo»**, la aplicación lo detecta (aunque haya cambiado antes opciones del diálogo) y ofrece:
  - **Regenerar solo el programa**: genera el programa y las ayudas con lo marcado ahora y **conserva la pantalla editada**. Si el programa nuevo usa algo que la pantalla ya no tiene (por ejemplo, un campo que agregó a la tabla), el aviso dice qué falta; agréguelo en el editor de pantallas. El programa usa el nombre de la pantalla que se conserva.
  - **Regenerar todo (se pierden los cambios)**: reemplaza también la pantalla.
  - **Cancelar**.
- Si el programa también se editó en Programas, regenerarlo pide confirmar, porque se pierden esos cambios.
- Si el programa ya no coincide con la pantalla (por ejemplo, se cambiaron campos), hay que ajustarlo a mano. Al enviar, la aplicación avisa de las diferencias que provocarían el error LBL1326.

### 5.8 Reglas y límites

- La tabla necesita llave. Si todos sus campos son llave, el CRUD agrega, consulta y elimina, pero no modifica.
- La lista carga como máximo 500 registros; si hay más, use **Posicionar** para ver los demás.
- Los campos que no caben en ninguna página quedan fuera, con aviso.
- Los timestamps se editan como texto.
- La lista usa el **número relativo de registro**, así que consultar, modificar y eliminar actúan sobre la fila elegida aunque otras tengan la misma llave.
- Si la tabla o el generador cambiaron desde que se generó el CRUD, la aplicación avisa: genérelo de nuevo antes de enviarlo.

---

## 6. Pantallas: el editor visual

### 6.1 Abrir y crear

- **Abrir…**: elige una carpeta con fuentes DSPF (por ejemplo `QDSPSRC`). Haga clic en una para verla.
- **Importar…**: elige uno o más fuentes DDS sueltos.
- **Nueva…**: escriba el **Nombre** (por defecto `PANTALLA1`) y el **Tamaño** (**24 x 80 (*DS3)** o **27 x 132 (*DS4)**) y pulse **Crear**. La pantalla nueva sale con F1, F3 y F12, un formato `AYUDA` y un formato `PIE`.

![Formulario Nueva pantalla](img/30-pantalla-nueva.png)

*Figura 21. El formulario de pantalla nueva.*

### 6.2 Ver una pantalla

- **Formatos (n)** en el panel izquierdo lista los formatos (registros). Cada uno tiene una etiqueta con su clase (normal, subfile, control-subfile…). **Todos los formatos** los muestra juntos.
- Pestaña **Pantalla**: el dibujo tipo terminal 5250, con colores y atributos. A la derecha, las teclas de función y los campos del formato.
- Pestaña **Fuente DDS**: el DDS generado, con **Copiar** y **Guardar como…**.

![Pantalla del CRUD: el formato de la lista (C01)](img/22-pantalla-lista.png)

*Figura 22. El formato C01, la lista del CRUD, con su línea de posicionar, las opciones y el subfile.*

![Pantalla del CRUD: el formato del detalle (R01)](img/23-pantalla-detalle.png)

*Figura 23. El formato R01, el detalle del CRUD. Las letras B y los números son marcas de posición de los campos.*

![Fuente DDS de la pantalla del CRUD](img/24-pantalla-dds.png)

*Figura 24. La pestaña Fuente DDS de la pantalla.*

### 6.3 Editar

**Paso 1.** Pulse **Editar pantalla** (cambia a **Salir de edición**).

**Paso 2.** Seleccione un formato en el panel izquierdo.

![Editor de pantallas en modo edición, con el detalle R01 seleccionado](img/25-pantalla-edicion.png)

*Figura 25. El modo edición: barra de herramientas sobre el dibujo y propiedades a la derecha.*

**Paso 3.** Use las herramientas:

| Botón | Qué hace |
|---|---|
| **+ Texto** | coloca una constante: haga clic en la pantalla donde va |
| **+ Campo** | coloca un campo |
| **+ Campo oculto** | campo sin posición (queda en «Campos sin posición») |
| **+ Campo del sistema…** | lista con **DATE** (fecha), **TIME** (hora), **USER** (usuario) y **SYSNAME** (nombre del sistema): elija uno y haga clic en la pantalla donde va. El sistema pone el valor al mostrar el formato |
| **+ Campos de un archivo…** | abre el diálogo de la sección 6.5 con este formato elegido |
| **Deshacer** / **Rehacer** | `Ctrl+Z` / `Ctrl+Y` |
| **Completar subfile** | solo en un subfile; ver 6.6 |

**Paso 4.** En el dibujo: clic selecciona; arrastrar mueve; las flechas ajustan (con `Mayús`, de 5 en 5); `Supr` borra; `Esc` cancela la herramienta.

**Paso 5.** El panel derecho muestra las propiedades de lo seleccionado: atributos (HI, UL, RI, BL, ND, PR), color, indicadores y keywords. En **Indicadores**, un espacio es **Y** y `|` es **O**: `40 41` activa con los dos; `40 | 41`, con cualquiera.

**Paso 6.** En **Registro X** puede marcar **Mostrar como ventana (WINDOW)**, editar las keywords del registro o pulsar **Eliminar registro**. En **Pantalla**: tamaño, **Teclas de función** (**Agregar tecla**, tipo CF o CA) y keywords del archivo.

**Paso 7.** **Problemas** muestra *«Sin problemas: el DDS se puede generar.»* o la lista de errores. Corrija los errores antes de enviar.

### 6.4 Agregar un formato

Con el modo edición activo, pulse **+ Registro** en el panel de formatos:

![Formulario Registro nuevo](img/26-pantalla-nuevo-registro.png)

*Figura 26. El formulario «Registro nuevo».*

| Tipo | Para qué |
|---|---|
| **Registro normal** | una pantalla completa |
| **Registro en ventana** | una ventana; pide **Título** |
| **Subfile (pantalla completa)** | una lista; crea el subfile y su control |
| **Subfile en ventana** | una lista en ventana |

Escriba el **Nombre** (se sugiere `REGnn`, `Wnn` o el par `WSnn`/`WCnn`). En un subfile, deje marcado **Como el CRUD: opción, registro relativo y OVERLAY** para que traiga la columna de opción y los campos de posición.

### 6.5 Agregar campos de un archivo

**Paso 1.** En **Tablas**, abra la carpeta con los PF y LF.

**Paso 2.** En **Pantallas**, pulse **Campos de un archivo…** (en la barra de arriba) o, en modo edición, **+ Campos de un archivo…** (en la barra de herramientas de edición).

![Diálogo Campos de un archivo](img/27-pantalla-campos-archivo.png)

*Figura 27. El diálogo «Campos de un archivo».*

**Paso 3.** Elija **Archivo**, **Formato** de la pantalla, **Uso** (**Entrada y salida (B)**, **Entrada (I)** o **Salida (O)**), **Etiqueta** (**Texto del campo (TEXT)**, **Encabezado de columna (COLHDG)**, **Nombre del campo** o **Sin etiqueta**), **Desde fila** y **Columna**.

**Paso 4.** Marque los campos (o **Marcar todos**).

**Paso 5.** Pulse **Agregar N campo(s)**.

Cada campo queda con `REFFLD`: hereda el largo y el tipo del archivo, y el generador de programas sabe de dónde leerlo. En un subfile, los campos de la llave se agregan además como **ocultos** (`HK01`…), que el programa usa para saber qué registro eligió el usuario.

### 6.6 Opciones 2 y 5 de un subfile: el detalle

Para que las opciones **2=Modificar** y **5=Consultar** de un subfile funcionen:

**Paso 1.** Pulse **Detalle de un archivo…**.

![Diálogo Detalle de un archivo](img/28-pantalla-detalle-archivo.png)

*Figura 28. El diálogo «Detalle de un archivo».*

**Paso 2.** Elija el **Archivo** y la **Etiqueta**. Aparece un resumen «N campos, llave: …».

**Paso 3.** Pulse **Agregar el detalle**.

Se agrega una ventana `DT01` con los campos del archivo: la llave solo se muestra, los demás se pueden modificar y se protegen en la opción 5 con `DSPATR(PR)` y un indicador (el primero libre desde el 41).

- **Si los campos no caben en una ventana**, se reparten en varias páginas `DT01`, `DT02`… con AvPág y RePág. Las páginas deben quedar **seguidas** en la pantalla.
- **Un texto de 100 o más caracteres que no cabe** ni solo en una página se ve aparte: se agrega un subfile de solo lectura y la opción «7=Ver …» a la línea de opciones del subfile.

Para un subfile existente al que le falte algo del estilo CRUD, pulse **Completar subfile**: agrega `OVERLAY`, registro relativo, página, la columna de opción y la línea «Opciones: …». No mueve nada; si no hay lugar, lo avisa.

### 6.7 Teclas y ayuda

Pulse **Teclas y ayuda** para que la pantalla tenga F1 (ayuda), F3 (salir) y F12 (volver) y para armar de nuevo los formatos `AYUDA` y `PIE` con las teclas actuales. Si ya existen y quedarían distintos, pregunta antes de reemplazarlos.

### 6.8 Guardar y enviar

**Guardar** (`Ctrl+S`), **Guardar como…**, **Enviar pantalla…** (capítulo 10). Si hay errores de validación, la aplicación pregunta antes de guardar.

---

## 7. Generar un programa desde una pantalla

Convierte una pantalla en un programa COBOL que la atiende.

**Paso 1.** Abra la pantalla (con los campos de archivo ya agregados con **Campos de un archivo…**).

**Paso 2.** Pulse **Generar programa…**.

![Diálogo Generar programa de CLIENTESD](img/29-pantalla-generar-programa.png)

*Figura 29. El diálogo «Generar programa», con el COBOL de vista previa.*

**Paso 3.** Complete:

- **Programa**: nombre del programa.
- **Generar como**: **COBOL con E/S nativa, OPM (CRTCBLPGM)**, **COBOL ILE con E/S nativa (CRTBNDCBL)**, **COBOL con SQL, OPM (CRTSQLCBL)** o **COBOL ILE con SQL (CRTSQLCBLI)**.
- **Parte por**: el formato con que arranca el programa (se propone el control del primer subfile).
- **Autor**.
- **Biblioteca de los datos** (solo con SQL).

**Paso 4.** Revise la vista previa y los avisos.

**Paso 5.** Pulse **Abrir en Programas**. El programa se abre para completarlo y compilarlo.

Qué genera:

- Un párrafo `MOSTRAR-<formato>` por formato, con su ciclo de lectura y las teclas.
- Un párrafo `TECLA-Fnn-<formato>` vacío para las teclas que no son F1, F3 ni F12.
- Para cada subfile, `CARGAR-<subfile>` y `PROCESAR-<subfile>` (lee las opciones elegidas).
- Para las opciones: la **2** y la **5** llevan la llave al detalle, lo leen y lo muestran; la **2** graba con Intro; la **5** solo consulta; la **4** elimina; la **7** (8, 9) muestra un texto largo.
- Con campos `REFFLD`: `LEER-`, `AGREGAR-` y `MODIFICAR-` por la llave del archivo.

Si la pantalla no tiene campos de archivo, el programa sale como esqueleto. Si falta un archivo, el diálogo ofrece **Buscar en la carpeta de la pantalla** y **Abrir carpeta de archivos…**.

---

## 8. Programas: editor COBOL y CL

### 8.1 Abrir y crear

![Sección Programas sin nada abierto](img/31-programas-inicio.png)

*Figura 30. La sección Programas.*

- **Abrir…**: elige una carpeta con fuentes (`QCBLSRC`, `QCLSRC`). Cada programa muestra una etiqueta con su tipo.
- **Nuevo…**: escriba el **Miembro**, elija el **Tipo** (CBL, CBLLE, SQLCBL, SQLCBLLE, CLP, CLLE, RPG, RPGLE o SQLRPGLE) y pulse **Crear**. Sale con un esqueleto. Con COBOL también puede incluir archivos (capítulo 9).
- **Programa del CRUD**: abre el programa del último CRUD (solo aparece si hay uno).
- También se abren los `.TXT` que salen de exportar un archivo fuente del IBM i. El tipo se deduce del nombre del archivo fuente (`QCBLSRC` es COBOL, `QCLSRC` es CL, `QRPGLESRC` es RPG).

RPG se puede abrir y editar, pero todavía no se compila desde la aplicación.

### 8.2 El editor

![Editor de programas con el COBOL del CRUD](img/32-programas-editor.png)

*Figura 31. El editor con un programa COBOL. A la izquierda, la estructura; el margen muestra la secuencia estilo SEU.*

- **Formato fijo de COBOL**: el margen muestra la secuencia estilo SEU (`0001.00`) sin guardarla en el texto. Hay guías en las columnas 7, 8, 12, 72 y 80.
- **Colores**: comentarios, palabras reservadas, literales, `PIC` y el SQL entre `EXEC SQL` y `END-EXEC`. En CL: comandos, parámetros, valores `*XXX`, variables `&X`, etiquetas y comentarios.
- **Estructura** (panel izquierdo): divisiones, secciones, `COPY` y párrafos (COBOL); `PGM`, variables, etiquetas y subrutinas (CL). Un clic lleva a la línea.
- **Ir a la definición**: `F12` o `Ctrl+clic` sobre el nombre en un `PERFORM`, `GO TO` o `CALLSUBR`.
- **Autocompletar**: al escribir, o con `Ctrl+Espacio`: datos de la DATA DIVISION (con nivel y PIC), párrafos, campos de las pantallas de los `COPY DDS`, palabras de COBOL y SQL. En CL: variables (al escribir `&`), etiquetas y comandos.
- **COPY DDS**: al pasar el ratón sobre `COPY DDS-C01-I OF TABLA1D` se ven los campos del formato (si esa pantalla está abierta en Pantallas o es la del CRUD).
- **Renombrar** (`F2`): cambia un dato, párrafo, variable o etiqueta en todo el programa, sin tocar comentarios ni literales. Rechaza nombres no válidos o repetidos y avisa si alguna línea pasa de la columna 72.
- **Revisión de formato** (panel derecho > **Formato**): avisa de tabuladores, líneas de más de 80 caracteres, columna 7 no válida, texto pasada la columna 72 (el compilador no lo lee) y acentos fuera de los comentarios. Un clic en un problema salta a su línea.

El botón **◂ / ▸** del panel derecho (arriba a la derecha en la Figura 31) muestra u oculta el panel de **Formato** y **Compilación**. En ventanas angostas parte cerrado y se abre solo cuando llega un listado del compilador.

### 8.3 Cambiar el tipo de un programa

Con el selector **Tipo**:

- Si el programa se generó con archivos, el texto depende del tipo (con SQL o sin él). La aplicación pregunta primero si quiere **volver a generarlo** con el nuevo tipo (los archivos pasan a E/S nativa si el tipo no tiene SQL). Si dice que no, pregunta si quiere cambiar solo el tipo, sin regenerar; en ese caso el texto puede no compilar con ese tipo.
- Si no se generó con archivos, el tipo cambia sin preguntar.

---

## 9. Programas con archivos y relaciones

Sirve para crear un programa COBOL que ya trae la lectura y escritura de varios archivos.

### 9.1 Crear el programa

**Paso 1.** En **Tablas**, abra la carpeta con los PF y LF que va a usar.

**Paso 2.** En **Programas**, pulse **Nuevo…** y elija un tipo COBOL.

**Paso 3.** Escriba el **Miembro**.

**Paso 4.** En **Archivos del programa**, marque cada archivo con su casilla **Incluir X**.

**Paso 5.** Elija el **Modo** de cada uno: **Nativo** (E/S nativa de COBOL) o **SQL**. Con CBL y CBLLE todo es nativo.

**Paso 6.** Con SQL, escriba la **Biblioteca de datos** (opcional) y el **Autor**.

**Paso 7.** Revise los avisos en **Avisos del programa** (aparecen bajo «Autor» cuando hay alguno; por ejemplo, si un archivo no es `UNIQUE`, avisa que `LEER-` con SQL fallaría si la llave se repite). En la Figura 32 no hay avisos, y **Lectura relacionada** propone una relación entre `PEDIDOS` y `CLIENTES` que todavía no está guardada.

**Paso 8.** Pulse **Crear**.

![Diálogo Nuevo programa con los archivos CLIENTES y PEDIDOS marcados](img/33-programas-nuevo.png)

*Figura 32. El diálogo «Nuevo programa» con dos archivos marcados.*

Si no hay archivos abiertos, use **Buscar en la carpeta de programas** o **Abrir carpeta de archivos…**.

Por cada archivo A el programa trae sus definiciones y los párrafos `LEER-A`, `AGREGAR-A`, `MODIFICAR-A`, `ELIMINAR-A`, `INICIAR-A` y `SIGUIENTE-A` (y `CERRAR-A` con SQL). Un lógico es de solo lectura; un físico sin llave solo agrega y recorre.

### 9.2 Relacionar archivos

Con dos o más archivos marcados aparece **Relacionar archivos…** (Figura 32).

**Paso 1.** Pulse **Relacionar archivos…**. Se abre el diagrama **Relaciones entre archivos**. Cada archivo es una caja (arrastre su encabezado para moverla) con su llave y los campos que se relacionan; **ver todos** muestra el resto. Hay una línea por pareja de archivos con la mejor relación conocida.

![Diagrama de relaciones entre CLIENTES y PEDIDOS, con la relación por CODIGO seleccionada](img/34-relaciones-diagrama.png)

*Figura 33. El diagrama. La línea «1:1 CODIGO» une PEDIDOS con CLIENTES; a la derecha, el detalle de la relación.*

**Paso 2.** Para unir otro campo: clic en un campo y después en el de otro archivo.

**Paso 3.** Un clic en la línea abre el panel **Detalle de la relación**:

- **Archivo padre**: el que ya está leído.
- **Lectura del archivo hijo**: **Un registro (1:1)** o **Varios registros (1:N)**.
- **Campos que se igualan**: agregue o quite pares.
- **Filtros**: condiciones como `TIPO = 'P'`. **Agregar filtro**.

**Paso 4.** Pulse **Guardar relación**. La relación queda guardada para todos los programas.

**Paso 5.** En **Otras relaciones entre estos archivos**, **Usar** cambia a otra alternativa.

El panel avisa lo que no cuadra: tipos distintos, un valor no numérico en un campo numérico, archivos sin ruta de acceso.

### 9.3 Lectura relacionada

Bajo la lista de archivos, **Lectura relacionada** muestra las relaciones guardadas entre los archivos marcados. Cada una tiene su casilla. Con el archivo padre cargado, cada relación marcada lee el hijo:

- Un registro con la llave completa: `LEE-B-DE-A`.
- Varios: `INI-B-DE-A` y `SIG-B-DE-A` (y `CER-B-DE-A` con SQL).
- El programa trae `RECORRER-RELACIONES`, que lee cada archivo raíz completo y, por cada registro, los relacionados uno dentro de otro, con un comentario «Procese aqui» en cada nivel.

Por defecto se marca una sola relación por pareja (la más usada). Las **Relaciones sin guardar** se listan aparte con un botón **Guardar**; hasta guardarlas no se generan.

### 9.4 Volver a generar un programa

Un programa creado así recuerda cómo se generó. Con el programa abierto, pulse **Archivos y relaciones…**:

**Paso 1.** Cambie los archivos, los modos o las relaciones.

**Paso 2.** Pulse **Regenerar** y confirme. **Se pierde lo que el programa tiene ahora, incluidos los cambios hechos a mano.**

Si algún archivo no está abierto en Tablas, el diálogo lo dice y no deja regenerar.

---

## 10. Enviar y compilar en el IBM i

Funciona igual para pantallas, tablas, programas y CRUD. Requiere haber configurado la **Conexión** (capítulo 2).

### 10.1 Enviar

**Paso 1.** Pulse el botón de envío de la sección: **Enviar pantalla…**, **Enviar archivo…**, **Enviar programa…**, o los del CRUD (**Enviar el CRUD…**, **Enviar pantalla…**, **Enviar programa…**, **Enviar los dos…**).

**Paso 2.** En el diálogo **Enviar al AS400** (Figura 11), cada fuente tiene una casilla para incluirlo, su miembro, su tipo y su archivo fuente. Desmarque lo que no quiera enviar.

**Paso 3.** Escriba la **Biblioteca fuente**.

**Paso 4.** Opciones:

- **Compilar después de enviar**: si está marcada, pide la **Biblioteca de compilación** (donde queda el objeto) y **Otras bibliotecas** (por ejemplo, donde está la tabla).
- **Reemplazar el objeto si ya existe**.
- **Crear el archivo fuente si no existe**.
- **Guardar también una copia de los fuentes en mi equipo**.

**Paso 5.** Pulse **Enviar y compilar** (o **Enviar**, si no compila).

Recuerde:

- Para un archivo físico (PF), «reemplazar» **borra el archivo con todos sus datos** y lo crea de nuevo. La aplicación pregunta antes.
- Los esqueletos de ayuda de un CRUD vienen sin marcar.
- Todo lo que usa SQL se compila con `COMMIT(*NONE)`.
- El desplegable **Comandos de compilación** muestra los comandos exactos que se ejecutarán.

Comandos que se usan según el fuente:

| Fuente | Comando |
|---|---|
| Pantalla | `CRTDSPF` |
| Archivo físico o lógico | `CRTPF` y `CRTLF` |
| Script SQL | `RUNSQLSTM` |
| COBOL con SQL | `CRTSQLCBL` (OPM) o `CRTSQLCBLI` (ILE) |
| CL | `CRTCLPGM` (CLP) o `CRTBNDCL` (CLLE) |

### 10.2 Leer el resultado

Cada fuente muestra ✔ (bien) o ✖ (con errores) y la lista de pasos.

- **Listado del compilador**: el listado de la compilación. En **Programas**, los mensajes del compilador aparecen en el panel derecho, sección **Compilación**, con su identificador y gravedad. **Un clic en un mensaje lleva a su línea**, que también se marca en el editor.
- Gravedad menor a 10 es información, de 10 a 29 es aviso (el compilador lo acepta) y 30 o más es error.
- Si la compilación falla y **no hay listado**, la aplicación explica por qué falló cada copia de spool y luego muestra los **Mensajes del registro del trabajo (n)**: lo que el sistema escribió desde que se pidió el comando de compilación hasta el mensaje final (por ejemplo `LBL9001`). Estos mensajes no tienen línea.
- Si el compilador no dejó un listado nuevo, la aplicación **no** muestra el de una compilación anterior y lo avisa.
- Si el programa no corresponde a la pantalla (un campo o indicador que el programa usa y la pantalla no tiene), el diálogo muestra «El programa no corresponde a la pantalla (N diferencias): no va a compilar» y pide confirmar. La solución es generar el CRUD de nuevo.

### 10.3 Corregir y reenviar

**Paso 1.** Corrija el fuente en el editor.

**Paso 2.** Pulse **Enviar programa…** de nuevo. Los mensajes anteriores se reemplazan por los de la nueva compilación.

---

## 11. Traer fuentes del IBM i

**Paso 1.** Pulse **Traer del AS400…** (en cualquier sección; propone el archivo fuente que corresponde: `QDSPSRC`, `QDDSSRC` o `QCBLSRC`).

![Diálogo Traer fuentes del AS400 con biblioteca y archivo fuente](img/21-traer-dialogo.png)

*Figura 34. El diálogo «Traer fuentes del AS400».*

**Paso 2.** Escriba **Biblioteca** y **Archivo fuente** y pulse **Listar**.

**Paso 3.** Aparece la lista de miembros con **Miembro**, **Tipo**, **Texto** y **Último cambio**. Use **Filtrar miembros** (por nombre, tipo o texto) y **Marcar los visibles** o **Quitar marcas**.

**Paso 4.** Marque los miembros que quiere.

**Paso 5.** Opcional: marque **Reemplazar los que ya existen en la carpeta (queda una copia .bak)**. Sin marcar, los que ya existen se omiten.

**Paso 6.** Pulse **Traer los marcados (n)…** y elija la carpeta donde dejarlos.

**Paso 7.** Al terminar, la aplicación muestra cuántos se guardaron. Pulse **Abrir la carpeta en Pantallas**, **… en Tablas** o **… en Programas** para verlos.

La extensión local sale del tipo del miembro en minúsculas (`DSPF` es `.dspf`, `SQLCBLLE` es `.sqlcblle`). Si el servidor no deja leer el tipo, se deduce del contenido, lo que puede equivocarse en un miembro atípico. Un miembro que falla no detiene a los demás.

---

## 12. Guardar, eliminar y otras funciones comunes

### 12.1 Guardar

- **Guardar** (`Ctrl+S`) escribe en el archivo del que se abrió. Si es nuevo, pide dónde dejarlo. Está desactivado mientras no hay cambios.
- **Guardar como…** (`Ctrl+Mayús+S`) siempre pide la ruta; desde ese momento el archivo actual es el nuevo.
- La primera vez que se sobrescribe un archivo existente se deja una copia `NOMBRE.EXT.bak` con el original. Importante para fuentes exportados de SDA: el DDS se regenera y no conserva sus comentarios `A*%%TS`.
- Se escribe en Windows-1252 con saltos de línea CRLF, como los fuentes de origen.
- La aplicación solo sobrescribe archivos que ella abrió o guardó. Si quiere escribir en otro lugar, use **Guardar como…**.

### 12.2 Eliminar un fuente

**Paso 1.** Pase el mouse sobre una fila de la lista y pulse la **✕** (se ve en la fila seleccionada de la Figura 12).

**Paso 2.** Confirme. El archivo va a la **papelera de Windows** (se puede recuperar). No se hace nada en el IBM i.

**Paso 3.** Si el archivo está abierto, la aplicación lo cierra y avisa que los cambios sin guardar se pierden.

### 12.3 Carpetas al día

Las listas de Pantallas, Tablas y Programas se actualizan solas cuando cambia un archivo de la carpeta abierta, aunque se copie o borre desde el Explorador.

### 12.4 Ayuda

**Ayuda > Acerca de AppISERIES**, **Desarrollado por** y **Referencias de COBOL** abren una ventana con tres pestañas (Figura 2). **Repositorio en GitHub** abre el navegador.

---

## 13. Mensajes y errores frecuentes

### Conexión y envío

| Mensaje | Causa y solución |
|---|---|
| *Falta la conexión.* / *Primero configura la conexión: servidor, usuario y contraseña.* | falta configurar. Pulse **Configurarla** o **Conexión** |
| **Guardar y probar** falla en **Conexión** | servidor, puerto o firewall incorrectos, o el servidor FTP no está iniciado |
| Falla por contraseña | usuario o contraseña incorrectos |
| **Comandos remotos (RCMD)** con aviso | el servidor no acepta comandos. Se puede enviar y traer, pero **no compilar**. Pida habilitarlo |
| *Marca al menos un fuente para enviar.* | todas las casillas están desmarcadas |
| *Falta la biblioteca o no es válida (máximo 10 caracteres: A-Z, 0-9, $ # @ _)* | un nombre de biblioteca, archivo o miembro no cumple las reglas |
| *los programas RPG todavía no se compilan desde la aplicación* | RPG solo se edita; compílelo en el IBM i |

### Compilación

| Mensaje o código | Causa y solución |
|---|---|
| **LBL1326** | el programa usa un campo, formato o indicador que la pantalla no tiene: programa y pantalla de generaciones distintas. Genere el CRUD de nuevo y envíe los dos |
| **LBL1236** | copia de entrada vacía. Genere el programa de nuevo con la versión actual |
| **CPD7554** (`EDTCDE`) | `EDTCDE` en un campo de tipo `S`: use tipo `Y` o en blanco |
| **CPD7812** | un campo del control del subfile debajo de las filas de la página. Use **Completar subfile**, que pone los mensajes en un formato aparte |
| **CPD8186** (y por arrastre **CPD5238**) | con `SFLEND(*SCRBAR)`, un campo del subfile llega al borde derecho. A pantalla completa debe terminar en la columna 77 o antes |
| **LBL9001** («El programa no se ha creado») | mire los mensajes anteriores del listado o del registro del trabajo: explican el motivo |
| El precompilador SQL falla y el COBOL no se compila | con errores SQL graves solo se trae `QSYSPRT`. Corrija el SQL primero |

### Editor y generación

| Mensaje | Causa y solución |
|---|---|
| *El archivo X no está abierto en Tablas: no se genera su acceso.* | abra la carpeta con los PF y LF en **Tablas** |
| *La pantalla no tiene INDARA* | el programa no maneja indicadores. Agregue `INDARA` a la pantalla |
| *La pantalla no tiene F1, F3, F12…* | pulse **Teclas y ayuda** |
| *no tiene como entrada todos los campos de la llave* | el formato no permite leer por la llave; agregue los campos de la llave como entrada |
| *El campo X ocupa N filas y no cabe en una página* | un campo demasiado largo. Márquelo como **Texto largo (subfile)** o quítelo del detalle |
| *El detalle necesita más de 9 páginas* | quite campos del detalle o use 132 columnas |
| Una línea de COBOL pasa de la columna 72 | el compilador no lee lo que sigue. Acórtela o continúela en otra línea |

### Casos particulares

- **«Enter» no graba en el detalle del CRUD:** es a propósito; se graba con F9.
- **La lista no muestra todos los registros:** carga hasta 500. Use **Posicionar** para llegar a los demás.
- **Perdí cambios al regenerar un programa:** regenerar reemplaza el texto. Las copias `.bak` solo se hacen al guardar sobre un archivo existente.

---

## 14. Glosario

| Término | Significado |
|---|---|
| **DSPF** | archivo de pantalla (Display File) del IBM i |
| **DDS** | lenguaje con que se describen pantallas y archivos |
| **PF / LF** | archivo físico (datos) / lógico (vista o índice) |
| **Formato (registro)** | cada pantalla o parte de una pantalla dentro de un DSPF |
| **Subfile** | lista de filas en una pantalla; su **control** (`SFLCTL`) lo maneja |
| **CRUD** | mantenedor: Crear, Leer, Modificar y Eliminar (Create, Read, Update, Delete) |
| **REFFLD** | un campo que hereda su definición de un campo de un archivo |
| **INDARA** | los indicadores van en un área aparte, no en las posiciones de la pantalla |
| **CNTFLD** | un campo de texto largo que se parte en varias filas |
| **ROLLUP / ROLLDOWN** | AvPág y RePág |
| **RRN** | número relativo de registro: la posición de la fila en el archivo |
| **OPM / ILE** | modelos de programa del IBM i: original y de ambiente integrado de lenguaje |
| **Spool / listado** | donde el compilador deja su informe |
| **RCMD** | comandos CL enviados por FTP |
| **FTPS** | FTP cifrado |
| **Biblioteca** | contenedor de objetos del IBM i |
| **Miembro** | un fuente dentro de un archivo fuente |
| **Registro del trabajo** | el *job log*: mensajes del trabajo que compiló |

# AppISERIES: manual de instalación

Versión del manual: para AppISERIES 0.1.0 con Electron 45.

AppISERIES es una aplicación de escritorio para Windows que genera pantallas (DSPF), archivos (PF/LF), programas COBOL y mantenedores (CRUD) para IBM i (AS/400), y los envía y compila por FTP.

Este manual tiene tres partes:

1. [Instalar con el instalador](#1-instalar-con-el-instalador) (lo normal para un usuario).
2. [Ejecutar desde el código fuente](#2-ejecutar-desde-el-código-fuente) (para desarrollo y para generar el instalador).
3. [Preparar el IBM i y probar la conexión](#3-preparar-el-ibm-i-y-probar-la-conexión) (se necesita en ambos casos).

Al final hay una lista de [problemas frecuentes](#5-problemas-frecuentes).

---

## 0. Requisitos

### En el computador del usuario

| Elemento | Requisito |
|---|---|
| Sistema operativo | Windows 10 u 11, 64 bits |
| Espacio en disco | el instalador pesa unos 130 MB; instalada ocupa varios cientos de MB (deje al menos 1 GB libre) |
| Pantalla | 1280 x 800 como mínimo recomendado (la ventana admite 900 x 600) |
| Red | acceso al servidor IBM i por el puerto FTP (21 por defecto, o el de FTPS) |
| Internet | no hace falta para usar la aplicación; Monaco y todos los recursos vienen incluidos |

### Para ejecutar desde el código fuente (solo desarrolladores)

| Elemento | Requisito |
|---|---|
| Node.js | 20 o superior (probado con 22) |
| npm | el que trae Node.js |
| Internet | la primera vez, para `npm install` y para que Electron 45 descargue su binario |
| Para generar el instalador | Windows con el **Modo desarrollador** activado, o una terminal de administrador (ver [sección 2.5](#25-generar-el-instalador)) |

### En el IBM i

Ver [la sección 3](#3-preparar-el-ibm-i-y-probar-la-conexión).

---

## 1. Instalar con el instalador

El instalador se llama `app-iseries Setup 0.1.0.exe` y queda en la carpeta `dist` cuando se genera (ver [2.5](#25-generar-el-instalador)).

### 1.1 Instalar

1. Copie `app-iseries Setup 0.1.0.exe` al computador.
2. Haga doble clic en el archivo.
3. Si Windows muestra **«Windows protegió su PC»** (SmartScreen), pulse **Más información** y después **Ejecutar de todas formas**. Esto ocurre porque el instalador todavía no está firmado digitalmente.
4. Espere a que termine. El instalador no hace preguntas: instala solo para el usuario actual (no pide permisos de administrador) y abre la aplicación al terminar.
5. Se crea un acceso directo en el escritorio y otro en el menú Inicio, con el nombre `app-iseries`.

### 1.2 Primera ejecución

1. Abra la aplicación. Se ve la ventana **AppISERIES - Generador para IBM i** con tres pestañas arriba: **Pantallas**, **Tablas** y **Programas**.
2. Configure la conexión al IBM i (ver [4. Configurar la conexión](#4-configurar-la-conexión-en-la-aplicación)).

### 1.3 Dónde guarda sus datos

La aplicación guarda sus datos en la carpeta del usuario, no junto al programa:

```
%APPDATA%\app-iseries\
```

(por ejemplo `C:\Users\SuUsuario\AppData\Roaming\app-iseries`). Ahí quedan:

| Archivo | Contenido |
|---|---|
| `conexion-as400.json` | servidor, puerto, usuario y destino (bibliotecas y archivos fuente). La contraseña va **cifrada** con el sistema de Windows y nunca en claro |
| `relaciones.json` | relaciones entre archivos guardadas |
| `generaciones.json` | cómo se generó cada programa con archivos (para poder regenerarlo) |
| `ultima-carpeta.json` | última carpeta usada en los diálogos de abrir y guardar |

Además, la aplicación recuerda en su perfil interno (carpeta `Local Storage` dentro de la misma ruta) las opciones del CRUD de cada tabla, las teclas y el autor.

**Respaldo:** para pasar la configuración a otro computador, copie esa carpeta. La contraseña cifrada **no** se puede leer en otro equipo ni en otro usuario de Windows: habrá que escribirla de nuevo.

### 1.4 Actualizar

1. Cierre la aplicación.
2. Ejecute el instalador de la versión nueva. Reemplaza a la anterior y conserva los datos.

### 1.5 Desinstalar

1. **Configuración de Windows > Aplicaciones > Aplicaciones instaladas**.
2. Busque `app-iseries` y elija **Desinstalar**.
3. Los datos de `%APPDATA%\app-iseries` no se borran. Elimine esa carpeta a mano si quiere quitar también la configuración.

---

## 2. Ejecutar desde el código fuente

Úselo si va a modificar la aplicación o a generar el instalador.

### 2.1 Obtener el código

Copie la carpeta del proyecto (por ejemplo `AppISERIES`) al computador, o clónela con git. Las carpetas con fuentes reales del IBM i (`QCBLSRC`, `QDDSSRC`, `QDSPSRC`, `Fuentes Generador`) **no** forman parte del repositorio: están en `.gitignore` y son opcionales. Sin ellas, las pruebas que las usan se saltan solas o fallan, según la prueba.

### 2.2 Instalar las dependencias

Abra PowerShell en la carpeta del proyecto y ejecute:

```powershell
npm install
```

Qué esperar:

- Instala unos 560 paquetes. Puede mostrar avisos de vulnerabilidades (`npm audit`): son de herramientas de desarrollo y no afectan a la aplicación instalada.
- **Electron 45 ya no baja su binario durante `npm install`.** Lo descarga la primera vez que se ejecuta la aplicación (necesita internet y tarda uno o dos minutos).

**Si `npm install` falla con `ENOENT ... cmd.exe;...`:** la variable de entorno `ComSpec` está mal definida (contiene dos rutas unidas con `;`). Use esto en la misma ventana de PowerShell:

```powershell
$env:ComSpec = "C:\Windows\System32\cmd.exe"
npm install
```

La solución definitiva es corregir `ComSpec` en **Variables de entorno del sistema** para que valga exactamente `C:\Windows\System32\cmd.exe`.

### 2.3 Ejecutar la aplicación

Hay tres formas:

| Forma | Comando o acción | Para qué |
|---|---|---|
| Acceso directo | doble clic en `AppISERIES.lnk` | uso normal desde el código: compila (unos 2 segundos) y abre la ventana |
| Compilar y abrir | `npm run iniciar` | lo mismo, desde la terminal |
| Desarrollo | `npm run electron:dev` | recarga sola al guardar cambios en el código; la consola debe quedar abierta |

Notas:

- `AppISERIES.lnk` llama a `cmd.exe` directamente y evita el problema de `ComSpec`. Si se pierde, ejecute `Crear acceso directo.vbs` con doble clic: lo vuelve a crear y ofrece ponerlo en el escritorio.
- Los `.bat` (`Iniciar AppISERIES.bat` e `Iniciar AppISERIES (desarrollo).bat`) no se abren con doble clic en un equipo con `ComSpec` dañado. En ese caso use `cmd /c "Iniciar AppISERIES.bat"`.
- El `.bat` comprueba que Node.js esté instalado y, si faltan las dependencias, las instala solo.

### 2.4 Probar el código

```powershell
npm run typecheck     # revisa los tipos de TypeScript
npm test              # ejecuta las pruebas una vez (60 archivos, unas 1570 pruebas)
```

Las dos deben terminar sin errores.

### 2.5 Generar el instalador

1. Active el **Modo desarrollador** de Windows: **Configuración > Privacidad y seguridad > Para programadores > Modo desarrollador**. Sin él, `electron-builder` falla al extraer `winCodeSign` con el error *«El cliente no dispone de un privilegio requerido»* (necesita crear enlaces simbólicos). Alternativa: ejecutar PowerShell como administrador.
2. En la carpeta del proyecto ejecute:

   ```powershell
   npm run build
   ```

   Esto revisa los tipos, compila la aplicación con Vite y arma el instalador con `electron-builder`. Tarda unos tres minutos la primera vez.
3. Al terminar, en la carpeta `dist` quedan:
   - `app-iseries Setup 0.1.0.exe`: el instalador (unos 130 MB).
   - `app-iseries Setup 0.1.0.exe.blockmap` y `latest.yml`: archivos para actualizaciones automáticas, que hoy no se usan.
   - `win-unpacked\`: la aplicación sin instalar, útil para probar rápido (`win-unpacked\app-iseries.exe`).

Importante:

- **`vite build` vacía la carpeta `dist`.** Si ejecuta `vite build` suelto, el instalador anterior desaparece. `npm run build` lo regenera.
- Para probar solo el empaquetado sin crear el instalador: `node .\node_modules\electron-builder\cli.js --dir`.
- El instalador sale **sin firma digital** y con los valores por defecto de `electron-builder` (nombre `app-iseries`, sin identificador propio). Antes de distribuirlo conviene definir nombre comercial, icono, identificador de la aplicación y firma. Eso queda para la etapa de licenciamiento y distribución.

---

## 3. Preparar el IBM i y probar la conexión

La aplicación se conecta por **FTP** (puerto 21 por defecto) o **FTPS**. No instala nada en el IBM i.

### 3.1 Lo que debe existir en el IBM i

| Elemento | Detalle |
|---|---|
| Servidor FTP activo | `STRTCPSVR SERVER(*FTP)`, accesible desde el computador (sin firewall que bloquee el puerto) |
| Usuario | un perfil con contraseña y permiso para conectarse por FTP |
| Comandos remotos | el servidor FTP debe aceptar `RCMD` (comandos CL por FTP). Hace falta para **compilar**, crear archivos fuente y traer el tipo de los miembros. Sin `RCMD` se pueden enviar y traer fuentes, pero no compilar |
| Compiladores | los que use: `CRTDSPF`, `CRTPF`, `CRTLF`, `RUNSQLSTM`, `CRTSQLCBL` y `CRTSQLCBLI` (COBOL con SQL), `CRTCLPGM` y `CRTBNDCL`. Los programas con SQL necesitan el precompilador SQL instalado |
| Bibliotecas | una para los **fuentes** y otra para los **objetos** compilados. El usuario debe poder escribir en ambas |
| Archivos fuente | `QDSPSRC`, `QDDSSRC`, `QSQLSRC`, `QCBLSRC`, `QCLSRC`. Si no existen, la aplicación puede crearlos (casilla «Crear el archivo fuente si no existe» al enviar) |

Todo lo que usa SQL se compila con `COMMIT(*NONE)`; no hace falta que las tablas estén en journal.

### 3.2 Seguridad de la conexión

- Con **FTP simple** la contraseña y los fuentes viajan sin cifrar por la red. Úselo solo en una red interna de confianza.
- Con **FTP seguro (FTPS)** todo va cifrado. El servidor debe tener FTPS configurado.

---

## 4. Configurar la conexión en la aplicación

1. Pulse el botón **Conexión** de la barra superior (aparece en las tres secciones).
2. Complete:
   - **Servidor**: nombre o dirección IP del IBM i.
   - **Puerto**: 21 por defecto.
   - **Usuario**: perfil del IBM i (máximo 10 caracteres).
   - **Contraseña**.
   - **FTP seguro (FTPS)**: márquelo si el servidor lo admite.
3. Pulse **Guardar y probar**. La aplicación muestra una lista de pasos:
   - **Conexión**: llegó al servidor y la contraseña es correcta.
   - **Sistema**: datos del servidor.
   - **Comandos remotos (RCMD)**: el servidor deja ejecutar comandos. Si este paso falla o sale como aviso, no podrá compilar.
4. Pulse **Cerrar**.

Más datos:

- La contraseña se guarda cifrada con el sistema de Windows y no vuelve a mostrarse. Para cambiarla, escriba otra. Para eliminarla, pulse **Borrar contraseña**.
- Si el equipo no puede cifrar, la aplicación avisa: *«Este equipo no puede cifrar la contraseña: se conserva solo mientras la aplicación esté abierta»*.
- La primera vez que envíe un fuente se le pedirá la **biblioteca y el archivo fuente** destino y la **biblioteca de compilación**. Quedan recordadas para la próxima.

### Comprobación final

La instalación está bien si:

1. La aplicación abre y muestra las pestañas Pantallas, Tablas y Programas.
2. **Guardar y probar** muestra «Conexión» correcta.
3. Desde **Programas > Nuevo…** puede crear un programa y **Enviar programa…** lo deja en el IBM i.

---

## 5. Problemas frecuentes

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `npm install` o `npx` fallan con `ENOENT ... cmd.exe;...` | `ComSpec` mal definido | `$env:ComSpec = "C:\Windows\System32\cmd.exe"` en esa ventana, y corregirlo en las variables de entorno del sistema |
| Los `.bat` no se abren con doble clic | el mismo problema | usar `AppISERIES.lnk` o `cmd /c "Iniciar AppISERIES.bat"` |
| Al ejecutar por primera vez dice «Downloading Electron binary» y espera | Electron 45 baja su binario al primer arranque | esperar uno o dos minutos con internet |
| SmartScreen bloquea el instalador | instalador sin firma | **Más información > Ejecutar de todas formas** |
| `electron-builder` falla con «El cliente no dispone de un privilegio requerido» | falta permiso para enlaces simbólicos | activar el Modo desarrollador de Windows o usar una terminal de administrador |
| `electron-builder` falla con «The process cannot access the file ... electron.exe» | una copia de la aplicación empaquetada sigue abierta, o el antivirus u OneDrive tienen el archivo tomado | cerrar `app-iseries.exe` desde el Administrador de tareas y repetir |
| «Guardar y probar» falla en Conexión | servidor, puerto o firewall | probar con `ftp servidor` desde una terminal; revisar que el servidor FTP esté iniciado |
| «Guardar y probar» falla por contraseña | usuario o contraseña incorrectos, o perfil sin acceso FTP | revisar el perfil en el IBM i |
| El paso «Comandos remotos (RCMD)» sale con aviso | el servidor no acepta `RCMD` | pedir al administrador que lo habilite; sin él no se compila |
| «Este equipo no puede cifrar la contraseña» | Windows no pudo usar su almacén de claves | la contraseña se pide cada vez que se abre la aplicación |
| La contraseña guardada ya no se lee | se copió la configuración de otro equipo o usuario | escribir la contraseña de nuevo |
| La ventana abre en blanco | falta compilar (en modo código fuente) | ejecutar `npm run iniciar` o usar `AppISERIES.lnk` |
| El editor de programas muestra un cuadro de texto simple | Monaco no pudo cargarse | cerrar y abrir de nuevo; si sigue, reinstalar |
| El diálogo de abrir carpeta parte en una carpeta distinta | la aplicación recuerda la última carpeta elegida | navegar a la que necesite; queda recordada |

Si el problema no está en la tabla, anote el mensaje exacto y el paso en que ocurre, y revise el [manual de usuario](manual-usuario.md).

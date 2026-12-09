# AppISERIES: propuesta de instalador y licenciamiento

Estado: **borrador para decidir**. No hay nada implementado. Este documento ordena las opciones y propone un camino, para que cuando termine el desarrollo solo falte elegir.

## 1. Lo que se quiere lograr

- Un **instalador** profesional para Windows.
- Una **llave de activación**.
- Un **período de prueba de 30 días**.
- **Licenciar** el producto para venderlo.

Condiciones propias de este producto:

- Los clientes son equipos de IBM i (bancos, seguros, retail). Muchos trabajan en **redes cerradas, sin internet** en el computador de desarrollo. Por eso conviene que la licencia se pueda validar **sin conexión**.
- La aplicación es Electron: su código JavaScript viaja dentro del instalador y se puede leer. **Ninguna protección es infalible.** El objetivo realista es que el cliente honesto compre sin fricción y que copiar la licencia sea más trabajo que pagarla.

## 2. Cosas que hay que resolver antes (no son técnicas)

| Tema | Por qué importa | Qué hacer |
|---|---|---|
| `package.json` dice `"license": "MIT"` | MIT permite que cualquiera copie y revenda el código | cambiar a `"UNLICENSED"` o a una licencia propia antes de distribuir |
| Repositorio de GitHub | si el código está público, cualquiera puede quitar las comprobaciones de licencia | mantener el repositorio **privado**. El menú Ayuda abre hoy la lista de repositorios del autor (`src/core/acerca.ts`): revisar qué enlace queda |
| Contrato de uso (EULA) | define qué compra el cliente: número de equipos, plazo, soporte, responsabilidad | redactarlo con un abogado; el instalador puede mostrarlo y exigir aceptarlo |
| Licencias de terceros | Electron, React, Monaco, `basic-ftp` e `iconv-lite` son de licencias permisivas (MIT y similares) y permiten uso comercial, pero exigen conservar sus avisos | incluir un archivo de licencias de terceros; Electron ya trae las suyas |
| Cómo se cobra | impuestos, factura, medios de pago, país del cliente | decidir el canal (ver sección 6) |
| Marca y nombre | hoy el instalador se llama `app-iseries` y sin icono propio | definir nombre comercial, icono y dominio |

## 3. Modelo de licencia: preguntas para decidir

1. **¿Qué se vende?** Perpetua (se paga una vez), suscripción anual, o ambas.
2. **¿Por qué unidad?** Por usuario, por equipo, o licencia de empresa (sitio).
3. **¿Cuántos equipos por llave?** Por ejemplo, 1 equipo y poder moverla un par de veces.
4. **¿Qué pasa al vencer el trial o la licencia?**
   - Opción A: la aplicación **deja de abrirse** (dura, molesta al cliente).
   - Opción B: **modo solo lectura**: se pueden abrir y ver fuentes, pero no generar, guardar ni enviar al IBM i. *(Recomendada: el cliente no pierde su trabajo y siente la presión de comprar.)*
   - Opción C: sigue funcionando con un aviso. (No protege nada.)
5. **¿Hay ediciones?** Por ejemplo, una básica (Pantallas y Tablas) y una completa (CRUD y programas con archivos). Se pueden codificar en la llave.
6. **¿Hay período de gracia** después del vencimiento (por ejemplo 7 días)?
7. **¿Hay llaves de evaluación extendidas** que usted entrega a mano a un cliente (por ejemplo, 60 días)?

## 4. Diseño técnico propuesto

### 4.1 Licencia firmada, validada sin conexión

La licencia es un texto corto con los datos del cliente y una **firma digital** que solo usted puede crear.

```
payload: { cliente, edición, equipos, emitida, vence, características }
firma:   Ed25519(payload, clave privada)
llave:   base32(payload + firma)   →   XXXX-XXXX-XXXX-XXXX-...
```

- La **clave privada** queda solo con usted, en un programa aparte («generador de llaves») que no se distribuye.
- La aplicación lleva la **clave pública** y verifica la firma. Sin la privada, nadie puede fabricar una llave válida ni cambiar la fecha de vencimiento.
- Funciona sin internet. Node trae Ed25519 en `node:crypto`, sin dependencias nuevas.
- Para atarla a un equipo: el payload incluye una huella del equipo (hash del `MachineGuid` de Windows) y la aplicación comprueba que coincida. La llave se emite después de que el cliente envía su huella (un código corto que la aplicación muestra en **Ayuda > Activar licencia…**).

### 4.2 El trial de 30 días

- **Primera ejecución:** la aplicación guarda la fecha de inicio.
- **Dónde:** en **más de un lugar** (un archivo en los datos del usuario y una clave del registro de Windows, por ejemplo), firmados o con un código de integridad, para que no se pueda reiniciar el plazo borrando un solo archivo.
- **Reloj:** guarda también la última fecha vista; si la fecha del sistema retrocede, el trial se considera agotado.
- **Aviso:** una franja en la parte alta de la ventana: «Prueba: quedan N días. Activar licencia».
- **Límite honesto:** quien reinstale Windows o use una máquina virtual nueva puede reiniciar un trial local. Si eso importa, hay que pasar a activación en línea (sección 4.4).

### 4.3 Dónde se comprueba en el código

El proyecto ya separa el núcleo de la interfaz, y eso ayuda:

| Pieza | Ubicación propuesta | Qué hace |
|---|---|---|
| Lógica pura: firma, vencimiento, estado (trial, activa, vencida) | `src/core/licencia/` | sin acceso a archivos, con pruebas de Vitest |
| Almacenamiento, huella de equipo, reloj | `electron/main/licencia.ts` | solo en el proceso principal; la interfaz no puede escribir su propio estado |
| Canal con la interfaz | IPC `licencia:estado`, `licencia:activar` | la interfaz solo pregunta y muestra |
| Interfaz | diálogo **Activar licencia…**, franja de trial | en el menú **Ayuda** y en la barra |
| Puntos de control | acciones que modifican o envían: **Generar CRUD…**, **Generar programa…**, **Enviar…**, **Guardar…** | el proceso principal rechaza la operación si la licencia no está vigente |

Regla importante: **la comprobación que cuenta debe estar en el proceso principal** (por ejemplo, el IPC que escribe archivos o abre la conexión FTP), no solo en la interfaz, porque la interfaz es lo más fácil de alterar. Conviene repetir la verificación en varios puntos, no en uno solo que se pueda quitar.

### 4.4 Activación en línea (opcional, fase 2)

Un servidor pequeño que:

- Emite llaves atadas al equipo cuando el cliente activa.
- Registra cuántos equipos usa cada llave.
- Permite **revocar** una llave (por falta de pago o devolución).
- Entrega la **licencia de evaluación** atada a la huella del equipo, de modo que reinstalar no reinicie el trial.

Cuesta más (alojamiento, mantenimiento, privacidad) y excluye a clientes sin internet, salvo que se ofrezca también activación manual (el cliente envía un código y usted devuelve la llave).

### 4.5 Endurecer la aplicación

Todo esto sube el costo de copiar, pero no lo hace imposible:

- **Electron Fuses**: apagar `RunAsNode`, activar `OnlyLoadAppFromAsar` y `EnableEmbeddedAsarIntegrityValidation`, para que no se pueda reemplazar el código empaquetado.
- Compilar el proceso principal a **bytecode de V8** o ofuscarlo, para ocultar dónde está la comprobación.
- **Firma de código (Authenticode)** del instalador y del `.exe`, para que Windows no muestre «editor desconocido» ni SmartScreen. Requiere comprar un certificado a una autoridad certificadora (los certificados con validación extendida dan mejor reputación inicial).
- No poner la clave privada ni nada secreto en el repositorio.

## 5. El instalador

Hoy `npm run build` genera `app-iseries Setup 0.1.0.exe` con valores por defecto. Antes de entregarlo hay que definir:

| Decisión | Hoy | Propuesta |
|---|---|---|
| Nombre del producto | `app-iseries` | `AppISERIES` (`productName`) |
| Identificador | sin definir | uno propio, por ejemplo `cl.suempresa.appiseries` (`appId`) |
| Icono | el de Electron | icono propio (`.ico`) |
| Instalación | por usuario, sin preguntas | elegir entre por usuario y por equipo con asistente (Siguiente, carpeta, accesos directos, aceptar el contrato) |
| Contrato | no se muestra | mostrar la EULA y exigir aceptarla |
| Versión | 0.1.0 | numeración semántica; el trial y la licencia pueden depender de la versión mayor |
| Actualizaciones | manuales | `electron-updater` con un sitio donde publicar (requiere alojar los archivos y firmar) |
| Firma | sin firma | firmado |
| Carpeta de datos | `%APPDATA%\app-iseries` | si cambia el nombre, migrar los datos del cliente (conexión, relaciones, generaciones) |

## 6. Cómo cobrar y entregar la llave

| Canal | Ventajas | Desventajas |
|---|---|---|
| **Manual** (usted emite la llave tras facturar) | sin costo ni dependencias; sirve para pocos clientes corporativos | no escala; depende de usted |
| **Plataforma que vende y genera llaves** (por ejemplo Lemon Squeezy, Paddle, Gumroad o servicios de licencias como Keygen o LicenseSpring) | cobra, calcula impuestos, entrega la llave, a veces gestiona activaciones | comisión por venta; dependencia de un tercero; revisar condiciones y precios actuales antes de elegir |
| **Servidor propio + pasarela de pago** | control total | usted opera todo, incluido el cumplimiento tributario |

Para vender a empresas, el canal manual con factura suele ser suficiente al comienzo. Conviene decidirlo después de saber el precio y el país de los primeros clientes.

## 7. Camino recomendado

**Fase 1: lo mínimo vendible (sin servidor).**

1. Cambiar `license` en `package.json` y mantener el repositorio privado.
2. Módulo de licencia: firma Ed25519, trial de 30 días con almacenamiento redundante y control de reloj, modo solo lectura al vencer.
3. Diálogo **Activar licencia…**, franja de trial y estado en **Ayuda > Acerca de**.
4. Programa aparte para emitir llaves (en un repositorio privado distinto).
5. Instalador con nombre, icono, EULA y firma de código.
6. Fuses de Electron y control de integridad.
7. Pruebas automáticas del módulo de licencia (firma válida, firma alterada, vencida, reloj atrasado, equipo distinto).

**Fase 2: si el negocio lo pide.**

- Activación en línea y revocación.
- Suscripciones con renovación automática.
- Actualizaciones automáticas.
- Venta en línea con entrega automática de la llave.

## 8. Lo que necesito que decida

1. Perpetua, suscripción o ambas, y por usuario, equipo o empresa.
2. Cuántos equipos por llave.
3. Qué pasa al vencer: solo lectura (recomendada), bloqueo total o aviso.
4. Si hay ediciones con distintas funciones.
5. Si los clientes tienen internet en el equipo donde se instala (define si basta la fase 1).
6. Nombre comercial definitivo, icono y quién figura como titular de la licencia.
7. País y forma de cobro de los primeros clientes.
8. Si el repositorio de GitHub es o será público.

Con esas respuestas, la fase 1 se puede implementar y probar sin tocar el resto de la aplicación.

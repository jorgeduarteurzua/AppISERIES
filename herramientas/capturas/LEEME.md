# Capturas del manual de usuario

`capturar.cjs` abre la aplicación real, la recorre y guarda las imágenes en `docs/img/`.

- Usa los archivos de `datos/` (tablas `CLIENTES` y `PEDIDOS`, inventadas) y una carpeta de datos temporal, que se borra al terminar. No toca la configuración, la contraseña ni los CRUD guardados.
- Los diálogos de abrir carpeta y guardar de Windows se reemplazan por respuestas fijas.
- La conexión al AS400 es de mentira (servidor y usuario de ejemplo) y no se llega a conectar.

## Cómo regenerarlas

1. Cierre las ventanas de AppISERIES que tenga abiertas.
2. En PowerShell, en la carpeta del proyecto:

```powershell
$env:ComSpec = "C:\Windows\System32\cmd.exe"
node .\node_modules\vite\bin\vite.js build
node .\node_modules\electron\cli.js .\herramientas\capturas\capturar.cjs
```

3. Dura cerca de un minuto y la ventana se mueve sola: no use el mouse ni el teclado. Al final imprime cuántas imágenes salieron y si algún paso falló.

Si cambia un texto o un botón de la aplicación, el script puede dejar de encontrarlo: se queja con el nombre del botón. Ajuste el paso correspondiente de `guion()`.

Después de regenerar, revise las imágenes y el manual (`docs/manual-usuario.md`) por si cambió algún nombre o número de figura.

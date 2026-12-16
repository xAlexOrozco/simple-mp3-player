# Simple MP3 Player.

Un reproductor de MP3 sencillo, de bajo consumo y funcional para escuchar mi música local desde el navegador.

## Por qué existe

Quería reproducir la música que tengo guardada en mi PC con algo ligero y directo: sin instalar programas, sin cuentas y sin funciones que no necesito. Este mini proyecto personal es el resultado.

## Funciones

- **Carga de música:** archivos MP3 sueltos o carpetas completas, incluidas sus subcarpetas.
- **Reproducción:** reproducir, pausar, anterior, siguiente y barra de progreso. Si la canción lleva más de 3 segundos, "anterior" la reinicia.
- **Aleatorio:** mezcla la lista y no repite canciones hasta completar la vuelta.
- **Volumen:** barra de control y botón de silencio.
- **Búsqueda:** por título, artista, álbum o nombre de archivo, sin importar acentos ni mayúsculas.
- **Orden de la lista:** por orden de añadido, título, artista o álbum. Un segundo clic invierte el orden.
- **Información de la pista:** al hacer clic en la portada o el título se muestran los datos del archivo (género, año, compositor, etc.).
- **Portada y color:** muestra la carátula del MP3 y adapta el color de la interfaz a ella.
- **Controles del sistema:** comparte título, artista, álbum y carátula con el navegador; ofrece reproducir, pausar, anterior, siguiente y avance/retroceso en los controles multimedia del sistema cuando el navegador y el escritorio lo admiten.
- **Preferencias:** recuerda el volumen, el modo aleatorio y el orden elegido, si el navegador lo permite.
- **Diseño adaptable:** funciona en pantallas anchas y estrechas.

## Cómo usarlo

1. Descarga los archivos y déjalos en la misma carpeta.
2. Abre `index.html` en tu navegador.
3. Pulsa **+ Archivos** o **+ Carpeta** y elige tu música.

No necesita instalación, servidor ni conexión a internet.

## Bajo consumo

- HTML, CSS y JavaScript puros, sin librerías ni dependencias.
- Las etiquetas de los MP3 se leen con código propio.
- En memoria solo se prepara el audio y la portada de la canción que está sonando.
- Los archivos se leen por lotes y las duraciones en segundo plano, para no bloquear la página.

## Estructura

| Archivo      | Contenido                |
|--------------|--------------------------|
| `index.html` | Estructura de la página  |
| `css/styles.css` | Estilos y diseño         |
| `js/app.js`     | Lógica del reproductor   |

## Privacidad

Tu música no se sube a ningún sitio: todo se procesa en tu navegador.

## Limitaciones

- Solo reproduce archivos MP3.
- Los controles multimedia del sistema dependen del soporte del navegador y de la integración del escritorio.
- La biblioteca no se guarda: hay que volver a elegir la música al recargar la página.
- Probado en Chromium. Falta probarlo en Firefox y Safari.

-----

*Nota: En este proyecto se utilizó inteligencia artificial para optimizar el código y mejorar el diseño de la interfaz.*

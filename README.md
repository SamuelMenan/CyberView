# CyberView

Ver e importar fotos y vídeos de una tarjeta de cámara, en Windows.

Está pensado para las compactas de los 2000 —una Sony Cyber-shot, una
Canon IXUS, una JVC que graba `.MOD`— porque son las que dejan tarjetas
llenas de archivos que los programas modernos no saben abrir.

No es una galería. Es **un puente de un solo sentido entre una tarjeta y
el disco duro**: se abre justo después de sacar la tarjeta de la cámara y
se cierra cuando los archivos ya están en el PC.

---

## La garantía

**La tarjeta es de solo lectura.**

No es una opción de configuración ni una casilla desmarcada por defecto.
En `src-tauri/` no existe ninguna función que mueva, borre, renombre o
escriba en la ruta de origen. No está desactivada, ni detrás de una
bandera, ni inalcanzable: **no está escrita**. La importación es COPIA, y
solo COPIA.

Un fallo no puede borrar las fotos de alguien si el código para borrarlas
no existe.

El único borrado del programa es `discard_partial`, que se niega a tocar
nada que no acabe en `.cvpart` —los archivos temporales que escribe el
propio programa— y que se puede leer entero en
`src-tauri/src/import/copier.rs`.

---

## Sin red

`tauri.conf.json` no declara ninguna capacidad HTTP. Sin telemetría, sin
cuentas, sin nube, sin actualizador automático, sin IA.

Esa ausencia es verificable por cualquiera que abra el archivo, que es una
garantía más fuerte que una promesa en un README.

---

## Qué hace

- Detecta la tarjeta al enchufarla y ofrece abrirla.
- Escanea en cascada: la galería se llena con los primeros 200 archivos,
  no a los tres minutos. Un lector USB 2.0 con 4.000 JPG tarda lo que
  tarda, pero la interfaz está viva desde el primer archivo.
- Aplana el árbol `DCIM`, que es un detalle de la cámara y no del
  usuario, y ordena por fecha de captura.
- Enseña miniaturas, ficha EXIF, visor de fotos y reproductor de vídeo.
- Importa en dos fases: primero dice lo que va a pasar y detecta los
  conflictos, y solo después escribe.

### Formatos

Fotos: `jpg jpeg png webp heic tif tiff mpo arw`
Vídeos: `mp4 mov avi m4v mkv mpg mpeg mts m2ts mod`

La lista vive en un solo sitio, `src-tauri/src/media/formats.rs`, y el
frontend la pide con `get_supported_formats()`. Una segunda copia en
TypeScript sería un fallo.

Los `.THM` —el JPEG de 160×120 que Sony y Canon escriben junto a cada
vídeo— no se listan como fotos: se consumen como miniatura de su vídeo.

Los HEIC y los RAW de Sony (`.arw`) se listan, cuentan e importan
siempre: copiar no requiere decodificar. Sus miniaturas las pinta
Windows, la misma imagen que enseña el Explorador — el decodificador que
lleva la aplicación no abre ninguno de los dos, y añadirlos costaría
megas de instalador por formatos que casi ninguna compacta escribe.

Los `.mts` y `.m2ts` de AVCHD **no viven en `DCIM/`** sino en
`AVCHD/BDMV/STREAM/`, así que el escáner recorre la unidad entera y no
solo `DCIM`.

### Vídeos que WebView2 no sabe decodificar

Buena parte de lo que graba una cámara de 2005 —AVI con MJPEG, MOV
antiguos, MPEG-2— no lo reproduce el motor web que usa la aplicación. Lo
resuelve Windows: los descodificadores del sistema, los mismos que pintan
la miniatura en el Explorador, generan una copia reproducible al abrir el
vídeo. Si el sistema tampoco puede —un Windows N sin Media Feature Pack—
queda el botón para abrirlo en el reproductor externo.

---

## Fuera de alcance

**Cámaras MTP/PTP.** Son las que se conectan por USB y **no** aparecen
como una unidad con letra: muchas réflex modernas y casi todos los
móviles. CyberView solo ve dispositivos montados como unidad —lectores de
tarjetas, tarjetas SD, cámaras en modo almacenamiento masivo—.

Leer un dispositivo MTP requiere la API WPD de Windows por COM, que es un
subproyecto entero con su propio modelo de objetos, y no encaja en un
programa cuyo mandato es ser ligero. Si tu cámara no aparece, saca la
tarjeta y usa un lector.

También queda fuera, y a propósito: editar fotos, catalogar a largo
plazo, sincronizar, compartir. CyberView no es Lightroom, ni un DAM, ni un
explorador de archivos. Cuando hay que elegir entre más capacidad y una
experiencia más simple, elige simple.

---

## Desarrollo

Requiere Node y la cadena de Rust.

```bash
npm install
npm run tauri dev      # desarrollo con recarga en caliente
npm run tauri build    # instalador de Windows
```

Comprobaciones, las que tienen que estar en verde. GitHub las repite en cada subida:

```bash
npm run typecheck
npm run lint
npm test
cargo test   --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

Y si has tocado algo que se ve, `npm run look`: compara cada pantalla con
las capturas aprobadas.

### Revisar el aspecto sin Tauri

El sistema visual se mira en Chrome, donde no hay Tauri ni tarjeta. Con
`npm run dev`:

| URL | Qué enseña |
|---|---|
| `?demo=1` | la biblioteca con datos de mentira |
| `?demo=1&source=1` | la pantalla de origen con una tarjeta enchufada |
| `?demo=1&copying=1` | una importación a medias |
| `?mode=min` / `?mode=full` | fuerza el modo de ventana |
| `?scale=1.75` | fija la escala del chasis |
| `?edge=1` | métricas del canto de la silueta |

`Ctrl+Shift+M` saca por consola qué le pasa a cada `<video>` de la
pantalla.

---

## Documentación

- `CLAUDE.md` — las reglas operativas. Manda sobre las demás.
- `PLAN.md` — las decisiones de arquitectura y **por qué** se tomaron.
  Documento vivo: cuando una decisión cambia, se edita ahí con el motivo.
- `docs/CARCASA.md` — cómo cambiar cada parte de la carcasa sin romperla.
- `SPEC.md` — el brief de producto.
- `VISUAL.md` — el sistema visual tal y como está construido, y —lo más
  útil— lo que se intentó y se descartó.

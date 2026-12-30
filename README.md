<p align="center">
  <img src="imagenes/galeria.webp" width="860" alt="La ventana pequeña de CyberView: carcasa plateada con metal derretido en la esquina, la galería en el centro y la ficha de la foto a la derecha">
</p>

<h1 align="center">CyberView</h1>

<p align="center">
  Ver e importar las fotos y los vídeos de una cámara digital.<br>
  Windows 10 y 11 · Rust, Tauri 2, React y TypeScript
</p>

<p align="center">
  <a href="https://github.com/SamuelMenan/CyberView/actions/workflows/check.yml"><img src="https://github.com/SamuelMenan/CyberView/actions/workflows/check.yml/badge.svg" alt="Estado de las comprobaciones"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MIT-c0c0c0" alt="Licencia MIT"></a>
</p>

Está pensado para las compactas de los 2000 —una Sony Cyber-shot, una
Canon IXUS, una JVC que graba `.MOD`— porque son las que dejan tarjetas
llenas de archivos que los programas modernos no saben abrir.

No es una galería. Es **un puente de un solo sentido entre una tarjeta y
el disco duro**: se abre justo después de sacar la tarjeta de la cámara y
se cierra cuando los archivos ya están en el PC.

**Contenido:** [Descargar](#descargar) · [Pantallas](#pantallas) · [La garantía](#la-garantía) · [Qué hace](#qué-hace) · [Rust por dentro](#rust-por-dentro) · [Fuera de alcance](#fuera-de-alcance) · [Desarrollo](#desarrollo) · [Autores y créditos](#autores-y-créditos) · [Licencia](#licencia)

---

## Descargar

El instalador está en [Releases](https://github.com/SamuelMenan/CyberView/releases/latest):
`CyberView_1.0.0_x64-setup.exe`, para Windows 10 y 11 de 64 bits. No pide
permisos de administrador.

No está firmado, así que Windows puede avisar de que no conoce al autor. Para
seguir: **Más información** y **Ejecutar de todas formas**. En cada versión se
publica la huella SHA-256 del archivo, por si quieres comprobarlo.

---

## Pantallas

La ventana pequeña no es un rectángulo: tiene la forma de la carcasa, y
fuera de ella los clics llegan al escritorio.

<p align="center"><img src="imagenes/visor.webp" width="860" alt="El visor de fotos en la ventana pequeña"></p>

El objetivo de la derecha se abre lo mismo que se abrió el de la cámara:
con F3.5 deja ver más foto que con F8.

| Ventana completa, modo oscuro | Plan de importación |
|---|---|
| ![La galería a tamaño completo en modo oscuro](imagenes/completa-oscura.webp) | ![El plan de importación, con lo nuevo, los conflictos y lo ya importado](imagenes/importar.webp) |
| **Comparar dos fotos** | **Pantalla completa** |
| ![Dos fotos lado a lado con sus datos](imagenes/comparar.webp) | ![Una foto a pantalla completa con la barra flotante](imagenes/pantalla-completa.webp) |

<sub>Capturas de la interfaz con datos de demostración: los nombres, las
fechas y los datos de exposición son inventados. Las fotos son de la NASA;
están en [los créditos](#fotos-de-las-capturas).</sub>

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

Lo sostienen tres cosas que se pueden leer:

- **Una lista cerrada de quién escribe.** La prueba
  [`card_invariant.rs`](src-tauri/tests/card_invariant.rs) busca en todo el
  código las llamadas que escriben, borran o renombran, y falla si
  aparecen en un archivo que no sea uno de los seis autorizados: la caché,
  el destino, los datos de la aplicación y su registro.
- **Una importación de verdad.** La misma prueba importa tres veces, una
  por cada respuesta a un conflicto, y compara la tarjeta antes y después:
  bytes, fecha y permisos.
- **Un guardián del destino.** [`guard.rs`](src-tauri/src/import/guard.rs)
  rechaza la importación si la carpeta elegida está en la propia tarjeta.

Lo único que el programa borra es suyo: las copias a medias (`.cvpart`) y
los archivos de su caché.

### Sin red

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

- Fotos: `jpg jpeg png webp heic tif tiff mpo arw`
- Vídeos: `mp4 mov avi m4v mkv mpg mpeg mts m2ts mod`

La lista vive en un solo sitio, `src-tauri/src/media/formats.rs`, y el
frontend la pide con `get_supported_formats()`. Una segunda copia en
TypeScript sería un fallo.

Los `.THM` —el JPEG de 160×120 que Sony y Canon escriben junto a cada
vídeo— no se listan como fotos: se consumen como miniatura de su vídeo.

Los HEIC y los RAW de Sony (`.arw`) se listan, cuentan e importan
siempre: copiar no requiere decodificar. Para enseñarlos, de un RAW se
aprovecha el JPEG que la cámara deja dentro, y el resto lo abre Windows si
tiene el códec. Llevar uno propio costaría megas de instalador por
formatos que casi ninguna compacta escribe.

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

## Rust por dentro

**Rust es dueño del disco y React de la pantalla.** En TypeScript no hay
ni una operación con archivos: la interfaz pide, y Rust lee, copia,
decodifica y contesta.

```mermaid
flowchart LR
  subgraph UI["React · la pantalla"]
    V["Vistas"] --> ST["store"] --> SV["services"]
    V --> IMG["img y video"]
  end
  subgraph RS["Rust · el disco"]
    CMD["commands"] --> APP["app"]
    APP --> SCAN["filesystem"]
    APP --> IMP["import"]
    PROTO["media::protocol"] --> MED["media"]
    MED --> CACHE["cache"]
  end
  SV -- "invoke" --> CMD
  APP -- "eventos" --> SV
  IMG -- "cvthumb:// y cvmedia://" --> PROTO
  SCAN -- "lee" --> CARD[("Tarjeta")]
  MED -- "lee" --> CARD
  IMP -- "lee" --> CARD
  IMP -- "escribe" --> DISK[("Carpeta de destino")]
  CACHE <--> APPDATA[("Datos locales")]
```

Hay tres caminos entre los dos lados, y cada cosa va por el suyo:

| Camino | Qué lleva | Por qué |
|---|---|---|
| Comandos | Órdenes y respuestas cortas | Son 33, y ninguno mueve píxeles |
| Eventos | Lotes del escaneo, progreso, errores | La galería se llena mientras se escanea |
| `cvthumb://` y `cvmedia://` | Miniaturas y originales | En base64 pesarían un 33 % más y pasarían por el hilo de la interfaz |

Los tipos que cruzan están escritos dos veces, en Rust y en TypeScript.
[`contract.rs`](src-tauri/tests/contract.rs) lee los dos lados y falla si
un campo, un evento o un comando no coincide.

<p align="center"><img src="imagenes/modulos.svg" width="820" alt="Líneas de código de Rust por módulo: media 2.355, app 950, import 815, window 661, metadata 389, raíz 324, library 269, filesystem 263, commands 227, cache 205"></p>

### Copiar sin perder nada

Una importación tiene dos fases. `plan_import` calcula qué pasaría y no
escribe nada; `execute_import` copia cuando ya se ha respondido a los
conflictos. Un conflicto sin respuesta se salta: lo que no se copia hoy se
copia mañana, y lo que se pisa no vuelve.

```mermaid
flowchart LR
  A["Tarjeta<br/>solo lectura"] --> B["Escribir<br/>DSC1.JPG.cvpart"]
  B --> C["Comparar<br/>el tamaño"]
  C --> D["Poner la fecha original<br/>y vaciar al disco"]
  D --> E["Comparar el contenido<br/>opcional"]
  E --> F["Renombrar a<br/>DSC1.JPG"]
  B -. "fallo" .-> X["Borrar el .cvpart"]
  C -. "fallo" .-> X
  D -. "fallo" .-> X
  E -. "fallo" .-> X
  F -. "fallo" .-> X
```

En [`copier.rs`](src-tauri/src/import/copier.rs) ese dibujo es una sola
expresión. El primer paso que falla corta los demás:

```rust
let result = write_partial(source, &partial, expected, cancel, on_bytes)
    .and_then(|_| verify_size(&partial, expected))
    .and_then(|_| seal(source, &partial))
    .and_then(|_| if verify { verify_content(source, &partial, cancel) } else { Ok(()) })
    .and_then(|_| publish(&partial, destination, placement));

if result.is_err() {
    let _ = discard_partial(&partial);
}
```

- **Por qué un nombre temporal.** Si se saca la tarjeta a media copia queda
  un `.cvpart`, nunca un JPEG cortado con nombre de foto buena.
- **`seal` llama a `sync_all`.** Después de importar se suele formatear la
  tarjeta, y para entonces la copia tiene que estar en el disco y no en un
  búfer.
- **Renombrar sin pisar.** En Windows `fs::rename` reemplaza en silencio.
  Aquí se usa `MoveFileExW` sin permiso para reemplazar, que falla si el
  nombre está ocupado: así no queda un hueco entre mirar y escribir.
- **Comprobar cada copia** compara las huellas BLAKE3 y lee la copia con
  `FILE_FLAG_NO_BUFFERING`. Sin eso contestaría la memoria de Windows, que
  acaba de escribirla y diría que está perfecta.
- Un archivo que falla no detiene a los demás, y el equipo no se duerme
  mientras se copia.

### Miniaturas: primero lo que se mira

Una tarjeta entrega 24 MB/s leyendo una foto detrás de otra y menos de 5
leyendo ocho a la vez, medido con una Cyber-shot y un lector USB. Por eso
[`source.rs`](src-tauri/src/media/source.rs) la lee **de una en una**, y
el orden lo decide un tipo:

```rust
/// De menos a más prisa.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Turn {
    Ahead,    // miniaturas que nadie ha pedido todavía
    Details,  // fechas y medidas de toda la tarjeta
    Thumb,    // una miniatura definitiva
    Glimpse,  // lo que se ve mientras llega la definitiva
    Original, // la foto o el vídeo abierto
    Opening,  // lo primero que se ve de una foto recién abierta
}
```

Se lee en trozos de 256 KB. Entre uno y otro, quien lee cede el sitio si
alguien tiene más prisa, y luego sigue donde iba.

```mermaid
flowchart TD
  P["Una celda pide su miniatura"] --> G["Vista previa del EXIF<br/>cerca de 1 ms"]
  G --> S1["Se ve algo enseguida"]
  P --> K{"¿Está en la caché?"}
  K -- "sí" --> S2["Se sirve"]
  K -- "hay una mayor" --> R["Se reduce, sin tocar la tarjeta"] --> S2
  K -- "no" --> L["Leer el original, por turno"]
  L --> W["Decodificar con Windows<br/>y girar según el EXIF"]
  W --> C["Guardar en la caché"] --> S2
```

- **La cola es una pila.** Lo último que se pidió es lo que se está
  mirando. La cuadrícula dice además qué celdas tiene a la vista
  ([`gaze.rs`](src-tauri/src/media/gaze.rs)): esas van delante, y las que
  ya pasaron de largo se contestan sin hacerlas.
- **El nombre en la caché es una huella** de la ruta, la fecha, el tamaño y
  la versión del formato. Si la foto cambia, cambia el nombre, y no hay
  nada que invalidar a mano. El límite es de 512 MB y se va lo que lleva
  más tiempo sin verse.
- **Una foto corrupta pierde su miniatura y nada más.** Cada trabajo corre
  dentro de `catch_unwind`, y por eso el perfil de publicación usa
  `panic = "unwind"` y no `abort`.

Cuantos más trabajadores, más miniaturas por segundo, sin un punto en el
que deje de compensar. Se usa la mitad de los procesadores lógicos a
propósito: los otros cinco ahorrarían un segundo en una tarjeta de 356
fotos, y a cambio la ventana se movería a tirones.

<p align="center"><img src="imagenes/trabajadores.svg" width="820" alt="Fotos por segundo según el número de trabajadores: 1, 16,3; 2, 32,6; 4, 61,4; 6, 80,4; 8, 94,6; 11, 104,8"></p>

### Escanear sin bloquear

[`scanner.rs`](src-tauri/src/filesystem/scanner.rs) no devuelve una lista:
empuja lotes de 200 archivos a un *trait*. En la aplicación, quien los
recibe los convierte en eventos; en las pruebas, los guarda en un `Vec`.
Por eso se prueba contra carpetas reales sin abrir una ventana.

```rust
pub trait ScanSink {
    fn batch(&mut self, items: Vec<MediaItem>);
    fn progress(&mut self, totals: ScanTotals);
    /// Una entrada que no se pudo leer. **No aborta**: el walker sigue.
    fn error(&mut self, error: CvError);
}
```

Tampoco devuelve `Result`. Una carpeta ilegible no es un fallo del
escaneo: se cuenta, se avisa y se sigue.

### Vídeo con memoria acotada

[`originals.rs`](src-tauri/src/media/protocol/originals.rs) sirve
`cvmedia://` con soporte de `Range` y como mucho 8 MB por respuesta. Un
vídeo de 800 MB se puede recorrer entero sin cargarlo en memoria.

Si WebView2 no sabe decodificarlo, [`transcode/`](src-tauri/src/media/transcode)
hace una copia en H.264 con Media Foundation: un `IMFSourceReader` que lee
con los descodificadores del sistema y un `IMFSinkWriter` que escribe en la
caché. La alternativa era incluir ffmpeg, unos 80 MB más de instalador.

### Una ventana con forma

La transparencia sola deja un rectángulo invisible que se come los clics.
El recorte solo deja el borde dentado, porque GDI corta por píxeles
enteros. Van los dos: la página dibuja el borde suave y
[`shape.rs`](src-tauri/src/window/shape.rs) recorta la ventana un píxel más
afuera.

```mermaid
flowchart LR
  A["El trazo SVG de la carcasa"] --> B["Se aplana a puntos"]
  B -- "set_window_shape" --> C["CreatePolygonRgn"]
  C --> D["Ensanchar 1 píxel"]
  D --> E["No salir de lo pintado"]
  E --> F["SetWindowRgn"]
```

Los puntos salen del mismo trazo que se dibuja. Con las curvas escritas
otra vez en Rust habría dos siluetas, y se separarían al primer cambio.

El paso de una ventana a otra lo anima el compositor de Windows
([`veil.rs`](src-tauri/src/window/veil.rs)): la ventana se tapa con su
propia foto, cambia por detrás y se descubre. Si en 1,2 segundos nadie la
descubre, lo hace sola.

### Errores que se entienden

Todo fallo cruza [`error.rs`](src-tauri/src/error.rs) y sale en tres
partes: un código para el programa, una frase para el usuario y el detalle
del sistema, que va al registro. El detalle no se serializa, así que un
`HRESULT` no puede acabar en pantalla ni por descuido.

### Dependencias

| Crate | Para qué |
|---|---|
| `tauri`, `tauri-plugin-dialog`, `tauri-plugin-opener` | La ventana, elegir carpeta y abrir fuera |
| `serde`, `serde_json` | Lo que cruza a la interfaz |
| `thiserror` | Los errores |
| `walkdir` | Recorrer carpetas |
| `blake3` | Identificadores, claves de caché y comparar copias |
| `image` | JPEG, PNG y WebP, y ningún formato más |
| `kamadak-exif` | Leer el EXIF |
| `urlencoding` | Las rutas dentro de una dirección |
| `sysinfo` | Solo la parte de discos |
| `windows`, `windows-core` | WIC, Media Foundation, GDI, DWM y Shell |

El programa publicado se compila con LTO: por tamaño (`opt-level = "s"`)
en lo que solo hace de armazón, y por velocidad (`3`) en CyberView y en lo
que toca píxeles y huellas.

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

## Autores y créditos

**CyberView** es de **Samuel Mena** ([@SamuelMenan](https://github.com/SamuelMenan)):
diseño, interfaz y Rust. © 2026.

El metal derretido, los botones de cromo y el objetivo son renders hechos
en Blender para este proyecto.

### Material de otros

| Qué | Autores | Licencia |
|---|---|---|
| Iconos de secciones y botones | [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons), Microsoft | MIT |
| Cámara blanca y tarjeta | [Oxygen](https://github.com/KDE/oxygen-icons), Nuno Pinheiro, David Vignoni y el equipo de Oxygen (KDE) | [LGPL](frontend/public/cameras/LGPL-2.1.txt) |
| Cámara negra y videocámara | [MATE icon theme](https://github.com/mate-desktop/mate-icon-theme), desarrolladores de MATE y GNOME | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Cámara gris | [Crystal](https://commons.wikimedia.org/wiki/File:Crystal_128_camera.png), Everaldo Coelho | LGPL |

Las cámaras se usan sin modificar. Las listas completas de autores están en
[`frontend/public/cameras`](frontend/public/cameras).

### Fotos de las capturas

Son de la [biblioteca de imágenes de la NASA](https://images.nasa.gov) y no
forman parte del programa. La NASA no patrocina ni avala CyberView.

<details>
<summary>Identificador y crédito de cada foto</summary>

| Identificador | Crédito |
|---|---|
| `Artemis II at the pad sunset 01282026_14` | NASA/Sam Lott |
| `iss030e119777` | NASA/JSC |
| `iss072e001649` | NASA/JSC |
| `KSC-20250320-PH-FMX01_0010` | NASA/Frank Michaux |
| `iss040e080833` | NASA/JSC |
| `iss070e062746` | NASA/JSC |
| `GSFC_20171208_Archive_e000496` | NASA/GSFC |
| `GSFC_20171208_Archive_e000507` | NASA/GSFC |
| `SL3-34-056` | NASA/JSC |
| `iss058e005282` | NASA/JSC |
| `Artemis II at the pad sunset 01282026_3` | NASA/Sam Lott |
| `iss072e057797_alt` | NASA/JSC |
| `PIA17199` | NASA/JPL-Caltech/Space Science Institute |
| `iss040e091208` | NASA/Reid Wiseman |
| `GSFC_20171208_Archive_e001874` | NASA/GSFC |
| `iss061e123824` | NASA/JSC |
| `PIA21901` | NASA/JPL-Caltech/Space Science Institute |

</details>

---

## Licencia

CyberView es código abierto con licencia [MIT](LICENSE): se puede usar,
copiar, cambiar y compartir, también en otros proyectos. Solo hay que
conservar el aviso de autoría.

El [material de otros](#material-de-otros) mantiene su propia licencia. Si
reutilizas las cámaras, sigue la de cada una. Los avisos completos están
en [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt), y los de cada librería en
[`THIRD-PARTY-LICENSES.txt`](src-tauri/THIRD-PARTY-LICENSES.txt), que el instalador
deja junto al programa.

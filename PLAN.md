# CyberView — Plan técnico

Registro de decisiones de arquitectura. Documento vivo: cuando una
decisión cambie, se edita aquí con el motivo, no se sustituye en silencio.

Ver también: `CLAUDE.md` (reglas operativas) · `SPEC.md` (brief de producto).

---

## 1. Interpretación del producto

CyberView no es una galería. Es un **puente de un solo sentido entre una
tarjeta y el disco duro**.

El usuario abre el programa justo después de sacar la tarjeta de la cámara
y lo cierra cuando los archivos ya están en el PC. La sesión dura entre 2 y
15 minutos. Todo lo que no sirva a esa sesión sobra.

Tres principios operativos derivados:

1. **La tarjeta es de solo lectura.** Invariante de arquitectura, no opción
   de configuración.
2. **El árbol DCIM es un detalle de la cámara, no del usuario.** El escáner
   lo aplana y lo descarta. La biblioteca es plana, ordenada por fecha de
   captura.
3. **Ninguna operación bloquea.** Un lector USB 2.0 con 4.000 JPG tarda
   minutos. La UI está viva desde el primer archivo encontrado.

### Lectura de la referencia visual

Lo que hace que la captura de Windows Media Player se sienta de 2001 no es
el gris ni los degradados. Son cuatro cosas:

- **Densidad**: barra de título 22px, menú 20px, texto 11px. Poco chrome,
  mucho contenido.
- **Dos sistemas de profundidad, no uno.** La carcasa exterior es
  aerografiada: degradados largos, sombreado suave, esquinas redondeadas.
  El interior es duro: cada control es un par highlight/shadow de 1px, sin
  una sola sombra difusa. Confundir los dos sistemas es lo que convierte
  esto en un cuadro de diálogo de Windows 2000.
- **Escenario negro dentro de una carcasa azul.** El área de contenido es
  un pozo negro empotrado en un aparato de color. Esa es la firma.
- **Lecturas técnicas en verde fósforo** alineadas a la derecha.

CyberView hereda esa gramática, no el dibujo. El riel de pestañas de WMP se
convierte en el panel de biblioteca; la playlist negra con duraciones
verdes, en la rejilla de miniaturas; la barra de transporte, en la barra de
acción con IMPORT.

Test para cada decisión: *¿podría existir en un CD de 2004 y además me
gustaría usarlo hoy?*

---

## 2. Arquitectura

**Tauri 2 + React 19 + TypeScript + Vite.** Sin Electron.

Regla de reparto: **Rust posee el disco, React posee la pantalla.**

```
┌──────────────────────── WebView2 ────────────────────────┐
│  React UI                                                 │
│    store (zustand)  ◄──── eventos Tauri (streaming)       │
│    services/*.ts     ────► invoke() comandos              │
│    <img src="cvthumb://..."> ──┐                          │
└────────────────────────────────┼──────────────────────────┘
                                 │ protocolo URI propio
┌──────────────────────── Rust ───┴─────────────────────────┐
│  commands/     capa fina: valida, delega, mapea errores    │
│  filesystem/   scanner, drives, paths                      │
│  media/        formats, thumbnails, protocolo cvthumb      │
│  metadata/     exif                                        │
│  import/       planner, copier, duplicates                 │
│  cache/        thumb store en disco                        │
└────────────────────────────────────────────────────────────┘
```

### 2.1 Las miniaturas viajan por protocolo URI, no por IPC

La decisión más importante del proyecto para el rendimiento.

El camino obvio sería `get_thumbnail(path) -> Vec<u8>` y pintarlo en
base64. Es un error: infla los bytes un 33%, obliga a `JSON.parse` de
megabytes en el hilo principal, y el navegador no puede cachear ni
decodificar en paralelo.

En su lugar se registra un esquema propio con
`register_asynchronous_uri_scheme_protocol("cvthumb", ...)`:

```html
<img src="cvthumb://local/256/E%3A%5CDCIM%5C100MSDCF%5CDSC01234.JPG"
     loading="lazy" decoding="async" />
```

WebView2 decodifica fuera del hilo principal, gestiona su caché en memoria,
respeta `loading="lazy"` nativamente, y cancela las peticiones solas cuando
el `<img>` se desmonta al hacer scroll. Cero comandos de miniaturas en IPC.

Un segundo protocolo, `cvmedia://`, sirve los originales para visor y
reproductor, **con Range requests** (imprescindible para buscar dentro de
un MP4 de 800 MB). Construido en `media/original.rs`, y con un detalle que
la decisión no anticipaba: `UriSchemeResponder` quiere un `Vec<u8>`, así
que lo servido hay que materializarlo. Se sirve por trozos con tope —8 MB
por respuesta con Range, 64 MB sin él— porque un 206 puede llevar menos de
lo pedido mientras el `Content-Range` lo diga, y Chromium sigue pidiendo.
Sin ese tope, "sirve el original" y "mete 800 MB en RAM" serían la misma
frase.

Ambos esquemas se declaran en la CSP de `tauri.conf.json` (`img-src` y
`media-src`) desde el primer commit. Un error aquí se manifiesta como
imágenes rotas en silencio, difícil de diagnosticar tarde — y así pasó:
`cvmedia` estaba solo en `media-src`, y el visor de fotos es un `<img>`,
así que la CSP lo habría bloqueado sin decir nada útil.

### 2.2 El escaneo es un stream de eventos

`scan_folder` no devuelve un array. Devuelve un `scan_id` y emite:

| Evento | Payload | Cuándo |
|---|---|---|
| `scan:started` | `{scan_id, root}` | al arrancar |
| `scan:batch` | `{scan_id, items: MediaItem[]}` | cada 200 archivos o 250ms |
| `scan:progress` | `{scan_id, dirs, files, bytes}` | throttled a 4/s |
| `scan:finished` | `{scan_id, totals, camera_model}` | al terminar |
| `scan:error` | `{scan_id, path, code}` | por entrada, sin abortar |

La galería se llena con los primeros 200 archivos, no a los tres minutos.
Los lotes se acumulan y se ordenan una vez al final, en `finishScan`
(`store/library.ts`) con `utils/sort.ts`.

Ese "al final" estuvo escrito aquí y en un comentario del store durante
seis sesiones **sin existir en ninguna parte**: la cuadrícula salía en el
orden en que `walkdir` pisaba las carpetas, y no por fecha como promete
§1. Es el tipo de fallo que no se ve mirando el código —el comentario
dice que se hace— y que un test del store habría cazado el primer día.
`SPEC.md` §40 ya listaba "sorting" entre la lógica crítica que hay que
probar.

**Del más reciente al más antiguo**, porque la sesión empieza justo
después de sacar la tarjeta y lo que se viene a ver es lo recién
disparado. **El nombre desempata**, ascendente: una ráfaga cae dentro del
mismo segundo y FAT32 guarda la hora con 2 segundos de resolución, así que
sin desempate el orden de una ráfaga lo decidiría el motor de `sort` y
podría cambiar entre escaneos.

La fecha es el `mtime`, no el EXIF, y para esto son la misma: la cámara
escribe el archivo al disparar, la tarjeta es de solo lectura por
invariante y la importación restaura el `mtime` original justamente para
que lo siga siendo en destino. Leer EXIF aquí triplicaría el escaneo (§6)
para arreglar un caso —un archivo reescrito en un PC— que no es el de una
tarjeta recién sacada de la cámara.

`cancel_scan(scan_id)` marca un `AtomicBool` que el walker consulta cada N
entradas.

### 2.3 Importación en dos fases

`plan_import` no copia nada: recorre el destino, detecta conflictos y
devuelve un `ImportPlan`. La UI resuelve (SKIP / REPLACE / KEEP BOTH, con
"aplicar a todos"), y solo entonces `execute_import` escribe.

Evita preguntar 300 veces a mitad de copia y permite mostrar totales antes
de empezar.

---

## 3. Estructura de carpetas

```
src/
  App.tsx                    solo shell + selección de vista. <80 líneas.
  components/
    chrome/                  TitleBar, MenuBar, StatusBar, Toolbar, Panel,
                             Divider, Bevel, GroupBox
    controls/                Button, ToggleButton, TextField, Slider,
                             ProgressBar, Checkbox, RadioRail, Select
    icons/                   sprite SVG propio (16px, crispEdges)
    overlay/                 Modal, MenuDropdown, Tooltip
  features/
    camera/                  DriveList, DrivePanel, CameraInfo, useDrives
    library/                 LibraryRail, CountsPanel, StoragePanel,
                             SearchField, FilterRail
    gallery/                 GalleryGrid, GalleryCell, VideoBadge,
                             useVirtualGrid, useSelection
    viewer/                  PhotoViewer, VideoPlayer, ViewerChrome,
                             useViewerKeys
    metadata/                InfoPanel, ExifTable, useMetadata
    import/                  ImportDialog, DestinationPicker,
                             ConflictDialog, ProgressDialog, ImportResult
  views/                     HomeView, LibraryView
  hooks/                     useTauriEvent, useHotkeys, useResizeObserver,
                             useDebounced, useTheme
  services/                  fachada tipada sobre invoke()
  store/                     library.ts, selection.ts, ui.ts, settings.ts
  types/                     media.ts, metadata.ts, import.ts, ipc.ts
  utils/                     format.ts, sort.ts, search.ts, keys.ts
  strings.ts                 todo el copy de UI
  styles/                    tokens.light.css, tokens.dark.css, chrome.css,
                             reset.css, fonts.css

src-tauri/src/
  lib.rs                     builder, plugins, protocolos, lista de comandos
  error.rs                   CvError + mensajes de usuario
  state.rs                   AppState: trabajos en curso, planes, pool
  commands/                  la puerta de la página: traducen y nada más
  app/                       casos de uso: import, scan, playable, drives,
                             cache; events.rs (contrato), jobs.rs (cancelar)
  import/                    guard.rs, planner.rs, copier.rs, runner.rs,
                             duplicates.rs, layout.rs
  filesystem/                scanner.rs, drives.rs, paths.rs
  metadata/                  exif.rs, model.rs, local_time.rs
  media/                     formats.rs, pool.rs, cascade.rs, shell_thumb.rs
    protocol/                thumbs.rs (cvthumb), originals.rs (cvmedia)
    thumbnail/               scaled, fit, embedded, sidecar
    transcode/               session, reader, writer, video, audio, pump
  cache/                     store.rs, key.rs, purge.rs, playable.rs
  window/                    shape.rs
src-tauri/tests/             contract.rs (Rust = TypeScript),
                             card_invariant.rs (la tarjeta no se toca)
```

Dos desviaciones respecto al SPEC sección 34, ambas deliberadas:

- `views/` en vez de `pages/`: no hay router. Llamarlo *pages* invitaría a
  meter react-router en seis meses.
- `store/` fuera de `hooks/`: el estado de la biblioteca es global y
  atraviesa features. Esconderlo en hooks acabaría en prop drilling.

---

## 4. Dependencias

Cada dependencia justifica su peso en el binario o su ahorro en código.

### Rust

| Crate | Para qué | Por qué |
|---|---|---|
| `tauri` 2 | runtime | — |
| `tauri-plugin-dialog` | selector de carpeta nativo | único modo correcto en Windows |
| `tauri-plugin-opener` | abrir destino en Explorer | en Tauri 2 se separó de `shell` |
| `tauri-plugin-store` | ajustes en JSON | 0 esquema, 0 migraciones |
| `tauri-plugin-log` | log a fichero para Diagnostics | — |
| `walkdir` | recorrido recursivo | no sigue symlinks, errores por entrada |
| `kamadak-exif` | EXIF | Rust puro, tolerante a EXIF corrupto |
| `image` | decodificar + redimensionar | **`default-features = false`**, solo jpeg/png/webp/tiff/bmp |
| `blake3` | clave de caché + hash | ~1 GB/s, por encima de un lector SD |
| `filetime` | preservar mtime al copiar | sin esto lo importado se ordena mal |
| `sysinfo` | discos, espacio, flag removable | evita Win32 a mano |
| `serde`, `serde_json`, `thiserror`, `urlencoding` | — | — |

No se usa `rayon` (Tokio ya viene con Tauri; `spawn_blocking` + `Semaphore`
basta), ni `num_cpus` (`available_parallelism()` existe), ni `rusqlite`
(la caché no necesita base de datos).

### Frontend

`react`, `react-dom`, `zustand`, `@tanstack/react-virtual`,
`@radix-ui/react-dropdown-menu`, `@radix-ui/react-dialog`, `lucide-react`,
`@tauri-apps/api`.
Dev: `vite`, `typescript`, `@vitejs/plugin-react`, `vitest`,
`@testing-library/react` (con `@testing-library/dom`, que exige como peer)
y `jsdom`.

`jsdom` no estaba en esta lista y se añade con su motivo. Hasta la sesión
6 todas las pruebas eran de lógica pura y corrían en el entorno `node` de
vitest; la primera que hizo falta de otro tipo fue la del hook que corta
el escaneo anterior antes de arrancar otro, que es secuencia dentro de un
hook y no se puede observar sin renderizarlo.

Se pide **por archivo**, con `/* @vitest-environment jsdom */`, y no en la
configuración. La diferencia no es de estilo: montar jsdom cuesta unos
segundos por ejecución, y ponerlo para todos haría pagar ese arranque a
los trece archivos que no lo necesitan. La suite pasó de 0,5 s a 18 s solo
por el archivo que sí lo usa.

**Sin Tailwind.** Su vocabulario empuja hacia una escala de espaciado de
2020 (`p-4`, `rounded-lg`, `shadow-md`). Sería pelear contra la herramienta
en cada componente. CSS plano con tokens da control total sobre el sistema
de bevel, que es literalmente la identidad del producto.

**Sin librerías de componentes con estilos.** Traen un lenguaje visual
moderno que habría que desmontar entero.

**Radix sí, y solo por comportamiento.** `react-dropdown-menu` no aporta un
píxel; aporta el manejo de teclado WAI-ARIA de un menú clásico (flechas,
Escape, roving tabindex, typeahead, foco que vuelve al disparador), que es
exactamente lo que hacía un menú de Windows 2000 y es fácil de implementar
mal a mano. Accesibilidad moderna bajo piel de 2003.

Era `react-menubar`, y se cambió al corregir SPEC §21: la carcasa flota y
no tiene barra de menús donde colgarlo. El único punto de entrada es el
orbe de arriba a la izquierda, que es **un** menú desplegable, no una barra
de varios.

---

## 5. Sistema visual

### 5.1 Métricas

| Elemento | Medida |
|---|---|
| Barra de título | 22px — solo para modales; la ventana no tiene |
| Toolbar | 28px |
| Panel izquierdo | 176px fijo |
| Panel derecho de info | 216px colapsable |
| Barra de acción | 40px |
| Barra de estado | 22px |
| Gutter de rejilla | 6px |
| Padding de panel | 6–8px |

La **barra de menú (20px) se ha eliminado** de esta tabla y del token
`--cv-h-menubar`: la carcasa flota y no tiene dónde colgarla (SPEC §6 y
§21). El menú es el orbe.

Rejilla de 4px. Texto base 11px, lecturas técnicas 10px, nada por debajo
de 10px.

### 5.2 Tipografía

```css
--cv-font-ui:   Tahoma, "Segoe UI", Verdana, sans-serif;
--cv-font-tech: "Lucida Console", Consolas, "Courier New", monospace;
```

Tahoma está en todo Windows desde el 98, es *la* fuente de UI de esa época
y a 11px es perfectamente legible hoy. Las lecturas numéricas van en
monoespaciada alineadas a la derecha.

Accesibilidad: ajuste de "Texto grande" en Settings. Todas las métricas
están en `calc()` sobre `--cv-u`, así que el chasis entero escala sin
romperse.

**No multiplica la `font-size` del `:root` directamente**, y la diferencia
importa. `--cv-scale` ya tenía dueño: lo calcula `utils/scale.ts` para
encajar el chasis flotante en el monitor, y escribirle encima rompería
`chassisSize()` en modo mínimo. `tokens.light.css` avisaba de esto desde
la sesión 4 y proponía separar `--cv-zoom` (render) de `--cv-scale`
(accesibilidad).

Al construirlo resultó que **la separación no hacía falta**. Aquí todo
está en unidades de diseño, así que agrandar el texto es agrandar el
aparato: no son dos efectos que multiplicar, es uno. Y el número final
tiene que salir de `scale.ts` igualmente, porque el tope no lo pone el
usuario sino el monitor. Dos variables de CSS habrían sido dos sitios
donde escribir un producto que se calcula en uno.

Lo que sí cambió es que la escala dejó de ser función solo del monitor:
ahora es función del monitor **y** del ajuste, con el monitor de árbitro.
`scaleForScreen` pide el cuarto de más y lo recorta a lo que quepa al
95 % de la pantalla, así que en un monitor de 1080 el aparato crece lo que
puede y en uno de 1440 crece entero. Un chasis más alto que la pantalla no
sería accesible, sería inservible.

Con el texto normal la fórmula da exactamente lo de antes —el 80 % cómodo
siempre es menos que el 95 % del tope— y hay un test que lo fija para
cuatro resoluciones, porque un cambio silencioso ahí repintaría el aparato
entero de todo el mundo.

### 5.3 Paleta

Muestreada de `referencias/windows-media-player.webp` (WMP8), que es la
referencia canónica. El reparto de la referencia es: **carcasa exterior
azul aciano, interior azul pálido casi blanco, paneles profundos navy,
escenario negro puro.**

No es un chasis plateado. La versión anterior de esta sección
(`--cv-face: #D2D0C8`, hue 48°, saturación 10%) describía un cuadro de
diálogo de Windows 2000, que es otro artefacto: la referencia está en
hue 222–243° con saturación 36–72%. Es el color opuesto de la rueda.

```css
/* carcasa exterior — sistema blando */
--cv-shell:        #6E9AEF;
--cv-shell-grad:   linear-gradient(#B0C6F7, #4C7FE0);
--cv-shell-hilite: #C6DAFB;
--cv-shell-edge:   #1E3F80;

/* chrome de transporte */
--cv-chrome:      #CFDDF6;
--cv-chrome-grad: linear-gradient(#E8F0FD, #8FA6C6);
--cv-chrome-deep: #1D2239;

/* interior — sistema duro */
--cv-face:      #EFF4FB;
--cv-face-grad: linear-gradient(#FAFDFF, #E2EAF6);
--cv-hilite:    #FFFFFF;
--cv-light:     #F8FAFE;
--cv-shadow:    #A8B0C2;
--cv-dark:      #4A5268;
--cv-panel:     #313C66;

/* escenario */
--cv-stage:     #000000;
--cv-well:      #12161F;
--cv-well-line: #2A3348;

/* acento */
--cv-blue-deep: #223E7A;
--cv-blue:      #4C7FE0;
--cv-blue-lit:  #95B6FF;
--cv-select:    #2F5BB8;

/* OSD — solo sobre pozo o escenario.
   El lenguaje de señal sale de la pantalla de una cámara, no de una
   paleta futurista. Hubo aquí un cian #3FE0FF con halo y un magenta:
   se quitaron porque cian sobre negro con resplandor es la firma más
   manoseada del género y hacía que la interfaz pareciera generada. */
--cv-osd:          #F0F4FA;  /* blanco: los datos */
--cv-osd-dim:      #96A2B8;  /* rótulos y unidades */
--cv-active:       #FF9E2C;  /* ámbar: lo activo, lo que está en marcha */
--cv-phosphor:     #6FE08A;  /* verde: confirmado, ya contado */
--cv-phosphor-dim: #4A8F5C;
--cv-amber:        #E8C25A;
--cv-red:          #C9524A;

/* emisión: SOLO para lámparas. Un LED florece; un número en una
   pantalla, no. Hoy son los dos puntos de LED y nada más. */
--cv-glow-lock:  0 0 4px rgb(111 224 138 / 55%);
--cv-glow-amber: 0 0 4px rgb(255 158 44 / 55%);

/* tinta */
--cv-ink:            #121620;
--cv-ink-dim:        #4E5670;
--cv-ink-stage:      #C8D0E0;
--cv-red-ink:        #B02F26;  /* error sobre chasis */
--cv-ink-on-select:  #FFFFFF;
```

El interior pálido contra el escenario negro da **19.0:1**, mejor que el
12.6:1 del plateado: el escenario se lee como pantalla empotrada con más
fuerza, no menos.

**Ámbar y rojo son colores de lectura.** Ningún hex pasa AA sobre chasis
y sobre escenario a la vez — el ámbar da 12.30:1 en escenario y 1.55:1
en chasis. No es un valor mal elegido: son dos problemas distintos. Van
en el pozo. Para texto de error sobre chasis existe `--cv-red-ink`, que
sí se redefine por tema.

### 5.4 El sistema de relieve

Tres clases componibles en `styles/chrome.css`. Es un sistema, no
decoración ad hoc.

```css
/* saliente: botones, paneles, celdas de riel */
.cv-out {
  border: 1px solid;
  border-color: var(--cv-hilite) var(--cv-dark) var(--cv-dark) var(--cv-hilite);
  box-shadow: inset  1px  1px 0 var(--cv-light),
              inset -1px -1px 0 var(--cv-shadow);
}

/* hundido: campos, pozos, barras de progreso, escenario */
.cv-in {
  border: 1px solid;
  border-color: var(--cv-dark) var(--cv-hilite) var(--cv-hilite) var(--cv-dark);
  box-shadow: inset  1px  1px 0 var(--cv-shadow),
              inset -1px -1px 0 var(--cv-light);
}

/* pulsado: invierte y desplaza el contenido 1px */
.cv-out:active { padding: 1px 0 0 1px; }
```

Reglas duras:

- `border-radius: 0` en todos los controles interiores: botones, campos,
  paneles, pozos, celdas de galería, barras.
  Excepciones, y son las únicas **cinco**: la carcasa exterior de la
  ventana (`--cv-radius-shell`, 7px), las pestañas del riel de biblioteca
  (borde derecho redondeado), el botón circular de la barra de
  transporte, el radio y el punto de LED. Las tres primeras están en las
  referencias; las dos últimas son redondas porque **la forma es el
  significado** — un radio cuadrado es una casilla y un LED cuadrado no
  es un LED. Si dudas, es cuadrado.

  > Aquí ponía "las únicas tres" y se quedó atrás: el radio y el LED se
  > añadieron en la sesión 4 y `CLAUDE.md` y `VISUAL.md` §6 llevan cinco
  > desde entonces.
- **La frontera entre los dos sistemas de profundidad es explícita.**
  Carcasa, riel y barra de transporte: sombreado blando y degradados
  largos. Todo lo que vive dentro de un panel: bisel duro de 1px. Un
  componente pertenece a un sistema o al otro, nunca a los dos.
- Interior: sombras = desplazamientos duros de 1px, nunca blur.
- Carcasa: blur permitido (`--cv-shell-shade`), igual que bajo menús y
  modales, porque la carcasa es un objeto físico y ellos flotan.
- Degradados del interior: 2 paradas recorriendo menos del 12% de
  luminancia. Un degradado visible dentro de un panel es un error.
- Degradados de la carcasa y del chrome: sin límite. La barra de
  transporte de la referencia recorre 31.8%, y ese recorrido *es* el
  gesto. La regla del 12% aplicada a la carcasa prohibía justamente lo
  que hay que imitar.
- `:focus-visible` = `outline: 1px dotted #000; outline-offset: -3px`. Es
  literalmente el rectángulo de foco de Windows 2000 y cumple accesibilidad
  moderna. Convergencia feliz: no hay que elegir.

### 5.5 Layout

```
   ╭─ platillo ─────────────────────────╮   ╭─ hombro ──╮
 ◉ │  (orbe = menú)                      ╰───╯       ─  × │
├ [Open▾] [Rescan] │ 🔍 Search media…    │ ALL PHOTOS VIDEOS │ ▤▦ ┤
│┌ 176 ────────┐┌──────── escenario negro ────────┐┌ 216 ────┐│
││ CAMERA      ││ ┌────┐ ┌────┐ ┌────┐ ┌────┐    ││FILE INFO││
││ ▣ ALL   360 ││ │    │ │    │ │    │ │  ▶ │    ││         ││
││ ▣ PHOTOS 342││ └────┘ └────┘ └────┘ └────┘    ││DSC01234 ││
││ ▣ VIDEOS  18││ DSC0001 DSC0002 DSC0003 MOV001 ││ .JPG    ││
││─────────────││ 2.4 MB  2.1 MB  3.0 MB   00:32 ││…        ││
││ STORAGE     ││                                 ││         ││
││ 1.42/3.80 GB││ ┌────┐ ┌────┐ ┌────┐ ┌────┐    ││         ││
││ ███████░░░░ ││ │    │ │▓▓▓▓│ │    │ │    │    ││         ││
││─────────────││ └────┘ └────┘ └────┘ └────┘    ││         ││
││ Sony DSC-H70││                                 ││         ││
│└─────────────┘└─────────────────────────────────┘└─────────┘│
├ ◀ ▶   3 ITEMS SELECTED · 8.4 MB     ╔═════════╗             ┤
│                                     ║ IMPORT  ║             │
├ ● SCAN COMPLETE       342 PHOTOS   18 VIDEOS      00:04.2   ┤
└────────────────────────────────────────────────────────────┘
```

El escenario negro hundido en la carcasa aciano es el gesto heredado de la
referencia y lo que impide confundir esto con una web app.

Dos correcciones sobre la versión anterior de este esquema:

1. **No hay barra de título ni barra de menú** — *a tamaño mínimo*. El
   dibujo las tenía y era un residuo de pensar esto como una ventana
   clásica. A tamaño mínimo no lo es: la carcasa flota, el canto superior
   es el platillo con el hombro derecho (ver `components/ShellFrame.tsx`)
   —que recortaría una franja puesta ahí— y el único punto de entrada de
   menú es el orbe.

   **A tamaño completo sí las hay, y esto es una reversión.** Al fijar
   `Windows-Media-Player-9.png` como referencia de la disposición
   acoplada quedó claro que el orbe solo no tiene dónde poner la docena
   de comandos que hace falta. El orden es franja de título, barra de
   menús en banda propia, y debajo la aplicación; el orbe se queda, en la
   banda 3. Ver `CLAUDE.md`, que es la que manda, y el commit
   `5297f3c`.
2. El chasis no es plateado. Es azul aciano — ver el encabezado de
   CLAUDE.md, que ya lo decía, y §5.3.

### 5.6 La celda de galería

Miniatura hundida 1px en el escenario, marco negro de 1px, fondo `#17191A`
mientras carga. Debajo: nombre de archivo (10px, plata, izquierda, ellipsis
en el medio) y fecha + tamaño (10px mono, verde apagado, derecha).

Seleccionada: relleno `--cv-select`, texto blanco, rectángulo punteado de
foco. Video: ▶ en esquina inferior izquierda sobre banda semitransparente,
duración en verde fósforo a la derecha.

Tamaños de miniatura en tres pasos desde el toolbar: 128 / 192 / 256px.
Columnas calculadas por `ResizeObserver`, no `auto-fill` (hace falta el
número exacto para virtualizar).

### 5.7 Modo oscuro

No es "fondo #111". Es **el mismo chasis fundido en gunmetal**. Cambia solo
el bloque de tokens; geometría, bevels, métricas y escenario son idénticos.

```css
--cv-face:   #3B3A36;
--cv-hilite: #565550;   /* el highlight sigue existiendo, solo baja */
--cv-light:  #474641;
--cv-shadow: #26251F;
--cv-dark:   #141310;
```

El escenario ya era negro, así que en oscuro el programa gana coherencia en
vez de perderla.

El modo oscuro es, estructuralmente, el hermano débil de esta estética. La
identidad de la referencia vive en el salto de luminancia entre el chasis
plateado y el escenario negro, y en oscuro ese salto se comprime. Por eso el
tema claro es el canónico: es el que se usa para evaluar decisiones
visuales. El oscuro se calibra después, para que el relieve siga siendo
legible.

---

## 6. Filesystem

`walkdir` con `follow_links(false)` y `max_depth(12)`.

Exclusiones, pensadas para tarjetas reales:

```
$RECYCLE.BIN, System Volume Information, .Trashes, .Spotlight-V100,
.fseventsd, MISC, Thumbs.db, desktop.ini
archivos que empiezan por "._"   ← AppleDouble: cualquier tarjeta que haya
                                   pasado por un Mac está llena de estos,
                                   y son JPEG falsos de 4 KB
```

No se excluye `PRIVATE/`: ahí viven los videos AVCHD.

Por entrada se recoge `path`, `file_name`, `size`, `modified`, `kind` y un
`id` estable = blake3 corto de la ruta absoluta. **El EXIF no se lee durante
el escaneo**; triplicaría el tiempo. Se lee bajo demanda (§8).

### Rutas en Windows

- Nunca `path.to_str().unwrap()`. Todo viaja como `PathBuf`; hacia el
  frontend se serializa con `to_string_lossy()` solo para mostrar, y el
  identificador real es el `id`, no la cadena.
- Prefijo `\\?\` para rutas de más de 260 caracteres.
- Acentos, kanji y emoji funcionan porque `OsString` en Windows es UTF-16.

### Errores por entrada, nunca abortar

Si una carpeta da `EACCES`, se emite `scan:error`, se incrementa un contador
y el walker continúa. La barra de estado dice "SCAN COMPLETE — 3 folders
skipped", con el detalle en Tools → Diagnostics.

### Detección de unidades

`sysinfo` da lista de discos, punto de montaje, etiqueta, espacio y flag de
extraíble. Sondeo cada 2s desde un task de fondo que emite `drives:changed`
solo cuando el conjunto cambia. Por cada unidad extraíble se comprueba si
existe `DCIM/` en la raíz y se marca `DCIM DETECTED`.

`WM_DEVICECHANGE` sería la forma correcta de detectar inserción al instante,
pero requiere enganchar el window procedure de Win32 y añade superficie de
fallo. Se empieza con sondeo; si los 2s molestan, se cambia en Fase 11.

### Drag & drop

Tauri 2 emite `tauri://drag-drop` con las rutas. Carpeta → escanear;
conjunto de archivos → biblioteca directa; `DCIM` → escanear desde ahí.
Un solo punto de entrada que llama al mismo `open_source(path)` que el botón.

---

## 7. Detección de formatos

Fuente única en `src-tauri/src/media/formats.rs`:

```rust
const IMAGE_EXTENSIONS: &[&str] =
    &["jpg","jpeg","png","webp","heic","tiff","tif","mpo","arw"];
const VIDEO_EXTENSIONS: &[&str] =
    &["mp4","mov","avi","m4v","mkv","mpg","mpeg","mts","m2ts","mod"];
const SIDECAR_EXTENSIONS: &[&str] = &["thm","modd","moff"];  // se consumen
```

Esas listas son las de verdad, copiadas del módulo. Aquí ponían otras
—con `heif`, `bmp`, `3gp` y `wmv`, y sin `arw`— y llevaban desfasadas
desde que el módulo se escribió. No es inocuo: este documento es lo que
se lee para saber qué soporta el programa, y un `.3gp` prometido aquí y
ausente allí es una foto que el usuario no ve y no sabe por qué.

`arw` —el RAW de Sony— entró porque una Cyber-shot con modo RAW deja el
archivo en la misma tarjeta, y no listarlo lo haría invisible. `bmp` está
en la lista de lo decodificable pero no en la de lo que se lista: ninguna
cámara escribe BMP, y aceptarlo solo servía para que una captura de
pantalla suelta apareciera entre las fotos.

El frontend la obtiene con `get_supported_formats()`. **No hay una segunda
copia en TypeScript.** Añadir un formato es editar una línea de Rust.

Detalles que vienen de cámaras reales:

- **`.THM`**: Sony y Canon escriben un JPEG hermano de 160×120 junto a cada
  video (`MOV001.AVI` + `MOV001.THM`). No se muestra como foto; se consume
  como miniatura del video. Resuelve gran parte del problema sin ffmpeg.
- **`.MPO`**: fotos 3D de Sony. Es un JPEG con una segunda imagen
  concatenada; el primer frame decodifica bien. Se trata como foto.
- **`.MOD`**: videos de JVC/Canon antiguas, en realidad MPEG-2.
- La extensión se normaliza a minúsculas; las cámaras escriben `.JPG`.
- Un archivo de 0 bytes o truncado se lista con miniatura de error, no
  tumba el escaneo.

No se hace sniffing de magic bytes durante el escaneo: con 5.000 archivos
serían 5.000 aperturas extra por un beneficio marginal. Las cámaras no
mienten con las extensiones. El sniffing ocurre implícitamente al generar
la miniatura.

---

## 8. Miniaturas

Cascada de cuatro niveles, de más barato a más caro:

```
0. Primera pasada: JPEG embebido en EXIF → ~0,7 ms, borroso, no se cachea
1. ¿Existe en caché en disco?            → servir, ~1 ms
2. ¿Es video y tiene .THM hermano?       → escalar ese JPEG de 160×120
4. Decodificar a 1/8 + redimensionar     → ~64 ms
3. ¿Falló? ¿Hay JPEG embebido en EXIF?   → la red
```

**El nivel 0 es nuevo y es el que hace que la galería se sienta
instantánea** — que es literalmente lo que esta sección prometía del nivel
3 y no se cumplía. La cuadrícula pide dos cosas por celda: la vista previa
del EXIF y la miniatura de verdad. La primera llega en 0,7 ms **porque no
lee el archivo**: solo los primeros 256 KB, donde está el EXIF, así que la
decodificación de entropía del flujo completo —55 de los 64 ms— no llega a
plantearse. Las 356 fotos de la tarjeta medida son 253 ms en total.

Sale borrosa en una celda de 256 y es lo que se pretende: no compite con
una miniatura mejor, compite con el hueco gris. La definitiva se dibuja
encima en cuanto llega, sin transición.

No se cachea en disco: son 2-3 KB que se rehacen en un milisegundo, así
que abrir el archivo de caché costaría más, y guardarlas metería cientos
de archivos diminutos en un presupuesto pensado para otra cosa.

**El nivel 3 acabó el último, y no el tercero.** Aquí ponía que era "el
que hace que la galería se sienta instantánea": se serviría el JPEG de
160×120 del IFD1 como preview borrosa y el nivel 4 lo reemplazaría en
segundo plano. Construyéndolo, esa idea se cayó por dos sitios y los dos
se quedan escritos, porque el razonamiento de partida sonaba impecable.

**El tamaño.** La escala mínima del chasis es 1,75 (`utils/scale.ts`), así
que la celda más pequeña —128 unidades de diseño— pide **224 px**, y las
grandes pasan de 800. El 160×120 de la cámara habría que ampliarlo casi al
doble. Eso no es una vista previa: es una miniatura mala, y encima
cacheada.

**La calidad, incluso cuando el tamaño diera.** Una cámara moderna puede
dejar ahí un 320×240, que para 224 px "cabe". Pero ya es un JPEG, así que
servirlo es recomprimir lo comprimido partiendo de una imagen que ya
perdió casi todo el detalle. Este proyecto subió la calidad JPEG de 82 a
90 porque el 82 se llevaba por delante los bordes finos; cambiar eso por
una doble compresión sería deshacer esa decisión sin decirlo.

**Y el sitio donde sí gana**, que es donde está: cuando la decodificación
completa **falla**. Hasta ahora eso dejaba una celda rota, y una tarjeta
vieja con sectores malos (§12, riesgo 5) conserva la cabecera EXIF mucho
más a menudo que los datos de imagen. Ahí el nivel 3 no compite con nada,
porque no había nada. Sale al tamaño de la vista previa y no al pedido
—el redimensionador no amplía nunca— y la celda la estira con CSS, que es
honesto y no se cachea.

**`CACHE_VERSION` no se sube.** La regla de `cache/key.rs` es subirla
cuando cambie algo que altere el resultado, y aquí no cambia: el nivel 3
solo produce bytes donde antes no se producía ninguno. Tirar la caché de
todo el mundo por una rama que solo se alcanza con archivos rotos sería
cobrar a todos por el caso de unos pocos.

**Pool**: la **mitad** de los procesadores lógicos, sobre una pila
**LIFO**, no una cola FIFO: lo último que pidió el usuario es lo que está
mirando, y lo primero que pidió pasó de largo hace cuatro pantallas.
Servir en orden de llegada es servir en orden de irrelevancia. Vive en
`media/pool.rs` y cuelga de `AppState`, como decía la cabecera de
`state.rs` desde el principio.

Fueron `available_parallelism() - 1` hasta que se midió con una tarjeta
real. Ese método devuelve los **lógicos**, así que en una máquina de 6
físicos y 12 lógicos dejaba once hilos decodificando y ningún margen: el
proceso que pinta la ventana es otro y se quedaba sin turno. De ahí los
tirones al desplazarse mientras la galería se llenaba.

Generando 60 fotos de 16 Mpx, el rendimiento sube **casi lineal** de 16,3
fotos/s con un trabajador a 104,8 con once. **No hay rodilla**, así que el
número no se elige por rendimiento: se elige por cuánto dejar libre, y
sobre las 356 fotos de la tarjeta eso cuesta **un segundo** (4,4 s con
seis contra 3,4 s con once). Un segundo de más en las miniaturas
definitivas no se percibe —menos aún desde que la vista previa llena la
cuadrícula en 253 ms—; un desplazamiento a tirones se percibe siempre.

Dos cosas cambiaron al construirlo, y las dos se quedan escritas.

**No es un `Semaphore` de `tokio`.** Aquí ponía eso, y pedirlo por su
nombre obligaría a declarar `tokio` como dependencia directa — hoy solo
entra de forma transitiva por Tauri, y §4 es una lista deliberada. Un
pool de hilos con `Mutex` + `Condvar` de la stdlib hace exactamente lo
mismo, y además sale mejor: con trabajadores fijos que sacan de una pila,
el LIFO es la estructura de datos, no una prioridad que haya que
imponerle a un semáforo que no ordena a sus esperadores.

**El token de generación no se construye**, y no es un olvido. La idea
era que la petición muriera si el `<img>` se desmontaba por scroll, y
Rust no puede saberlo: `UriSchemeResponder` es un callback sin señal de
desconexión, así que el navegador cancela su lado y a este lado no llega
nada. Descartar a ciegas es peor que no descartar — un trabajo que se
tira sin contestar deja el `<img>` colgado para siempre, y contestarle
404 deja una celda rota que ya no se reintenta. Una miniatura que tarda
es un defecto; una que no llega nunca es un fallo.

El LIFO ya resuelve lo que el token pretendía: una petición vieja no se
descarta, pierde contra todas las nuevas y se sirve cuando la pila se
vacía, que es cuando ya no estorba.

**El carril rápido ya existe**, y no por los aciertos de caché sino por
la vista previa del EXIF. Aquí ponía que dos pilas eran demasiada
complicación para lo que se ganaba; con una tarjeta de verdad delante,
una vista previa de 0,7 ms esperando detrás de once decodificaciones de
64 llegaría **después** que la miniatura que venía a tapar, o sea que no
taparía nada. `submit_first` empuja a la pila rápida y los trabajadores
la vacían antes. No deja sin turno a la lenta: las vistas previas se
piden una vez por celda y se acaban.

**Lo que sigue pendiente**: el acierto de caché se resuelve dentro del
trabajo, no antes de encolarlo, así que todavía puede esperar detrás de
decodificaciones. Ahora que existe el carril, meterlo ahí es pequeño.

**Redimensionado**: `image::imageops::resize` con Lanczos3, JPEG calidad
90 (ver arriba).

**El escalado DCT ya no está aplazado.** Esta sección lo dejaba
condicionado a medirlo con una tarjeta real; la medición se hizo con una
Sony de 356 fotos a 4608×3456 y salió **245 ms por foto**, en release y
con la caché del sistema caliente. Con 356 fotos son 87 segundos de CPU
que ahogan al hilo que pinta la interfaz — el riesgo #8 de §12,
ocurriendo.

Se decodifica a **1/8** (576×432 en vez de 4608×3456) y baja a **64 ms**,
3,8 veces menos. No baja más porque el resto **no se puede evitar**: el
desglose por etapas es leer 2 ms, decodificar 55-70, EXIF 0,1, encajar 4 y
codificar 1,5. Escalar salta el IDCT y el sobremuestreo, pero la
decodificación de entropía del flujo entero hay que hacerla igual. Ese es
el suelo de este camino, y por debajo solo se baja no leyendo el archivo
—que es lo que hace la vista previa embebida.

**Lo hace `jpeg-decoder` y no `image`**, por lo que dice §4: `image`
decodifica JPEG con `zune-jpeg`, que no expone nada parecido.

**La trampa que tiene, y que casi cuela una miniatura borrosa.**
`choose_idct_size` acepta una escala si **cualquiera** de las dos
dimensiones alcanza lo pedido —`||`, no `&&`— así que en la práctica
decide mirando el lado largo. Para encajar la imagen entera es justo lo
correcto; para recortar un cuadrado no, porque ahí manda el lado corto.
Una panorámica de barrido de 7152×1080 habría vuelto como 894×135 y
habría que ampliarla casi al doble, y cachearla así. Se compensa pidiendo,
a lo largo, lo que proporcionalmente equivale a querer el objetivo a lo
corto.

**Rotación**: se aplica la orientación EXIF (1–8) al generar. Sin esto, la
mitad de las fotos verticales salen tumbadas.

**HEIC**: `libheif` es pesado y con implicaciones de licencia. Los HEIC se
listan, cuentan e importan correctamente desde el día uno (copiar no
requiere decodificar). La previsualización queda como mejora opcional vía
WIC. Además HEIC viene de iPhones, no de Cyber-shots: es el formato menos
relevante para este producto.

### Miniaturas de video — decisión de producto

| Vía | Cobertura | Coste |
|---|---|---|
| `.THM` hermano | mayoría de cámaras 2000s | cero |
| Frame vía `<video>` + `<canvas>`, cacheado en Rust | MP4/H.264, algunos MOV | cero |
| Placeholder de tira de película con contenedor y códec | el resto | cero |
| ffmpeg empaquetado | todo | **+80 MB al instalador** |

Se descarta ffmpeg. Multiplicaría por diez el instalador para mejorar la
vista previa de un puñado de AVI, en una app cuyo mandato es ser ligera. El
placeholder no es una derrota: una celda con tira de película, etiqueta
`AVI · MJPEG` y duración es lo que PictureGear mostraba en 2004, y es honesta.

### Caché

```
%LOCALAPPDATA%\com.cyberview.app\cache\thumbs\a3\a3f9c2...e1.jpg
```

Esa carpeta es el `identifier` de `tauri.conf.json`, y hasta la sesión 6
decía `samuel`: la caché no caía donde este documento afirmaba. Se
corrigió antes de que hubiera usuarios, que es cuando invalidar una caché
regenerable no le cuesta nada a nadie.

Tauri avisa al construir de que un identificador terminado en `.app`
choca con la extensión de bundle de macOS. Se deja igual y se anota aquí
para que nadie lo "arregle" y mueva la carpeta otra vez: macOS no es
objetivo —`CLAUDE.md` fija Windows 10/11— y esta ruta está escrita en
este documento y en el módulo que la usa.

Clave = `blake3(path ‖ mtime ‖ size ‖ target_size ‖ CACHE_VERSION)`,
primeros 2 hex como directorio para no meter 5.000 archivos en una carpeta
(NTFS se degrada).

**Sin índice, sin SQLite.** El nombre de archivo *es* la clave: buscar en
caché es un `File::open`. Detectar cambios es automático (si cambia mtime o
tamaño, cambia la clave). `CACHE_VERSION` invalida todo si mejora el
algoritmo de redimensionado.

**Un acierto no reescribe la fecha.** Tocarla en cada acierto —que es lo
que pasa al desplazarse por una cuadrícula ya generada— significaba abrir
el archivo para leerlo, cerrarlo y **volver a abrirlo en escritura** solo
para ponerle la hora, con la respuesta esperando. La purga reparte por
presupuesto y le da igual si algo se vio hace cinco minutos o cincuenta,
así que solo se rejuvenece lo que ya tiene más de una hora.

**Un fallo no se cachea.** Todas las respuestas salían con `immutable` y
un año de validez, incluidos los 404: una miniatura que fallara una vez
—la tarjeta parpadea, el archivo está abierto por otro— se quedaba rota en
el WebView para siempre, porque ya no se volvía a pedir.

Purga: task de arranque con 5s de retardo que suma tamaños y borra por
**último acceso** ascendente hasta bajar de 512 MB. Vive en `cache/purge.rs`,
compartida con la caché de copias reproducibles, y la dispara
`commands/cache.rs` desde el `setup`. Tools → Cache muestra el tamaño y
ofrece vaciado (los comandos existen; la pantalla llega en la fase de los
menús).

Por último acceso y no por mtime, que es lo que ponía aquí, porque lo que
interesa conservar es lo que se mira y no lo que se escribió antes. Eso
obliga a un detalle que parece menor y no lo es: **en Windows leer un
archivo no actualiza su fecha de acceso** (`NtfsDisableLastAccessUpdate`
viene activado por defecto desde Vista), así que cada acierto de caché la
toca a mano. Sin eso, el LRU ordenaría por fecha de escritura y tiraría
justo la miniatura que más se usa por ser la más vieja.

Los 5 segundos son reparto, no prudencia: abrir el programa es cuando más
cosas compiten —la ventana, el WebView, la primera lectura de unidades— y
recorrer dos cachés enteras ahí se nota en lo único que se está mirando.

---

## 9. EXIF

`kamadak-exif` sobre un `BufReader`, **leyendo solo la cabecera**.

| Mostrar | Tag | Si falta |
|---|---|---|
| Camera / Model | `Make`, `Model` | fila oculta |
| Date / Time | `DateTimeOriginal` → `DateTimeDigitized` → mtime | marcada con ° |
| Resolution | `PixelXDimension` → cabecera de imagen | fila oculta |
| ISO | `PhotographicSensitivity` | fila oculta |
| Shutter | `ExposureTime` como 1/250 | fila oculta |
| Aperture | `FNumber` como F3.5 | fila oculta |
| Focal length | `FocalLength` en mm | fila oculta |
| Orientation | `Orientation` | asumir 1 |

**Una fila sin dato se oculta, no muestra "—".** Un panel medio vacío de
guiones parece roto; un panel corto parece correcto. Sin EXIF en absoluto,
el panel muestra lo que sabe el filesystem bajo el título FILE INFORMATION
en vez de CAMERA INFORMATION. Nada se rompe: cambia el título.

Detalles reales:

- EXIF no tiene zona horaria. Fechas como local naive, formateadas con
  `Intl.DateTimeFormat`. No se inventa un offset.
- Fechas basura (`0000:00:00 00:00:00`, común en cámaras baratas) se
  descartan y se cae al mtime.
- EXIF corrupto devuelve `Err` y se trata como "sin EXIF". Nunca propaga.

**Lectura perezosa y cacheada en memoria.** Una excepción: al terminar el
escaneo se lee el EXIF de los primeros 20 archivos en segundo plano para
deducir el modelo predominante y escribir "Sony DSC-H70". Veinte lecturas
de cabecera es coste despreciable por un detalle que hace mucho por la
identidad. Vive en `metadata/model.rs`, que esta sección listaba en §3 y
nunca existió.

**Va en su propio evento, `scan:camera`, y no dentro de `scan:finished`.**
El campo `camera_model` estaba en el payload de `finished` desde el primer
día, siempre a `None`. Llenarlo ahí habría significado leer veinte
cabeceras antes de emitirlo, y desde un lector USB 2.0 eso puede ser medio
segundo de SCAN COMPLETE retrasado —y con él el orden final de la
cuadrícula— por un rótulo. Que el rótulo llegue tarde no molesta a nadie.

Eso convierte a `scan:camera` en el **último** evento del escaneo, y el
frontend da de baja sus oyentes ahí y no en `finished`. Hacerlo en
`finished` los cerraría un instante antes de que llegue este, y el fallo
sería mudo: una tarjeta que dice `SD CARD` teniendo EXIF de sobra.

Se cuenta el más frecuente y no se cree al primero, porque una tarjeta
reutilizada puede traer cuatro fotos viejas de otra cámara. Con empate
gana el menor alfabéticamente: si decidiera el orden de `walkdir`, volver
a escanear la misma tarjeta podría dar otra respuesta.

Ese modelo alimenta tres sitios: el panel `CAMERA STORAGE` —que sin él
dice la etiqueta del volumen, y sin ella `SD CARD`, nunca una heurística—,
el rótulo del chasis, y la búsqueda por cámara de `SPEC.md` §22, que
también gana la búsqueda por fecha. El modelo es de la biblioteca y no de
cada archivo, así que si la consulta casa con él casan todos: con una
tarjeta de una cámara, que es el caso, esa es la respuesta correcta.

---

## 10. Importación

### Fase 1 — `plan_import(items, destination, options) -> ImportPlan`

Calcula la ruta destino de cada archivo según plantilla, comprueba
existencia, clasifica en `New | Conflict | IdenticalDuplicate`, devuelve
totales. No escribe nada.

Plantilla por defecto `{year}/{month}/{type}` sobre `Pictures/CyberView/`,
con tokens configurables (`{year} {month} {month_num} {day} {date} {camera}
{type}`). La fecha viene del EXIF `DateTimeOriginal` con mtime de respaldo,
para que una foto de 2012 aterrice en `2012/September/` y no en hoy.

### Fase 2 — la UI resuelve conflictos

Diálogo con nombre, tamaño y fecha de ambos lados, SKIP / REPLACE /
KEEP BOTH, y "Apply to all remaining conflicts".

### Fase 3 — `execute_import(plan_id, resolutions)`

```
1. copiar a  DSC01234.JPG.cvpart
2. verificar tamaño
3. aplicar mtime original (filetime)
4. rename atómico a DSC01234.JPG
```

El temp + rename es fundamental: si el usuario saca la tarjeta a media
copia, nunca queda un JPEG truncado con nombre definitivo. Los `.cvpart`
huérfanos se limpian al arrancar, en el mismo barrido que purga las
cachés.

Ese barrido mira **solo bajo los datos locales de la aplicación**, y esa
acotación es deliberada. La carpeta de destino del usuario no se recorre:
es suya, puede tener cualquier cosa dentro, y un borrado recursivo por
extensión sobre ella es exactamente la clase de código que la invariante
de `CLAUDE.md` existe para que no exista. Los parciales del destino los
limpia `copy_file` cuando falla, que es quien sabe con certeza que los
escribió él.

`std::fs::copy` por debajo de 64 MB (usa `CopyFileExW`, lo más rápido
disponible); copia manual en bloques de 8 MB para videos grandes, para
emitir progreso intra-archivo y atender cancelación.

**Errores por archivo, nunca fatales.** Si tres archivos fallan por sectores
malos, los otros 339 se copian y el resumen lo dice.

### La invariante en el código

No existe ninguna función de mover ni de borrar en `import/`. No hay una
opción "move" desactivada en la UI. **La capacidad no está escrita.** Un bug
no puede borrar las fotos de alguien si el código para borrarlas no existe.

---

## 11. Duplicados

**Nivel 1 — Colisión de ruta.** Único disparador del diálogo.

**Nivel 2 — Huella rápida.** Si colisiona, se comparan `size` y `mtime`. Si
ambos coinciden, casi con seguridad es el mismo archivo ya importado: se
marca `IDENTICAL` y se preselecciona SKIP, evitando preguntar lo obvio.

**Nivel 3 — Hash de contenido.** Solo si el tamaño coincide pero el mtime no,
o si el usuario pulsa "Verify". Fotos: blake3 completo (4 MB ≈ 4 ms).
Videos > 256 MB: hash de `size ‖ primer MB ‖ último MB`, marcado en la UI
como verificación rápida para no mentir sobre la garantía.

Vive en `import/duplicates.rs` —el módulo que §3 listaba y no existía— y
se pide con el comando `verify_entries`, no desde el plan: verificar
treinta conflictos de vídeo puede ser un minuto de lectura, y
`plan_import` tiene que contestar en el acto para poder enseñar totales.

El veredicto viaja con su **confianza**, y eso es lo que hace honesta la
función. `Exact` es que se leyeron los dos archivos enteros; `Sampled`,
que solo se miraron el tamaño y las dos puntas. La pantalla dice
`SAME FILE` o `SAME (QUICK CHECK)` según cuál sea, porque el usuario está
decidiendo si sobreescribe una foto suya y llamar idénticos a dos
archivos de los que se han mirado dos megas de ochocientos sería mentir
sobre lo único que este programa promete.

Un tamaño distinto zanja la pregunta sin abrir nada, y la zanja `Exact`:
dos archivos de distinto tamaño no son el mismo, y eso se sabe seguro sin
leer un byte.

Un veredicto de "idénticos" preselecciona SKIP, igual que hace el nivel 2
cuando puede decidir solo. Preselecciona, no impone.

**KEEP BOTH** genera `DSC01234 (2).JPG`, convención de Windows.

**No se deduplica dentro de la tarjeta.** Hashear 5.000 archivos al escanear
serían minutos de espera para resolver un problema que las tarjetas no
tienen: la cámara no duplica archivos. Caso clásico de funcionalidad añadida
porque es técnicamente posible.

---

## 12. Riesgos

| # | Riesgo | Severidad | Mitigación |
|---|---|---|---|
| 1 | **Códecs de WebView2.** Reproduce MP4/H.264 y WebM. No AVI/MJPEG, MKV, MTS ni muchos MOV — precisamente lo que graban las cámaras de los 2000 | **Alta** | **Resuelto de otra manera, ver abajo.** La mitigación original —aviso + `[ PLAY IN WINDOWS ]` vía `tauri-plugin-opener`— sigue puesta como red, pero ya no es lo primero que pasa |
| 2 | Miniaturas de video sin ffmpeg | Media | Cascada `.THM` → **miniatura del Shell** → frame en webview → tira de película |
| 3 | **Barra de título propia.** `decorations: false` es necesario para la identidad, pero puede degradar snap (Win+flechas) y bordes de resize | Media | Arrastre con `data-tauri-drag-region` + doble clic para maximizar. **Verificar en Fase 1, no en Fase 14.** Plan B: `decorations: true` con strip interno propio |
| 4 | Decodificar HEIC | Baja | Se lista e importa siempre; preview opcional vía WIC |
| 5 | Tarjeta retirada a media operación | Media | Copia atómica; error de IO invalida la biblioteca y muestra `THE MEMORY CARD WAS REMOVED` |
| 6 | Rutas largas y Unicode en Windows | Media | `PathBuf` en todo, prefijo `\\?\`, cero `unwrap()` sobre `to_str()` |
| 7 | **Cámaras MTP/PTP** (USB que no montan como unidad) | Fuera de alcance | El SPEC §33 acota a dispositivos montados como unidad. MTP requiere WPD COM, un subproyecto entero. **Documentar explícitamente en el README** |
| 8 | Congelación de UI con 5.000 archivos | **Alta** | Escaneo en stream, virtualización, protocolo URI, pool acotado |
| 9 | Crecimiento de la caché | Baja | Presupuesto 512 MB, purga LRU en arranque |
| 10 | CSP y protocolos propios | Baja | Declarados desde el primer commit |
| 11 | Fotos rotadas | Baja | Orientación EXIF en miniatura y visor |
| 12 | Archivos `._*` de macOS | Baja | Excluidos en el escáner |

### Sobre el riesgo 1: lo que se descubrió usándolo

La mitigación de arriba se construyó y funciona, y durante un rato fue
todo lo que había. Después apareció un dato que aquí no se tenía:
**Windows sí decodifica esos archivos**. Se vio por casualidad — la
miniatura del Shell de un `.MP4` que WebView2 daba por imposible existe y
se ve, y la pinta un descodificador del sistema.

De ahí sale `media/transcode.rs`: Media Foundation lee con esos
descodificadores y escribe una copia en H.264, que el visor reproduce por
`cvmedia://` como cualquier otra cosa. Se prepara **al abrir el vídeo**,
solo ese archivo, y se guarda en `cache/playable` con presupuesto y purga.

No contradice la decisión de no traer ffmpeg (§13.2): no añade ni un byte
al instalador ni una dependencia: el crate `windows` ya estaba para
`SetWindowRgn` y solo se habilita otro módulo suyo. Y si algo falla —un
Windows N sin Media Feature Pack, un códec que el sistema tampoco tenga—
se cae a la mitigación original, que sigue entera.

---

## 13. Decisiones para mantener CyberView ligero

1. **`image` con `default-features = false`.** Los features por defecto
   arrastran AVIF, OpenEXR, DDS, farbfeld: varios MB por formatos que
   ninguna cámara produce.
2. **Sin ffmpeg.** Decisión de producto. 80 MB por miniaturas de AVI es mal
   intercambio.
3. **Sin base de datos.** La caché usa el nombre de archivo como clave. Los
   ajustes son un JSON. La biblioteca vive en memoria y muere al cerrar,
   porque es una sesión, no un catálogo. CyberView no es un DAM.
4. **Sin Tailwind ni librería de componentes.** Unos pocos miles de líneas
   de CSS escritas a propósito, en vez de un framework del que se usa el 8%.
5. **EXIF perezoso.** Leerlo al escanear triplicaría el tiempo para datos
   que el usuario mira en tres archivos de cada trescientos.
6. **Sin router, sin gestor de estado pesado, sin librería de fechas.**
7. **La UI no almacena bytes de imagen.** El store guarda metadatos; los
   píxeles los gestiona el navegador con su propio ciclo de vida.
8. **Sin telemetría, sin actualizador, sin red.** `tauri.conf.json` no
   declara ninguna capacidad HTTP. La ausencia de red es verificable por
   cualquiera que abra el archivo, garantía más fuerte que una promesa.

**Objetivos**: instalador < 12 MB. Memoria residente con 3.000 archivos
cargados < 250 MB.

**Medido en la sesión 6**, primera vez que se construye de verdad:

| Artefacto | Tamaño |
|---|---|
| `CyberView_0.1.0_x64-setup.exe` (NSIS) | **2,08 MB** |
| `CyberView_0.1.0_x64_en-US.msi` | 2,99 MB |
| `CyberView.exe` | 6,22 MB |

Sobra margen: el objetivo era doce megas y el instalador son dos. Lo
explican las decisiones de esta sección, y sobre todo no traer ffmpeg
—habrían sido 80 MB sobre estos 2— y `image` con `default-features =
false`. El binario pesa más que el instalador porque el instalador
comprime.

La memoria **sigue sin medirse** con biblioteca cargada: hace falta una
tarjeta con miles de archivos. Lo único medido es el arranque en vacío,
45 MB estables.

---

## 14. Decisiones acordadas

- **Idioma de UI**: inglés, centralizado en `src/strings.ts`. El inglés
  técnico es parte de la textura de época. Español se añade después sin
  tocar componentes. Documentación y README en español.
- **Barra de título propia**: `decorations: false`, verificado en Fase 1
  con snap y resize reales. Plan B disponible (riesgo #3).
- **Videos AVI/MOV antiguos**: se listan, cuentan, seleccionan e importan
  siempre. La reproducción interna depende de los códecs del sistema, con
  salida limpia a reproductor externo.

## 14.1 Los menús, y lo que no se construyó de ellos

`SPEC.md` §21 lista cinco grupos. Lo que hay, y lo que falta con su
motivo, porque un menú incompleto sin explicación invita a completarlo
sin pensar:

| SPEC §21 | Estado |
|---|---|
| File → Open Folder | hecho |
| File → Open Camera | hecho (Fase de la tarjeta) |
| File → Import Selected | **no se puede**: no hay selección múltiple |
| File → Import All | es el `Import…` que ya existe |
| File → Exit | hecho |
| View → All / Photos / Videos | hecho |
| View → Details | no hay vista de detalle; el panel derecho ya la hace |
| Camera → Scan Again | es `Tools → Rescan Folder` |
| Camera → Camera Information | lo enseña el panel derecho y Diagnostics |
| Tools → Settings · Cache · Diagnostics | hecho |
| Help → About CyberView | **pendiente**, deshabilitado a propósito |

**`Import Selected` no es una entrada que falte, es una función que no
existe.** Pide selección múltiple en la galería, que nunca se construyó
—`VISUAL.md` §5 ya lo anotaba al descartar la barra de acción con
"3 ITEMS SELECTED"—. Ponerla ahora sería añadir una entrada de menú que
no puede hacer nada, o construir la selección múltiple de refilón dentro
de una fase de menús.

**El grupo `Camera` no se crea** porque sus dos entradas ya existen en
otro sitio: `Scan Again` es `Rescan Folder`, y la información de la
cámara la enseñan el panel derecho y Diagnostics. Un grupo entero para
duplicar dos comandos es exactamente lo que §21 avisa: *do not add
unnecessary features just to populate menus*.

**`About` sigue deshabilitado**, que es lo que estaba. Se apaga en vez de
fingir que abre algo. Cuesta poco y no se ha hecho porque una pantalla
"acerca de" sin versión ni licencia decididas sería inventarlas.

**`tauri-plugin-log` tampoco se añade**, aunque §4 lo apruebe. Un plugin
de log sin nada que escriba en él es dependencia por ceremonia.
Diagnostics enseña lo que el programa ya sabe —las entradas saltadas con
su código, los totales, la cámara— y eso no necesitaba un archivo de log.
El día que haga falta guardar el `detail` de `CvError`, que es lo único
que hoy no cruza el IPC, el sitio es un log y entonces el plugin tendrá
su motivo.

---

## 15. Abierto

- **Zoom en el visor** (SPEC §12). Razonable y pequeño, pero roza la regla
  de simplicidad del SPEC §47. Decidir antes de la Fase 5.

---

## 16. Fases

Cada fase deja el programa funcionando.

| Fase | Contenido |
|---|---|
| 1 | Scaffold, sistema visual base, chrome, HomeView, detección de unidades |
| 2 | Filesystem, Open Folder, escaneo recursivo |
| 3 | Detección de fotos y videos |
| 4 | Galería |
| 5 | Visor de fotos |
| 6 | Reproductor de video |
| 7 | Metadata |
| 8 | Importación |
| 9 | Duplicados |
| 10 | Caché de miniaturas |
| 11 | Performance (medición real con tarjeta) |
| 12 | Pulido visual |
| 13 | Accesibilidad |
| 14 | Build de Windows |

### Estado al cerrar los huecos del plan

Las fases 1 a 10 y la 13 están construidas, incluidas las piezas que se
habían dado por cerradas sin estar: la detección de unidades (Fase 1), el
orden de la biblioteca (Fase 4), el modelo de cámara (Fase 7), el nivel 3
de duplicados (Fase 9), la purga de caché (Fase 10) y el ajuste de texto
grande (Fase 13).

**La Fase 11 sigue abierta, y es la única que no se puede cerrar
escribiendo código.** Necesita una tarjeta de verdad con miles de
archivos, y de ella dependen tres cosas que hoy están razonadas pero no
medidas:

1. **El riesgo #8** —congelación con 5.000 archivos— solo está mitigado
   por construcción: escaneo en stream, virtualización, protocolo URI y
   ahora el pool acotado de `media/pool.rs`. Ninguna de las cuatro se ha
   cronometrado junta.
2. **El escalado DCT** de §8, que este documento deja explícitamente
   condicionado a esta medición y que sigue sin decidirse.
3. **El carril rápido para los aciertos de caché**, que el pool dejó
   apuntado: un acierto de ~1 ms puede esperar detrás de hasta `workers`
   decodificaciones de 150 ms.

El objetivo de memoria de §13 —menos de 250 MB con 3.000 archivos
cargados— tampoco se ha comprobado. Lo único medido hasta ahora es el
arranque en vacío: 45 MB estables tras quince ciclos del sondeo de
unidades, que descarta una fuga en el hilo pero no dice nada de la carga.

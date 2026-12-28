# Auditoría de CyberView

Fecha: 27 de diciembre de 2026. Estado revisado: rama `main`, commit `b576558`, **más los cambios sin commit**.
No se ha modificado código. Las pruebas de reproducción se escribieron fuera del proyecto.

## Resumen

La base es buena: capas reconocibles, tipos estrictos y muchos tests. El caos está en tres sitios: la **importación**, que puede perder fotos en silencio; el **visor**, que mezcla demasiado; y las **dependencias cruzadas** del frontend.

| Gravedad | Cantidad | Qué significa |
|---|---|---|
| Crítica | 4 | Pierde datos o escribe en la tarjeta |
| Alta | 7 | Una función falla o la aplicación se bloquea |
| Media | 16 | Frena cambios o falla en casos concretos |
| Baja | 9 | Limpieza |

**Lo primero es corregir la importación, antes de mover una sola carpeta.** Los tests actuales pasan con los cuatro fallos críticos dentro.

### Estado de la base

| Comprobación | Resultado |
|---|---|
| `npx tsc --noEmit` | Pasa |
| `npm test` | Pasa: 172 tests en 27 archivos |
| `vite build` | Pasa: 461 kB de JS, 145 kB comprimido |
| `cargo test` | Pasa: 257, y 1 omitido |
| `cargo clippy -- -D warnings` (el documentado) | Pasa |
| `cargo clippy --all-targets -- -D warnings` | **Falla**: 2 avisos en tests de `thumbnail.rs` (líneas 660 y 905) |

Cómo se probó cada hallazgo:
- **Reproducido**: una prueba lo provoca y se vio el resultado.
- **Leído**: se deduce del código, sin ejecutarlo.

---

## Estado del backend tras el refactor

Rama `refactor/backend`. El resto del documento describe el proyecto **antes** de estos cambios.

| Resuelto | Cómo |
|---|---|
| C1 | `import/guard.rs`: toda la unidad de la tarjeta está prohibida como destino. Se mira al planificar y al copiar |
| C2, C3 | Dos fotos con el mismo nombre se importan las dos; la segunda como `(2)`. No se pregunta |
| C4 | Un archivo aparecido después de planificar se conserva; el nuevo va al lado |
| A1 | Las fotos protegidas se copian; la copia queda editable y el original sigue protegido |
| A2 | La fecha sacada del archivo sale en hora local |
| A4 | Comando propio que solo abre vídeos. El permiso general del plugin se ha quitado |
| A5 | Los comandos que leen archivos corren fuera del hilo de la ventana |
| M1, M2, M4 a M7 | Planes acotados, cancelar no es un fallo, copias forzadas a disco, un parcial por trabajo |
| M8 | Confirmado y corregido: un vídeo de 90 fotogramas se quedaba en 16 si el sonido acababa antes |
| M12, M13, M14 | `tests/contract.rs`, capa `app/`, piezas compartidas |

## Estado del frontend tras el refactor

Rama `refactor/frontend`. Con esto no queda ningún hallazgo abierto salvo lo que se dice abajo.

| Resuelto | Cómo |
|---|---|
| La carcasa | Una sola pieza, `shell/casing/`, en vez de muchas cajas colocadas a mano. Guía en [`CARCASA.md`](CARCASA.md) |
| A3 | La importación usa la carpeta de Ajustes |
| A5 (progreso) | Preparar el plan dice cuánto lleva y se puede cancelar |
| A6 | Solo se montan las filas visibles, y el avance no las repinta |
| A7 | Un único dueño del tamaño de la ventana, `store/window.ts` |
| M3 | Avisa antes de copiar si no cabe, y no deja empezar |
| M9 | Cada tarjeta enseña su cámara |
| M10, M11 | Capas en un solo sentido, vigiladas por un test; los datos de muestra no viajan en la versión final |
| M14 (frontend) | Una sola forma de escuchar a Rust: `services/events.ts` |
| M15 | Visor partido por responsabilidad y conectado sin buscar en el documento |
| M16 | Memoria de fichas con límite; un vídeo lento se dice lento y no se convierte |
| B1 a B4, B6 a B9 | Restos, CSS y textos muertos fuera; capas con nombre; icono de 58 kB; un solo final de línea |
| B5 | Fuera el brillo de la barra de desplazamiento y los píxeles fijos |

Se deja a propósito:
- **Esquinas de `.tile` y `.rail-icon`** (B5): son carcasa, y `VISUAL.md` la quiere redondeada.
- **Los dos cortes de ancho del visor** siguen en píxeles: CSS no admite variables ahí.
- **El logo de la ventana pequeña** cae fuera de la silueta y solo asoma una raya de 1 o 2 píxeles. Ya era así; moverlo es una decisión de aspecto.

## Críticos

### C1. Se puede importar dentro de la propia tarjeta
- **Dónde:** `commands/import.rs:38`, `import/planner.rs`, `features/import/useImportPlan.ts:79`
- **Reproducido:** con la tarjeta como destino, la importación termina «bien» y la tarjeta acaba con un archivo nuevo.
- **Causa:** nadie compara el destino con el origen. Rompe la regla central del proyecto: la tarjeta es de solo lectura.
- **Solución:** rechazar en `plan_import` y otra vez en `execute_import` cualquier destino en la unidad de la tarjeta o dentro de una carpeta de origen, comparando rutas canónicas. Esfuerzo: pequeño.

### C2. «Reemplazar todo» pierde fotos con el mismo nombre
- **Dónde:** `import/planner.rs:109`, `import/runner.rs:87-96`
- **Reproducido:** `100/DSC1.JPG` y `101/DSC1.JPG` del mismo mes, con REPLACE. Resultado: «2 copiadas, 0 fallos» y **un solo archivo**.
- **Causa:** el choque entre dos fotos de la tarjeta se trata igual que un choque con un archivo ya existente. Las cámaras repiten numeración al llegar a 9999.
- **Además:** VERIFY falla con «no encontrado» en esas filas, porque el destino aún no existe.
- **Solución:** un estado propio para choques internos, que solo admita conservar ambas u omitir. Esfuerzo: medio.

### C3. Nombres que solo difieren en mayúsculas se pisan
- **Dónde:** `import/planner.rs:97`
- **Reproducido:** `DSC1.JPG` y `dsc1.jpg` salen los dos como nuevos. Se copian 2 y queda 1, sin preguntar nada.
- **Causa:** el conjunto de destinos distingue mayúsculas; Windows no.
- **Solución:** comparar con una clave normalizada. Esfuerzo: pequeño.

### C4. Un archivo que aparece después de planificar se sobrescribe
- **Dónde:** `import/runner.rs:52` y `:87`, `features/import/useImportPlan.ts:139`
- **Reproducido:** un archivo creado en el destino entre el plan y la copia desaparece sin aviso.
- **Agravante, también reproducido:** al terminar, el botón IMPORT sigue activo con el plan viejo. Pulsarlo de nuevo vuelve a escribir encima de todo, incluidas las fotos editadas entretanto.
- **Solución:** una entrada «nueva» nunca reemplaza: si el destino existe al renombrar, pasa a conflicto. Un plan se ejecuta una sola vez. Esfuerzo: medio.

---

## Altos

### A1. Las fotos protegidas en la cámara no se importan
- **Dónde:** `import/copier.rs:134` y `:200`
- **Reproducido:** `access-denied`, y el destino queda vacío.
- **Causa:** la copia hereda el atributo de solo lectura y luego no se puede abrir para restaurar la fecha. Son justo las fotos que alguien quiso proteger.
- **Solución:** quitar el atributo en el `.cvpart` antes de restaurar la fecha. Esfuerzo: pequeño.

### A2. La hora sale mal en archivos sin EXIF
- **Dónde:** `metadata/exif.rs:227`; llega a las carpetas por `import/planner.rs:151`
- **Reproducido:** un archivo de las 09:33 locales aparece como 14:33.
- **Causa:** el comentario promete hora local y el código calcula UTC. Afecta a casi todos los vídeos; los grabados de noche a fin de mes van a la carpeta del mes siguiente.
- **Solución:** convertir a hora local con el horario vigente en esa fecha. Esfuerzo: pequeño o medio; puede requerir una función de Windows.

### A3. El destino elegido en Ajustes no se usa
- **Dónde:** `features/import/useImportPlan.ts:46`
- **Reproducido:** ajuste `D:\MisFotos`, destino real `C:\Pictures\CyberView`.
- **Causa:** la importación siempre pide la carpeta por defecto. Ya ocurría en el último commit.
- **Solución:** leer primero el ajuste. Esfuerzo: pequeño.

### A4. El botón de abrir en el reproductor de Windows no tiene permiso
- **Dónde:** `src-tauri/capabilities/default.json:23`, `services/media.ts:62`
- **Leído:** el permiso `opener:allow-open-path` está sin rutas permitidas, y el código del plugin (2.5.5) rechaza cualquier ruta que no case con una. Es la última salida cuando un vídeo no se puede convertir.
- **Solución:** un comando propio en Rust que valide que es un vídeo soportado, en vez de abrir el permiso a todo el disco. Esfuerzo: pequeño.

### A5. Comandos que bloquean la ventana mientras leen disco
- **Dónde:** `plan_import` (`import.rs:38`), `verify_entries` (`:216`), `read_metadata` (`metadata.rs:14`), `cache_report` y `clear_thumb_cache` (`cache.rs:48`, `:63`), `list_drives` (`drives.rs:44`)
- **Leído:** son funciones síncronas y Tauri las ejecuta en el hilo principal. `verify_entries` puede leer cientos de MB; `plan_import` abre todos los archivos.
- **Solución:** pasarlos a segundo plano. `plan_import` necesita además progreso y cancelación. Esfuerzo: medio.

### A6. La lista de importación se redibuja entera en cada aviso
- **Dónde:** `views/ImportView.tsx:94`
- **Reproducido:** con 4.000 archivos hay 4.000 filas montadas y cada avance cuesta **108 ms**. Medido en un DOM simulado; en la aplicación el número será otro.
- **Solución:** lista virtualizada, con la librería que ya usa la galería, y el progreso en un componente aparte. Esfuerzo: medio.

### A7. Con texto grande, la ventana queda más pequeña que su contenido
- **Dónde:** `hooks/useWindowMode.ts:82`
- **Reproducido** (pantalla 2560×1440): abre a 2202×1326 y pasa a 2019×1216, con el contenido aún a la escala grande. La silueta se corta.
- **Causa:** la escala se calcula en tres sitios y uno olvida el ajuste.
- **Leído, relacionado:** cambiar el ajuste a tamaño completo también fija el tamaño y bloquea el redimensionado (`startup.ts:57`).
- **Solución:** una única función de escala. Esfuerzo: pequeño.

---

## Medios

| ID | Hallazgo | Dónde | Solución |
|---|---|---|---|
| M1 | Los planes de importación nunca se liberan; cada cambio de destino acumula otro | `state.rs:104` | Guardar solo el plan vigente |
| M2 | Cancelar durante un archivo de más de 64 MB lo cuenta como fallo | `copier.rs`, `runner.rs` | Variante `Cancelled` en `CvError` |
| M3 | Sin aviso previo de espacio; con el disco lleno o la tarjeta retirada sigue fallando archivo por archivo | `runner.rs`, `error.rs:133` | Comprobar antes y parar en errores fatales |
| M4 | Las copias de menos de 64 MB no se fuerzan a disco | `copier.rs:134` | `sync_all` antes de renombrar |
| M5 | En la versión final, un pánico de un decodificador cierra la aplicación: `catch_unwind` no actúa con `panic = "abort"` | `Cargo.toml:89`, `pool.rs:162` | `panic = "unwind"` |
| M6 | Pedir, cancelar y volver a pedir el mismo vídeo puede dejar dos trabajos sobre el mismo `.cvpart` | `commands/playable.rs:112` | Parcial por trabajo |
| M7 | Si falla `reserve`, queda registrado un trabajo que no existe | `commands/playable.rs:136` | Reservar antes de registrar, o guardia con `Drop` |
| M8 | La conversión para en el primer fin de pista; si audio y vídeo duran distinto podría cortar el final | `transcode.rs`, `pump` | Esperar a todas las pistas. **Sin confirmar** |
| M9 | La pantalla de inicio lee el modelo de cámara de un sitio que aún está vacío; el dato está en otro | `HomeView.tsx:24`, `store/drives.ts:19` | Usar `cameraModels` |
| M10 | Dependencias al revés: servicios y hooks usan `dev/`, hooks importan tipos de componentes, y hay un ciclo `startup` → `windowPreference` → `useWindowMode` | `services/media.ts`, `thumbs.ts`, `usePicture.ts`, `useMetadata.ts`, `useShellMenu.ts`, `useShellRail.ts` | Tipos a `types/`; datos de demostración inyectados |
| M11 | El código de demostración y los paneles de depuración viajan en la versión final | `main.tsx`, `dev/*` | Cargarlo solo en desarrollo; conservar el aviso de fallos |
| M12 | Los tipos y eventos se copian a mano entre Rust y TypeScript, sin test que los compare; los eventos `playable:*` son texto suelto | `types/*`, `services/playable.ts:115` | Test de contrato y constantes |
| M13 | Orquestación y emisión de eventos dentro de `commands/` | `commands/{scan,import,playable}.rs` | Capa de casos de uso |
| M14 | Código repetido: inicio/cancelación de trabajos ×3, `ComGuard` ×2, fecha a ms ×4, cabeceras de URL ×2, `TempRoot` ×9, suscripción a eventos ×2 | Backend y `services/` | Una sola pieza por cada uno |
| M15 | El visor se conecta al chasis con `document.getElementById` y `closest`; tres manejadores de teclado separados; `PhotoViewer` vuelve a registrar rueda y teclado en cada render | `ViewerView.tsx:65,75`, `PhotoViewer.tsx:87,99`, `useViewerKeys.ts:50` | Ranuras por contexto y un solo mapa de teclas |
| M16 | La caché de metadatos crece sin límite, y 4 s sin respuesta se interpretan como «sin imagen» y lanzan una conversión | `useMetadata.ts`, `usePicture.ts` | Límite y estado «lento» |

## Bajos

| ID | Hallazgo |
|---|---|
| B1 | Nueve restos en la raíz: `patch*.cjs`, `patch*.py`, `script.py`, `diff.txt`. Son ediciones puntuales de una versión antigua de `ShellFrame.tsx` |
| B2 | Once variables CSS sin uso real: `--cv-amber`, `--cv-blur-float`, `--cv-chrome`, `--cv-radius-tab`, `--cv-rail`, `--cv-red-ink`, `--cv-shell`, `--cv-w-side`, `--cv-thumb-sm/md/lg`. Las `thumb` se componen en `GalleryCell`, pero la galería anula ese ancho. Dos las nombra `CLAUDE.md`: decidir antes de borrar |
| B3 | Unas 20 clases CSS muertas (`app-stage`, `cells`, `plate`, `library-side`, `library-bar`, `viewer-tool`, `cv-btn--primary`, `cv-chk-box`, `cv-well-row`…) y el componente `MetaPanel`, del que solo se usan sus tipos |
| B4 | Cinco textos sin uso: `viewer.actual`, `meta.noCamera`, `meta.allExif`, `meta.fileDetails`, `import.action`. Un texto fijo en `Shell.tsx:231` |
| B5 | Reglas visuales incumplidas: brillo en la barra de desplazamiento (`chrome.css:104`), esquinas redondeadas en `.tile` y `.rail-icon`, y medidas en píxeles fijos en `ViewerView.css:147-177` que no crecen con la escala |
| B6 | `z-index` de 1 a 100 en 8 archivos, sin escala común |
| B7 | `icon.png` pesa 1,3 MB para dibujarse a 48 unidades; sobran `tauri.svg` y `vite.svg` (este sigue siendo el favicon) |
| B8 | Bytes nulos en los tests de `exif.rs` hacen que Git lo trate como binario; BOM en `ViewerControls.tsx`; finales de línea mezclados |
| B9 | Documentos desfasados: `PLAN.md` §3 describe carpetas que no existen, `VISUAL.md` §5 cuenta mal las variables sin uso, `AGENTS.md` duplica `CLAUDE.md`. `Cargo.toml` conserva los datos de plantilla |

---

## Fichas de monobloques

| Pieza | Tamaño / ramas | Qué mezcla | En qué partirla | Test previo |
|---|---|---|---|---|
| `ViewerView` | 116 / 50, 6 efectos | Pase de fotos, pantalla completa, ocultar controles, portales, vídeo | `useSlideshow`, `useFullscreen`, `useIdleChrome`, `VideoStage` | Navegar, Escape por niveles, ocultar controles |
| `PhotoViewer` | 147 / 46, 5 efectos | Carga, zoom, arrastre, teclado, minimapa, herramientas | `usePanZoom`, `PhotoTools`, `PhotoMap` | Ya tiene 5; añadir arrastre |
| `useImportPlan` | 113 / 45, 7 estados | Destino, plan, verificación, decisiones, ejecución | Reductor puro + `useDestination` + `useVerification` | Ya tiene 4; añadir ajuste guardado y repetición |
| `ImportView` | 138 / 22 | Destino, totales, lista, progreso, resultado | `ImportHeader`, `PlanList`, `ImportProgress`, `ImportResult` | Lista grande y conflictos |
| `Shell` | 122 / 19 | Compone todo y decide qué se muestra | Regiones por modo | Cada vista en cada modo |
| `useShellFoot` | 119 / 15 | Textos, recuentos y reproducción en 18 campos | `useStatusLine` + `useTransport` | No tiene ninguno |
| `TransportBar` | 126 / 20, 23 props | Botones, volumen y barra | Agrupar en `playback`, `volume`, `seek` | Atajos y estados desactivados |
| `OrbMenu` + `ShellMenu` | 94 + 85 | La misma lista de órdenes escrita dos veces | Una tabla de órdenes, dos presentaciones | Mismas órdenes en ambos |
| `transcode.rs` | ~890 líneas | COM, lector, escritor, tipos, bucle | `com`, `reader`, `writer`, `types`, `pump` | Audio y vídeo de distinta duración |
| `thumbnail.rs` | 560 líneas | Origen, decodificado, escalado, codificado | `source`, `decode`, `resize` | Ya cubierto |
| `protocol.rs` | 356 líneas | Dos protocolos, permisos, rangos, caché | `thumb`, `media`, `range` | Ya cubierto |

**No hace falta partir** `shellPaths` (153 líneas, 6 ramas: larga pero lineal), `strings.ts`, `ShellSurface` ni `SettingsView`.

## SOLID

- **Responsabilidad única:** el incumplimiento principal. Ver las fichas y M13.
- **Abierto/cerrado:** añadir una orden de menú exige tocar tres archivos; añadir una resolución de conflicto, Rust y TypeScript.
- **Sustitución:** sin problemas; casi no hay jerarquías.
- **Interfaces pequeñas:** `TransportBar` (23 props) y `useShellFoot` (18 campos).
- **Dependencias en un sentido:** bien en Rust, con salvedades (M13). Incumplido en el frontend (M10).

**Sobre POO:** en Rust ya se usan los `trait` donde aportan. En React no conviene pasar a clases: los hooks son su forma de separar responsabilidades.

## Lo que está bien y no conviene tocar

- La importación en dos fases, con el plan guardado en Rust, y el nombre temporal antes de renombrar.
- `import/layout.rs`, la protección de `discard_partial` y la clave de caché.
- `CvError`: nunca muestra detalles técnicos ni rutas al usuario.
- `ScanSink` e `ImportSink`, que permiten probar sin Tauri.
- `scanSession.ts`, `viewer/geometry.ts` y `shell-frame/`.
- La CSP sin red. `invoke()` solo aparece en `services/`. No hay `any` ni colores sueltos en componentes.

## Riesgos sin test

- Destino en la tarjeta, choques internos, mayúsculas, atributo de solo lectura y repetición de un plan.
- Todas las vistas, y casi todos los componentes.
- `useShellFoot`, `useWindowMode`, `useDropTarget`, `useViewer` y los almacenes `ui`, `settings`, `drives` e `importRun`.
- El contrato entre Rust y TypeScript.

## Rendimiento medido

Backend optimizado, 5.000 archivos de prueba en el disco local. Una tarjeta por USB será mucho más lenta.

| Operación | Resultado |
|---|---|
| Escanear 5.000 archivos | 5 ms; primer lote en menos de 1 ms |
| Planificar la importación de 5.000 | 2,9 s la primera vez, 0,7 s las siguientes. **Es tiempo de ventana bloqueada** (A5) |
| Generar una miniatura (JPEG de 188 kB) | 6,5 ms |
| Un aviso de progreso con 4.000 filas | 108 ms, en DOM simulado (A6) |

El escáner y las miniaturas no necesitan cambios; la importación sí.


## Lo que no se pudo comprobar

- **M8:** falta un vídeo con pistas de distinta duración. La [documentación de Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/mfreadwrite/nf-mfreadwrite-imfsourcereader-readsample) describe el aviso de fin por lectura, sin aclarar qué pasa con varias pistas.
- **A4 y A5** se leyeron en el código, pero no se vieron en la aplicación en marcha.
- Arranque y desplazamiento de la galería en la aplicación real.
- Comportamiento con una tarjeta física, a propósito: no se usó ninguna.

## Archivos revisados

Los 167 archivos de producción de `src/` y `src-tauri/src/`. Se leyó el código completo; de los tests (27 archivos en el frontend y los integrados en Rust), solo qué cubren.

- **`src`**: `App.css`, `App.tsx`, `main.tsx`, `startup.ts`, `strings.ts`, `vite-env.d.ts`
- **`src/components`**: `CameraCard.css`, `CameraCard.tsx`, `CardInfo.css`, `CardInfo.tsx`, `GalleryCell.css`, `GalleryCell.tsx`, `LibraryRail.css`, `LibraryRail.tsx`, `MediaGlyph.tsx`, `MetaPanel.css`, `MetaPanel.tsx`, `OrbMenu.tsx`, `PhotoDetails.tsx`, `RailCameraInfo.tsx`, `Shell.tsx`, `ShellBody.css`, `ShellBody.tsx`, `ShellChrome.css`, `ShellChrome.tsx`, `ShellFrame.css`, `ShellFrame.tsx`, `ShellMenu.css`, `ShellMenu.tsx`, `ShellNotice.css`, `ShellNotice.tsx`, `ShellToolbar.css`, `ShellToolbar.tsx`, `StageHeader.css`, `StageHeader.tsx`, `StatusStrip.css`, `StatusStrip.tsx`, `TransportBar.css`, `TransportBar.tsx`, `VideoThumb.css`, `VideoThumb.tsx`, `VolumeControl.css`, `VolumeControl.tsx`
- **`src/components/shell-frame`**: `geometry.ts`, `profile.ts`, `ShellSurface.tsx`, `useShellMetrics.ts`, `useShellRegion.ts`
- **`src/dev`**: `crash.tsx`, `fixture.ts`, `media.ts`
- **`src/features/gallery`**: `useVirtualGrid.ts`
- **`src/features/import`**: `ImportRow.tsx`, `useImportPlan.ts`
- **`src/features/viewer`**: `geometry.ts`, `PhotoViewer.tsx`, `useViewer.ts`, `useViewerKeys.ts`, `ViewerControls.tsx`, `ViewerFilmstrip.tsx`, `ViewerInfo.tsx`
- **`src/hooks`**: `useDriveWatch.ts`, `useDropTarget.ts`, `useMetadata.ts`, `usePicture.ts`, `useReel.ts`, `useScan.ts`, `useShellFoot.ts`, `useShellMenu.ts`, `useShellRail.ts`, `useWindowMode.ts`
- **`src/services`**: `cache.ts`, `dialog.ts`, `drives.ts`, `drop.ts`, `errors.ts`, `events.ts`, `import.ts`, `media.ts`, `metadata.ts`, `playable.ts`, `scan.ts`, `settings.ts`, `shape.ts`, `thumbs.ts`, `window.ts`, `windowPreference.ts`
- **`src/store`**: `drives.ts`, `importRun.ts`, `library.ts`, `notice.ts`, `playable.ts`, `playback.ts`, `scanSession.ts`, `selection.ts`, `settings.ts`, `ui.ts`
- **`src/styles`**: `chrome.css`, `fonts.css`, `reset.css`, `tokens.dark.css`, `tokens.light.css`
- **`src/types`**: `import.ts`, `importRun.ts`, `ipc.ts`, `media.ts`, `metadata.ts`
- **`src/utils`**: `metrics.ts`, `scale.ts`, `search.ts`, `sort.ts`, `track.ts`
- **`src/views`**: `CacheView.css`, `CacheView.tsx`, `DiagnosticsView.css`, `DiagnosticsView.tsx`, `HomeView.css`, `HomeView.tsx`, `ImportView.css`, `ImportView.tsx`, `LibraryView.css`, `LibraryView.tsx`, `SettingsView.css`, `SettingsView.tsx`, `ViewerView.css`, `ViewerView.tsx`
- **`src-tauri/src/cache`**: `key.rs`, `mod.rs`, `playable.rs`, `purge.rs`, `store.rs`
- **`src-tauri/src/commands`**: `cache.rs`, `drives.rs`, `formats.rs`, `import.rs`, `metadata.rs`, `mod.rs`, `playable.rs`, `scan.rs`, `window.rs`
- **`src-tauri/src`**: `error.rs`, `lib.rs`, `main.rs`, `state.rs`
- **`src-tauri/src/filesystem`**: `drives.rs`, `mod.rs`, `scanner.rs`, `skip.rs`
- **`src-tauri/src/import`**: `copier.rs`, `duplicates.rs`, `layout.rs`, `mod.rs`, `planner.rs`, `runner.rs`
- **`src-tauri/src/media`**: `formats.rs`, `mod.rs`, `original.rs`, `pool.rs`, `protocol.rs`, `shell_thumb.rs`, `thumbnail.rs`, `transcode.rs`
- **`src-tauri/src/metadata`**: `exif.rs`, `mod.rs`, `model.rs`
- **`src-tauri/src/window`**: `mod.rs`, `shape.rs`

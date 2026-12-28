# Plan 1 — La barra de transporte, con los botones que la referencia tiene

## Contexto

`referencias/Windows-Media-Player-9.png` tiene una barra de transporte
completa al pie, y CyberView solo ha construido tres de sus mandos: el
botón redondo grande, la barra de posición y el volumen.

Y hay un matiz que conviene corregir antes de empezar, porque cambia el
trabajo: **los tres que existen sí están conectados**. `useShellFoot.ts:89-94`
los ata a `store/playback.ts` (`toggle`, `seekTo`, `setVolume`,
`toggleMute`). Lo que pasa es que **solo viven dentro de la rama `active`**,
o sea con un vídeo reproduciéndose. Con una foto abierta, o en la
biblioteca, la barra enseña el avance del escaneo o de la importación y
los mandos no hacen nada.

Así que el problema real es doble:

1. Faltan botones que la referencia sí tiene.
2. Los que hay están muertos el 90 % del tiempo, porque la única cosa que
   saben mandar es un vídeo, y este programa es sobre todo de fotos.

Lo segundo es lo que de verdad hace que la barra parezca decorativa.

---

## Qué tiene la referencia

Ampliando la franja inferior de `Windows-Media-Player-9.png`, de
izquierda a derecha:

**Fila de posición (arriba):**
`◀◀` en pastilla · barra verde de posición · `▶▶` en pastilla

**Fila de transporte (abajo):**
Play redondo grande · Stop · Anterior `|◀` · Siguiente `▶|` ·
altavoz (mudo) · deslizador de volumen verde · …hueco… · un redondo con
`⇅` · y a la derecha del todo dos redondos pequeños.

---

## El catálogo que se construye

Ocho mandos. Ni uno por cada hueco del dibujo —los dos redondos de la
esquina derecha de WMP son "elegir máscara" y "modo compacto", que aquí
no significan nada— ni solo los tres de ahora.

| Control | Qué hace | Vive cuando |
|---|---|---|
| **Play / Pausa** | ya existe | vídeo |
| **Stop** | para y vuelve al principio | vídeo |
| **Anterior** `|◀` | **el archivo anterior de la biblioteca** | siempre |
| **Siguiente** `▶|` | **el archivo siguiente** | siempre |
| **Mudo** | ya existe como icono; se vuelve botón | vídeo |
| **Volumen** | ya existe | vídeo |
| **`◀◀` / `▶▶`** | saltar ∓10 s dentro del vídeo | vídeo |

**Anterior y Siguiente son la pieza importante**, y no por parecerse más
a la referencia: son las que hacen que la barra sirva mirando fotos, que
es lo que este programa hace el 95 % del tiempo. Hoy el visor ya navega
con las flechas del teclado (`ViewerView.tsx`, el efecto de teclado) —
esto es el mismo verbo con un botón delante.

---

## Lo que hay que decidir antes de escribir código

**Los botones redondos rompen una regla, y hay que enmendarla a
propósito.** `CLAUDE.md` fija `border-radius: 0` con **cinco** excepciones,
y una es "el botón circular de la barra de transporte", en singular.
Stop, Anterior y Siguiente son redondos en la referencia. O se añaden
como grupo a esa excepción —"los botones de la barra de transporte"— o se
dibujan cuadrados y dejan de parecerse al aparato.

La respuesta correcta es lo primero, pero **no se hace en silencio**:
`CLAUDE.md` y `VISUAL.md` §6 llevan las cinco excepciones escritas y las
dos tienen que decir lo mismo. Ese es el primer commit del plan.

---

## Trabajo

### 1. La regla, primero

- `CLAUDE.md` y `VISUAL.md` §6: la excepción pasa de "el botón circular
  de la barra de transporte" a "los botones de la barra de transporte",
  con el motivo — son los mandos de un aparato, y en la referencia son
  redondos todos.

### 2. Navegar, que es lo que da sentido al resto

- `store/ui.ts` o un hook nuevo: `goPrevious()` / `goNext()` sobre la
  lista **ya filtrada y ordenada**. Ojo: la lista que ve el visor es la
  de `LibraryView` después del filtro del riel y de la búsqueda, no
  `useLibrary.items` en crudo. Si se navega sobre la cruda, el botón
  saltaría a archivos que la pantalla no está enseñando.
- Es el mismo recorrido que ya hacen las flechas del teclado en
  `ViewerView.tsx`: **extraer aquello** en vez de escribir un segundo
  camino. Dos formas de pasar de foto que se desincronizan es un fallo
  esperando.

### 3. Los botones

- `components/TransportBar.tsx`: los cinco nuevos, como props opcionales
  igual que los de ahora (`onStop`, `onPrevious`, `onNext`, `onRewind`,
  `onForward`). Sin manejador, el botón sale deshabilitado — es el patrón
  que el archivo ya usa para `onPlay`.
- `TransportBar.css`: reutilizar el relieve del botón redondo que ya
  existe. **No inventar un bisel nuevo**: `CLAUDE.md` dice que el relieve
  sale de `.cv-out` / `.cv-in` de `chrome.css`.
- Los glifos se dibujan, no se escriben: `LibraryRail.tsx` ya resolvió
  esto —`GLYPHS`, SVG en línea— porque `▶` sale de un tamaño distinto en
  cada fuente de la pila. Mismo criterio aquí.
- `strings.ts`: un nombre por botón. Son lo único que un lector de
  pantalla va a encontrar.

### 4. Conectar

- `hooks/useShellFoot.ts`: **sacar Anterior y Siguiente fuera de la rama
  `active`**. Son los únicos dos que valen con una foto, y dejarlos
  dentro los mataría justo donde más falta hacen.
- Stop, `◀◀` y `▶▶` sí van dentro de `active`: sin vídeo no significan
  nada.
- `store/playback.ts`: `stop()` (pausa y `currentTime = 0`) y
  `skip(seconds)`. El elemento ya está enganchado ahí.

### 5. Modo mínimo

`ShellFrame` pinta la barra como un `<path>` y el ancho a tamaño mínimo
es de 734 unidades de diseño. **Comprobar que los ocho mandos caben** sin
que el volumen se quede sin sitio. Si no caben, la salida NO es encoger
todo: es que a tamaño mínimo salgan los cinco de siempre y los saltos
`◀◀ ▶▶` solo a tamaño completo, que es lo que hace la propia referencia
con su fila de arriba.

---

## Lo que este plan NO hace

- **No añade los dos redondos de la esquina derecha de WMP.** Son
  "elegir máscara" y "modo compacto"; aquí no hay máscaras y el modo lo
  cambia la franja de título.
- **No añade repetir ni aleatorio.** No hay lista de reproducción: hay una
  tarjeta que se mira una vez.
- **No toca el visor ni la carga de vídeo.** Eso es el Plan 2.

---

## Verificación

Los cuatro de siempre, más:

- `?demo=1` en Chrome: los ocho mandos dibujados, y **`?demo=1&mode=min`**
  para comprobar que caben.
- Con la tarjeta puesta: abrir una **foto** y comprobar que Anterior y
  Siguiente funcionan — es el caso que hoy no existe.
- Que Anterior/Siguiente respetan el filtro del riel: con VIDEOS activo,
  no deben saltar a una foto.
- Tests: el recorrido de Anterior/Siguiente sobre una lista filtrada,
  incluidos los bordes (primero y último), que es donde un `índice - 1`
  se sale sin avisar.

# CyberView — el sistema visual

Estado al cierre de la sesión 4. Describe **qué hace cada pieza, dónde vive
y por qué acabó así**. Las reglas normativas están en `CLAUDE.md`; esto es
el mapa y el registro.

Lo más importante de este documento está en la última sección: **las cosas
que se intentaron y se descartaron**. Sin ellas, la siguiente sesión repite
los mismos tres errores.

---

## 1. Qué sobrevive y qué no

Es la distinción operativa que hay que tener clara antes de tocar nada.

| Archivo | Vive | Alcance |
|---|---|---|
| `styles/reset.css` | sí | global |
| `styles/fonts.css` | sí | global |
| `styles/tokens.light.css` | sí | global — **único sitio con hex**, junto al oscuro |
| `styles/tokens.dark.css` | sí | global |
| `styles/chrome.css` | sí | global — relieve, foco, grabado, barra de desplazamiento |
| `components/ShellFrame.tsx` | sí | la carcasa |
| `components/GalleryCell.tsx` + `.css` | sí | la celda de galería |
| `components/MetaPanel.tsx` + `.css` | sí | la ficha EXIF |
| `StyleSample.tsx` + `StyleSample.css` | ~~NO~~ | **borrado**, 2.603 líneas |

`main.tsx` carga las cinco hojas globales en la raíz, así que **tokens,
relieve, foco y barra de desplazamiento ya aplican a la aplicación real**.

La muestra ya no existe: lo que hacía falta está mudado a su componente y
lo que no, borrado. Las recetas que se quedaron por el camino no se
perdieron por descuido, y conviene saber cuáles y por qué:

| Receta | Por qué no |
|---|---|
| `.actionbar`, `.action-count` | la barra de acción de `PLAN.md` §5.5, con "3 ITEMS SELECTED" e IMPORT. Es una función que no existe —no hay selección múltiple— no un estilo sin portar |
| `.progress*` | la importación todavía no enseña progreso; el token llega con la barra |
| `.menu-key`, `.menu-group` | la columna de atajos de un menú sin atajos |
| `.tooltip*` | el programa usa el globo del navegador (`title`) |
| `.meter*`, `.storage*` | piden `sysinfo` en Rust y un comando nuevo: es una dependencia, no un estilo |
| `.modal*` | no hay modal. Los conflictos se resuelven EN la fila (`PLAN.md` §10) |

El resto era andamiaje de la propia página —`.sample`, `.sec*`, `.group*`,
`.prose`, `.hint`, `.swatches*`, `.metrics*`, `.silhouette`— y murió con
ella. `visual-v1` sigue siendo la copia recuperable.

> Los dos componentes de `components/` tuvieron su CSS dentro de
> `StyleSample.css` durante un tiempo. Era una bomba de relojería: el día
> del borrado se habrían quedado sin estilos y no se habría notado hasta
> ejecutarlo. Cada uno tiene ahora su hoja al lado, importada desde el
> propio componente.

---

## 2. Los cuatro sistemas

Todo lo visual pertenece a uno de estos cuatro, y **nunca a dos a la vez**.
Es la decisión de la que cuelga el resto.

| Sistema | Qué es | Profundidad | Dónde |
|---|---|---|---|
| **Carcasa** | el marco físico: silueta, riel, transporte, tejas, orbe, botones de ventana | aerografiada — degradados largos, sombreado blando, redondeado | `ShellFrame`, `ShellChrome`, `LibraryRail`, `TransportBar` |
| **Interior** | lo que vive dentro de un panel: botones, campos, pozos, celdas, barras | bisel duro de **1px**, cuadrado, denso | `chrome.css` + componentes |
| **OSD** | los valores: lecturas, contadores, indicadores | sin profundidad — es luz sobre negro | tokens `--cv-osd*`, `--cv-active`, `--cv-phosphor` |
| **Flotantes** | menús y desplegables | sombreado blando permitido: flotan | `ShellMenu.css` |

El único sitio donde los cuatro se tocan es la barra de transporte: chrome
de carcasa, con una barra de progreso de interior dentro y una lectura de
OSD al lado. Mirarla es la forma rápida de comprobar que la frontera se
respeta.

---

## 3. La carcasa — `components/ShellFrame.tsx`

**Son dos chasis, no uno**, y `ShellFrame` elige por `mode`:

| Modo | Qué dibuja | Quién pinta las bandas |
|---|---|---|
| `min` | la silueta completa: platillo, saliente, esquina barrida, barra de transporte perfilada | `ShellFrame`, en tres `<path>` |
| `full` | un rectángulo, y nada más — `upper`, `rim` y `pill` vienen vacíos | **CSS**, bajo `.shell[data-mode="full"]` |

El reparto no es arbitrario: a tamaño completo las bandas son rectas, y
un rectángulo no necesita SVG. Lo que sí hace falta saber es que durante
un tiempo **nadie** las pintaba: las bandas estaban escritas para
apoyarse en el degradado de `ShellFrame` —así lo decían sus comentarios—
y a tamaño completo no había nada debajo. No existía la franja de
título, ni la banda de menús, ni la barra de transporte.

`ShellFrame` publica el modo en `data-mode` sobre `.shell`. Antes el CSS
lo adivinaba con `:has(.shell-menubar)`, o sea preguntando si existe un
componente de otra banda.

Y en modo completo hay tres medidas de la silueta que se apagan porque no
hay silueta: `--cv-wing-out` (a 0: no sobresale nada), `--cv-lip` (de 30
a 8: el canto no baja) y `--cv-h-transport` (de 22 a 44: 22 es el alto
del tramo FINO de la barra del mínimo, no el de una banda).

### El modo mínimo

No es un rectángulo redondeado y **no se puede expresar con `border-radius`**.
Se dibuja como tres `<path>` de SVG generados a partir de la caja medida con
`ResizeObserver`, leyendo la geometría de los tokens con la sonda de `--cv-u`.

Tres figuras, un solo perfil:

1. **silueta** (= placa base) — lleva el contorno de 1px
2. **placa superior** — más oscura, con su sombra sobre la base
3. **barra de transporte** — su canto inferior es el del marco subido 11du

Que las tres compartan `taperRun()` no es elegancia: si el perfil del marco
y el de la barra fueran definiciones separadas, se despegarían al primer
retoque.

### Medidas (unidades de diseño; 1du = 1.75px a `--cv-scale: 1.75`)

| | |
|---|---|
| caja | 734 × 442 du → ventana 1285 × 774 px |
| cuerpo | 708 du; el saliente añade 26 por la izquierda |
| canto superior | **platillo**: baja a 15du sobre el escenario, sube a 0 en el hombro derecho |
| canto inferior | 423 du plano; **440 bajo la barra**, entre body 110 y 240 |
| barra | alta a la izquierda (39du), se estrecha entre body 240 y 293, fina a la derecha (22du) |
| esquina inf-izq | S larga: de (62, 423) a (0, 349), con rodilla en (20, 390) |
| interior | riel 7/42/73×312 · escenario 85/37/475×317 · panel 569/50/131×304 |

### Cómo se verifica

- **Fondo amarillo** en la caja de revisión. Sobre el escritorio oscuro el
  marco azul y el fondo se confunden y los codos no se ven.
- **`isPointInFill`** sobre el `<path>` para medir el canto real, no el
  aparente.
- **El medio pixel de la region.** `flattenPath` lee el trazado con
  `getPointAtLength`, que devuelve coordenadas del PROPIO path e ignora
  la transformacion del `<g>` padre. La silueta se dibuja con
  `translate(0.5 0.5)` —el trazo de 1px monta a caballo sobre la linea—
  asi que sin compensarlo la region recortaba medio pixel por encima y a
  la izquierda, y la mitad exterior del contorno se perdia en todo el
  perimetro. Se veia como un borde mas fino que el filo claro de al lado,
  o sea como dos bordes distintos.
- **La pestana oculta no pinta, y entonces nada se re-mide.** Si
  `document.visibilityState` es `hidden` no hay frames, y sin frames no
  se disparan ni `requestAnimationFrame` ni `ResizeObserver`. El SVG se
  queda con el tamano anterior mientras `getBoundingClientRect` ya
  devuelve el nuevo: mides cajas de una geometria contra una silueta de
  otra y sale cualquier cosa, falsos positivos incluidos. Se desbloquea
  pidiendo una captura, que obliga a pintar un frame.
- **Las piezas redondas se miden por su CIRCUNFERENCIA**, no por las
  esquinas de su caja: las esquinas de la caja de un circulo estan
  vacias y siempre dan un falso positivo. El orbe da 1 punto fuera por
  caja y 0 sobre 72 por circunferencia.
- **Antes de creerte una medida, comprueba que el SVG corresponde.**
  `ShellFrame` re-mide con un `ResizeObserver`, y si le fuerzas el
  tamano a `.shell` desde las herramientas del navegador el SVG puede
  quedarse con el anterior: entonces estas comparando cajas de una caja
  contra una silueta de otra, y las coordenadas no coinciden. Da
  falsos positivos Y falsos negativos. La sonda tiene que empezar
  exigiendo `svg.width === shell.width` y no seguir si no cuadra.
  Paso, costo un rato, y dio por buena una medida que no lo era.
- **Medir las cajas del interior contra la SILUETA**, con
  `isPointInFill` sobre sus cuatro esquinas. Asi se encontro que la
  primera teja se salia del saliente: el canto no llega a su x final
  hasta 10du por debajo de `--cv-wing-top`, porque ahi sigue la S que
  lo une al cuerpo. En Chrome no se ve —no hay region que recorte— y en
  la ventana de verdad se ve la teja partida.
- Medir **las cajas del interior**, no solo el trazado del SVG. Un `position`
  pisado colapsa el escenario sin que el SVG cambie ni un píxel.

---

## 4. Dónde acabó cada sección de la muestra

La muestra tenía dieciséis secciones. Esta tabla es lo que queda de ella:
dónde vive hoy cada receta, y cuál no llegó.

| # | Sección | Dónde acabó |
|---|---|---|
| 0 | Carcasa y escenario | `ShellFrame` + `ShellFrame.css` + `ShellBody.css` |
| 1 | Tokens de color | **`styles/tokens.test.ts`** — la tabla viva era una página que había que mirar; el test falla solo |
| 2 | Relieve | `chrome.css` |
| 3 | Botón | `chrome.css` (`.cv-btn`) |
| 4 | Pozo hundido | `chrome.css` (`.cv-well`) |
| 5 | Barra de progreso | `chrome.css` (`.cv-progress`); la usan el transporte, la importación y el mando del volumen |
| 6 | Tipografía | `styles/fonts.css` + tokens |
| 7 | Métricas | nada que portar: era la muestra midiéndose a sí misma |
| 8 | Celda de galería | `GalleryCell` |
| 9 | Ficha CAMERA INFORMATION | `MetaPanel` |
| 10 | Toolbar y barra de acción | `ShellToolbar`; la barra de acción, **no** — es una función que no existe |
| 11 | Campos | `chrome.css` (`.cv-field`, `.cv-chk`, `.cv-rad-box`) |
| 12 | Menú del orbe | `OrbMenu` + `ShellMenu.css`, compartido con la barra de menús |
| 13 | Diálogo modal | **no llegó**: los conflictos se resuelven en la fila |
| 14 | Chrome menor | `chrome.css` (`.cv-empty*`, `.cv-err`, barra de desplazamiento) |
| 15 | Extras de cámara | el LED, en `StatusStrip`. Medidor y CAMERA STORAGE piden `sysinfo` |

---

## 5. Tokens

**105 declarados** en claro, **42 redefinidos** en oscuro, **1 solo en
oscuro** (`--cv-stage-edge`, el hilo que le devuelve el canto al escenario
cuando el chasis se oscurece), más los dos de `fonts.css`.

Eran 107 y llegaron a tener **31 sin consumir**. La limpieza no fue de
estilo: un token es la promesa de que algo está pensado, y treinta y una
promesas vacías convierten la paleta en ruido que nadie se atreve a
tocar. Se borraron catorce y el resto encontró su pieza.

**Y hay un test que lo vigila** (`styles/tokens.test.ts`). No por
pedantería: al borrarlos, un comentario de cabecera que ya venía cerrado
se quedó con cuatro líneas de cuerpo colgando, el `*` suelto invalidó lo
que seguía y se llevó `--cv-select`. CSS no protesta —una `var()` sin
declarar no pinta y ya— así que el fallo solo se vio mirando una captura,
que es la forma de encontrarlo que no escala. El test comprueba tres
cosas: que toda `var(--cv-…)` apunte a algo declarado, que nadie declare
el mismo token dos veces en un archivo, y que **el tema oscuro no declare
ni una medida**, que es la invariante de §6 dicha en código.

### El reparto de señal — OSD

Sale de la **pantalla de una cámara**, no de una paleta futurista:

| Token | Significa |
|---|---|
| `--cv-osd` | los datos — la mayoría de lo que hay en pantalla |
| `--cv-osd-dim` | rótulos y unidades, nunca valores |
| `--cv-active` | lo activo: el modo elegido, la importación en marcha, el fotograma seleccionado |
| `--cv-phosphor` | confirmación: recuentos, duraciones, terminado |
| `--cv-amber` / `--cv-red` | aviso y error |

**Los cinco viven solo sobre escenario o pozo.** No es estilo, es
aritmética: ninguno pasa AA a la vez sobre el chasis pálido y sobre el
negro. Para error sobre chasis existe `--cv-red-ink`.

### Emisión

`--cv-glow-lock` y `--cv-glow-amber`, y **solo en los dos puntos de LED**.
Un LED es literalmente una luz y florece; un número en una pantalla, no.

> Si te encuentras añadiendo `text-shadow` a un valor, estás decorando.

### Declarados y todavía sin consumir

Conviene saberlo antes de que se conviertan en ruido:

Hoy quedan **cuatro** que un grep da por muertos, y los cuatro tienen
motivo:

| Token | Estado |
|---|---|
| `--cv-thumb-sm/md/lg` | **en uso**, por composición dinámica en `GalleryCell.tsx:69` (`var(--cv-thumb-${size})`). Un grep literal no los encuentra, y el test los exceptúa por nombre |
| `--cv-amber` | sin consumir. Se queda porque **CLAUDE.md lo nombra** en el reparto de señal: borrarlo dejaría la regla apuntando a nada |

Y lo que se fue, para no volver a declararlo sin querer:

| Token | Por qué se borró |
|---|---|
| `--cv-blue-deep`, `--cv-blue`, `--cv-blue-lit` | rampa de acento de cuatro escalones de la que solo se usaba `--cv-select` |
| `--cv-tooltip`, `--cv-tooltip-ink`, `--cv-overlay` | describían un globo de ayuda y un modal que no existen |
| `--cv-h-toolbar`, `--cv-h-actionbar`, `--cv-h-statusbar`, `--cv-w-panel-left` | métricas del layout de producción de `PLAN §5.5`, que no se construyó así: el riel ocupó el panel izquierdo y los controles viven en la banda del orbe |
| `--cv-gutter` | valía lo mismo que `--cv-pad-panel` |
| `--cv-shell-hilite`, `--cv-chrome-deep` | huérfanos de `PLAN §5.3` |

Tres que estaban huérfanos **encontraron su pieza** en vez de morir:
`--cv-chrome-grad` y `--cv-chrome-lift` son la barra de transporte del
modo completo, y `--cv-face-grad` es la superficie del botón, que estaba
plana. Los dos de emisión, `--cv-glow-lock` y `--cv-glow-amber`, los
estrena el LED de la franja de estado.

---

## 6. Reglas que cuestan sangre

Las que un lote de componentes nuevos rompe sin querer:

- **`border-radius: 0`** en todo control interior. **Cinco excepciones**:
  carcasa, pestañas del riel, botones de transporte, radio y punto de LED.
  Las dos últimas son redondas porque **la forma es el significado**: un
  radio cuadrado es una casilla, un LED cuadrado no es un LED.
  La tercera está en **plural** desde que la barra tiene sus ocho mandos,
  y antes decía "botón de transporte" solo porque el redondo grande era
  el único construido. En `Windows-Media-Player-9.png` son discos todos
  —paro, anterior, siguiente y los dos saltos—, y un paro cuadrado al
  lado de un play redondo se lee como dos aparatos compartiendo una
  barra. Son las teclas de un aparato, y la forma es lo que lo dice.
- **Relieve solo con `.cv-out` / `.cv-in` / pulsado.** Si hace falta un
  tratamiento nuevo —el grabado del deshabilitado— va a `chrome.css` como
  clase del sistema, no suelto en un componente.
- **Cero hex fuera de `tokens.*.css`.**
- **La hairline no escala.** `--cv-hairline: 1px` fijo. Un bisel de 1.25px
  se emborrona y ahí se pierde la identidad del interior.
- **Alternar tema no mueve un píxel.** `tokens.dark.css` solo declara
  color; si aparece una métrica ahí, está mal.
- **Deshabilitado es texto grabado**, no texto gris con opacidad. Da 1.97:1
  y no cumple AA, y es correcto: WCAG 1.4.3 exceptúa los controles
  deshabilitados. Lo que no se puede es usar `.cv-engraved` para texto
  secundario vivo — para eso está `--cv-ink-dim`.

---

## 7. Lo que se intentó y se descartó

**Esta es la sección que evita repetir el trabajo.** Todo lo de abajo se
construyó, se miró y se quitó.

| Se intentó | Por qué se cayó |
|---|---|
| **Silueta con cajas solapadas** y contorno por pila de cuatro `drop-shadow` | Obligaba a color plano —un degradado delataba las costuras— y el trazo engordaba en las esquinas grandes. Sustituido por un `<path>` único. |
| **Barra de título y barra de menú** | *Solo a tamaño mínimo.* Ahí la carcasa flota, el platillo baja justo donde irían y una franja puesta ahí la recorta la silueta. **A tamaño completo se revirtió** (`5297f3c`): el orbe solo no tiene dónde poner la docena de comandos que pide la disposición de WMP9, así que `--cv-h-menubar` y `@radix-ui/react-menubar` volvieron. El orbe se queda en los dos modos, en la banda 3. |
| **Ficha EXIF como tabla clave/valor** | En 131du no caben rótulo y `4000 × 3000`: desbordaba 44px. `SPEC §14` no pide una tabla, pide una pila de valores autodescriptivos. |
| **Neón cian (#3FE0FF) con halo** | Cian sobre negro con resplandor es la firma más manoseada del género y hacía que la interfaz pareciera generada. El «cyber» de Cyber-shot nunca fue cian: era plata-y-azul con pantalla blanco-ámbar-verde. |
| **Halo en cada valor y cada rótulo** | Delata un efecto aplicado por encima. El halo es solo para lámparas. |
| **Costura de neón de 1px en cada pozo** | Gesto de kit de UI de ciencia ficción. El bisel duro ya los separa. |
| **Líneas de barrido y retícula de fondo** | El barrido caía sobre miniaturas —un CRT encima de una foto no tiene sentido— y la retícula era relleno de plantilla. |
| **`--cv-hilite` como fondo de campo** | En claro es blanco y cuela; en oscuro es el canto del bisel, así que los campos salían **más claros** que el chasis. Existe `--cv-field`. |
| **Buscar en la geometria una linea clara en el contorno** | Cuatro intentos —extender el filo por las esquinas, medio pixel en la region, bajar las tejas al saliente, bajar el orbe, unificar las dos placas— todos arreglaban defectos reales y ninguno era el fallo. La causa era que `SetWindowRgn` recorta en coordenadas de VENTANA y el WebView pinta en coordenadas de CLIENTE, y Windows deja marco entre las dos aunque `decorations` sea `false`. El sintoma enganaba porque TODOS los numeros cuadraban entre si: cuadraban en el sistema equivocado. Lo resolvio el diagnostico en pantalla (Ctrl+Shift+E), no mirar mas capturas. |
| **Dos numeros para el mismo canto** (`plateEdgeY` contra `sweepTopY`) | La placa superior tenia su propio numero para donde muere su canto izquierdo, 379du, y la silueta el suyo, 349. A partir de 349 la placa iba POR FUERA de la silueta, y como la silueta es la que recorta la ventana, el recorte la cortaba en seco: 30du de canto partido en el lado izquierdo. Ahora las dos convergen en el mismo punto y la cuna sale de la separacion entre las curvas, no de dos numeros que se contradicen. |
| **`position: relative` en `.stage`** | Pisaba el `absolute` del bloque de carcasa: el escenario colapsaba a la altura de su texto. Un elemento `absolute` ya establece bloque contenedor. |
| **`image-rendering: crisp-edges` global sobre `img`** | Se puso pensando en la iconografía —"píxel duro, sin interpolar"— y es correcto para un icono o para pixel art. Sobre una **fotografía** apaga la interpolación de Chromium y escala por vecino más cercano: a cualquier ratio no entero duplica y tira filas, así que las miniaturas salían con dientes de sierra. El síntoma engaña, porque parece que la miniatura se genera mal. La iconografía del chasis es SVG y se dibuja vectorial, así que la regla no servía ni para lo que se puso. |

---

## 8. Cómo se comprueba

Lo que funcionó, en orden de utilidad:

1. **Medir, no mirar.** `getBoundingClientRect` contra la tabla de la
   referencia; `isPointInFill` para los cantos del SVG.
2. **Contraste calculado en la página**, no estimado. Cuatro ratios que
   afirmé en comentarios estaban mal hasta que los medí.
3. **Invariante de tema**: fotografiar la caja de N selectores en claro y
   en oscuro y exigir cero diferencias.
4. ~~Desactivar `StyleSample.css` en caliente.~~ Ya no hace falta: la
   muestra está borrada y no quedó nada colgando de ella. Lo que la
   sustituye es `styles/tokens.test.ts`, que falla si una `var()` apunta
   a un token que no existe — el fallo silencioso que esa comprobación
   manual buscaba a ojo.
5. **Fondo amarillo** para ver el contorno.
5b. **Sembrar el estado que no se puede provocar.** `?demo=1&copying=1`
   deja una importación a la mitad. Es el único estado del programa que
   para verlo de verdad hay que causarlo —copiando archivos de verdad— y
   para entonces ya es tarde para arreglar la barra.
6. **Robustez del trazado**: redimensionar hasta 110×90 y exigir que el
   `d` siga sin `NaN` ni coordenadas negativas.
7. **Que una caída se vea.** `dev/crash.tsx` pinta el error y su pila
   encima de todo, y se instala antes que nada en `main.tsx`.

   Hace falta porque una ventana sin marco de sistema **no sabe decir que
   se ha roto**: cuando el árbol de React lanza, React lo desmonta y lo
   que queda es el fondo del `body` recortado por la silueta — una mancha
   uniforme del color del chasis, sin una sola pista. Pasó: una captura
   de esa mancha medía `#070C1C`, que es `--cv-shell-edge` en oscuro y no
   `--cv-stage` (`#000000`), y ese único píxel fue lo que distinguió "la
   página no pintó nada" de "una capa negra tapó el chasis". Son dos
   fallos sin nada en común y la captura no decía cuál.

   Son tres mecanismos porque un `ErrorBoundary` solo ve los fallos de
   render: los oyentes de `error` y `unhandledrejection` cogen el módulo
   que revienta al cargarse, que es justo el que deja la ventana negra
   desde el primer segundo.

   Se amortizó en la primera captura. El panel señaló `formatAperture` y
   el fallo era `null.toFixed(1)`: un `Option::None` de Rust cruza serde
   como **`null`** y `types/metadata.ts` prometía `undefined`, así que la
   comprobación lo dejaba pasar. Dos horas de mirar una mancha negra
   contra una línea de pila.

---

## 9. Lo que falta

- ~~**Los glifos de los cinco iconos** de la columna del saliente.~~
  Los cinco hechos, SETTINGS incluido. SVG en línea en `LibraryRail.tsx`,
  sobre rejilla de 16 y en relleno —a 14du un trazo de 1,5 se emborrona—
  con tinta propia (`--cv-tile-ink`) porque en oscuro hay que invertirla.
- ~~**Teclado** en el menú del orbe.~~ Lo pone Radix, que ya está: el
  orbe, la barra de menús y el desplegable de vista comparten
  `react-dropdown-menu` / `react-menubar` y `ShellMenu.css`.
- **Miniaturas reales** en la celda y en el pozo del panel.
- ~~**La pantallita del vídeo.**~~ `VideoThumb`, con los tres niveles que
  `PLAN.md` §8 había decidido:

  1. **el `.THM` hermano** — el JPEG de 160×120 que la cámara dejó al
     lado del vídeo. Lo sirve `cvthumb://` como cualquier miniatura, con
     su caché (`thumbnail::sidecar_for`).
  1b. **la miniatura del Shell** — la que enseña el Explorador, pedida con
     `IShellItemImageFactory` (`media/shell_thumb.rs`). Este nivel no
     estaba en el plan y lo puso el aparato de verdad: la sonda
     `Ctrl+Shift+M` enseñó un `.MP4` de la tarjeta **reproduciéndose con
     sonido**, en `HAVE_ENOUGH_DATA`, sin error y con `videoWidth: 0`. O
     sea, WebView2 abre el contenedor y el audio y no sabe decodificar la
     imagen —MPEG-4 Part 2, lo que escribían muchas compactas— y por ahí
     no hay truco que valga. Windows sí tiene ese descodificador. No
     añade dependencia: el crate `windows` ya estaba para `SetWindowRgn`.

     Dos trampas con nombre: se pide con `SIIGBF_THUMBNAILONLY` o el Shell
     devuelve el ICONO del tipo de archivo tan contento, y el `biHeight`
     del DIB va **negativo** o la miniatura sale boca abajo sin avisar de
     nada. Las dos tienen test.

     Y la miniatura tiene **dos formas**, porque son dos consumidores con
     necesidades opuestas: la cuadrícula dibuja cuadrados —recortar aquí
     hace bien una vez lo que iba a pasar igual— y el visor enseña ese
     fotograma a tamaño completo, donde el recorte se lleva media imagen
     de un 16:9. La entera se pide con el segmento `whole` en la URL, y
     **la forma entra en la clave de caché**: sin eso, la primera que se
     generase se serviría a las dos.
  2. **un fotograma** — el original por `cvmedia://`, parado en el
     segundo 1. No pasa por un `<canvas>`: `cvmedia://` es otro origen y
     dibujarlo ahí **contamina** el canvas, así que `toDataURL()`
     lanzaría `SecurityError` y arreglarlo pediría CORS en el protocolo.
     El precio es un decodificador por celda visible, que la
     virtualización deja en unas catorce.
  3. **tira de película** — con la extensión escrita debajo. No es una
     derrota: es lo que enseñaba PictureGear en 2004, y además dice POR
     QUÉ no hay miniatura.

  **La tira no es el tercer paso: es el fondo.** Primero esto fue una
  máquina de estados que bajaba de nivel al recibir un `error`, y tenía un
  agujero que solo se ve usando el programa: cada bajada depende de que
  llegue un aviso de fallo, y una petición que se queda colgada no avisa
  nunca. El pozo se quedaba vacío para siempre, que es justo el síntoma
  que no distingue una causa de otra. Ahora la tira está pintada siempre,
  debajo, y la miniatura se dibuja encima si llega: lo que se ve es lo
  peor que puede pasar, no lo que pasa cuando todo va bien.

  El orden importa y el motivo es el aparato: este programa mira tarjetas
  de 2000–2006, donde el vídeo es MPEG-1 (`.MPG`) o AVI con MJPEG, y
  **WebView2 no decodifica ninguno de los dos**. O sea que el nivel que
  parece moderno —sacar un fotograma— es justo el que no sirve para el
  objetivo, y el que lo resuelve es el que no decodifica nada.

  El plazo de 4 s del nivel 2 no es un detalle: hay formatos que ni fallan
  ni pintan, y sin él "no se ve nada" sería un estado final en vez de un
  paso de la cascada.
- ~~**Controles propios para el vídeo** (`SPEC.md` §13).~~ La lista
  entera, ya. El pomo y la barra del pie mandan sobre el `<video>`, que no
  lleva `controls`; el **volumen** es `VolumeControl` —altavoz y barra, al
  final del transporte, como en la referencia— y la **pantalla completa**
  es de ventana, no de CSS.

  La pantalla completa está repartida a propósito y conviene saber dónde
  mirar: `store/ui.ts` levanta la bandera y se lo pide a la ventana,
  `ShellFrame` publica `data-fullscreen` y **quita el recorte de la
  silueta**, `ShellBody.css` saca el escenario a `fixed` por encima de
  todo el chasis, y `useWindowMode` deja de sondear mientras dura.

  Las tres trampas, que no son evidentes ninguna:

  1. **La región de Win32 no se entera de que la ventana ha crecido.**
     Sin quitarla, el vídeo sale a pantalla completa recortado con la
     forma de la skin, platillo y saliente incluidos.
  2. **Una ventana a pantalla completa NO está maximizada.** El sondeo de
     `useWindowMode` concluiría "mínimo" y respondería fijando el chasis a
     734×442 — o sea, encogiendo el vídeo a una skin en mitad del salto.
     Por eso la bandera se levanta ANTES de pedir el cambio: para que el
     evento de redimensionado la encuentre puesta.
  3. **El escenario se MUEVE, no se duplica.** Montar una capa aparte
     cambia al `<video>` de sitio en el árbol, y React lo remonta:
     Chromium lo recarga desde cero y la reproducción se reinicia. Se
     mueve la caja que ya lo contiene y dentro no se mueve nada.

  Hace falta `core:window:allow-set-fullscreen` en
  `capabilities/default.json`: no viene en `core:window:default`, y las
  capabilities se compilan dentro del binario.
- ~~**Zoom** en el visor.~~ Implementado; ver «Visor fotográfico — septiembre 2026» al final.
- ~~**Progreso de importación**.~~ Hecho. La barra segmentada subió al
  kit como `.cv-progress` —la tenía `TransportBar` en privado y la copia
  la necesitaba igual— y el avance vive en `store/importRun.ts`, no en un
  hook de la vista: la franja de estado del chasis lo lee, así que dejó
  de decir SCAN COMPLETE mientras copiaba.
- **Medidor de tarjeta y CAMERA STORAGE** (`SPEC.md` §18). No es estilo:
  pide `sysinfo` en Rust y un comando nuevo, o sea una dependencia.
- **Atajos de teclado** en los menús. Hasta que existan, no hay columna
  de atajos que dibujar.
- ~~**Ejecutar `npm run tauri dev`.**~~ Hecho en la sesión 5. Compila
  limpio (6,9 s, cero errores) y la ventana sin decoración y transparente
  abre bien sobre el escritorio real. El riesgo que Chrome no podía
  descartar queda descartado: `decorations: false` + `transparent: true`
  se comportan como se esperaba en WebView2.

## Visor fotográfico — septiembre 2026

El visor mide un viewport con límites propios. La imagen es absoluta dentro
de esa caja: sus dimensiones intrínsecas no participan en el tamaño de una
rejilla. FIT usa el mínimo entre las dos escalas disponibles y se recalcula
con ResizeObserver. Cambiar de modo no remonta la imagen ni el vídeo.

- `features/viewer/geometry.ts`: ajuste, anclaje del zoom, límites del
  desplazamiento, giro y encuadre del navegador. Funciones puras probadas.
- `PhotoViewer.tsx`: rueda/trackpad, arrastre con captura del puntero,
  doble clic FIT/1:1, niveles de zoom, giro temporal y carga/error/reintento.
  1:1 significa un píxel de origen por píxel físico, descontando DPR.
- `ViewerControls.tsx`: navegación, contador, miniaturas, menú de opciones
  y salida. El menú reutiliza Radix y el aspecto del menú del shell.
- `ViewerFilmstrip.tsx`: tira virtualizada; solo pide miniaturas cercanas.
- `ViewerInfo.tsx`: lectura opcional de los metadatos existentes, también
  disponible a pantalla completa.
- `ViewerView.tsx`: presentación de fotos a 3/5/10 segundos, precarga de
  una vecina tras cargar la actual y controles por inactividad. La
  presentación espera la carga, omite vídeos y se pausa con navegación
  manual. Escape pausa, luego sale de pantalla completa y luego del visor.
- Al regresar a la biblioteca se recuperan scroll, filtro y selección;
  si cambió la foto o el número de columnas, se lleva la selección a vista.

### Diseño aplicado

La referencia mínima sigue siendo `referenciafinal copy.jpg`; la completa,
`Windows-Media-Player-9.png`; el material y paleta, `windows-media-player.webp`.
La inspiración vaporwave queda en la nostalgia del aparato y sus superficies
azules, manteniendo el escenario negro y el registro OSD blanco/ámbar.

Los controles del visor pertenecen al INTERIOR: cuadrados, biseles cv-out /
cv-in, sin nuevos halos ni sombras. La franja de herramientas reserva altura
para no tapar la imagen. En espacios estrechos se adapta a varias filas;
el porcentaje tiene ancho estable y las dimensiones son información secundaria.
El transporte de la carcasa conserva sus discos y su material aerografiado.

El zoom por botón transita 140 ms. La rueda y el arrastre responden sin
interpolación que añada retraso. Los controles desaparecen sin alterar el
encuadre y se mantienen visibles con foco de teclado, interacción o menú
abierto. `prefers-reduced-motion` elimina las transiciones.

Referencias de interacción externas:
- Apple Photos: https://support.apple.com/en-sa/guide/photos/pht8b9ba4aa9/mac
  (zoom, arrastre y tira de miniaturas opcional).
- Sony Cyber-shot: https://helpguide.sony.net/dsc/1210/v1/en/contents/03/01/02/02.html
  (indicador de la región visible al ampliar).
- XnView: https://www.xnview.com/en/jpeg-viewer/
  (navegación, zoom y presentación).

Toda transformación es de visualización. No se modifica el archivo original
ni se añade una dependencia o una capacidad de red.

### Verificación de esta entrega

- `npm run build`: correcto; TypeScript estricto y compilación de producción.
- `npm test`: 172 pruebas correctas en 27 archivos.
- Edge headless, con imágenes de prueba de 4000×3000, 3000×4000,
  6000×1000 y 640×480: FIT sin recorte en las cajas de los tres modos.
- Comprobados rueda, arrastre mediante eventos de ratón, doble clic,
  navegación, retorno al scroll de la biblioteca, menú, presentación a
  3 segundos, pausa con Escape y conservación explícita del zoom.
- 1:1 comprobado a DPR 1.25, 1.5 y 2; controles dentro de un escenario
  de 340×380, ocultación por inactividad y movimiento reducido.
- Capturas revisadas en claro y oscuro. Esta comprobación de navegador
  no sustituye la validación de la región Win32, gestos de un trackpad
  físico ni lectura de fotografías desde una tarjeta real en Tauri.

## Mandos del visor en el transporte

Al abrir una foto, el transporte inferior recibe presentación/paro,
anterior/siguiente, zoom, tamaño real, FIT, giro, miniaturas y opciones.
El alojamiento del visor ocupa la misma barra de la carcasa: la pila de
controles es un solo dispositivo WMP, no una fila de botones flotando sobre
la foto. La lectura del nombre y el contador, junto a pantalla completa y
cerrar, se quedan como OSD compacto dentro del escenario.

Los mandos inferiores son discos como los de WMP9, con la misma superficie
perlosa del chasis, un reflejo radial y un filo azul de 1px. El brillo solo
cambia al pasar o pulsar; la selección activa sigue en ámbar. Pantalla
completa usa una franja inferior temporal con ese mismo material y conserva
el escenario sin paneles laterales. La tira opcional reserva su propio alto
para que los mandos de esquina nunca tapen una miniatura.

### Contenedor de la cinta inferior

`.body-transport` abarca ahora toda la superficie del transporte en mínimo,
incluido el extremo ancho. Sus medidas salen de `transportBounds()` y su
recorte usa el mismo `transportSurface` que pinta `ShellSurface`, trasladado
al origen del contenedor. No se dibuja una segunda curva ni se desplaza la
cinta cuando se oculta el riel. `.body-transport-controls` coloca la fila
en el tramo fino y centra el grupo Play/Stop/Previous/Next en el extremo ancho; ya no depende de un
margen negativo. En modo completo la cinta sigue siendo rectangular.

### Coherencia entre inicio, fotos y vídeos

`TransportBar.css` define los discos de las tres barras: Play de 30du,
teclas de 18du, el mismo relieve, foco y respuesta al puntero. El grupo
Play/Stop/Previous/Next mantiene su orden y separación de 4du al cambiar
de medio. El área central recibe zoom o reproducción sin desplazar ese
grupo. El volumen usa también un disco; sus niveles siguen en un pozo.
`MediaGlyph` comparte los iconos de línea entre inicio, foto y vídeo.
Los controles deshabilitados conservan las mismas medidas y el movimiento
de pulsación respeta `prefers-reduced-motion`.

El indicador de tamaño o tiempo ya no ocupa la cinta. El volumen aparece
inmediatamente después de Siguiente cuando se reproduce un vídeo; el bloque
de saltos y progreso se alinea a la derecha y gana el espacio restante.

Miniaturas y Opciones viven en el extremo izquierdo del escenario;
Pantalla completa y Cerrar quedan en el extremo derecho. Los dos grupos
se reflejan a ambos lados de la franja, en fotos y vídeos.

Al visualizar una foto, el panel lateral omite la miniatura y la fila con
el nombre, que ya aparecen en el escenario. EXPOSURE y CAPTURE ocupan el
panel desde arriba; en biblioteca se conserva la vista previa habitual.

La franja de estado inicia oculta. El LED de su antigua primera fila ahora
es el botón situado antes de Miniaturas; revela u oculta la franja. Cuando
está oculta, el escenario recupera su alto reservado; al mostrarla, vuelve
a cederle su espacio. La tira de miniaturas ocupa la misma posición y alto
que la franja, y ambas opciones son excluyentes. El LED permanece accesible
en fotos y vídeos. Al salir del visor se cierran las dos franjas.

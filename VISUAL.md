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
| `StyleSample.tsx` + `StyleSample.css` | **NO** | se borra en la sesión 5 |

`main.tsx` carga las cinco hojas globales en la raíz, así que **tokens,
relieve, foco y barra de desplazamiento ya aplican a la aplicación real**.
Todo lo demás que se ve en la página de muestra es *receta*: existe y está
probado, pero hay que moverlo al construir las pantallas.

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
| **Carcasa** | el marco físico: silueta, riel, transporte, tejas, orbe, botones de ventana | aerografiada — degradados largos, sombreado blando, redondeado | `ShellFrame` + carcasa de `StyleSample.css` |
| **Interior** | lo que vive dentro de un panel: botones, campos, pozos, celdas, barras | bisel duro de **1px**, cuadrado, denso | `chrome.css` + componentes |
| **OSD** | los valores: lecturas, contadores, indicadores | sin profundidad — es luz sobre negro | tokens `--cv-osd*`, `--cv-active`, `--cv-phosphor` |
| **Flotantes** | menús, modales, tooltips | sombreado blando permitido: flotan | `StyleSample.css` |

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
- Medir **las cajas del interior**, no solo el trazado del SVG. Un `position`
  pisado colapsa el escenario sin que el SVG cambie ni un píxel.

---

## 4. Las dieciséis secciones de la muestra

| # | Sección | De qué responde | Dónde acabó el código |
|---|---|---|---|
| 0 | Carcasa y escenario | la silueta completa a tamaño de referencia | `ShellFrame` + `StyleSample.css` |
| 1 | Tokens de color | tabla viva: si un token falta o no se redefine en oscuro, se ve aquí | muestra |
| 2 | Relieve | `.cv-out` / `.cv-in` / pulsado en tres tamaños, sobre chasis y sobre negro | `chrome.css` |
| 3 | Botón | normal, hover, pulsado, foco punteado | muestra |
| 4 | Pozo hundido | la lectura técnica: mono, tabular, a la derecha | muestra |
| 5 | Barra de progreso | bloques segmentados, nunca relleno liso | muestra |
| 6 | Tipografía | 11px UI contra 10px técnica | muestra |
| 7 | Métricas | todos los tokens de medida resueltos a px | muestra |
| 8 | Celda de galería | foto / vídeo / seleccionada / cargando, en tres tamaños | **`GalleryCell`** |
| 9 | Ficha CAMERA INFORMATION | EXIF completa, parcial y vacía, lado a lado | **`MetaPanel`** |
| 10 | Toolbar y barra de acción | tira oscura, selector de modo, búsqueda, IMPORT | muestra |
| 11 | Campos | texto, lista, casilla, radio; normal / foco / deshabilitado | muestra |
| 12 | Menú del orbe | **no hay barra de menú**: un solo desplegable con grupos | muestra |
| 13 | Diálogo modal | conflicto de duplicados, con velo y botón por defecto | muestra |
| 14 | Chrome menor | barra de desplazamiento, tooltip, estado vacío, error | `chrome.css` + muestra |
| 15 | Extras de cámara | medidor de tarjeta, LEDs, tarjeta CAMERA STORAGE | muestra |

---

## 5. Tokens

**107 declarados** en claro, **41 redefinidos** en oscuro, **1 solo en
oscuro** (`--cv-stage-edge`, el hilo que le devuelve el canto al escenario
cuando el chasis se oscurece).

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

| Token | Estado |
|---|---|
| `--cv-w-panel-left`, `--cv-w-panel-right`, `--cv-h-statusbar` | **reservados**: layout de producción de `PLAN §5.5`, que es otra pantalla |
| `--cv-thumb-sm/md/lg` | **en uso**, pero por composición dinámica en `GalleryCell` — un grep literal no los encuentra |
| `--cv-chrome-grad`, `--cv-chrome-lift` | **en uso otra vez**: son la barra de transporte del modo COMPLETO, donde es un rectángulo y se pinta en CSS. El SVG solo dibuja la del mínimo |
| `--cv-shell`, `--cv-blue-lit`, `--cv-blur-float` | **huérfanos**: vienen de `PLAN §5.3` y nunca se usaron |
| `--cv-amber`, `--cv-red` | sin uso hoy; los pide el producto para aviso y error |

---

## 6. Reglas que cuestan sangre

Las que un lote de componentes nuevos rompe sin querer:

- **`border-radius: 0`** en todo control interior. **Cinco excepciones**:
  carcasa, pestañas del riel, botón de transporte, radio y punto de LED.
  Las dos últimas son redondas porque **la forma es el significado**: un
  radio cuadrado es una casilla, un LED cuadrado no es un LED.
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
4. **Desactivar `StyleSample.css` en caliente** y comprobar que los
   componentes que sobreviven no cambian. Es la simulación de la sesión 5.
5. **Fondo amarillo** para ver el contorno.
6. **Robustez del trazado**: redimensionar hasta 110×90 y exigir que el
   `d` siga sin `NaN` ni coordenadas negativas.

---

## 9. Lo que falta

- ~~**Los glifos de los cinco iconos** de la columna del saliente.~~
  Hechos. SVG en línea en `LibraryRail.tsx`, sobre rejilla de 16 y en
  relleno —a 14du un trazo de 1,5 se emborrona—, con tinta propia
  (`--cv-tile-ink`) porque en oscuro hay que invertirla. Falta el quinto,
  SETTINGS, que llega con su pantalla.
- **Miniaturas reales** en la celda y en el pozo del panel.
- **Teclado** en el menú del orbe y en el modal. Son pieles estáticas a
  propósito; Radix (`react-dropdown-menu`, `react-dialog`) entra en la
  sesión 5 y aporta comportamiento, no píxeles.
- ~~**Ejecutar `npm run tauri dev`.**~~ Hecho en la sesión 5. Compila
  limpio (6,9 s, cero errores) y la ventana sin decoración y transparente
  abre bien sobre el escritorio real. El riesgo que Chrome no podía
  descartar queda descartado: `decorations: false` + `transparent: true`
  se comportan como se esperaba en WebView2.

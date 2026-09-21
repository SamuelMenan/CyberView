# El canto de la silueta: la línea blanca y lo que venga detrás

> Copiado de la especificación técnica para resolver la línea clara en el canto de la silueta en modo mínimo.

## Contexto

En modo mínimo la ventana se recorta a la silueta con `SetWindowRgn`, y en el canto aparece una línea clara que recorre el contorno, muy visible por el lado izquierdo, a lo largo del saliente.

Llevo cuatro intentos y ninguno la ha quitado: extendí el filo por las esquinas, compensé medio píxel en la región, bajé las tejas al saliente, bajé el orbe, y unifiqué los dos cantos de las placas. Cada uno de esos arreglaba un defecto real —están todos verificados— pero ninguno era éste, porque yo buscaba un problema de geometría y esto no lo es.

Lo que lo hizo difícil, y hay que decirlo para no repetirlo:

- Medí contra una silueta que no correspondía. La pestaña del navegador estaba oculta; sin frames no se disparan `ResizeObserver` ni `requestAnimationFrame`, así que el SVG conservaba el tamaño anterior mientras `getBoundingClientRect` ya daba el nuevo.
- Busqué en Chrome un fallo que solo existe con región. En el navegador no hay recorte: el fallo es invisible ahí por construcción.
- Fui pieza por pieza en vez de enumerar las causas posibles. Esto empieza por un inventario y un experimento que distingue entre ellas.

---

## La causa, y por qué encaja

Dos cosas se suman, y las dos están medidas en el código:

### 1. La región se come el contorno por la izquierda y por arriba

`ShellFrame.tsx` dibuja la silueta con el trazo montado a caballo sobre la línea: `<g transform="translate(0.5 0.5)">` y `strokeWidth="1"`. Un punto $p$ del trazado acaba pintado ocupando $[p, p+1]$ en el lienzo.

La región sale de `flattenPath(path, dpr, 0.5) → (p + 0.5) * dpr`, y `shape.rs:61` hace `p.x.round()`. Con `dpr = 1`:

| canto | trazo pintado | región tras `round()` | resultado |
|---|---|---|---|
| izquierda ($p = 0$) | columna $[0, 1]$ | $0.5 \to 1$ | se recorta la columna 0: desaparece el contorno entero |
| arriba ($p = 0$) | fila $[0, 1]$ | $0.5 \to 1$ | lo mismo |
| derecha ($p = w-1$) | columna $[w-1, w]$ | $w-0.5 \to w$ | se conserva |

`f64::round` redondea el 0.5 alejándose de cero, así que sesga la región medio píxel a la derecha y abajo. Por eso el defecto es asimétrico y aparece a la izquierda. Y el saliente es el único tramo largo donde el contorno vale exactamente $x = 0$, así que es donde se pierde el 100 % del trazo.

Predicción comprobable: el defecto depende del DPI. A dpr 1.0 el canto expuesto es relleno puro; a 1.5 es mitad y mitad; a dpr 2.0 desaparece, porque $0.5 \times 2 = 1.0$ no redondea.

### 2. Y lo que hay detrás es casi blanco

`reset.css:35` — `body { background: var(--cv-face) }`, que es `#EFF4FB` en claro y `#323D5E` en oscuro. Cualquier píxel que la región conserve y el SVG no pinte, sale de ahí. Además `tauri.conf.json` no declara `backgroundColor`, así que el sustrato en cualquier frame sin componer es el blanco por defecto de WebView2.

Es decir: aunque la geometría fuera perfecta, el antialiasing del SVG se mezcla contra un fondo casi blanco mientras la región corta en duro.

---

## Plan de trabajo

- [x] **Parte 0 — Poder ver el fallo y medirlo**
  - [x] `?edge=1` en `dev/fixture.ts` (donde ya viven `demo` y `copying`):
    - Pinta `body` de magenta (`#ff00ff`)
    - Saca por consola `innerWidth`/`innerHeight`, `devicePixelRatio`, `--cv-scale`, el tamaño real de `.shell` y los cuatro extremos del trazado.
  - [x] Magenta porque no aparece en ninguna paleta del proyecto: cualquier píxel magenta es un píxel que la región conserva y el SVG no pinta.
  - [x] Verificar: captura o comprobación de la ventana real con `?edge=1`. Si la línea sale magenta → confirmada la causa 2. Si sigue clara pero no magenta → es el relleno de la placa base, causa 1. Las dos cosas a la vez es lo esperado.

- [x] **Parte 1 — La línea blanca**
  Dos arreglos independientes. El primero es la red de seguridad y el segundo es la causa.
  - [x] **1a. Que lo que asome no sea claro**
    - [x] `reset.css`: `body` deja de ser `--cv-face` y pasa a `--cv-shell-edge` (el color del propio contorno).
    - [x] `tauri.conf.json`: añadir `"backgroundColor"` con ese mismo valor, para el frame de arranque y los redimensionados.
    - No tapa el fallo: lo hace invisible aunque la región se desvíe medio píxel, que es la tolerancia que no teníamos. Y `--cv-face` como fondo de página nunca tuvo sentido — el chasis ocupa la ventana entera.
  - [x] **1b. Que la región y lo pintado coincidan de verdad**
    - La raíz es que el trazo va montado sobre la línea, así que el borde exterior de lo pintado no es el trazado: está medio píxel fuera. Ningún offset uniforme puede ser correcto en los cuatro lados a la vez — el que arregla la izquierda rompe la derecha. Lo comprobé y es simétrico.
    - La salida es hacer el trazo interior:
      - [x] Recortar el contorno contra su propio relleno con el `clipPath` que ya existe (`clipId`), y dibujarlo a `strokeWidth="2"`. La mitad de fuera se recorta y queda 1px dentro del trazado.
      - [x] Entonces lo pintado termina exactamente en el trazado, y `flattenPath(path, dpr, 0)` con `W = w`, `H = h` hace que la región coincida. El redondeo pasa a comerse, como mucho, antialiasing — y por igual en los cuatro lados.
      - [x] Se quitan el `translate(0.5 0.5)` y el `W = w - 1`, que existían justo para compensar el trazo montado.
    - [x] Verificar: con `?edge=1`, cero magenta en todo el contorno. Y en la ventana real, el canto izquierdo con el mismo grosor y el mismo color que el derecho — que hoy no lo tienen.

- [x] **Parte 2 — El dentado**
  Dijiste que el canto se ve dentado. Una parte es inevitable y está asumida: `shape.rs` lo dice —"GDI no interpola una región"— y `CLAUDE.md` lo llama parte de la época, no un defecto a esconder.
  Lo que sí se puede mejorar es cuánto:
  - [x] `STEP_PX = 2` en `services/shape.ts`: el polígono aproxima la curva con cuerdas de 2px. Bajar a 1 duplica los vértices (~3.000, muy por debajo del tope de 20.000 de `shape.rs`) y parte los escalones por la mitad.
  - [x] Medir antes y después el número de vértices y el tiempo de `setWindowShape`, para no cambiar dentado por tirones al redimensionar.
  - [x] Verificar: captura ampliada de la misma curva antes y después. Si a 1px no se nota, se revierte y se deja escrito que 2 era suficiente.

---

## Reglas para ejecutar esto

1. Un commit por parte, para que cada uno se pueda revertir solo.
2. `npx tsc --noEmit`, `npm test`, `cargo test`, `cargo clippy -- -D warnings` antes de cada commit.
3. `svg.width === shell.width` antes de creerse una medida, y forzar un frame con una captura si la pestaña está oculta. Las dos trampas están en `VISUAL.md` §8.
4. Las piezas redondas se miden por su circunferencia, no por las esquinas de su caja.

---

## Lo que no se toca

- El `PROFILE` de la silueta. Está medido punto a punto sobre `referenciacontraste.jpg`. Nada de este plan cambia una curva: el fallo es de píxeles y de fondo, no de forma.
- `transparent: true`. Sigue descartado (`CLAUDE.md`): dejaría un rectángulo que se traga los clics. La región se queda.
- Ninguna dependencia nueva.
- El modo completo. Ahí no hay región y no hay nada que arreglar.

---

## Diagnostico diferencial (21-sep)

El plan anterior esta aplicado entero y el canto seguia reportandose mal.
Antes de tocar una linea mas hay que resolver una contradiccion en la
evidencia.

**El muestreo de pixeles de la captura de las 01:18:22 dice que esa
ventana corria codigo viejo.** Midio `#FFFFFF` y `#F4F7FC` en la franja
clara. `#F4F7FC` es `--cv-face` (`#EFF4FB`), que era el fondo de `body`
**antes** de `c8334c4`. Desde ese commit `reset.css:35` es
`var(--cv-shell-edge)`: `#122452` en claro, `#070C1C` en oscuro. Ninguno
de los dos puede dar `#F4F7FC`.

Asi que esa captura no prueba que el arreglo falle: prueba que esa
ventana no lo tenia. Es el mismo fallo con el que empezo la sesion —
"los cambios no se aplicaban"— y ya costo cuatro intentos.

### Lo que `?edge=1` dice ahora, y por que

Cada linea existe para descartar una cosa concreta:

| linea | descarta |
|---|---|
| `fondo de body: … (al dia \| VENTANA VIEJA)` | que la captura sea de una compilacion anterior |
| `trazo interior: presente \| AUSENTE` | lo mismo, del lado del SVG |
| `trazado: x a..b y c..d` | donde dibuja el SVG |
| `poligono: N pts x a..b y c..d` | que recibio Win32 de verdad |
| `lienzo x dpr` / `ventana fisica` / `desfase` | que el recorte y el dibujo vayan en escalas distintas |

Todo sale aplanado a texto a proposito: esto se lee en una **captura** de
la consola, y un objeto colapsado ahi pone `Object` y no dice nada.

### Como se lee el resultado

| se ve en el canto | significa | siguiente paso |
|---|---|---|
| nada, limpio | arreglado desde `c8334c4` | quitar el andamio |
| franja **magenta** | la region conserva pixeles que el SVG no pinta | mirar `desfase`: si no es 0, es escalado |
| franja **azul clara** | el SVG pinta, pero asoma el relleno sin su contorno | mirar `clipPath` y el orden de capas |

Magenta no esta en ninguna paleta del proyecto, asi que no admite
interpretacion.

### Regla

Una captura del canto **sin la consola visible no vale como prueba**.

---

## Como se enciende el diagnostico

**Ctrl+Shift+E** dentro de la ventana. Se vuelve a pulsar y se apaga.

`?edge=1` sigue funcionando, pero **una ventana de Tauri no tiene barra de
direcciones**: pedirlo por query era pedir algo que no se puede hacer sin
tocar el codigo. Y el informe iba solo a `console.log`, que en esa ventana
tampoco se ve sin abrir las herramientas. Se pidio tres veces una prueba
imposible de dar.

Ahora el informe se dibuja **encima de la ventana**, asi que una captura
normal basta. Lo que sale:

```
body: rgb(7, 12, 28) (al dia)        <- o "VENTANA VIEJA"
trazo interior: presente (al dia)    <- o "AUSENTE"
ventana css: 1920 x 951  dpr 1
--cv-scale: 1.6
.shell: 1920 x 951
trazado:  x 0..1920  y 0..701.25     <- donde dibuja el SVG
poligono: 5109 pts  x 0..1920  ...   <- lo que recibio Win32
lienzo x dpr: 1920 x 951
ventana fisica: 1920 x 951
desfase: dx 0 dy 0 (coinciden)       <- o "DESCUADRE DE ESCALA"
```

Las dos primeras lineas dicen si esa ventana tiene el arreglo. El fondo se
lee **una sola vez, antes** de pintar magenta, y se guarda: en los
refrescos `body` ya es magenta y la linea que tenia que delatar una
ventana vieja acabaria diciendo `rgb(255, 0, 255)`.

El informe se arma **sincrono** y solo reintenta por frame si el SVG aun
no esta. `requestAnimationFrame` no se dispara en una ventana que no
pinta, y el panel se quedaba en blanco justo cuando mas falta hace — la
misma trampa de `VISUAL.md` §8 por otro camino.

---

## RESUELTO — era el marco de la ventana

`SetWindowRgn` recorta respecto a la esquina de la **VENTANA**. El WebView
pinta respecto a la esquina del **AREA CLIENTE**. Windows deja marco entre
las dos **aunque `decorations` sea `false`**, y entonces la region cae
corrida respecto a lo pintado.

Arreglo: el frontend suma `innerPosition - outerPosition` a cada vertice
antes de mandarlos (`services/window.ts::clientOffset`, aplicado en
`ShellFrame`). Sin marco vale cero y no cambia nada.

### Por que costo tanto

El sintoma decia "geometria" y no lo era. **Todos los numeros cuadraban
entre si** —trazado `x 0..1468`, poligono `x 0..1468`, ventana 1468,
escala sin desfase— porque cuadraban en el sistema de coordenadas
equivocado. Cuatro intentos se fueron en arreglar cosas que estaban mal
de verdad pero no eran esto:

| intento | era un defecto real | era el fallo |
|---|---|---|
| extender el filo por las esquinas | si | no |
| medio pixel de `round()` en la region | si | no |
| las tejas fuera del saliente | si | no |
| el orbe fuera del canto | si | no |
| dos numeros para el canto de las placas | si | no |

### Lo que de verdad lo resolvio

Dejar de mirar capturas y **hacer que la ventana se midiera sola**. El
panel de `Ctrl+Shift+E` con cinco lineas —fondo, trazo, trazado,
poligono, marco— descarto escala y geometria en una sola captura y dejo
un unico candidato en pie.

Tres trampas de medicion, todas anotadas en `VISUAL.md` §8, hicieron
perder mas tiempo que el bug:

1. Una pestana oculta no pinta, y sin frames el SVG no se re-mide: se
   comparaban cajas de una geometria contra una silueta de otra.
2. `?edge=1` era **imposible de usar**: una ventana de Tauri no tiene
   barra de direcciones, y `console.log` ahi no se ve. Se pidio tres
   veces una prueba que no se podia dar.
3. Una captura sin decir de que compilacion es no prueba nada. El
   muestreo de `#F4F7FC` parecia demostrar que el arreglo fallaba y lo
   que decia es que esa ventana no lo tenia.

# Plan 2 — Que un vídeo no suene antes de verse

## Contexto

Abrir un vídeo de la tarjeta da esto, en este orden:

1. Se oye el audio mientras la imagen no aparece.
2. Cuando aparece, va **desincronizado de forma brutal** — "como una
   ardilla".
3. Y todo tarda mucho.

Los tres son el mismo fallo, y **no está en el transcodificador**. Eso ya
se comprobó midiendo, así que el plan no empieza por ahí.

---

## Lo que ya está descartado, con medidas

No repetir este trabajo mañana:

- **Los vídeos de la tarjeta son MPEG-4 Parte 2 (`mp4v`)**, no H.264. Por
  eso WebView2 abre el archivo, reproduce su **audio** y no sabe
  decodificar su **imagen**. La conversión existe por esto y hace falta.
- **Las conversiones salen bien.** Comparando las duraciones de las copias
  en caché con sus originales: 18,52 s → 18,52 s, 35,54 → 35,50, 6,01 →
  5,97. No hay vídeo acelerado ni una escala de tiempo mal escrita.
- **`media/original.rs` sirve bien los rangos.** El `Content-Range` dice
  la verdad sobre lo que va dentro de cada trozo, con su tope de 8 MB.
- **`transcode.rs` es rápido**: 1,1 s en compilación de desarrollo para un
  clip de 6 MB, con trece avisos de progreso.

---

## La causa

**`ViewerView.tsx:230`:**

```js
if (current !== undefined && noPicture === current.path) ensureCopy(current.path);
```

La conversión **solo arranca cuando ya se ha detectado que no hay
imagen**, y esa detección viene de cargar el original en un `<video>` y
ver que `videoWidth === 0`. El diseño es razonable —no convertir lo que
WebView2 ya sabe reproducir— pero ese `<video>` lleva **`autoPlay`**.

De ahí salen los tres síntomas:

1. El original se carga y **empieza a sonar**. WebView2 decodifica su
   audio sin problema; lo que no puede es enseñar la imagen. Eso es el
   "audio mientras carga".
2. Sigue sonando **durante toda la conversión**. Con un clip de 6 MB es
   un segundo; la tarjeta tiene uno de **244 segundos** cuya conversión
   es mucho más larga.
3. Al llegar la copia, `key={src}` rehace el `<video>` y el nuevo arranca
   **desde cero** con `autoPlay`. Se ha oído medio vídeo y la imagen
   empieza por el principio: eso es el desfase. Si además el elemento
   viejo no se ha callado del todo al desmontarse, suenan los dos.

No hace falta reproducir nada para saber si hay imagen. `videoWidth` está
disponible en `loadedmetadata`, y **`VideoThumb.tsx` ya hace exactamente
esa comprobación bien**: monta su `<video>` con `preload="metadata"`,
`muted`, y sin `autoPlay`.

---

## Trabajo

### 1. Sondear sin sonar — el arreglo de fondo

En `ViewerView.tsx`, separar dos cosas que hoy son una:

- **Sondear**: saber si el original tiene imagen. Con
  `preload="metadata"`, `muted` y **sin `autoPlay`**. Es lo que ya hace
  `VideoThumb`; el criterio y el `timeout` de ahí valen aquí.
- **Reproducir**: solo cuando se sabe qué fuente es la buena — el
  original si tiene imagen, la copia si no.

Con eso desaparecen el audio prematuro y el intercambio a media
reproducción, que son 1 y 2.

### 2. No empezar de cero al cambiar de fuente

Aunque ya no suene antes, sigue habiendo un intercambio de `src` cuando
se sondea y luego se reproduce. Que el `<video>` definitivo arranque en
0 es lo correcto; lo que hay que asegurar es que **el elemento del sondeo
quede parado y suelto** antes de montar el otro. Hoy se confía en que
React lo desmonte, y el propio comentario de `ViewerView.tsx:284` ya
avisa de esta clase de problema ("reproduciendo el sonido del que ya no
se ve").

### 3. Que tarde menos

Lo anterior arregla el desfase pero no la espera. Dos cosas, por orden de
lo que más da:

- **Arrancar la conversión antes.** Hoy empieza cuando el usuario ya está
  mirando el vídeo. Podría empezar al **seleccionarlo en la cuadrícula**,
  que es varios segundos antes de que lo abra. `usePlayable.ensure` ya es
  idempotente, así que llamarlo desde la selección no rompe nada.
  - Con cuidado: seleccionar es un gesto barato y frecuente. Conviene un
    retardo corto —del orden de un segundo— para no lanzar una conversión
    por cada celda que se toca al pasar.
  - Y **cancelar la anterior** al cambiar de selección, que `ensure` ya
    sabe hacer.
- **Decir cuánto falta de verdad.** El pie ya enseña `PREPARING PICTURE`
  con porcentaje. Comprobar que con un vídeo de 244 s el porcentaje
  avanza de forma continua y no a saltos de bloque.

### 4. Lo que no se debe intentar

- **No pre-convertir toda la tarjeta.** `store/playable.ts` lo descartó
  por escrito: son gigas y horas de ventilador para vídeos que quizá
  nadie mire. Adelantar la conversión **del que está seleccionado** es
  otra cosa.
- **No traer ffmpeg.** `PLAN.md` §13 lo descarta, y §12 explica por qué
  Media Foundation lo sustituye sin añadir un byte al instalador.

---

## Verificación

Los cuatro comandos de siempre, y luego con la tarjeta puesta, que es lo
único que prueba esto:

1. Abrir `M4H04059.MP4` (6 MB, 6 s): **no debe oírse nada** hasta que
   aparezca la imagen, y entonces audio e imagen deben ir juntos.
2. Abrir `M4H04172.MP4` (244 s, el largo): comprobar que el porcentaje
   avanza y que al terminar arranca sincronizado. Es el caso donde la
   espera es real.
3. Seleccionar un vídeo en la cuadrícula, esperar un momento, y abrirlo:
   debería estar listo o casi.
4. Pasar rápido por varias celdas de vídeo con las flechas: no debe
   quedarse ninguna conversión corriendo de las que se dejaron atrás
   (mirar `%LOCALAPPDATA%\com.cyberview.app\cache\playable`, que no se
   llene de `.cvpart`).

Pruebas automáticas:

- `store/playable.test.ts` ya cubre el orden de suscripción. Añadir que
  seleccionar y cambiar de selección deprisa cancela la conversión
  anterior.
- El sondeo de `noPicture` es lógica de pantalla; si se extrae a un hook
  se puede probar con jsdom, que ya está instalado.

---

## Nota para quien lo ejecute

El fallo de la sesión anterior en este mismo terreno —vídeos colgados en
`PREPARING PICTURE 0 %`— era **suscribirse a los eventos después de
arrancar el trabajo**, y ya está arreglado en `store/playable.ts`. Es la
segunda vez en el proyecto que aparece ese patrón (`useScan` lo tuvo con
la cancelación). Si al tocar esto se añade otra llamada a `invoke()` que
emita eventos, **escuchar primero y pedir después**.

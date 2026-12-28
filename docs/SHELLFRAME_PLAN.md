# ShellFrame: guía de capas y registro de refactorización

> **Histórico.** Describe el código antes del refactor de diciembre de 2026. Lo vigente está en [`CARCASA.md`](CARCASA.md) y en `PLAN.md` §3.

Estado: **refactorización implementada; comprobación visual y nativa pendiente**. Actualizado: 24 de septiembre de 2026.

Este documento tiene dos objetivos: explicar cómo se construye la carcasa actual y definir cómo dividir su código en piezas claras, conservando su forma, profundidad e interacción. La prioridad es poder localizar y modificar una parte del diseño sin tener que comprender todo `ShellFrame.tsx` a la vez.

Las secciones 1–5 explican la forma y sus capas. Las secciones 6–10 describen la estructura implementada y el registro de verificación. La inspección automatizada terminó; la comprobación del aspecto en navegador y del recorte `SetWindowRgn` en la aplicación Windows requiere una sesión visual válida.

## 1. Qué estamos construyendo

La carcasa es un conjunto de superficies dibujadas y controles colocados sobre ellas. En modo mínimo, su contorno también define la forma física de la ventana. Por eso cambiar una curva puede afectar tanto a la apariencia como a la zona donde Windows acepta un clic.

Hay tres conceptos que conviene distinguir:

| Concepto | Pregunta que responde | Ejemplo |
|---|---|---|
| Banda del layout | ¿Dónde se coloca una parte de la aplicación? | Título, menú, cuerpo, transporte |
| Capa de dibujo | ¿Qué superficie se pinta encima de cuál? | Base → sombra → placa superior |
| Módulo de código | ¿Quién calcula, dibuja o sincroniza esa parte? | Geometría, SVG, medición, región nativa |

Una banda puede contener varias capas de dibujo. Una capa de dibujo no necesita tener su propio estado de React ni convertirse en una clase de TypeScript.

### Los dos modos

| | Mínimo: `mode="min"` | Completo: `mode="full"` |
|---|---|---|
| Referencia de forma | [referenciafinal copy.jpg](referencias/referenciafinal%20copy.jpg) | [Windows-Media-Player-9.png](referencias/Windows-Media-Player-9.png) |
| Contorno | Silueta con scoop superior, ala izquierda y pie perfilado | Rectangular |
| Parte superior | Orbe y botones de ventana | Título; debajo menú; debajo aplicación con su orbe |
| Superficies | SVG para base, placa superior y transporte perfilado | SVG para fondo rectangular; CSS para bandas de título, menú y transporte |
| Región de Windows | Recortada siguiendo la silueta | Se retira el recorte |

La [referencia de WMP8](referencias/windows-media-player.webp) define la paleta y el acabado aerografiado en ambos modos. El título y el menú se omiten en mínimo porque su banda ocuparía el hueco del scoop.

`fullscreen` es un estado del visor independiente de `mode`. Al activarlo se retira el recorte y el escenario existente ocupa toda la ventana. Se conserva el mismo elemento de vídeo para mantener la reproducción.

### Qué significa que el diseño sea dinámico

Las curvas se calculan con la caja real y la escala de diseño. Algunos puntos se anclan al borde izquierdo; otros, al derecho. Las superficies relacionadas comparten segmentos. Los paneles y controles se colocan con métricas CSS derivadas.

Eso no significa que el modo mínimo sea libremente deformable: actualmente la ventana mínima se fija a la proporción de diseño de **734 × 442 unidades**, ajustada al monitor. El modo completo aprovecha el espacio disponible. La refactorización debe conservar esa diferencia.

## 2. Qué hace cada pieza hoy

| Archivo actual | Responsabilidad |
|---|---|
| [Shell.tsx](src/components/Shell.tsx) | Compone el aparato: carcasa, menús, orbe, riel, escenario, panel, estado y controles de transporte. Conecta estas piezas con el estado de la aplicación. |
| [ShellFrame.tsx](src/components/ShellFrame.tsx) | Entrada pequeña que conecta medición, geometría, dibujo y sincronización de la ventana. |
| `shell-frame/profile.ts`, `geometry.ts` | Perfil de curvas y generación determinista de los trazados. |
| `shell-frame/useShellMetrics.ts` | Medición DOM, tokens, observadores e invalidación de métricas. |
| `shell-frame/ShellSurface.tsx` | Pinta las superficies SVG en orden y nombra sus clases por capa. |
| `shell-frame/useShellRegion.ts` | Sincroniza el contorno visible con la región nativa, con control de respuestas obsoletas. |
| [ShellFrame.css](src/components/ShellFrame.css) | Posiciona el SVG y aplica su sombra exterior. |
| [ShellChrome.tsx](src/components/ShellChrome.tsx) y su CSS | Dibuja título y menú en completo; coloca los botones de ventana en ambos modos. |
| [ShellBody.tsx](src/components/ShellBody.tsx) y [ShellBody.css](src/components/ShellBody.css) | Distribuye escenario, panel, estado y transporte. Define métricas locales y ajustes por modo. |
| [App.css](src/App.css) | Tamaño del contenedor, superficie de arrastre y posición/apariencia del orbe. También conserva selectores antiguos que deben comprobarse antes de retirarlos. |
| `LibraryRail`, `ShellToolbar`, `TransportBar`, `StatusStrip` | Piezas funcionales colocadas sobre la carcasa; cada una conserva su comportamiento. |
| [useWindowMode.ts](src/hooks/useWindowMode.ts) | Obtiene el modo de la ventana y coordina su tamaño, esperando al arranque y respetando el estado fullscreen. |
| [startup.ts](src/startup.ts), [scale.ts](src/utils/scale.ts) | Deciden la escala inicial y el tamaño de ventana. |
| [shape.ts](src/services/shape.ts), [window.ts](src/services/window.ts) | Aplanan el contorno dibujado, obtienen el desplazamiento cliente/ventana y envían las órdenes nativas. |
| [window/shape.rs](src-tauri/src/window/shape.rs) | Valida el polígono y aplica `SetWindowRgn`. |

`ShellFrame` es el dibujo y su conexión con la ventana. `Shell` es la composición de toda la aplicación. Esa frontera permite ordenar la carcasa sin absorber dentro de ella la galería, la importación ni el reproductor.

## 3. Las capas visibles, de atrás hacia delante

### 3.1 Dentro del SVG

SVG pinta los elementos en el orden en que aparecen. Aquí el orden de los `<path>` determina la profundidad; un `z-index` por trazado no sustituye ese orden.

| Orden | Pieza actual | Qué aporta al diseño | Geometría y acabado |
|---|---|---|---|
| 1 | Placa base | La superficie inferior que asoma donde la placa superior se separa | `parts.outline`; degradado `--cv-base-a/b` en mínimo |
| 2 | Sombra de la placa superior | Hace visible la separación entre las dos placas | Trazo ancho de `parts.upperPlate`, desenfocado y recortado a la silueta |
| 3 | Placa superior | La gran superficie azul del aparato | `parts.upperPlate`; degradado `--cv-shell-a/b`; tapa la mitad interior de su sombra |
| 4 | Sombra del transporte | Da elevación a la superficie que sostiene los mandos | Trazo de `parts.transportSurface`, con el mismo filtro y menor anchura |
| 5 | Superficie del transporte | La pieza alta a la izquierda y estrecha a la derecha | `parts.transportSurface`; degradado `--cv-chrome-a/b` y borde oscuro |
| 6 | Filo superior | Una línea clara que sigue el scoop y entra en las esquinas | `parts.topRim`, desplazado 1 píxel CSS hacia abajo |
| 7 | Contorno final | Cierra visualmente el perímetro después de pintar las superficies | Reutiliza `parts.outline`; borde interior en mínimo |

En completo, `upperPlate`, `transportSurface` y `topRim` están vacíos. El rectángulo base usa el degradado de la placa superior y las bandas se pintan con CSS.

Tres elementos auxiliares completan ese dibujo:

- `<defs>` guarda degradados, filtro y recorte. Sus identificadores son únicos por instancia mediante `useId`.
- `<clipPath>` usa el contorno para contener las sombras y el borde interior. Recorta el dibujo SVG que lo utiliza; no recorta por sí solo los controles HTML ni la ventana de Windows.
- `--cv-shell-drop` filtra el SVG completo. Su sombra no amplía la región nativa: fuera de esa región no existe ventana donde mostrarla.

El `ref` usado para generar la región apunta al **path visible de la placa base**, identificado por `data-shell-outline`. Es el enlace que mantiene alineados el dibujo y la ventana.

### 3.2 Sobre el SVG: controles y contenido

Los mandos se dibujan como HTML por encima de las superficies. En mínimo, por ejemplo, `ShellFrame` pinta la pieza del transporte y `.body-transport` coloca sus botones encima sin añadir un segundo fondo.

| Nivel actual | Elementos | Dónde se define |
|---|---|---|
| Fondo, `z-index: auto` | SVG de la carcasa, sin capturar puntero | `ShellFrame.css` |
| 0 | Superficie de arrastre expuesta entre controles | `.app-drag` en `App.css` |
| 1 | Riel, escenario, panel, rótulo, estado y caja de transporte | `LibraryRail.css`, `ShellBody.css` |
| 2 | Título o botones de ventana | `ShellChrome.css` |
| 3 | Toolbar del modo completo | `ShellToolbar.css` |
| 4 | Orbe | `App.css` |
| 5 | Banda de menús | `ShellChrome.css` |
| 10 | Menús desplegables | `ShellMenu.css` |
| 50 | Escenario del visor a pantalla completa | `ShellBody.css` |

Esta tabla describe el apilamiento general actual. Dentro del escenario hay niveles locales, como los corchetes y la cabecera; su número solo se compara dentro de su contexto. Los portales de los menús también deben comprobarse al reorganizar contenedores.

Añadir `transform`, `filter`, `isolation` o un `z-index` a un contenedor puede crear un contexto nuevo. Por eso extraer un componente no debe introducir un `<div>` envolvente por comodidad: podría cambiar el orden visual, la posición de elementos `fixed` o la recepción de clics.

## 4. Cómo se calcula una forma compartida

Los cuatro nombres actuales describen resultados de geometría:

| Nombre actual | Nombre propuesto | Significado |
|---|---|---|
| `outline` | `outline` | Perímetro exterior y placa base |
| `upper` | `upperPlate` | Placa superior |
| `pill` | `transportSurface` | Superficie curva que sostiene el transporte |
| `rim` | `topRim` | Filo claro del borde superior |

Hay cuatro relaciones que deben permanecer explícitas:

1. `topEdge` alimenta la base, la placa superior y el filo. Cambiar el scoop debe modificar los tres de forma coherente.
2. `leftEdge` alimenta base y placa superior. El ala pertenece al contorno de la carcasa; sus tejas son controles HTML colocados encima.
3. `taperRun` comparte el estrechamiento inferior entre base, placa superior y transporte. El transporte deriva ese borde con un desplazamiento de **11 unidades de diseño**.
4. Base y placa superior se separan en el pie izquierdo. La zona de base que queda a la vista surge de esa diferencia entre recorridos.

Separar las funciones por superficie no debe duplicar estos segmentos. La geometría común se calcula una vez y se reutiliza para construir los cuatro resultados.

### Unidades y coordenadas

| Sistema | Para qué sirve | Conversión |
|---|---|---|
| Unidades de diseño, `du` | Proporciones de la carcasa y puntos del perfil | `du × valor medido de --cv-u` |
| Píxeles CSS | Caja DOM, SVG y layout | Son los valores de `getBoundingClientRect` y de los tokens ya resueltos |
| Píxeles físicos | Región de Windows | Píxeles CSS × `devicePixelRatio` |
| Coordenadas físicas de ventana | Posición que espera `SetWindowRgn` | Puntos físicos del cliente + `clientOffset` |

Ejemplo: con `--cv-scale: 1.75`, 11du equivalen a 19,25 píxeles CSS. El borde de 1px sigue siendo 1 píxel CSS: no se multiplica por la escala de diseño. La conversión al dispositivo es otro paso.

El recorrido completo es:

```mermaid
flowchart TD
    A[Escala y tokens CSS] --> C[Medición de caja y métricas]
    B[Tamaño real del contenedor] --> C
    C --> D[Geometría pura: cuatro trazados]
    E[Perfil de curvas en unidades de diseño] --> D
    D --> F[SVG: superficies en orden]
    F --> G[Path visible del contorno]
    G --> H[Aplanado y conversión a píxeles físicos]
    H --> I[Desplazamiento cliente a ventana]
    I --> J[Servicio de región]
    J --> K[Rust: SetWindowRgn]
```

En `full` o `fullscreen`, la sincronización retira la región en lugar de aplicar el polígono.

## 5. Problemas que motivaron la separación

Antes del cambio, `ShellFrame.tsx` reunía unas 845 líneas de cinco responsabilidades: perfil, cálculo, medición DOM, pintura SVG y sincronización nativa. La extracción dejó cada ciclo en un módulo propio y conservó `ShellFrame.tsx` como punto de composición.

Hay ejemplos concretos que conviene resolver durante la reorganización:

- La cabecera lo llama «presentación pura», aunque contiene medición y efectos nativos.
- Hay referencias a `StyleSample`, que ya no existe.
- `VISUAL.md` todavía describe una traslación de medio píxel para la silueta mínima. El código actual usa un trazo de 2px recortado hacia dentro y offset cero. La traslación de medio píxel se conserva en el rectángulo de modo completo.
- Algunos comentarios describen una curva en S en el pie izquierdo; `sweep()` actualmente compone líneas y arcos. Reconstruir la S basándose en ese texto cambiaría el diseño durante la refactorización.
- `PROFILE` conserva parámetros sin uso, por ejemplo `kneeX`, `kneeY` y varios controles `plateC*`. Deben comprobarse y retirarse como limpieza identificable.
- Se mide `--cv-plate-y`, pero `shellPaths` toma la altura plana de `PROFILE.bottomFlat`. Ambos expresan actualmente 423du. Hay que decidir un único propietario y comprobar el resultado antes de eliminar la duplicación.
- La sonda de medidas se inserta en `document.body`, mientras parte de las métricas se redefine en `.shell`. La extracción inicial preservará su comportamiento; después debe comprobarse qué métricas necesita heredar del contenedor real.

## 6. Organización implementada

La separación será por **módulos con una responsabilidad y clases CSS/SVG con nombres de piezas**. React seguirá usando componentes funcionales y hooks. No hace falta introducir herencia ni objetos con estado mutable para representar una placa.

```text
src/components/
  ShellFrame.tsx                 Entrada pública y composición
  ShellFrame.css                 Contenedor y apariencia del SVG
  shell-frame/
    geometry.ts                  Tipos, segmentos y construcción de trazados
    profile.ts                   Parámetros privados de las curvas, en du
    useShellMetrics.ts           Medición DOM y ciclo de ResizeObserver
    useShellRegion.ts            Ciclo de sincronización de la región
    ShellSurface.tsx             Definiciones y capas SVG en orden explícito
    geometry.test.ts             Contratos y equivalencia geométrica
    useShellMetrics.test.ts      Invalidación y limpieza de medición
    useShellRegion.test.ts       Modos y respuestas asíncronas
```

La ruta pública de `ShellFrame.tsx` se conserva para reducir cambios en sus consumidores. Las pruebas están junto a la geometría y los hooks. `services/shape.ts`, `services/window.ts`, `ShellBody` y `ShellChrome` mantienen sus límites actuales.

### Contratos entre módulos

| Módulo | Entrada | Salida | Límite |
|---|---|---|---|
| `profile.ts` | Parámetros definidos en el código | Perfil de curvas con unidades documentadas | Sin DOM, React ni servicios |
| `geometry.ts` | Ancho, alto y métricas ya resueltas | `outline`, `upperPlate`, `transportSurface`, `topRim` | Funciones deterministas; sin leer CSS ni el estado global |
| `useShellMetrics` | Referencia al contenedor y señales de invalidación | Medidas estables o estado inicial sin medidas | Gestiona sonda, observer y frame pendiente; no construye curvas |
| `ShellSurface` | Medidas, trazados, modo y ref del contorno | Un SVG | No mide ni pide cambios a Windows |
| `useShellRegion` | Ref del contorno, geometría vigente, modo y fullscreen | Efecto de aplicar o retirar el recorte | Llama a servicios; no contiene otra definición de las curvas |
| `ShellFrame` | `children`, clase, modo y fullscreen | Contenedor, SVG y contenido | Conecta los módulos y publica los atributos de modo |

El resultado geométrico debe conservar su identidad mientras no cambien las medidas ni el modo. Así un cambio ajeno a la forma no vuelve a muestrear el path ni a enviar miles de puntos a Windows.

### Clases propuestas para reconocer las superficies

| Clase propuesta | Elemento o grupo |
|---|---|
| `.shell-frame` | SVG completo, conserva la clase existente |
| `.shell-frame__base` | Placa base y path visible de referencia |
| `.shell-frame__upper-shadow` | Sombra de placa superior |
| `.shell-frame__upper-plate` | Placa superior |
| `.shell-frame__transport-shadow` | Sombra del transporte |
| `.shell-frame__transport-surface` | Superficie del transporte |
| `.shell-frame__top-rim` | Filo superior |
| `.shell-frame__outline` | Repaso final del contorno |

Estas clases permiten encontrar cada pieza en DevTools. El orden de pintado seguirá escrito en `ShellSurface.tsx`. Los colores seguirán en tokens `--cv-*`; las coordenadas seguirán en geometría. Se conservará `data-shell-outline` para las sondas existentes.

Las capas SVG pequeñas pueden mantenerse como grupos legibles dentro de un único archivo. Crear un archivo por cada `<path>` dificultaría seguir su orden y no aporta una frontera útil.

## 7. Dónde se cambiará cada aspecto del diseño

| Quiero cambiar… | Punto de entrada previsto | Qué revisar junto con el cambio |
|---|---|---|
| Profundidad o longitud del scoop | Token compartido de profundidad y perfil superior | Orbe, botones y unión con el hombro derecho |
| Anchura o uniones del ala | Tokens del ala y segmento izquierdo | Tejas del riel y sus márgenes interiores |
| Forma del pie izquierdo | Perfil y funciones de base/placa superior | Zona de base expuesta y contorno nativo |
| Estrechamiento del transporte | Perfil inferior compartido | Separación constante respecto al borde de la carcasa |
| Color o acabado aerografiado | `tokens.light.css` / `tokens.dark.css` | Ambos modos; geometría idéntica al cambiar tema |
| Intensidad de sombra de una placa | Pintura de esa capa y tokens correspondientes | Recorte de sombra dentro de la silueta |
| Posición de paneles o escenario | `ShellBody.css` y métricas compartidas | Riel, estado y transporte alineados |
| Altura de título o menú | Tokens de bandas y `ShellChrome.css` | Desplazamiento del cuerpo en modo completo |
| Forma o conducta del botón de play | `TransportBar` y su CSS | Encaje sobre la superficie del transporte en ambos modos |
| Borde corrido solo en Windows | Sincronización de región, DPR y `clientOffset` | Medir primero dibujo, polígono y sistema de coordenadas |

## 8. Ejecución y verificación

### Fase 0 — Registrar la forma que vamos a conservar

- [ ] Capturar ambos modos, temas claro/oscuro y escalas de diseño representativas: 1.75, 2.75 y 3.5, cuando quepan en el entorno de revisión.
- [x] Registrar trazados con fixtures deterministas para escalas 1, 1.75, 2, 2.75 y 3.5.
- [ ] Capturar cajas y vistas con fondo contrastante para la silueta mínima.
- [ ] Registrar estado vacío y con contenido; comprobar que la carcasa conserva sus proporciones.
- [ ] Separar los defectos ya presentes de las diferencias introducidas por la refactorización.

Salida: una referencia reproducible del estado actual. Los tests de geometría describen la implementación vigente; cualquier discrepancia con la imagen de referencia se trata como una modificación visual aparte.

### Fase 1 — Extraer perfil y geometría

- [x] Extraer `PROFILE`, tipos y funciones a `profile.ts` y `geometry.ts`.
- [x] Preservar las fórmulas y comparar los cuatro trazados con hashes de referencia.
- [x] Nombrar las superficies `upperPlate`, `transportSurface` y `topRim`.
- [x] Mantener los segmentos compartidos y validar cinco escalas.
- [x] Retirar parámetros sin uso y tomar `--cv-plate-y` como medida de altura plana.

Salida: se puede probar la forma sin montar React ni disponer de Windows.

### Fase 2 — Extraer medición y sincronización nativa

- [x] Mover observer, sonda y `requestAnimationFrame` a `useShellMetrics` con limpieza al desmontar.
- [x] Mover el efecto de región a `useShellRegion`, muestreando el path visible y convirtiendo coordenadas.
- [x] Estabilizar dependencias geométricas y serializar órdenes de región para que prevalezca la solicitud reciente.
- [x] Probar respuestas nativas demoradas y retirada de región con pruebas de ciclo de vida.
- [x] Invalidar medidas ante cambios de escala, texto grande, caja y DPR.

Salida: medir, dibujar y aplicar el recorte tienen ciclos claros, con limpieza verificable bajo React StrictMode.

### Fase 3 — Hacer legible el dibujo por capas

- [x] Extraer `ShellSurface.tsx` con las siete capas en orden explícito.
- [x] Añadir las clases descriptivas y conservar identificadores únicos de `<defs>`.
- [x] Mantener contenedor, refs, transformaciones, recortes y recepción de puntero.
- [x] Dejar `ShellFrame.tsx` como composición de las piezas con 37 líneas.

Salida: al abrir el archivo de dibujo se puede identificar cada superficie y su orden sin atravesar efectos de ventana.

### Fase 4 — Aclarar métricas, CSS y documentación

- [x] Resolver `--cv-plate-y` / `bottomFlat` sin cambiar el resultado geométrico.
- [x] Dar nombres de capa a las superficies SVG para facilitar su inspección.
- [x] Conservar las hojas de layout y los niveles de apilamiento existentes para limitar el riesgo visual.
- [ ] Revisar y actualizar los comentarios históricos de `ShellFrame.css` y `VISUAL.md`.

Salida: cada medida y superficie tiene un propietario identificable, y la documentación describe el código real.

### Fase 5 — Comprobar el conjunto

- [x] Ejecutar typecheck y suite de frontend: 24 archivos, 156 tests.
- [ ] Comparar capturas y cajas con la fase 0 en el mismo entorno; la sesión de navegador no pudo confirmar la URL con confianza.
- [ ] Probar en Tauri sobre Windows: mínimo → completo → mínimo, entrada/salida de fullscreen y cambios de DPI disponibles.
- [ ] Comprobar arrastre, botones, menús, clics fuera de la silueta y continuidad de reproducción.
- [x] Registrar resultados y limitaciones en este documento y en `FRONTEND_PLAN.md`.

Salida: módulos separados con evidencia de equivalencia visual y de funcionamiento nativo.

## 9. Criterios de aceptación

| Aspecto | Evidencia exigida |
|---|---|
| Forma | Los cuatro trazados producen el mismo resultado que el original para las entradas registradas, salvo cambios visuales expresamente separados. |
| Integridad geométrica | Sin `NaN` ni infinitos; contorno cerrado y transporte omitido cuando no cabe. Los tamaños artificialmente pequeños son pruebas de robustez, no nuevos tamaños de producto soportados. |
| Región | Muestreo del path visible, aplicación correcta de DPR y desplazamiento físico; retirada en completo/fullscreen y restitución al volver a mínimo. |
| Ciclo de vida | Sin observers o frames pendientes al desmontar; sin aplicar una forma obsoleta después de solicitar otro modo. |
| Rendimiento | Un render sin cambios geométricos no vuelve a medir/aplicar la región. Medir coste de cálculo, muestreo y envío antes/después en el mismo equipo. |
| Layout | Mínimo sin título/menú; completo con título → menú → aplicación. Orbe, riel y mandos dentro del contorno. |
| Apariencia | Se conservan gradientes, borde interior de mínimo, filo, sombras y orden de pintado. Cambiar tema no modifica cajas ni trazados. |
| Interacción | El SVG no captura clics; controles accesibles y zona de arrastre operativa; el visor conserva su elemento multimedia en fullscreen. |
| Comprensión | Para cambiar una curva, un acabado o una posición se puede identificar un módulo y sus dependencias mediante la sección 7. |

Las capturas en navegador verifican pintura y layout. El paso de clics fuera del contorno, el arrastre y `SetWindowRgn` requieren la aplicación nativa. Las curvas SVG tampoco quedan verificadas solo con jsdom: hace falta el motor de navegador para muestreo y pruebas de contención.

Para inspección ya existen `?demo=1`, `?mode=min`, `?mode=full`, `?scale=1.75` y `?edge=1`; se pueden combinar. La sonda `edge` usa magenta como contraste y no sustituye la referencia amarilla de mínimo. No se requieren dependencias nuevas para las extracciones propuestas.

## 10. Relación con la evaluación de calidad

Este trabajo concreta principalmente mantenibilidad: separar responsabilidades facilita entender, modificar y probar la carcasa. Las pruebas de región y transiciones aportan evidencia de fiabilidad; las medidas antes/después permiten comprobar eficiencia; la verificación de controles y modos protege la interacción.

Son criterios del proyecto organizados con el modelo de [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html). Dividir archivos o reducir líneas por sí solo no demuestra conformidad con la norma.

La geometría y los ciclos de vida tienen fixtures y pruebas automatizadas. Siguiendo las capturas marcadas por el usuario, el borde exterior bajo el extremo izquierdo del transporte ahora baja verticalmente y continúa horizontalmente por la base, con ambas uniones redondeadas. Se modificó `outline`, que también define la región de Windows. El filo SVG superior empieza después de la curva izquierda para no duplicar el borde junto al orbe. Estas correcciones visuales están separadas de la extracción. La comprobación visual en la aplicación nativa sigue pendiente.

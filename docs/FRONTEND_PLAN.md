# Plan y resultado de la refactorización del frontend

> **Histórico.** Describe el código antes del refactor de diciembre de 2026. Lo vigente está en [`CARCASA.md`](CARCASA.md) y en `PLAN.md` §3.

Estado: **refactorización implementada; revisión visual/nativa pendiente**. Actualizado: 24 de septiembre de 2026.

## Objetivo

Hacer más fácil entender y cambiar la carcasa dinámica y sus capas, aclarar la responsabilidad de cada pantalla y reducir errores causados por operaciones asíncronas antiguas. Mantener React, TypeScript, Zustand y Tauri; no añadir dependencias ni cambiar la identidad visual definida en `AGENTS.md` y `VISUAL.md`.

La estructura usa componentes funcionales y hooks con responsabilidades delimitadas. “Separar en clases” significa nombrar las capas CSS/SVG para encontrarlas con facilidad; no introduce clases orientadas a objetos con estado mutable.

## Mapa de capas

```mermaid
flowchart TD
    A[App: elige la vista] --> B[Shell: compone el aparato]
    B --> C[ShellFrame: conecta carcasa y contenido]
    C --> D[profile + geometry: medidas y trazados puros]
    C --> E[ShellSurface: orden de pintura SVG]
    C --> F[useShellMetrics: mide DOM y tokens]
    C --> G[useShellRegion: sincroniza el contorno de Windows]
    B --> H[ShellBody / ShellChrome / controles]
    H --> I[features: galería, visor e importación]
    I --> J[store: estado compartido y operaciones]
    I --> K[services: frontera con Tauri]
    K --> L[Rust: disco, medios y ventana]
```

`ShellFrame` no contiene el contenido del aparato. Dibuja su SVG de fondo y deja que `Shell` coloque encima la carcasa interactiva. En mínimo, el mismo path visible que pinta la base genera la región de la ventana; la geometría no se vuelve a implementar en Rust. En completo y fullscreen se retira el recorte nativo.

Para entender la pila visual de atrás hacia delante y dónde editar cada superficie, consultar [SHELLFRAME_PLAN.md](SHELLFRAME_PLAN.md).

## Fases ejecutadas

| Área | Cambio | Evidencia |
|---|---|---|
| Carcasa | Separados perfil, geometría pura, medición, SVG y región nativa en `src/components/shell-frame/`; `ShellFrame.tsx` queda como composición pequeña. Se nombraron las capas SVG. El borde exterior bajo el transporte termina en una L redondeada; se retiró el tramo duplicado del filo junto al orbe. | Fixtures geométricos en cinco escalas; pruebas para invalidación, cleanup y respuestas demoradas. |
| Importación | `useImportPlan` separa planificación/verificación de la vista; invalida planes al cambiar el origen o destino y descarta respuestas atrasadas. | Pruebas de destino pendiente, replanificación y verificación obsoleta. |
| Escaneo | `scanSession` centraliza oyentes, cancelación, sesiones y origen de reescaneo. Los errores pasan a un aviso visible y los componentes dejan de invocar Tauri. | Pruebas de sesiones sucesivas, desmontaje y fallo parcial de suscripciones. |
| Visor | `useViewer` y `useViewerKeys` separan preparación de medios y atajos; controles quedan en `ViewerControls`. | Pruebas de propiedad del teclado y limpieza. |
| Galería | `useVirtualGrid` contiene medidas y virtualización. El ref se conecta al aparecer el primer elemento, incluso si la vista nació vacía. | Typecheck y suite completa. |
| Frontera plataforma | Las suscripciones Tauri compuestas limpian registros parciales; el acceso nativo de drag/drop vive en `services/drop.ts`. | Pruebas de listeners parciales; typecheck y suite completa. |

Se conservaron módulos que ya tenían una responsabilidad clara. No se movió cada archivo por el mero hecho de cambiar su ubicación: las fronteras se fijaron donde había acoplamiento, código mezclado o estado que debía sobrevivir a una vista.

## Resultado de verificación

- `npx.cmd tsc --noEmit`: correcto.
- `npm.cmd test -- --reporter=dot`: 24 archivos, 156 tests correctos.
- `npm.cmd run build`: correcto; Vite generó la compilación de producción.
- No se modificó Rust ni se añadieron dependencias.
- No se verificaron capturas, interacción del contorno ni transiciones nativas en esta sesión: el control visual de Windows no pudo confirmar la URL del navegador con suficiente confianza. La compilación y jsdom no sustituyen esa prueba. Pendiente: abrir CyberView, comprobar mínimo/completo, fullscreen, arrastre, botones fuera de la silueta y DPI en Windows.

## Relación con ISO/IEC 25010

La refactorización aporta evidencia para mantenibilidad (responsabilidades localizadas y geometría probada), fiabilidad (respuestas asíncronas obsoletas descartadas y cleanup comprobado), eficiencia de recursos (observadores/oyentes con ciclo de vida) e interacción (teclado del visor y semántica de controles). No demuestra por sí sola los nueve atributos del modelo ni constituye certificación ISO. Rendimiento perceptible, accesibilidad completa, seguridad del producto y calidad visual todavía requieren evaluación específica.

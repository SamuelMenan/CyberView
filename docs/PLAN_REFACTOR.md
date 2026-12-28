# Plan de refactorización de CyberView

> **Histórico.** Describe el código antes del refactor de diciembre de 2026. Lo vigente está en [`CARCASA.md`](CARCASA.md) y en `PLAN.md` §3.

Sale de [`AUDITORIA.md`](AUDITORIA.md); los códigos (C1, A3, M10…) son sus hallazgos.
Estado: **propuesto, sin empezar**.

## Orden y motivo

Primero se arregla lo que pierde fotos, después se mueven carpetas y al final se parten los monobloques. Así, un movimiento de archivos nunca esconde un cambio de comportamiento.

Reglas para todas las fases:
- Un commit mueve **o** cambia comportamiento, nunca las dos cosas.
- Cada fallo se corrige con un test que antes fallaba.
- Al cerrar cada fase pasan typecheck, tests, clippy (también con `--all-targets`) y build.
- La tarjeta sigue siendo de solo lectura y no se añaden dependencias.

## Estructura final

```
CyberView/
├─ docs/                  PLAN, SPEC, VISUAL, AUDITORIA y notas (fuera de la raíz)
├─ frontend/
│  ├─ index.html, public/
│  └─ src/
│     ├─ app/             App, main, arranque
│     ├─ shell/           chasis, menús, riel, transporte, barra de estado
│     ├─ features/
│     │  ├─ gallery/  viewer/  import/  source/  settings/  diagnostics/
│     ├─ ui/              piezas sin estado: botón, progreso, iconos
│     ├─ services/        único sitio que llama a Rust
│     ├─ store/  types/  utils/  styles/
│     ├─ strings.ts
│     └─ dev/             solo se carga en desarrollo
└─ src-tauri/             backend (conserva el nombre que Tauri espera)
   ├─ src/
   │  ├─ commands/        solo traduce: valida, llama y devuelve
   │  ├─ app/             casos de uso, trabajos cancelables, eventos
   │  ├─ import/  filesystem/  metadata/  cache/  window/
   │  └─ media/
   │     ├─ thumbnail/  transcode/  protocol/
   └─ tests/              contrato con el frontend e invariante de la tarjeta
```

Dependencias del frontend, siempre hacia abajo:
`app → shell → features → ui, store → services → types, utils`

## Fases

### 0. Punto de partida
- Commit del trabajo pendiente en una rama nueva.
- Borrar los nueve restos de la raíz (B1) y corregir los dos avisos de clippy en tests.

### 1. Importación segura — C1, C2, C3, C4, A1, A3, M1, M2, M4
- Rechazar destinos en la tarjeta, en Rust.
- Choques internos con estado propio; comparar sin distinguir mayúsculas; no reemplazar nunca una entrada «nueva».
- Planes de un solo uso. Fotos protegidas. Destino de Ajustes. Cancelación con su propio error.
- **Hecho cuando** las pruebas de la auditoría estén en el proyecto y pasen.

### 2. Fallos visibles — A2, A4, A7, M3, M5, M6, M7, M9
- Hora local, reproductor de Windows, escala única, avisos de espacio y tarjeta retirada, trabajos de vídeo sin choques.
- M8 solo si se confirma con un vídeo real.

### 3. Que no se bloquee — A5, A6, M16
- Comandos de disco en segundo plano; plan de importación con progreso y cancelación.
- Lista de importación virtualizada.

### 4. Mover carpetas — M10, M11, B3, B9
- Crear `frontend/` y `docs/`, sin cambiar lógica. Actualizar Vite, TypeScript, Tauri y las rutas de `CLAUDE.md`.
- Tipos a `types/`, romper el ciclo, sacar `dev/` de la versión final.
- Un test que falle si alguien importa en sentido contrario.

### 5. Partir el frontend — M15 y fichas
- Por orden: importación, visor, transporte y barra de estado, menús, `Shell`.
- Antes de cada pieza, el test que indica su ficha.

### 6. Ordenar el backend — M12, M13, M14 y fichas
- Capa `app/` con un registro único de trabajos.
- Partir `transcode`, `thumbnail` y `protocol`.
- Test de contrato: comandos, eventos y campos iguales en Rust y TypeScript.

### 7. Cierre — B2, B4, B5, B6, B7, B8
- CSS muerto, capas con nombre, medidas que escalan, icono ligero.
- Documentos al día y revisión visual en los dos modos.

## Riesgos

| Riesgo | Cómo se controla |
|---|---|
| Mover carpetas rompe la compilación de Tauri | Fase propia, sin lógica, con instalador generado antes de cerrarla |
| Cambia el aspecto sin querer | Capturas antes y después, en los dos modos |
| La hora local cambia carpetas ya importadas | Los vídeos ya importados con la hora errónea pueden verse como nuevos. Decidir antes si se avisa |
| `panic = "unwind"` aumenta el tamaño | Medir el instalador antes y después |

## Decisiones pendientes

1. **¿`frontend/` y `src-tauri/`, o `frontend/` y `backend/`?** Recomiendo conservar `src-tauri/`: es el nombre que buscan las herramientas de Tauri.
2. **¿Se borran los nueve restos de la raíz?** Recomiendo que sí: solo editaban una versión antigua de `ShellFrame.tsx`.
3. **¿Se prohíbe toda la unidad de la tarjeta como destino, o solo sus carpetas de origen?** Recomiendo toda la unidad.

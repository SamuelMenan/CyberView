# Cómo cambiar la carcasa sin romperla

La carcasa es **una sola pieza**: `frontend/src/shell/casing/`. Dibuja la silueta, recorta con ella la ventana y reparte el espacio en huecos. El contenido entra en los huecos y no sabe dónde está.

```text
measures.ts ──► plan.ts ───────► Casing.tsx ──► un hueco por zona
  medidas        dónde va cada      monta          riel, centro, panel…
     │           hueco
     └────────► silhouette.ts ──► CasingSurface.tsx   el dibujo
                  la curva    └─► useWindowRegion.ts  el recorte de Windows
```

El dibujo y el recorte salen de la **misma curva**. No hay otra copia: si hubiera dos, se separarían.

## Quiero cambiar…

| Qué | Dónde | Qué se mueve solo |
|---|---|---|
| El ancho del riel, del panel o el alto de la barra | `measures.ts` | Todo lo que depende de esa medida |
| Qué hueco depende de cuál | `plan.ts` | — |
| Una curva de la silueta | `SILHOUETTE` y `PROFILE` en `measures.ts` | El dibujo y el recorte, a la vez |
| Qué tapa a qué entre zonas | `LAYER` en `Casing.tsx` | — |
| Qué tapa a qué dentro de una zona | `--cv-z-*` en `styles/tokens.light.css` | — |
| Los colores o el degradado | `styles/tokens.light.css` y `tokens.dark.css` | — |
| Lo que hay **dentro** de una zona | Su carpeta: `shell/rail`, `shell/side`, `shell/stage`, `shell/status`, `shell/transport`, `shell/chrome` | Nada fuera de ella |
| Qué se pone en cada hueco | `contents`, en `app/AppShell.tsx` | — |

## Añadir una zona

1. Su nombre en `SLOTS`, en el sitio donde deba caer con el tabulador, y su rectángulo en los dos modos, en `plan.ts`.
2. Su capa en `LAYER`, en `Casing.tsx`. TypeScript avisa si falta.
3. Su contenido en `contents`, en `app/AppShell.tsx`.

## Qué se pinta primero

De atrás hacia delante, dentro de `CasingSurface.tsx`:

1. **Placa base**: la silueta entera. Es también el recorte.
2. **Sombra** de la placa superior sobre la base.
3. **Placa superior**, más oscura.
4. **Barra de transporte**, con su sombra y su canto.
5. **Hilo claro** del canto superior.
6. **Contorno** oscuro, justo dentro del recorte.

A tamaño completo la placa es un rectángulo y no hay 2, 3 ni 4: las bandas las pinta `Casing.css`. Encima de todo van los huecos.

## Reglas

- Una zona **llena su hueco**. No lleva `position`, márgenes ni medidas para colocarse en la ventana: eso es de `plan.ts`.
- Las medidas van en unidades de diseño: 1 es un píxel de la referencia, de 734 × 442.
- La forma de la ventana pequeña se ve a gran tamaño en `referencias/referenciacontraste.jpg`, y **no se toca sin que lo pida su dueño**.

## Comprobarlo

```bash
npm run look            # las 61 capturas contra las aprobadas
npm run look -- galeria # solo las que contienen ese nombre
```

`TRAZO distinto` o `RECORTE distinto` significan que ha cambiado la silueta. Si no era lo que buscabas, el cambio está mal. Las capturas aprobadas solo se rehacen (`npm run look:save`) cuando el cambio de aspecto es a propósito.

La referencia está en git, en `frontend/tools/look-reference/`. Depende de las fuentes y del Edge del equipo: en otro distinto puede haber diferencias de píxeles sin que nadie haya tocado nada. Ahí mandan el trazo y el recorte.

Esto corre en un navegador. El recorte de verdad lo hace Windows: tras tocar la curva, hay que abrir también la aplicación.

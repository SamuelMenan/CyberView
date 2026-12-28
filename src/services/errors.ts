/* Normaliza lo que rechaza `invoke()`.
 *
 * Rust garantiza que todo error sale como `{code, message}` — eso lo
 * asegura `error.rs` con un `Serialize` escrito a mano. Pero `invoke()`
 * puede rechazar por cosas que no pasan por ahí: un comando que no
 * existe, el IPC caído, un panic. Esos llegan como cadena o como algo
 * sin forma.
 *
 * Esta función es la que impide que ese segundo grupo llegue a la
 * pantalla. Sin ella, la regla de "nunca un mensaje crudo al usuario"
 * se cumpliría en Rust y se rompería en la frontera.
 */

import type { CvErrorPayload } from "../types/ipc";
import { STRINGS } from "../strings";

/**
 * El código que se usa cuando el rechazo no viene de `CvError`. Es el
 * mismo nombre que la variante `Unexpected` de Rust, a propósito: el
 * frontend no tiene que distinguir de qué lado vino.
 */
export const UNEXPECTED = "unexpected";

const UNEXPECTED_MESSAGE = STRINGS.common.unexpected;

function isCvError(value: unknown): value is CvErrorPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as CvErrorPayload).code === "string" &&
    typeof (value as CvErrorPayload).message === "string"
  );
}

/**
 * Convierte cualquier rechazo en un `CvErrorPayload`.
 *
 * Lo que no venga de `CvError` se descarta y se sustituye por la frase
 * genérica. Se descarta **a posta**: el texto de un panic o de un fallo
 * de IPC es justo lo que el SPEC §28 dice que no puede verse.
 */
export function toCvError(rejection: unknown): CvErrorPayload {
  if (isCvError(rejection)) return rejection;
  return { code: UNEXPECTED, message: UNEXPECTED_MESSAGE };
}

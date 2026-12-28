/* La prueba de que la frontera aguanta.
 *
 * `error.rs` garantiza que nada crudo sale de Rust, y eso ya está
 * probado allí. Lo que se prueba aquí es el otro grupo: los rechazos que
 * NO pasan por `CvError` —un comando inexistente, el IPC caído, un
 * panic— y que llegan como cadena o como algo sin forma.
 */

import { describe, expect, it } from "vitest";

import { toCvError, UNEXPECTED } from "./errors";

describe("toCvError", () => {
  it("deja pasar un CvError tal cual", () => {
    const real = { code: "access-denied", message: "CyberView couldn't access this folder." };
    expect(toCvError(real)).toEqual(real);
  });

  /* El grupo que justifica el módulo. Cada uno de estos es una forma
   * real en la que `invoke()` puede rechazar sin pasar por `error.rs`. */
  it.each([
    ["un panic de Rust", "called `Option::unwrap()` on a `None` value"],
    ["un error de sistema crudo", "The system cannot find the path specified. (os error 3)"],
    ["un comando que no existe", "Command scan_folder not found"],
    ["null", null],
    ["undefined", undefined],
    ["un número", 42],
    ["un objeto sin forma", { detail: "E:\\DCIM", errno: -4058 }],
    ["un code sin message", { code: "access-denied" }],
    ["un message sin code", { message: "algo" }],
    ["code que no es cadena", { code: 5, message: "algo" }],
  ])("sustituye %s por la frase genérica", (_label, rejection) => {
    const result = toCvError(rejection);

    expect(result.code).toBe(UNEXPECTED);
    expect(result.message).toBe("Something went wrong inside CyberView. Try again.");
  });

  /* La afirmación de verdad: mire lo que mire el usuario, no hay ruido
   * del sistema. Es el equivalente en TypeScript de
   * `no_variant_leaks_system_noise` en Rust. */
  it("nunca deja escapar texto crudo del sistema", () => {
    const nasty = [
      "called `Option::unwrap()` on a `None` value",
      "os error 5",
      "EACCES: permission denied, scandir 'E:\\DCIM'",
      "HRESULT 0x80070005",
      { detail: "thread 'main' panicked at src/lib.rs:42" },
    ];

    for (const rejection of nasty) {
      const { message } = toCvError(rejection);
      for (const needle of ["os error", "ENOENT", "EACCES", "HRESULT", "panicked", "unwrap"]) {
        expect(message).not.toContain(needle);
      }
    }
  });
});

/* Los recortes de la ventana, en fila: un «quitar» nunca adelanta a un
 * «poner» que llegó tarde. */
let pending: Promise<void> = Promise.resolve();

export function queueRegion(work: () => Promise<void>): void {
  pending = pending.then(work).catch(() => {
    /* Callado a propósito: en el navegador no hay región, y si Windows la
     * rechaza la ventana sigue siendo usable, solo que cuadrada. */
  });
}

/** Con tope: una ventana tapada no siempre recibe fotogramas. */
const frame = () => new Promise<void>((done) => {
  const late = setTimeout(done, 50);
  requestAnimationFrame(() => {
    clearTimeout(late);
    done();
  });
});

/** Espera a que la carcasa esté pintada y recortada a su tamaño actual. */
export async function casingSettled(): Promise<void> {
  await frame();
  await frame();
  await pending;
  await frame();
  await frame();
}

/* Las miniaturas van en capas y alguna puede no existir: Rust contesta «no
 * hay» y el navegador pinta su icono de imagen rota encima de la buena. Se
 * marcan aquí, para todas a la vez, y `reset.css` las esconde.
 *
 * En captura: `load` y `error` de una imagen no suben por el árbol. */
export function hideBrokenImages(): () => void {
  const mark = ({ target, type }: Event) => {
    if (target instanceof HTMLImageElement) target.toggleAttribute("data-broken", type === "error");
  };
  document.addEventListener("error", mark, true);
  document.addEventListener("load", mark, true);
  return () => {
    document.removeEventListener("error", mark, true);
    document.removeEventListener("load", mark, true);
  };
}

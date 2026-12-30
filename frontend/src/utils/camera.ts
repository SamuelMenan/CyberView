/* Qué dibujo le toca a cada cámara, por su modelo del EXIF. Es un parecido
 * de familia, no un retrato: para añadir uno, se deja su PNG en
 * `public/cameras` y se pone aquí. */

const PICTURES: [RegExp, string][] = [
  /* Las de vídeo primero: también son Sony, Canon o Panasonic. */
  [/\b(DCR|HDR|FDR|HVR|HDC|HC|GZ)-|HANDYCAM|CAMCORDER|VIXIA|LEGRIA/i, "camcorder"],
  [/PANASONIC|\bDMC-|LUMIX|LEICA|NIKON|OLYMPUS|RICOH|SAMSUNG/i, "black"],
  [/CANON|FUJI|KODAK|PENTAX|CASIO|\bHP\b|HEWLETT/i, "grey"],
];

/** La blanca es la de casa: Sony, y cualquiera que no se reconozca. */
export function cameraPicture(model: string | null | undefined): string {
  const known = PICTURES.find(([family]) => family.test(model ?? ""));
  return `/cameras/${known?.[1] ?? "white"}.png`;
}

/* A qué escaneo pertenece una imagen.
 *
 * Dos tarjetas distintas con la misma letra y los mismos nombres tienen las
 * mismas rutas: sin esto, la caché del navegador enseñaría la foto de la
 * anterior. */

let revision = Date.now();

export const bumpRevision = (): void => { revision += 1; };

export const withRevision = (url: string): string => `${url}?r=${revision}`;

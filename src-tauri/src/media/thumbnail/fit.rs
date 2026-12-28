//! Encajar la imagen en el tamaño pedido.

use image::imageops::FilterType;
use image::DynamicImage;

use super::Shape;

pub(super) fn fit(image: &DynamicImage, target: u32, shape: Shape) -> DynamicImage {
    match shape {
        Shape::Square => resize_to_square(image, target),
        Shape::Whole => resize_whole(image, target),
    }
}

/// Entera dentro de un cuadrado de `target`, sin recortar y sin ampliar.
///
/// Lo segundo importa tanto como lo primero: la miniatura que saca Windows
/// de un vídeo puede venir pequeña, y estirarla aquí solo cambiaría una
/// imagen pequeña y nítida por una grande y blanda. Que la agrande el
/// navegador si le hace falta, o mejor, que no le haga falta.
fn resize_whole(image: &DynamicImage, target: u32) -> DynamicImage {
    let (w, h) = (image.width(), image.height());
    let long = w.max(h);
    if w == 0 || h == 0 || long <= target {
        return image.clone();
    }

    let scale = target as f32 / long as f32;
    let width = ((w as f32 * scale).round() as u32).max(1);
    let height = ((h as f32 * scale).round() as u32).max(1);
    image.resize_exact(width, height, FilterType::Lanczos3)
}

/// Redimensiona y recorta a un **cuadrado** de `target`.
///
/// # Por qué cuadrado, y no al lado largo como dice `PLAN.md` §8
///
/// Porque la celda ya recorta. `GalleryCell` dibuja la miniatura en una
/// caja `aspect-ratio: 1` con `object-fit: cover`, así que el recorte
/// ocurre igual; la única pregunta es dónde.
///
/// Y hacerlo al lado largo garantiza una imagen blanda. Una foto 4:3
/// pedida a 512 sale 512×384, y para cubrir un cuadrado de 512 el
/// navegador tiene que estirar ese 384 hasta 512: un 33 % de ampliación
/// que **no se arregla subiendo el paso**, porque la proporción no
/// cambia. Escalar por el lado corto lo quita de raíz y además sale más
/// barato en bytes: se guardan los píxeles que se ven, no los que se
/// recortan.
///
/// Nunca amplía. Si el lado corto no llega al objetivo —un `.THM` de
/// 160×120 pedido a 512— se recorta al cuadrado que dé de sí, y la celda
/// lo estira como haría de todas formas.
pub(super) fn resize_to_square(image: &DynamicImage, target: u32) -> DynamicImage {
    let (w, h) = (image.width(), image.height());
    if w == 0 || h == 0 {
        return image.clone();
    }

    let short = w.min(h);
    let side = target.min(short).max(1);

    // Escalar por el lado CORTO: el largo se pasa, y lo que se pasa es
    // justo lo que el recorte se lleva.
    let scale = side as f32 / short as f32;
    let width = ((w as f32 * scale).round() as u32).max(side);
    let height = ((h as f32 * scale).round() as u32).max(side);

    // Lanczos3 (PLAN.md §8): más caro que el triangular, pero en una
    // reducción de 12 Mpx la diferencia de nitidez se ve.
    let scaled = image.resize_exact(width, height, FilterType::Lanczos3);

    // Recorte centrado. Descentrarlo hacia arriba favorecería los
    // retratos y perjudicaría los paisajes; el centro no favorece a nadie
    // y es lo que hace `object-fit: cover`.
    let x = (width - side) / 2;
    let y = (height - side) / 2;
    scaled.crop_imm(x, y, side, side)
}

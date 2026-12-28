//! Cómo se reparten las luces de una foto.

use image::RgbImage;
use serde::Serialize;

/// Barras por canal. Más no se distinguen en un panel tan estrecho.
pub const BINS: usize = 64;

/// Cada barra de 0 a 1, sobre la más alta.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Histogram {
    pub red: Vec<f32>,
    pub green: Vec<f32>,
    pub blue: Vec<f32>,
    pub light: Vec<f32>,
}

pub fn of(image: &RgbImage) -> Histogram {
    let mut counts = [[0u32; BINS]; 4];
    for &image::Rgb([r, g, b]) in image.pixels() {
        let light = (u32::from(r) * 54 + u32::from(g) * 183 + u32::from(b) * 19) >> 8;
        for (channel, value) in [u32::from(r), u32::from(g), u32::from(b), light].into_iter().enumerate() {
            counts[channel][value as usize * BINS / 256] += 1;
        }
    }
    /* Las dos puntas no cuentan para la escala: un cielo quemado o un fondo
     * negro aplastarían todo lo demás. Se dibujan llenas y ya está. */
    let tallest = counts.iter().flat_map(|c| &c[1..BINS - 1]).copied().max().unwrap_or(0).max(1) as f32;
    let [red, green, blue, light] =
        counts.map(|channel| channel.iter().map(|&n| (n as f32 / tallest).min(1.0)).collect());
    Histogram { red, green, blue, light }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_channel_counts_its_own_light() {
        let image = RgbImage::from_fn(10, 10, |x, _| image::Rgb([128, if x < 5 { 64 } else { 200 }, 0]));
        let found = of(&image);
        assert_eq!(found.red[32], 1.0);
        assert_eq!((found.green[16], found.green[50]), (0.5, 0.5));
        assert_eq!(found.blue[0], 1.0);
        assert_eq!(found.light.len(), BINS);
    }

    #[test]
    fn a_plain_black_photo_does_not_divide_by_zero() {
        let found = of(&RgbImage::new(4, 4));
        assert_eq!((found.light[0], found.light[30]), (1.0, 0.0));
    }
}

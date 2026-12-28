//! La foto ya revelada que una cámara guarda dentro de su RAW.
//!
//! Un RAW no se puede enseñar sin revelarlo, y la cámara ya lo hizo: todos
//! llevan dentro un JPEG, casi siempre a tamaño completo. Encontrarlo sirve
//! para cualquier marca sin conocer el formato de ninguna.

/// El mayor JPEG que haya dentro, con su lado largo en píxeles.
pub fn largest_jpeg(bytes: &[u8]) -> Option<(&[u8], u32)> {
    let mut best: Option<(&[u8], u32)> = None;
    let mut at = 0;
    while let Some(start) = find(bytes, at, &[0xFF, 0xD8, 0xFF]) {
        match measure(bytes, start) {
            Some((end, long)) => {
                if best.is_none_or(|(_, longest)| long > longest) {
                    best = Some((&bytes[start..end], long));
                }
                at = end;
            }
            None => at = start + 2,
        }
    }
    best
}

fn find(bytes: &[u8], from: usize, needle: &[u8]) -> Option<usize> {
    let first = needle[0];
    let mut at = from;
    while at + needle.len() <= bytes.len() {
        at += bytes[at..].iter().position(|&byte| byte == first)?;
        if bytes[at..].starts_with(needle) {
            return Some(at);
        }
        at += 1;
    }
    None
}

/// Dónde acaba el JPEG que empieza en `start` y cuánto mide. `None` si no es
/// uno que se pueda enseñar: el sensor en crudo también viaja a veces en un
/// JPEG, sin pérdida (`SOF3`), y eso no es una foto.
fn measure(bytes: &[u8], start: usize) -> Option<(usize, u32)> {
    let mut at = start + 2;
    let mut long = None;
    loop {
        if *bytes.get(at)? != 0xFF {
            return None;
        }
        let marker = *bytes.get(at + 1)?;
        match marker {
            0xFF => {
                at += 1;
                continue;
            }
            0xD9 => return Some((at + 2, long?)),
            0x01 | 0xD0..=0xD7 => {
                at += 2;
                continue;
            }
            _ => {}
        }
        let length = usize::from(u16::from_be_bytes([*bytes.get(at + 2)?, *bytes.get(at + 3)?]));
        match marker {
            0xC0..=0xC2 => {
                let side = |i: usize| Some(u32::from(u16::from_be_bytes([*bytes.get(i)?, *bytes.get(i + 1)?])));
                long = Some(side(at + 5)?.max(side(at + 7)?));
            }
            0xC3 | 0xC5..=0xC7 | 0xC9..=0xCB | 0xCD..=0xCF => return None,
            _ => {}
        }
        at += 2 + length;
        if marker == 0xDA {
            at = end_of_scan(bytes, at)?;
        }
    }
}

/// El siguiente marcador de verdad. Dentro de los datos un `FF` va siempre
/// seguido de `00`, salvo los de reinicio.
fn end_of_scan(bytes: &[u8], from: usize) -> Option<usize> {
    let mut at = from;
    loop {
        at += bytes.get(at..)?.iter().position(|&byte| byte == 0xFF)?;
        match *bytes.get(at + 1)? {
            0x00 | 0xD0..=0xD7 => at += 2,
            0xFF => at += 1,
            _ => return Some(at),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::jpeg_of;

    #[test]
    fn the_biggest_photo_wins_and_comes_back_whole() {
        let (small, big) = (jpeg_of(160, 120), jpeg_of(1600, 1200));
        let raw = [b"II*\0".as_slice(), &small, &[7; 900], &big, &[0xFF, 0xD8, 3, 4]].concat();

        let (found, long) = largest_jpeg(&raw).unwrap();
        assert_eq!((found, long), (big.as_slice(), 1600));
    }

    #[test]
    fn a_cut_or_missing_photo_is_none_not_a_panic() {
        let whole = jpeg_of(800, 600);
        for cut in [0, 1, 3, 4, 20, 200, whole.len() / 2, whole.len() - 2] {
            assert!(largest_jpeg(&whole[..cut]).is_none(), "cortado en {cut}");
        }
        assert!(largest_jpeg(&[0xFF; 300]).is_none());
    }

    #[test]
    fn the_sensor_itself_is_not_a_photo() {
        let mut lossless = jpeg_of(800, 600);
        let sof = lossless.windows(2).position(|pair| pair == [0xFF, 0xC0]).unwrap();
        lossless[sof + 1] = 0xC3;
        assert!(largest_jpeg(&lossless).is_none());
    }
}

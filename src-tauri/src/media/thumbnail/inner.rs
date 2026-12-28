//! La copia mediana que muchas cámaras dejan dentro del propio JPEG.
//!
//! Es la que enseñan en su televisor: 1440×1080 y diez veces menos bytes que la
//! foto. Se lee en lo que la foto tarda en empezar. **Solo sirve de paso**: lo
//! que se guarda y lo que se queda en pantalla sale siempre de la original.
//!
//! El índice (formato MPF de CIPA) va en la cabecera, en un segmento APP2.

/// Las dos clases de «copia mediana»: VGA y Full HD. Hay más entradas posibles
/// —otras tomas de una panorámica, el otro ojo de una 3D— y no son esta foto.
const SMALLER_COPIES: [u32; 2] = [0x01_0001, 0x01_0002];

/// Dónde está dentro del archivo: posición y longitud. La mayor, si hay varias.
pub(super) fn find(head: &[u8]) -> Option<(u64, u64)> {
    let start = index_start(head)?;
    let index = Index { bytes: &head[start..], little: head[start..].starts_with(b"II") };
    let table = index.u32(4)? as usize;
    let fields = index.u16(table)? as usize;
    let entries = (0..fields).map(|n| table + 2 + n * 12).find(|&at| index.u16(at) == Some(0xB002))?;
    let (length, at) = (index.u32(entries + 4)? as usize, index.u32(entries + 8)? as usize);

    (0..length / 16)
        .filter_map(|n| {
            let entry = at.checked_add(n * 16)?;
            let (kind, size, offset) = (index.u32(entry)?, index.u32(entry + 4)?, index.u32(entry + 8)?);
            (SMALLER_COPIES.contains(&(kind & 0xFF_FFFF)) && size > 0 && offset > 0)
                .then_some((start as u64 + u64::from(offset), u64::from(size)))
        })
        .max_by_key(|&(_, size)| size)
}

/// Dónde empieza el índice, recorriendo los segmentos de la cabecera.
fn index_start(head: &[u8]) -> Option<usize> {
    let mut at = 2;
    if !head.starts_with(&[0xFF, 0xD8]) {
        return None;
    }
    loop {
        let marker = head.get(at..at + 4)?;
        /* Tras `SOS` ya es la imagen. */
        if marker[0] != 0xFF || marker[1] == 0xDA {
            return None;
        }
        let length = usize::from(u16::from_be_bytes([marker[2], marker[3]]));
        if marker[1] == 0xE2 && head.get(at + 4..at + 8) == Some(b"MPF\0") {
            return Some(at + 8);
        }
        at += 2 + length;
    }
}

struct Index<'a> {
    bytes: &'a [u8],
    little: bool,
}

impl Index<'_> {
    fn u16(&self, at: usize) -> Option<u16> {
        let raw = self.bytes.get(at..at.checked_add(2)?)?.try_into().ok()?;
        Some(if self.little { u16::from_le_bytes(raw) } else { u16::from_be_bytes(raw) })
    }

    fn u32(&self, at: usize) -> Option<u32> {
        let raw = self.bytes.get(at..at.checked_add(4)?)?.try_into().ok()?;
        Some(if self.little { u32::from_le_bytes(raw) } else { u32::from_be_bytes(raw) })
    }
}

/// Un JPEG con otro dentro, como los de una Cyber-shot.
#[cfg(test)]
pub(crate) fn with_copy(photo: &[u8], copy: &[u8], kind: u32) -> Vec<u8> {
    let mut index = b"II*\0\x08\0\0\0\x01\0".to_vec();
    index.extend([0x02, 0xB0, 0x07, 0x00]);
    index.extend(32u32.to_le_bytes());
    index.extend(26u32.to_le_bytes());
    index.extend([0; 4]);
    let total = photo.len() + 2 + 2 + 4 + 26 + 32;
    let start = 2 + 2 + 2 + 4;
    for (kind, size, offset) in [(0x2003_0000, total, 0), (kind, copy.len(), total - start)] {
        index.extend(kind.to_le_bytes());
        index.extend((size as u32).to_le_bytes());
        index.extend((offset as u32).to_le_bytes());
        index.extend([0; 4]);
    }
    let mut out = photo[..2].to_vec();
    out.extend([0xFF, 0xE2]);
    out.extend((index.len() as u16 + 6).to_be_bytes());
    out.extend(b"MPF\0");
    out.extend(index);
    out.extend(&photo[2..]);
    assert_eq!(out.len(), total);
    out.extend(copy);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::jpeg_of;

    #[test]
    fn it_points_at_the_copy() {
        let (photo, copy) = (jpeg_of(800, 600), jpeg_of(200, 150));
        let file = with_copy(&photo, &copy, 0x4001_0002);
        let (offset, length) = find(&file).unwrap();
        assert_eq!(&file[offset as usize..][..length as usize], copy);
    }

    #[test]
    fn another_shot_is_not_a_copy_of_this_one() {
        let file = with_copy(&jpeg_of(800, 600), &jpeg_of(800, 600), 0x0002_0002);
        assert_eq!(find(&file), None);
    }

    /// Un archivo cortado o con basura no rompe nada.
    #[test]
    fn a_damaged_header_has_no_copy() {
        let file = with_copy(&jpeg_of(80, 60), &jpeg_of(40, 30), 0x4001_0002);
        for end in 0..64 {
            assert_eq!(find(&file[..end]), None);
            let mut broken = file.clone();
            broken[end] = 0xFF;
            let _ = find(&broken);
        }
        assert_eq!(find(&jpeg_of(80, 60)), None);
    }
}

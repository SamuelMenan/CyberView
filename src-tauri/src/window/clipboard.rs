//! El portapapeles de Windows.
//!
//! Se ofrecen dos cosas a la vez y cada programa coge la suya: los archivos
//! (Explorador, correo, chats) y, con una sola foto, su imagen (Paint, Word).

use std::path::PathBuf;

use crate::error::{CvError, CvResult};

fn failed(detail: impl ToString) -> CvError {
    CvError::Unexpected { detail: Some(format!("portapapeles: {}", detail.to_string())) }
}

/// Las rutas en el formato `DROPFILES`: cabecera, UTF-16 acabado en cero cada
/// una, y otro cero al final.
fn drop_files(paths: &[PathBuf]) -> Vec<u8> {
    const HEADER: u32 = 20;
    let mut bytes = Vec::new();
    bytes.extend(HEADER.to_le_bytes());
    bytes.extend([0; 12]);
    bytes.extend(1u32.to_le_bytes()); // rutas en UTF-16
    let text = paths.iter().flat_map(|p| {
        p.to_string_lossy().encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>()
    });
    bytes.extend(text.chain(std::iter::once(0)).flat_map(u16::to_le_bytes));
    bytes
}

/// Un mapa de bits sin comprimir: de abajo arriba y con cada fila a múltiplo de 4.
fn bitmap(image: &image::RgbImage) -> Vec<u8> {
    const HEADER: u32 = 40;
    let (width, height) = image.dimensions();
    let row = width as usize * 3;
    let stride = row.next_multiple_of(4);
    let mut bytes = Vec::with_capacity(HEADER as usize + stride * height as usize);
    bytes.extend(HEADER.to_le_bytes());
    bytes.extend((width as i32).to_le_bytes());
    bytes.extend((height as i32).to_le_bytes());
    bytes.extend(1u16.to_le_bytes());
    bytes.extend(24u16.to_le_bytes());
    bytes.extend([0; 24]);
    if row > 0 {
        for line in image.as_raw().chunks_exact(row).rev() {
            bytes.extend(line.as_chunks::<3>().0.iter().flat_map(|&[r, g, b]| [b, g, r]));
            bytes.extend(std::iter::repeat_n(0, stride - row));
        }
    }
    bytes
}

/// Sustituye el contenido del portapapeles.
#[cfg(windows)]
pub fn put(paths: &[PathBuf], picture: Option<&image::RgbImage>) -> CvResult<()> {
    use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard};

    const CF_DIB: u32 = 8;
    const CF_HDROP: u32 = 15;

    struct Open;
    impl Drop for Open {
        fn drop(&mut self) {
            let _ = unsafe { CloseClipboard() };
        }
    }

    let files = drop_files(paths);
    let picture = picture.map(bitmap);

    /* Otro programa puede tenerlo cogido un instante; con reintentos cortos
     * se resuelve solo. */
    let mut tries = 0;
    while let Err(error) = unsafe { OpenClipboard(None) } {
        tries += 1;
        if tries == 10 {
            return Err(failed(error));
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    let _open = Open;
    unsafe { EmptyClipboard() }.map_err(failed)?;
    hand_over(CF_HDROP, &files)?;
    if let Some(picture) = picture {
        hand_over(CF_DIB, &picture)?;
    }
    Ok(())
}

#[cfg(windows)]
fn hand_over(format: u32, bytes: &[u8]) -> CvResult<()> {
    use windows::Win32::Foundation::{GlobalFree, HANDLE};
    use windows::Win32::System::DataExchange::SetClipboardData;
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    // SAFETY: el bloque mide exactamente lo que se copia. Si el sistema lo
    // acepta pasa a ser suyo; si no, se libera aquí.
    unsafe {
        let block = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).map_err(failed)?;
        let to = GlobalLock(block);
        if to.is_null() {
            let _ = GlobalFree(Some(block));
            return Err(failed("GlobalLock"));
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), to.cast(), bytes.len());
        let _ = GlobalUnlock(block);
        if let Err(error) = SetClipboardData(format, Some(HANDLE(block.0))) {
            let _ = GlobalFree(Some(block));
            return Err(failed(error));
        }
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn put(_paths: &[PathBuf], _picture: Option<&image::RgbImage>) -> CvResult<()> {
    Err(failed("solo en Windows"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_file_list_ends_twice() {
        let bytes = drop_files(&[r"C:\a".into(), r"C:\b".into()]);
        let text: Vec<u16> = bytes[20..].as_chunks::<2>().0.iter().map(|&pair| u16::from_le_bytes(pair)).collect();
        assert_eq!(String::from_utf16(&text).unwrap(), "C:\\a\0C:\\b\0\0");
    }

    #[test]
    fn the_picture_is_upside_down_blue_first_and_padded() {
        let image = image::RgbImage::from_raw(1, 2, vec![1, 2, 3, 4, 5, 6]).unwrap();
        assert_eq!(bitmap(&image)[40..], [6, 5, 4, 0, 3, 2, 1, 0]);
    }
}

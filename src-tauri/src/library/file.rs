//! Escribir un archivo propio de la aplicación, entero o nada.

use std::fs;
use std::path::{Path, PathBuf};

use crate::error::{CvError, CvResult};

/// Sustituye el contenido. Un corte de luz deja el de antes, no uno a medias.
pub fn replace(path: &Path, bytes: &[u8]) -> CvResult<()> {
    let partial = path.with_extension("cvpart");
    prepare(path)?;
    write_whole(fs::File::create(&partial), bytes)
        .and_then(|()| fs::rename(&partial, path))
        .map_err(|e| CvError::from_io(path, &e))
}

/// Uno nuevo en `folder`. Si el nombre está cogido prueba con el siguiente:
/// nunca pisa nada.
pub fn create(folder: &Path, stem: &str, extension: &str, bytes: &[u8]) -> CvResult<PathBuf> {
    for attempt in 1..1000 {
        let name = if attempt == 1 { format!("{stem}.{extension}") } else { format!("{stem} ({attempt}).{extension}") };
        let path = folder.join(name);
        prepare(&path)?;
        match fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => {
                return write_whole(Ok(file), bytes).map(|()| path.clone()).map_err(|e| {
                    /* A medias no sirve, y el nombre es nuestro. */
                    let _ = fs::remove_file(&path);
                    CvError::from_io(&path, &e)
                });
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(CvError::from_io(&path, &e)),
        }
    }
    Err(CvError::Unexpected { detail: Some(format!("sin nombre libre para {stem}")) })
}

/// Hasta el disco, no hasta la memoria de Windows.
fn write_whole(file: std::io::Result<fs::File>, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;

    let mut file = file?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn prepare(path: &Path) -> CvResult<()> {
    let folder = path.parent().unwrap_or(path);
    fs::create_dir_all(folder).map_err(|e| CvError::from_io(folder, &e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    #[test]
    fn a_new_file_never_covers_another() {
        let root = TempRoot::new("nuevo");
        let folder = root.path().join("Snapshots");
        let first = create(&folder, "MOV001 0m12s", "jpg", b"uno").unwrap();
        let second = create(&folder, "MOV001 0m12s", "jpg", b"dos").unwrap();
        assert_ne!(first, second);
        assert_eq!((fs::read(first).unwrap(), fs::read(second).unwrap()), (b"uno".to_vec(), b"dos".to_vec()));
    }

    #[test]
    fn replacing_leaves_no_partial_behind() {
        let root = TempRoot::new("propio");
        let path = root.path().join("library").join("marks.json");
        replace(&path, b"1").unwrap();
        replace(&path, b"2").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"2");
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }
}

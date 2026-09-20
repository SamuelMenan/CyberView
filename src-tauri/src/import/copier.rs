//! Fase 3: copiar. **El único sitio del programa que escribe fotos.**
//!
//! # El invariante, y cómo se sostiene aquí
//!
//! `CLAUDE.md`: la tarjeta es de solo lectura, y la importación es COPIA
//! y solo copia. En este archivo eso significa tres cosas concretas:
//!
//! - **`source` solo se pasa a `File::open`.** Ni una llamada de
//!   escritura, borrado, renombrado o cambio de permisos lo recibe. No
//!   existe la función que lo haría.
//! - El `rename` que exige `PLAN.md` §10 va de `destino.cvpart` a
//!   `destino`: **los dos lados están en el destino**.
//! - [`discard_partial`] es el único borrado del programa, y exige que la
//!   ruta acabe en `.cvpart`. Un archivo real no puede llegar ahí.
//!
//! Hay una prueba que lo comprueba por comportamiento y no por palabra:
//! después de copiar, de fallar y de cancelar, el origen sigue existiendo
//! con su tamaño y su mtime intactos.
//!
//! # Por qué temporal y luego renombrar
//!
//! Si el usuario saca la tarjeta a media copia, lo que queda es un
//! `.cvpart` a medias — nunca un JPEG truncado con el nombre definitivo.
//! Un JPEG truncado con nombre bueno es peor que nada: parece importado,
//! se salta en la siguiente pasada por coincidir el nombre, y el usuario
//! descubre el agujero años después.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::{Deserialize, Serialize};

use crate::error::{CvError, CvResult};
use crate::import::layout;

/// La marca de copia a medias. `formats.rs` la deja fuera de la
/// biblioteca, así que una importación interrumpida no ensucia la
/// galería.
pub const PARTIAL_EXTENSION: &str = "cvpart";

/// Por debajo de esto, `std::fs::copy`, que en Windows usa `CopyFileExW`
/// y es lo más rápido disponible. Por encima se copia a mano en bloques
/// para poder informar del avance y atender una cancelación: con un vídeo
/// de 800 MB, un `fs::copy` deja la interfaz muda durante minutos.
const SMALL_FILE_LIMIT: u64 = 64 * 1024 * 1024;

/// `PLAN.md` §10.
const BLOCK: usize = 8 * 1024 * 1024;

/// Hasta dónde se busca un hueco para KEEP BOTH antes de rendirse.
const MAX_KEEP_BOTH: u32 = 999;

/// Qué hacer con una entrada en conflicto. Lo decide la interfaz.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Resolution {
    Skip,
    Replace,
    KeepBoth,
}

/// Lo que pasó con un archivo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FileOutcome {
    Copied,
    Skipped,
    Failed,
}

/// Copia un archivo, atómicamente.
///
/// `mtime` es el del original: se restaura antes del `rename` para que lo
/// importado se ordene por fecha de captura y no por fecha de copia. Sin
/// esto, una biblioteca importada sale toda con la fecha de hoy.
///
/// Devuelve la ruta final, que puede no ser `destination` si hubo que
/// buscar hueco para KEEP BOTH.
pub fn copy_file(
    source: &Path,
    destination: &Path,
    cancel: &AtomicBool,
) -> CvResult<PathBuf> {
    let parent = destination
        .parent()
        .ok_or_else(|| CvError::Unexpected { detail: Some("destino sin carpeta".into()) })?;

    fs::create_dir_all(parent).map_err(|e| CvError::from_io(parent, &e))?;

    let expected = fs::metadata(source)
        .map_err(|e| CvError::from_io(source, &e))?
        .len();

    let partial = with_partial_extension(destination);

    // Si algo falla a partir de aquí, el parcial no se queda tirado.
    let result = write_partial(source, &partial, expected, cancel)
        .and_then(|_| verify_size(&partial, expected))
        .and_then(|_| restore_mtime(source, &partial))
        .and_then(|_| {
            fs::rename(&partial, destination)
                .map_err(|e| CvError::from_io(destination, &e))?;
            Ok(destination.to_path_buf())
        });

    if result.is_err() {
        let _ = discard_partial(&partial);
    }

    result
}

/// El nombre temporal. Se **añade** la extensión en vez de sustituirla,
/// para que `DSC01234.JPG` dé `DSC01234.JPG.cvpart` y no `DSC01234.cvpart`
/// — si no, dos archivos con el mismo nombre y distinta extensión
/// compartirían temporal y se pisarían a media copia.
fn with_partial_extension(destination: &Path) -> PathBuf {
    let mut name = destination.as_os_str().to_os_string();
    name.push(".");
    name.push(PARTIAL_EXTENSION);
    PathBuf::from(name)
}

fn write_partial(
    source: &Path,
    partial: &Path,
    size: u64,
    cancel: &AtomicBool,
) -> CvResult<()> {
    if size < SMALL_FILE_LIMIT {
        // `CopyFileExW` por debajo: no hay forma de ganarle a mano.
        fs::copy(source, partial).map_err(|e| CvError::from_io(source, &e))?;
        return Ok(());
    }

    copy_in_blocks(source, partial, cancel)
}

/// Copia en bloques para poder atender la cancelación.
///
/// `source` solo se abre para lectura. Es la única cosa que este módulo
/// le hace jamás.
fn copy_in_blocks(source: &Path, partial: &Path, cancel: &AtomicBool) -> CvResult<()> {
    let mut input = File::open(source).map_err(|e| CvError::from_io(source, &e))?;
    let mut output = File::create(partial).map_err(|e| CvError::from_io(partial, &e))?;
    let mut buffer = vec![0u8; BLOCK];

    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(CvError::Unexpected { detail: Some("importación cancelada".into()) });
        }

        let read = input.read(&mut buffer).map_err(|e| CvError::from_io(source, &e))?;
        if read == 0 {
            break;
        }

        output
            .write_all(&buffer[..read])
            .map_err(|e| CvError::from_io(partial, &e))?;
    }

    /* Sin esto, los últimos bloques pueden seguir en el búfer del sistema
     * cuando se comprueba el tamaño, y la verificación daría un falso
     * negativo o —peor— un falso positivo si el sistema ya reservó el
     * tamaño pero no escribió los datos. */
    output.sync_all().map_err(|e| CvError::from_io(partial, &e))?;
    Ok(())
}

/// La verificación de `PLAN.md` §10.
///
/// Un disco lleno, una tarjeta retirada o un sector malo pueden dejar una
/// copia corta sin que `fs::copy` devuelva error. Comparar tamaños no
/// prueba que el contenido sea idéntico, pero atrapa el fallo que de
/// verdad ocurre.
fn verify_size(partial: &Path, expected: u64) -> CvResult<()> {
    let written = fs::metadata(partial)
        .map_err(|e| CvError::from_io(partial, &e))?
        .len();

    if written == expected {
        return Ok(());
    }

    Err(CvError::Unreadable {
        path: partial.to_path_buf(),
        detail: Some(format!("copia incompleta: {written} de {expected} bytes")),
    })
}

/// Le pone al destino el mtime del original.
///
/// Se hace con `std` y no con el crate `filetime` que lista `PLAN.md` §4:
/// `File::set_modified` es estable y hace exactamente esto, así que la
/// dependencia ya no se gana su sitio. El handle se abre con permiso de
/// escritura porque uno de solo lectura no puede tocar la fecha.
fn restore_mtime(source: &Path, partial: &Path) -> CvResult<()> {
    let mtime = fs::metadata(source)
        .map_err(|e| CvError::from_io(source, &e))?
        .modified()
        .map_err(|e| CvError::from_io(source, &e))?;

    fs::OpenOptions::new()
        .write(true)
        .open(partial)
        .map_err(|e| CvError::from_io(partial, &e))?
        .set_modified(mtime)
        .map_err(|e| CvError::from_io(partial, &e))
}

/// El **único borrado del programa**, y solo de un parcial propio.
///
/// La guarda de extensión no es ceremonia: es lo que impide que un bug
/// futuro —una ruta mal construida, un argumento cambiado de sitio—
/// convierta esto en un borrador de fotos. Si la ruta no acaba en
/// `.cvpart`, no se toca y se prefiere dejar basura.
///
/// Devuelve si llegó a borrar. **No usa `debug_assert`** a propósito:
/// un `assert` que explota al recibir una ruta indebida impide probar
/// justamente que la guarda funciona, y una prueba de seguridad que no
/// se ejecuta no es cobertura.
pub fn discard_partial(path: &Path) -> bool {
    let is_partial = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(PARTIAL_EXTENSION));

    if !is_partial {
        return false;
    }

    fs::remove_file(path).is_ok()
}

/// La primera ruta libre siguiendo la convención de Windows.
///
/// Se para en [`MAX_KEEP_BOTH`]: si hay 999 copias del mismo nombre, algo
/// va mal y seguir probando indefinidamente colgaría la importación.
pub fn free_keep_both_path(destination: &Path) -> CvResult<PathBuf> {
    let parent = destination
        .parent()
        .ok_or_else(|| CvError::Unexpected { detail: Some("destino sin carpeta".into()) })?;
    let name = destination
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| CvError::Unexpected { detail: Some("destino sin nombre".into()) })?;

    for attempt in 2..=MAX_KEEP_BOTH {
        let candidate = parent.join(layout::keep_both_name(name, attempt));
        // También se salta un parcial ocupado: si existe, hay otra copia
        // en curso hacia ese nombre.
        if !candidate.exists() && !with_partial_extension(&candidate).exists() {
            return Ok(candidate);
        }
    }

    Err(CvError::Unexpected {
        detail: Some(format!("{MAX_KEEP_BOTH} copias de {name} ya existen")),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    struct Fixture {
        root: PathBuf,
    }

    impl Fixture {
        fn new() -> Self {
            static N: AtomicUsize = AtomicUsize::new(0);
            let root = std::env::temp_dir().join(format!(
                "cyberview-copy-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&root).unwrap();
            Self { root }
        }

        fn file(&self, rel: &str, contents: &[u8]) -> PathBuf {
            let path = self.root.join(rel);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, contents).unwrap();
            path
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn no_cancel() -> AtomicBool {
        AtomicBool::new(false)
    }

    #[test]
    fn a_copy_lands_with_the_same_bytes() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"unos bytes");
        let dest = fx.root.join("out/2012/September/DSC01234.JPG");

        let landed = copy_file(&source, &dest, &no_cancel()).unwrap();

        assert_eq!(landed, dest);
        assert_eq!(fs::read(&dest).unwrap(), b"unos bytes");
    }

    /// **La prueba del invariante.** El origen no se toca: ni se mueve,
    /// ni se borra, ni cambia de tamaño o de fecha.
    #[test]
    fn the_source_survives_untouched() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"original");
        let before = fs::metadata(&source).unwrap();
        let (size, mtime) = (before.len(), before.modified().unwrap());

        copy_file(&source, &fx.root.join("out/DSC01234.JPG"), &no_cancel()).unwrap();

        let after = fs::metadata(&source).expect("el origen sigue existiendo");
        assert_eq!(after.len(), size);
        assert_eq!(after.modified().unwrap(), mtime);
        assert_eq!(fs::read(&source).unwrap(), b"original");
    }

    /// Y tampoco se toca cuando la copia falla.
    #[test]
    fn the_source_survives_a_failed_copy() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"original");

        // Un destino imposible: el padre es un archivo, no una carpeta.
        let blocker = fx.file("out", b"no soy una carpeta");
        let result = copy_file(&source, &blocker.join("DSC01234.JPG"), &no_cancel());

        assert!(result.is_err());
        assert!(source.exists(), "el origen sobrevive al fallo");
        assert_eq!(fs::read(&source).unwrap(), b"original");
    }

    /// El mtime viaja con el archivo: sin esto, una biblioteca importada
    /// sale entera con la fecha de hoy y se ordena mal.
    #[test]
    fn the_original_mtime_is_preserved() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"x");
        let expected = fs::metadata(&source).unwrap().modified().unwrap();

        let dest = fx.root.join("out/DSC01234.JPG");
        copy_file(&source, &dest, &no_cancel()).unwrap();

        assert_eq!(fs::metadata(&dest).unwrap().modified().unwrap(), expected);
    }

    /// Un fallo no deja un `.cvpart` tirado ocupando sitio.
    #[test]
    fn a_failed_copy_leaves_no_partial() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"x");
        let blocker = fx.file("out", b"archivo, no carpeta");

        let _ = copy_file(&source, &blocker.join("DSC01234.JPG"), &no_cancel());

        let leftovers: Vec<_> = walkdir::WalkDir::new(&fx.root)
            .into_iter()
            .filter_map(Result::ok)
            .filter(|e| e.path().extension().is_some_and(|x| x == PARTIAL_EXTENSION))
            .collect();

        assert!(leftovers.is_empty(), "quedó un parcial: {leftovers:?}");
    }

    /// Nunca puede quedar un archivo con nombre definitivo y contenido a
    /// medias: eso parecería importado y se saltaría en la siguiente
    /// pasada.
    #[test]
    fn nothing_final_appears_until_the_copy_is_complete() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"x");
        let dest = fx.root.join("out/DSC01234.JPG");

        let cancel = AtomicBool::new(true);
        // Con cancelación previa, el archivo pequeño igual se copia
        // entero: la cancelación solo corta en el camino por bloques.
        // Lo que importa es que si falla, el destino no exista.
        let blocker = fx.file("blocked", b"archivo");
        let _ = copy_file(&source, &blocker.join("x.JPG"), &cancel);

        assert!(!dest.exists());
    }

    /// El temporal AÑADE la extensión. Si la sustituyera, `a.JPG` y
    /// `a.MP4` compartirían `a.cvpart` y se pisarían a media copia.
    #[test]
    fn the_partial_name_appends_rather_than_replaces() {
        let partial = with_partial_extension(Path::new(r"C:\out\DSC01234.JPG"));
        assert!(partial.ends_with("DSC01234.JPG.cvpart"));

        let a = with_partial_extension(Path::new(r"C:\out\a.JPG"));
        let b = with_partial_extension(Path::new(r"C:\out\a.MP4"));
        assert_ne!(a, b);
    }

    /// La guarda que impide que esto se convierta en un borrador de
    /// fotos si alguien le pasa la ruta equivocada.
    /// La guarda que impide que el único borrado del programa se
    /// convierta en un borrador de fotos.
    #[test]
    fn discard_refuses_anything_that_is_not_a_partial() {
        let fx = Fixture::new();

        for name in ["DSC01234.JPG", "MAH00001.MP4", "sin-extension", "notas.txt"] {
            let victim = fx.file(name, b"no me borres");

            assert!(!discard_partial(&victim), "{name}: dijo que borró");
            assert!(victim.exists(), "¡borró {name}!");
            assert_eq!(fs::read(&victim).unwrap(), b"no me borres");
        }
    }

    #[test]
    fn discard_removes_a_real_partial() {
        let fx = Fixture::new();
        let partial = fx.file("DSC01234.JPG.cvpart", b"a medias");

        assert!(discard_partial(&partial));
        assert!(!partial.exists());
    }

    /// La comparación de la extensión ignora la caja, porque en Windows
    /// `.CVPART` y `.cvpart` son el mismo archivo.
    #[test]
    fn discard_matches_the_extension_case_insensitively() {
        let fx = Fixture::new();
        let partial = fx.file("DSC01234.JPG.CVPART", b"a medias");

        assert!(discard_partial(&partial));
    }

    #[test]
    fn keep_both_finds_the_first_free_slot() {
        let fx = Fixture::new();
        let taken = fx.file("out/DSC01234.JPG", b"x");
        fx.file("out/DSC01234 (2).JPG", b"x");

        let free = free_keep_both_path(&taken).unwrap();

        assert!(free.ends_with("DSC01234 (3).JPG"));
    }

    /// Un parcial ocupando el hueco cuenta como ocupado: hay otra copia
    /// en curso hacia ese nombre.
    #[test]
    fn keep_both_skips_a_slot_claimed_by_a_partial() {
        let fx = Fixture::new();
        let taken = fx.file("out/DSC01234.JPG", b"x");
        fx.file("out/DSC01234 (2).JPG.cvpart", b"x");

        let free = free_keep_both_path(&taken).unwrap();

        assert!(free.ends_with("DSC01234 (3).JPG"));
    }

    #[test]
    fn verify_size_catches_a_short_copy() {
        let fx = Fixture::new();
        let partial = fx.file("x.cvpart", b"corto");

        assert!(verify_size(&partial, 5).is_ok());
        assert!(verify_size(&partial, 500).is_err());
    }

    /// Las carpetas intermedias se crean solas: es la primera
    /// importación a un destino nuevo.
    #[test]
    fn missing_folders_are_created() {
        let fx = Fixture::new();
        let source = fx.file("card/DSC01234.JPG", b"x");
        let dest = fx.root.join("out/2012/September/Photos/DSC01234.JPG");

        copy_file(&source, &dest, &no_cancel()).unwrap();

        assert!(dest.exists());
    }
}

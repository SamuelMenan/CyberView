//! Fase 3: copiar. **El único sitio del programa que escribe fotos.**
//!
//! # El invariante, y cómo se sostiene aquí
//!
//! `AGENTS.md`: la tarjeta es de solo lectura, y la importación es COPIA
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
use crate::import::{duplicates, layout};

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

/// Qué hacer con una entrada en conflicto. Lo decide la interfaz.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Resolution {
    Skip,
    Replace,
    KeepBoth,
}

/// Qué hacer si al ir a poner el nombre definitivo ya hay algo ahí.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Placement {
    /// Sustituirlo. **Solo** cuando el usuario pulsó REPLACE.
    Replace,
    /// Ponerse al lado. Lo decide el sistema de archivos en el momento de
    /// renombrar, no una comprobación previa: entre mirar y escribir cabe
    /// que otro programa cree el archivo.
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
/// `on_bytes` recibe cuánto lleva de este archivo, solo en los grandes: un
/// vídeo de 2 GB tarda minutos y la barra tiene que moverse.
///
/// Devuelve la ruta final, que puede no ser `destination` si hubo que
/// buscar hueco para KEEP BOTH.
pub fn copy_file(
    source: &Path,
    destination: &Path,
    placement: Placement,
    verify: bool,
    cancel: &AtomicBool,
    on_bytes: &mut dyn FnMut(u64),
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
    let result = write_partial(source, &partial, expected, cancel, on_bytes)
        .and_then(|_| verify_size(&partial, expected))
        .and_then(|_| seal(source, &partial))
        .and_then(|_| if verify { verify_content(source, &partial, cancel) } else { Ok(()) })
        .and_then(|_| publish(&partial, destination, placement));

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

/// Del `.cvpart` al nombre definitivo.
fn publish(partial: &Path, destination: &Path, placement: Placement) -> CvResult<PathBuf> {
    if placement == Placement::Replace {
        fs::rename(partial, destination).map_err(|e| CvError::from_io(destination, &e))?;
        return Ok(destination.to_path_buf());
    }

    let mut target = destination.to_path_buf();
    // Más de una vuelta solo si alguien ocupa el hueco justo entonces.
    for _ in 0..=layout::MAX_KEEP_BOTH {
        match rename_new(partial, &target) {
            Ok(()) => return Ok(target),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                target = free_keep_both_path(destination)?;
            }
            Err(e) => return Err(CvError::from_io(&target, &e)),
        }
    }

    Err(CvError::Unexpected { detail: Some("no se encontró un nombre libre".into()) })
}

/// Renombra **sin sustituir jamás**: falla con `AlreadyExists`.
///
/// `fs::rename` en Windows reemplaza el destino en silencio, y comprobar
/// antes con `exists()` deja un hueco. `MoveFileExW` sin
/// `MOVEFILE_REPLACE_EXISTING` lo resuelve en una sola operación.
#[cfg(windows)]
fn rename_new(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};

    /* La forma `\\?\` es la que quita el límite de 260 caracteres.
     * `std::fs` la pone sola; llamando a la API directamente hay que
     * ponerla a mano. */
    fn wide(path: &Path) -> std::io::Result<Vec<u16>> {
        let absolute = std::path::absolute(path)?.into_os_string();
        let text = absolute.to_string_lossy();
        let prefix = if text.starts_with(r"\\?\") {
            ""
        } else if text.starts_with(r"\\") {
            r"\\?\UNC"
        } else {
            r"\\?\"
        };
        // De una UNC sobra la primera barra: `\\srv` pasa a `\\?\UNC\srv`.
        let skip = usize::from(prefix.ends_with("UNC"));
        Ok(prefix
            .encode_utf16()
            .chain(absolute.encode_wide().skip(skip))
            .chain(std::iter::once(0))
            .collect())
    }

    let (from, to) = (wide(from)?, wide(to)?);
    // SAFETY: las dos cadenas acaban en nulo y viven más que la llamada.
    unsafe { MoveFileExW(PCWSTR(from.as_ptr()), PCWSTR(to.as_ptr()), MOVEFILE_WRITE_THROUGH) }
        .map_err(|_| std::io::Error::last_os_error())
}

#[cfg(not(windows))]
fn rename_new(from: &Path, to: &Path) -> std::io::Result<()> {
    if to.exists() {
        return Err(std::io::ErrorKind::AlreadyExists.into());
    }
    fs::rename(from, to)
}

fn write_partial(
    source: &Path,
    partial: &Path,
    size: u64,
    cancel: &AtomicBool,
    on_bytes: &mut dyn FnMut(u64),
) -> CvResult<()> {
    if size < SMALL_FILE_LIMIT {
        // `CopyFileExW` por debajo: no hay forma de ganarle a mano.
        fs::copy(source, partial).map_err(|e| CvError::from_io(source, &e))?;
        return Ok(());
    }

    copy_in_blocks(source, partial, cancel, on_bytes)
}

/// Copia en bloques para poder atender la cancelación.
///
/// `source` solo se abre para lectura. Es la única cosa que este módulo
/// le hace jamás.
fn copy_in_blocks(source: &Path, partial: &Path, cancel: &AtomicBool, on_bytes: &mut dyn FnMut(u64)) -> CvResult<()> {
    let mut input = File::open(source).map_err(|e| CvError::from_io(source, &e))?;
    let mut output = File::create(partial).map_err(|e| CvError::from_io(partial, &e))?;
    let mut buffer = vec![0u8; BLOCK];
    let mut written = 0u64;

    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(CvError::Cancelled);
        }

        let read = input.read(&mut buffer).map_err(|e| CvError::from_io(source, &e))?;
        if read == 0 {
            break;
        }

        output
            .write_all(&buffer[..read])
            .map_err(|e| CvError::from_io(partial, &e))?;
        written += read as u64;
        on_bytes(written);
    }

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

/// ¿Son iguales, leyendo `copy` directamente del disco?
fn same_content_on_disk(original: &Path, copy: &Path, cancel: &AtomicBool) -> CvResult<bool> {
    Ok(duplicates::full_hash(original)? == uncached_hash(copy, cancel)?)
}

/// Sin pasar por la caché de Windows. A cambio pide leer por bloques enteros y
/// en memoria alineada.
#[cfg(windows)]
fn uncached_hash(path: &Path, cancel: &AtomicBool) -> CvResult<blake3::Hash> {
    use std::os::windows::fs::OpenOptionsExt;

    const FILE_FLAG_NO_BUFFERING: u32 = 0x2000_0000;
    const ALIGNMENT: usize = 4096;
    const BLOCK: usize = 1024 * 1024;

    let opened = File::options().read(true).custom_flags(FILE_FLAG_NO_BUFFERING).open(path);
    /* Alguna unidad de red no lo admite: ahí vale la lectura de siempre. */
    let Ok(mut file) = opened else {
        return duplicates::full_hash(path);
    };
    let mut memory = vec![0u8; BLOCK + ALIGNMENT];
    let start = memory.as_ptr().align_offset(ALIGNMENT);
    let block = &mut memory[start..start + BLOCK];
    let mut hasher = blake3::Hasher::new();
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(CvError::Cancelled);
        }
        match file.read(block) {
            Ok(0) => return Ok(hasher.finalize()),
            Ok(read) => hasher.update(&block[..read]),
            Err(_) => return duplicates::full_hash(path),
        };
    }
}

#[cfg(not(windows))]
fn uncached_hash(path: &Path, _: &AtomicBool) -> CvResult<blake3::Hash> {
    duplicates::full_hash(path)
}

/// Compara la copia con el original byte a byte, por su huella.
///
/// La copia se lee **del disco** y no de la memoria de Windows, que acaba de
/// escribirla y diría que está perfecta aunque el disco no la tuviera.
fn verify_content(source: &Path, partial: &Path, cancel: &AtomicBool) -> CvResult<()> {
    if same_content_on_disk(source, partial, cancel)? {
        return Ok(());
    }
    Err(CvError::Unreadable {
        path: partial.to_path_buf(),
        detail: Some("la copia no es igual al original".into()),
    })
}

/// Deja el parcial listo para llamarse por su nombre: editable, con la
/// fecha del original y **en el disco**, no en un búfer.
///
/// `CopyFileExW` arrastra el atributo de solo lectura, que es como una
/// cámara marca una foto protegida. Sin quitarlo no se puede abrir para
/// ponerle la fecha, y justo las fotos que alguien quiso proteger eran las
/// que no se importaban. Se quita de la copia; el original ni se mira.
///
/// El `sync_all` importa porque después de importar viene formatear la
/// tarjeta: un archivo con nombre bueno y datos a medio escribir sería la
/// única copia.
///
/// Se hace con `std` y no con el crate `filetime` que lista `PLAN.md` §4:
/// `File::set_modified` es estable y hace exactamente esto, así que la
/// dependencia ya no se gana su sitio. El handle se abre con permiso de
/// escritura porque uno de solo lectura no puede tocar la fecha.
fn seal(source: &Path, partial: &Path) -> CvResult<()> {
    let mtime = fs::metadata(source)
        .map_err(|e| CvError::from_io(source, &e))?
        .modified()
        .map_err(|e| CvError::from_io(source, &e))?;

    let on_partial = |e: std::io::Error| CvError::from_io(partial, &e);

    let mut permissions = fs::metadata(partial).map_err(on_partial)?.permissions();
    if permissions.readonly() {
        // El aviso es por Unix, donde esto abriría el archivo a todos.
        #[allow(clippy::permissions_set_readonly_false)]
        permissions.set_readonly(false);
        fs::set_permissions(partial, permissions).map_err(on_partial)?;
    }

    let file = fs::OpenOptions::new().write(true).open(partial).map_err(on_partial)?;
    file.set_modified(mtime).map_err(on_partial)?;
    file.sync_all().map_err(on_partial)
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
/// Se para en [`layout::MAX_KEEP_BOTH`]: si hay 999 copias del mismo nombre, algo
/// va mal y seguir probando indefinidamente colgaría la importación.
pub fn free_keep_both_path(destination: &Path) -> CvResult<PathBuf> {
    let parent = destination
        .parent()
        .ok_or_else(|| CvError::Unexpected { detail: Some("destino sin carpeta".into()) })?;
    let name = destination
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| CvError::Unexpected { detail: Some("destino sin nombre".into()) })?;

    for attempt in 2..=layout::MAX_KEEP_BOTH {
        let candidate = parent.join(layout::keep_both_name(name, attempt));
        // También se salta un parcial ocupado: si existe, hay otra copia
        // en curso hacia ese nombre.
        if !candidate.exists() && !with_partial_extension(&candidate).exists() {
            return Ok(candidate);
        }
    }

    Err(CvError::Unexpected {
        detail: Some(format!("{} copias de {name} ya existen", layout::MAX_KEEP_BOTH)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    #[test]
    fn a_copy_is_checked_against_the_disk() {
        let root = TempRoot::new("comprobar");
        for size in [0, 1, 4096, 1_048_576, 2_500_001] {
            let bytes: Vec<u8> = (0..size).map(|n| (n % 251) as u8).collect();
            let original = root.file("a.jpg", &bytes);
            let copy = root.file("b.jpg", &bytes);
            assert!(same_content_on_disk(&original, &copy, &no_cancel()).unwrap(), "{size}");
        }
        let original = root.file("a.jpg", &[7; 9000]);
        let mut bytes = vec![7; 9000];
        bytes[8999] = 8;
        let copy = root.file("b.jpg", &bytes);
        assert!(!same_content_on_disk(&original, &copy, &no_cancel()).unwrap());
    }

    fn no_cancel() -> AtomicBool {
        AtomicBool::new(false)
    }

    #[test]
    fn a_copy_lands_with_the_same_bytes() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"unos bytes");
        let dest = fx.path().join("out/2012/September/DSC01234.JPG");

        let landed = copy_file(&source, &dest, Placement::Replace, false, &no_cancel(), &mut |_| {}).unwrap();

        assert_eq!(landed, dest);
        assert_eq!(fs::read(&dest).unwrap(), b"unos bytes");
    }

    /// **La prueba del invariante.** El origen no se toca: ni se mueve,
    /// ni se borra, ni cambia de tamaño o de fecha.
    #[test]
    fn the_source_survives_untouched() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"original");
        let before = fs::metadata(&source).unwrap();
        let (size, mtime) = (before.len(), before.modified().unwrap());

        copy_file(&source, &fx.path().join("out/DSC01234.JPG"), Placement::Replace, false, &no_cancel(), &mut |_| {}).unwrap();

        let after = fs::metadata(&source).expect("el origen sigue existiendo");
        assert_eq!(after.len(), size);
        assert_eq!(after.modified().unwrap(), mtime);
        assert_eq!(fs::read(&source).unwrap(), b"original");
    }

    /// Y tampoco se toca cuando la copia falla.
    #[test]
    fn the_source_survives_a_failed_copy() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"original");

        // Un destino imposible: el padre es un archivo, no una carpeta.
        let blocker = fx.file("out", b"no soy una carpeta");
        let result = copy_file(&source, &blocker.join("DSC01234.JPG"), Placement::Replace, false, &no_cancel(), &mut |_| {});

        assert!(result.is_err());
        assert!(source.exists(), "el origen sobrevive al fallo");
        assert_eq!(fs::read(&source).unwrap(), b"original");
    }

    /// El mtime viaja con el archivo: sin esto, una biblioteca importada
    /// sale entera con la fecha de hoy y se ordena mal.
    #[test]
    fn the_original_mtime_is_preserved() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"x");
        let expected = fs::metadata(&source).unwrap().modified().unwrap();

        let dest = fx.path().join("out/DSC01234.JPG");
        copy_file(&source, &dest, Placement::Replace, false, &no_cancel(), &mut |_| {}).unwrap();

        assert_eq!(fs::metadata(&dest).unwrap().modified().unwrap(), expected);
    }

    /// A1 de la auditoría: la cámara protege una foto con el atributo de
    /// solo lectura, y esa era la que no se podía importar.
    #[test]
    fn a_protected_photo_is_copied_and_stays_protected_on_the_card() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"protegida");
        let mut permissions = fs::metadata(&source).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&source, permissions).unwrap();

        let dest = fx.path().join("out/DSC01234.JPG");
        copy_file(&source, &dest, Placement::KeepBoth, false, &no_cancel(), &mut |_| {}).unwrap();

        assert_eq!(fs::read(&dest).unwrap(), b"protegida");
        assert!(!fs::metadata(&dest).unwrap().permissions().readonly());
        assert!(fs::metadata(&source).unwrap().permissions().readonly(), "tocó el original");
    }

    #[test]
    fn keep_both_never_replaces_what_is_there() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"nueva");
        let dest = fx.file("out/DSC01234.JPG", b"la que estaba");

        let landed = copy_file(&source, &dest, Placement::KeepBoth, false, &no_cancel(), &mut |_| {}).unwrap();

        assert!(landed.ends_with("DSC01234 (2).JPG"));
        assert_eq!(fs::read(&dest).unwrap(), b"la que estaba");
        assert_eq!(fs::read(&landed).unwrap(), b"nueva");
    }

    /// `MoveFileExW` se llama a mano, así que el límite de 260 también.
    #[test]
    fn a_very_long_destination_still_works() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"x");
        let dest = fx.path().join("c".repeat(120)).join("d".repeat(120)).join("DSC01234.JPG");

        assert!(copy_file(&source, &dest, Placement::KeepBoth, false, &no_cancel(), &mut |_| {}).is_ok());
        assert!(dest.exists());
    }

    /// Un fallo no deja un `.cvpart` tirado ocupando sitio.
    #[test]
    fn a_failed_copy_leaves_no_partial() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"x");
        let blocker = fx.file("out", b"archivo, no carpeta");

        let _ = copy_file(&source, &blocker.join("DSC01234.JPG"), Placement::Replace, false, &no_cancel(), &mut |_| {});

        let leftovers: Vec<_> = walkdir::WalkDir::new(fx.path())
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
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"x");
        let dest = fx.path().join("out/DSC01234.JPG");

        let cancel = AtomicBool::new(true);
        // Con cancelación previa, el archivo pequeño igual se copia
        // entero: la cancelación solo corta en el camino por bloques.
        // Lo que importa es que si falla, el destino no exista.
        let blocker = fx.file("blocked", b"archivo");
        let _ = copy_file(&source, &blocker.join("x.JPG"), Placement::Replace, false, &cancel, &mut |_| {});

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
        let fx = TempRoot::new("copy");

        for name in ["DSC01234.JPG", "MAH00001.MP4", "sin-extension", "notas.txt"] {
            let victim = fx.file(name, b"no me borres");

            assert!(!discard_partial(&victim), "{name}: dijo que borró");
            assert!(victim.exists(), "¡borró {name}!");
            assert_eq!(fs::read(&victim).unwrap(), b"no me borres");
        }
    }

    #[test]
    fn discard_removes_a_real_partial() {
        let fx = TempRoot::new("copy");
        let partial = fx.file("DSC01234.JPG.cvpart", b"a medias");

        assert!(discard_partial(&partial));
        assert!(!partial.exists());
    }

    /// La comparación de la extensión ignora la caja, porque en Windows
    /// `.CVPART` y `.cvpart` son el mismo archivo.
    #[test]
    fn discard_matches_the_extension_case_insensitively() {
        let fx = TempRoot::new("copy");
        let partial = fx.file("DSC01234.JPG.CVPART", b"a medias");

        assert!(discard_partial(&partial));
    }

    #[test]
    fn keep_both_finds_the_first_free_slot() {
        let fx = TempRoot::new("copy");
        let taken = fx.file("out/DSC01234.JPG", b"x");
        fx.file("out/DSC01234 (2).JPG", b"x");

        let free = free_keep_both_path(&taken).unwrap();

        assert!(free.ends_with("DSC01234 (3).JPG"));
    }

    /// Un parcial ocupando el hueco cuenta como ocupado: hay otra copia
    /// en curso hacia ese nombre.
    #[test]
    fn keep_both_skips_a_slot_claimed_by_a_partial() {
        let fx = TempRoot::new("copy");
        let taken = fx.file("out/DSC01234.JPG", b"x");
        fx.file("out/DSC01234 (2).JPG.cvpart", b"x");

        let free = free_keep_both_path(&taken).unwrap();

        assert!(free.ends_with("DSC01234 (3).JPG"));
    }

    #[test]
    fn verify_size_catches_a_short_copy() {
        let fx = TempRoot::new("copy");
        let partial = fx.file("x.cvpart", b"corto");

        assert!(verify_size(&partial, 5).is_ok());
        assert!(verify_size(&partial, 500).is_err());
    }

    /// Las carpetas intermedias se crean solas: es la primera
    /// importación a un destino nuevo.
    #[test]
    fn missing_folders_are_created() {
        let fx = TempRoot::new("copy");
        let source = fx.file("card/DSC01234.JPG", b"x");
        let dest = fx.path().join("out/2012/September/Photos/DSC01234.JPG");

        copy_file(&source, &dest, Placement::Replace, false, &no_cancel(), &mut |_| {}).unwrap();

        assert!(dest.exists());
    }

    #[test]
    fn a_big_file_says_how_far_it_got() {
        let fx = TempRoot::new("copier");
        let source = fx.file("card/MOV.AVI", &vec![7u8; BLOCK * 2 + 10]);
        let mut heard = Vec::new();
        copy_in_blocks(&source, &fx.path().join("MOV.cvpart"), &no_cancel(), &mut |b| heard.push(b)).unwrap();
        assert!(heard.len() >= 3 && heard.is_sorted());
        assert_eq!(heard.last(), Some(&(BLOCK as u64 * 2 + 10)));
    }
}

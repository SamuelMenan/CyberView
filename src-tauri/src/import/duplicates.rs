//! ¿Son el mismo archivo? `PLAN.md` §11, nivel 3.
//!
//! Los niveles 1 y 2 viven en `planner.rs` y son los que deciden solos:
//! colisión de ruta, y luego tamaño + mtime. Este es el tercero, el caro,
//! y por eso **no se hace nunca sin que alguien lo pida**: solo cuando el
//! tamaño coincide pero el mtime no, o cuando el usuario pulsa VERIFY.
//!
//! # Por qué no se hashea la tarjeta entera
//!
//! `PLAN.md` §11 lo descarta con una frase que conviene no olvidar:
//! hashear 5.000 archivos al escanear serían minutos de espera para
//! resolver un problema que las tarjetas no tienen, porque **la cámara no
//! duplica archivos**. Caso clásico de funcionalidad añadida porque es
//! técnicamente posible.
//!
//! # La muestra, y por qué se confiesa
//!
//! Un vídeo de 800 MB desde un lector USB 2.0 tarda casi un minuto en
//! leerse entero, y eso dos veces. Para esos se hashea tamaño + primer MB
//! + último MB, que es lo que `PLAN.md` §11 fija.
//!
//! Eso **no es una garantía**, es un indicio muy fuerte, y la diferencia
//! importa: el usuario está decidiendo si sobreescribe una foto suya. Por
//! eso el veredicto lleva su [`Confidence`] y la interfaz la enseña.
//! Decir "son idénticos" cuando solo se han mirado dos megas de
//! ochocientos sería mentir sobre la única cosa que este programa promete.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use serde::Serialize;

use crate::error::{CvError, CvResult};

/// A partir de aquí se muestrea en vez de leer entero. `PLAN.md` §11.
pub const SAMPLE_THRESHOLD: u64 = 256 * 1024 * 1024;

/// Cuánto se lee de cada punta al muestrear.
pub const SAMPLE_CHUNK: u64 = 1024 * 1024;

/// Cuánto vale el "sí" de [`compare`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Confidence {
    /// Se leyeron los dos archivos enteros.
    Exact,
    /// Solo el tamaño y las dos puntas. Un indicio, no una prueba.
    Sampled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub identical: bool,
    pub confidence: Confidence,
}

/// Compara dos archivos por contenido.
///
/// Un tamaño distinto zanja la pregunta sin abrir nada, y la zanja
/// **exacto**: dos archivos de distinto tamaño no son el mismo, y eso se
/// sabe seguro aunque no se haya leído un byte.
pub fn compare(a: &Path, b: &Path) -> CvResult<Verdict> {
    let size_a = size_of(a)?;
    let size_b = size_of(b)?;

    if size_a != size_b {
        return Ok(Verdict { identical: false, confidence: Confidence::Exact });
    }

    if size_a > SAMPLE_THRESHOLD {
        return Ok(Verdict {
            identical: sampled_hash(a, size_a)? == sampled_hash(b, size_b)?,
            confidence: Confidence::Sampled,
        });
    }

    Ok(Verdict {
        identical: full_hash(a)? == full_hash(b)?,
        confidence: Confidence::Exact,
    })
}

fn size_of(path: &Path) -> CvResult<u64> {
    std::fs::metadata(path)
        .map(|m| m.len())
        .map_err(|e| CvError::from_io(path, &e))
}

/// blake3 del archivo entero. ~1 GB/s, por encima de un lector SD.
fn full_hash(path: &Path) -> CvResult<blake3::Hash> {
    let mut file = File::open(path).map_err(|e| CvError::from_io(path, &e))?;
    let mut hasher = blake3::Hasher::new();

    /* Por trozos y no de golpe: `read_to_end` de un vídeo de 200 MB son
     * 200 MB en RAM por archivo, y aquí se comparan dos. */
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(|e| CvError::from_io(path, &e))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }

    Ok(hasher.finalize())
}

/// blake3 de tamaño + primer MB + último MB.
///
/// El tamaño entra en el hash y no solo en la comparación de antes: dos
/// archivos con las mismas puntas y distinto medio son distintos, y
/// aunque esto no pueda verlo, al menos no hace falta fiarse de que quien
/// llama haya comparado los tamaños.
fn sampled_hash(path: &Path, size: u64) -> CvResult<blake3::Hash> {
    let mut file = File::open(path).map_err(|e| CvError::from_io(path, &e))?;
    let mut hasher = blake3::Hasher::new();

    hasher.update(&size.to_le_bytes());

    let mut head = vec![0u8; SAMPLE_CHUNK as usize];
    let read = read_fully(&mut file, &mut head).map_err(|e| CvError::from_io(path, &e))?;
    hasher.update(&head[..read]);

    /* Desde el principio y no desde el final con un desplazamiento
     * negativo: `SeekFrom::End(-1MB)` se sale por delante del archivo si
     * mide menos de un mega, y eso es un error de sistema, no un cero.
     *
     * En producción esta función solo se llama con archivos de más de
     * 256 MB, así que no podía pasar — pero una función que se rompe
     * fuera de su rango es una trampa para el que la llame mañana. Con
     * `saturating_sub` las dos puntas se solapan en un archivo pequeño,
     * que es inofensivo: el hash sigue siendo determinista. */
    file.seek(SeekFrom::Start(size.saturating_sub(SAMPLE_CHUNK)))
        .map_err(|e| CvError::from_io(path, &e))?;

    let mut tail = vec![0u8; SAMPLE_CHUNK as usize];
    let read = read_fully(&mut file, &mut tail).map_err(|e| CvError::from_io(path, &e))?;
    hasher.update(&tail[..read]);

    Ok(hasher.finalize())
}

/// Llena el buffer hasta donde llegue.
///
/// `Read::read` puede devolver menos de lo pedido sin que sea el final —
/// pasa de verdad en unidades de red y en lecturas grandes— y dar por
/// bueno ese corte haría que dos archivos idénticos hashearan distinto
/// según el humor del sistema de archivos.
fn read_fully(file: &mut File, buffer: &mut [u8]) -> std::io::Result<usize> {
    let mut filled = 0;
    while filled < buffer.len() {
        let read = file.read(&mut buffer[filled..])?;
        if read == 0 {
            break;
        }
        filled += read;
    }
    Ok(filled)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct TempRoot(PathBuf);

    impl TempRoot {
        fn new() -> Self {
            static N: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "cyberview-dup-{}-{}",
                std::process::id(),
                N.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        fn file(&self, name: &str, bytes: &[u8]) -> PathBuf {
            let path = self.0.join(name);
            std::fs::write(&path, bytes).unwrap();
            path
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn the_same_bytes_are_identical() {
        let fx = TempRoot::new();
        let a = fx.file("a.jpg", b"DSC01234 contenido");
        let b = fx.file("b.jpg", b"DSC01234 contenido");

        assert_eq!(
            compare(&a, &b).unwrap(),
            Verdict { identical: true, confidence: Confidence::Exact }
        );
    }

    /// El caso que dispara el nivel 3: mismo tamaño, distinto contenido.
    /// El nivel 2 no puede distinguirlo y por eso pregunta.
    #[test]
    fn the_same_size_with_different_bytes_is_not_identical() {
        let fx = TempRoot::new();
        let a = fx.file("a.jpg", b"AAAAAAAA");
        let b = fx.file("b.jpg", b"BBBBBBBB");

        let verdict = compare(&a, &b).unwrap();
        assert!(!verdict.identical);
        assert_eq!(verdict.confidence, Confidence::Exact);
    }

    /// Un tamaño distinto zanja la pregunta sin abrir nada, y es exacto.
    #[test]
    fn a_different_size_needs_no_reading_and_is_still_exact() {
        let fx = TempRoot::new();
        let a = fx.file("a.jpg", b"corto");
        let b = fx.file("b.jpg", b"bastante mas largo");

        assert_eq!(
            compare(&a, &b).unwrap(),
            Verdict { identical: false, confidence: Confidence::Exact }
        );
    }

    #[test]
    fn two_empty_files_are_identical() {
        let fx = TempRoot::new();
        let a = fx.file("a.jpg", b"");
        let b = fx.file("b.jpg", b"");

        assert!(compare(&a, &b).unwrap().identical);
    }

    /// Un archivo que no está no se resuelve inventando un veredicto: la
    /// tarjeta puede haberse retirado entre el plan y el VERIFY.
    #[test]
    fn a_missing_file_is_an_error_not_a_verdict() {
        let fx = TempRoot::new();
        let a = fx.file("a.jpg", b"x");

        assert!(compare(&a, &fx.0.join("no-esta.jpg")).is_err());
    }

    /* Los de muestreo no crean un archivo de 256 MB: se prueba la función
     * de hash directamente, que es donde está la lógica. */

    #[test]
    fn the_sampled_hash_sees_a_change_at_the_start() {
        let fx = TempRoot::new();
        let a = fx.file("a.mp4", b"AAAAinicio y final");
        let b = fx.file("b.mp4", b"BBBBinicio y final");

        assert_ne!(
            sampled_hash(&a, 18).unwrap(),
            sampled_hash(&b, 18).unwrap()
        );
    }

    /// Lo que el muestreo NO puede ver, y por eso el veredicto lo
    /// confiesa: dos archivos con las mismas puntas y distinto medio.
    /// Con el MB de muestra esto no ocurre en la práctica —haría falta un
    /// archivo de más de 256 MB—, pero la prueba deja escrito que el
    /// límite existe y que no se está prometiendo lo que no se sabe.
    #[test]
    fn the_sampled_hash_cannot_see_a_change_in_the_middle() {
        let fx = TempRoot::new();
        let mut a = vec![b'A'; 3 * SAMPLE_CHUNK as usize];
        let mut b = a.clone();
        a[SAMPLE_CHUNK as usize + 10] = b'X';
        b[SAMPLE_CHUNK as usize + 10] = b'Y';

        let size = a.len() as u64;
        let pa = fx.file("a.mp4", &a);
        let pb = fx.file("b.mp4", &b);

        assert_eq!(sampled_hash(&pa, size).unwrap(), sampled_hash(&pb, size).unwrap());
    }

    /// El tamaño entra en el hash, así que dos archivos con las mismas
    /// puntas y distinto tamaño no colisionan.
    #[test]
    fn size_is_part_of_the_sampled_hash() {
        let fx = TempRoot::new();
        let bytes = vec![b'A'; 3 * SAMPLE_CHUNK as usize];
        let path = fx.file("a.mp4", &bytes);

        assert_ne!(
            sampled_hash(&path, bytes.len() as u64).unwrap(),
            sampled_hash(&path, bytes.len() as u64 + 1).unwrap()
        );
    }
}

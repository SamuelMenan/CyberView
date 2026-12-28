//! La clave de caché. **El nombre del archivo ES la clave.**
//!
//! `PLAN.md` §8: sin índice y sin SQLite. Buscar en caché es un
//! `File::open`, y detectar que el original cambió es automático — si
//! cambia el mtime o el tamaño, cambia la clave y la miniatura vieja deja
//! de encontrarse sola. No hay nada que invalidar a mano.
//!
//! ```text
//! thumbs/a3/a3f9c2…e1.jpg
//! ```
//!
//! Los dos primeros hex son el directorio. Sin eso, una tarjeta de 5.000
//! fotos mete 5.000 archivos en una sola carpeta y NTFS se degrada.

use std::path::{Path, PathBuf};

/// Sube esto y toda la caché queda huérfana en el acto, sin borrar nada:
/// las claves viejas simplemente dejan de calcularse.
///
/// Se sube cuando cambia algo que altere el **resultado** — el filtro de
/// redimensionado, la calidad JPEG, aplicar o no la rotación EXIF.
///
/// v2: se pasó de escalar al lado largo a recortar cuadrado.
/// v3: calidad JPEG 82 → 90.
/// v4: los JPEG se decodifican a escala reducida con `jpeg-decoder`. Los
///     píxeles salen de otro decodificador y de otra cadena de reducción
///     —de 576×432 a 256 en vez de 4608×3456 a 256— así que el resultado
///     cambia aunque el tamaño final sea el mismo.
/// v5: decodifica Windows, con el perfil de color aplicado y calidad 93.
pub const CACHE_VERSION: u32 = 5;

/// `blake3(path ‖ mtime ‖ size ‖ target ‖ forma ‖ CACHE_VERSION)`.
///
/// Los campos van con separador entre ellos. Sin separador, `("ab", 1)` y
/// `("a", "b1")` darían la misma entrada — improbable con rutas reales,
/// pero es un byte y quita el problema entero.
///
/// `whole` distingue las dos formas de la MISMA imagen al mismo tamaño:
/// la cuadrada que pide la cuadrícula y la entera que pide el visor. Sin
/// ella, la primera que se generase se serviría a las dos, y el visor
/// enseñaría un recorte cuadrado o la celda una imagen apaisada — según
/// quién llegara antes, que es la peor clase de fallo.
pub fn cache_key(path: &Path, mtime_ms: u64, size: u64, target: u32, whole: bool) -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(path.to_string_lossy().as_bytes());
    hasher.update(b"\0");
    hasher.update(&mtime_ms.to_le_bytes());
    hasher.update(&size.to_le_bytes());
    hasher.update(&target.to_le_bytes());
    hasher.update(&[u8::from(whole)]);
    hasher.update(&CACHE_VERSION.to_le_bytes());
    hasher.finalize().to_hex().to_string()
}

/// Dónde vive esa clave dentro del directorio de caché.
///
/// Toma la raíz como argumento y no la busca: es lo que garantiza que
/// esta función no pueda apuntar a una tarjeta. Quien la llama ya tuvo
/// que resolver la raíz desde el directorio de datos del sistema.
pub fn cache_path(root: &Path, key: &str) -> PathBuf {
    let shard = &key[..2];
    root.join(shard).join(format!("{key}.jpg"))
}

/// Sube esto y todas las copias reproducibles quedan huérfanas.
///
/// Se sube cuando cambie algo que altere el **resultado**: el perfil de
/// codificación, el tamaño máximo, el caudal.
///
/// # 1 → 2
///
/// El arreglo de la ardilla. La versión 1 escribía el audio de la tarjeta
/// —24 kHz mono— reetiquetado como 48 kHz estéreo, así que sonaba cuatro
/// veces más rápido (`media/transcode/`, `setup_audio`).
///
/// Subirlo aquí es lo que hace que el arreglo LLEGUE: sin esto,
/// `prepare_playable` encuentra la copia vieja, la da por buena y la
/// sirve al instante, y el usuario sigue oyendo la ardilla con el código
/// ya corregido. Las copias malas se quedan huérfanas y la purga se las
/// lleva por presupuesto.
pub const PLAYABLE_VERSION: u32 = 4;

/// La clave de la copia reproducible de un vídeo.
///
/// Misma idea que `cache_key` y por las mismas razones —si el original
/// cambia, cambia la clave y la copia vieja deja de encontrarse sola— pero
/// **sin tamaño ni forma**: de un vídeo no se hacen versiones, se hace una
/// copia y punto.
///
/// Y con su propia versión, que no es la de las miniaturas: cambiar la
/// calidad de un JPEG no tiene por qué tirar gigabytes de vídeo ya
/// convertido, ni al revés.
pub fn playable_key(path: &Path, mtime_ms: u64, size: u64) -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(path.to_string_lossy().as_bytes());
    hasher.update(b"\0");
    hasher.update(&mtime_ms.to_le_bytes());
    hasher.update(&size.to_le_bytes());
    hasher.update(b"playable");
    hasher.update(&PLAYABLE_VERSION.to_le_bytes());
    hasher.finalize().to_hex().to_string()
}

/// Dónde vive esa copia. Mismo reparto por dos hex que las miniaturas, y
/// por el mismo motivo: no meter miles de archivos en una sola carpeta.
pub fn playable_path(root: &Path, key: &str) -> PathBuf {
    let shard = &key[..2];
    root.join(shard).join(format!("{key}.mp4"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const P: &str = r"E:\DCIM\100MSDCF\DSC01234.JPG";

    fn key(path: &str, mtime: u64, size: u64, target: u32) -> String {
        cache_key(Path::new(path), mtime, size, target, false)
    }

    #[test]
    fn the_same_file_gives_the_same_key() {
        assert_eq!(key(P, 1700, 2048, 256), key(P, 1700, 2048, 256));
    }

    /// Lo que hace que no haga falta invalidar nada a mano: si el archivo
    /// cambió, la clave cambia y la miniatura vieja deja de encontrarse.
    #[test]
    fn any_input_changing_changes_the_key() {
        let base = key(P, 1700, 2048, 256);

        assert_ne!(base, key(r"E:\DCIM\100MSDCF\DSC01235.JPG", 1700, 2048, 256), "ruta");
        assert_ne!(base, key(P, 1701, 2048, 256), "mtime");
        assert_ne!(base, key(P, 1700, 2049, 256), "tamaño");
        assert_ne!(base, key(P, 1700, 2048, 128), "tamaño objetivo");
    }

    /// Los tres tamaños del toolbar conviven sin pisarse.
    #[test]
    fn the_three_sizes_coexist() {
        let keys = [128, 192, 256].map(|t| key(P, 1700, 2048, t));
        let mut unique = keys.to_vec();
        unique.sort();
        unique.dedup();
        assert_eq!(unique.len(), 3);
    }

    /// Sin separador, `("ab", …)` y `("a", "b…")` colisionarían.
    #[test]
    fn fields_cannot_bleed_into_each_other() {
        assert_ne!(key(r"E:\ab", 1, 1, 1), key(r"E:\a", 0x62, 1, 1));
    }

    #[test]
    fn the_shard_is_the_first_two_hex() {
        let k = key(P, 1700, 2048, 256);
        let path = cache_path(Path::new(r"C:\cache\thumbs"), &k);

        assert!(path.ends_with(format!("{k}.jpg")));
        assert_eq!(
            path.parent().unwrap().file_name().unwrap().to_str().unwrap(),
            &k[..2]
        );
    }

    /// El reparto tiene que esparcir de verdad, o el sharding no sirve.
    #[test]
    fn shards_spread_across_the_space() {
        let shards: std::collections::HashSet<String> = (0..500)
            .map(|i| key(&format!(r"E:\DCIM\DSC{i:05}.JPG"), 1700, 2048, 256)[..2].to_string())
            .collect();

        assert!(shards.len() > 100, "solo {} carpetas para 500 archivos", shards.len());
    }

    #[test]
    fn the_key_is_hex_and_full_length() {
        let k = key(P, 1700, 2048, 256);
        assert_eq!(k.len(), 64, "blake3 completo");
        assert!(k.chars().all(|c| c.is_ascii_hexdigit()));
    }
}

#[cfg(test)]
mod shape_tests {
    use super::*;

    /// Las dos formas del mismo archivo al mismo tamaño son dos imágenes
    /// distintas: cuadrada para la cuadrícula, entera para el visor. Si
    /// compartieran clave, la primera que se generase se serviría a las
    /// dos y el visor enseñaría un recorte cuadrado.
    #[test]
    fn la_forma_cambia_la_clave() {
        let path = Path::new(r"E:\DCIM\MOV001.MP4");
        let cuadrada = cache_key(path, 1700, 2048, 256, false);
        let entera = cache_key(path, 1700, 2048, 256, true);

        assert_ne!(cuadrada, entera);
    }
}

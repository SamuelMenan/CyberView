//! Qué cámara hizo estas fotos. `PLAN.md` §9.
//!
//! Al terminar el escaneo se lee el EXIF de los primeros archivos y se
//! deduce el modelo predominante, para que el panel diga "Sony DSC-H70"
//! en vez de "SD CARD". Veinte lecturas de cabecera es coste despreciable
//! por un detalle que hace mucho por la identidad del programa.
//!
//! # Por qué una muestra y no todos
//!
//! Porque leer 4.000 cabeceras desde un lector USB 2.0 son minutos, y la
//! respuesta no mejora: una tarjeta trae las fotos de una cámara. La
//! muestra está para el caso en que no —una tarjeta reutilizada, con
//! cuatro fotos viejas de otra— y por eso se cuenta el más frecuente en
//! vez de creerse el primero.
//!
//! # Y por qué se puede quedar sin respuesta
//!
//! `SPEC.md` §27: *do not fake hardware detection*. Si los veinte
//! archivos vienen sin EXIF —una tarjeta llena de capturas de pantalla,
//! o de vídeo— esto devuelve `None` y la interfaz sigue diciendo
//! `SD CARD`. Inventar un fabricante a partir de la etiqueta del volumen
//! sería exactamente lo que el SPEC prohíbe.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use crate::metadata::exif;

/// Cuántos archivos se miran. `PLAN.md` §9.
pub const SAMPLE_SIZE: usize = 20;

/// Read a small sample on insertion, independently of the library scan.
pub fn probe_card(root: &Path) -> Option<String> {
    let sample: Vec<PathBuf> = walkdir::WalkDir::new(root.join("DCIM"))
        .follow_links(false)
        .max_depth(5)
        .into_iter()
        .take(4096)
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_file() && worth_sampling(entry.path()))
        .take(SAMPLE_SIZE)
        .map(|entry| entry.into_path())
        .collect();
    deduce(&sample)
}

/// El modelo predominante entre los archivos dados.
///
/// Espera recibir ya la muestra, no la biblioteca entera: quien escanea
/// sabe cuáles son los primeros y los va guardando sobre la marcha.
pub fn deduce(sample: &[PathBuf]) -> Option<String> {
    let mut counts: HashMap<String, usize> = HashMap::new();

    for path in sample.iter().take(SAMPLE_SIZE) {
        let (make, model) = exif::camera_tags(path);
        if let Some(label) = label(make.as_deref(), model.as_deref()) {
            *counts.entry(label).or_insert(0) += 1;
        }
    }

    /* El más frecuente. Con empate gana el menor alfabéticamente, y no
     * el que llegó primero: con dos cámaras a la mitad exacta, el orden
     * de `walkdir` decidiría, y volver a escanear la misma tarjeta podría
     * dar otra respuesta. */
    counts
        .into_iter()
        .max_by(|(a_label, a_n), (b_label, b_n)| {
            a_n.cmp(b_n).then_with(|| b_label.cmp(a_label))
        })
        .map(|(label, _)| label)
}

/// Junta fabricante y modelo en lo que se enseña.
///
/// # El caso que obliga a pensar
///
/// Unas cámaras escriben `Make: SONY` + `Model: DSC-H70`, y ahí hay que
/// juntar los dos. Otras escriben `Make: Canon` + `Model: Canon EOS 5D`,
/// y juntarlos daría "Canon Canon EOS 5D". Así que si el modelo ya
/// empieza por el fabricante, el fabricante sobra.
///
/// Los dos vienen con espacios de relleno a menudo —el EXIF los alinea a
/// tamaño fijo— y algunas cámaras dejan el campo en blanco en vez de no
/// escribirlo.
pub(crate) fn label(make: Option<&str>, model: Option<&str>) -> Option<String> {
    let make = make.map(str::trim).filter(|s| !s.is_empty());
    let model = model.map(str::trim).filter(|s| !s.is_empty());

    match (make, model) {
        (Some(make), Some(model)) => {
            if model.to_lowercase().starts_with(&make.to_lowercase()) {
                Some(model.to_string())
            } else {
                Some(format!("{make} {model}"))
            }
        }
        /* Solo el modelo basta: "DSC-H70" dice más que "SONY" a secas.
         * Al revés no — un fabricante sin modelo es casi nada, pero es
         * más que nada, y es verdad. */
        (None, Some(model)) => Some(model.to_string()),
        (Some(make), None) => Some(make.to_string()),
        (None, None) => None,
    }
}

/// Si merece la pena mirar este archivo.
///
/// Solo imágenes: `kamadak-exif` no abre un MP4, así que muestrear
/// vídeos sería gastar veinte aperturas en no averiguar nada.
pub fn worth_sampling(path: &Path) -> bool {
    crate::media::formats::kind_for_path(path) == crate::media::formats::MediaKind::Image
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn make_and_model_join() {
        assert_eq!(label(Some("SONY"), Some("DSC-H70")), Some("SONY DSC-H70".into()));
    }

    /// El caso Canon: el modelo ya lleva el fabricante dentro.
    #[test]
    fn a_model_that_repeats_the_make_does_not_say_it_twice() {
        assert_eq!(label(Some("Canon"), Some("Canon EOS 5D")), Some("Canon EOS 5D".into()));
    }

    /// Y con otra caja de letras, que es como lo escriben de verdad.
    #[test]
    fn the_repetition_is_caught_whatever_the_case() {
        assert_eq!(label(Some("NIKON"), Some("Nikon D70")), Some("Nikon D70".into()));
    }

    /// El EXIF alinea a tamaño fijo y deja relleno.
    #[test]
    fn padding_is_trimmed() {
        assert_eq!(label(Some("SONY  "), Some("  DSC-H70 ")), Some("SONY DSC-H70".into()));
    }

    #[test]
    fn a_blank_field_counts_as_missing() {
        assert_eq!(label(Some("   "), Some("DSC-H70")), Some("DSC-H70".into()));
        assert_eq!(label(Some("SONY"), Some("")), Some("SONY".into()));
        assert_eq!(label(Some(" "), Some("  ")), None);
    }

    #[test]
    fn nothing_at_all_is_none() {
        assert_eq!(label(None, None), None);
    }

    /// Sin archivos que mirar no se inventa una cámara.
    #[test]
    fn an_empty_sample_deduces_nothing() {
        assert_eq!(deduce(&[]), None);
    }

    /// Ni con archivos que no existen: una tarjeta retirada a medias no
    /// debe producir un modelo.
    #[test]
    fn files_that_cannot_be_read_deduce_nothing() {
        let ghosts = vec![PathBuf::from("Z:\\no\\existe.jpg")];
        assert_eq!(deduce(&ghosts), None);
    }

    #[test]
    fn only_images_are_worth_sampling() {
        assert!(worth_sampling(Path::new("DSC01234.JPG")));
        assert!(!worth_sampling(Path::new("MOV001.MP4")));
        assert!(!worth_sampling(Path::new("notas.txt")));
    }
}

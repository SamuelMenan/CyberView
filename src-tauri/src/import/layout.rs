//! Dónde aterriza cada archivo.
//!
//! `PLAN.md` §10: plantilla `{year}/{month}/{type}` sobre
//! `Pictures/CyberView/`, con tokens configurables. La fecha sale del
//! EXIF con el mtime de respaldo, para que una foto de 2012 aterrice en
//! `2012/September/` y no en la carpeta de hoy.
//!
//! # Este módulo es una frontera de seguridad
//!
//! Los tokens se rellenan con datos que vienen **del archivo**: el modelo
//! de cámara sale del EXIF, que lo escribió un aparato ajeno. Un `Model`
//! con `..\..\Windows\System32` dentro convertiría una plantilla en una
//! ruta fuera del destino.
//!
//! Por eso cada valor pasa por [`sanitize`] antes de entrar en la ruta, y
//! el resultado es siempre **relativo**. Quien lo use lo une al destino
//! que eligió el usuario; no hay forma de que de aquí salga una raíz.

use std::path::{Component, Path, PathBuf};

use crate::media::formats::MediaKind;

/// `PLAN.md` §10.
pub const DEFAULT_TEMPLATE: &str = "{year}/{month}/{type}";

/// Los meses en inglés, como el resto del copy de la aplicación.
const MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

/// Caracteres que Windows no admite en un nombre de archivo, más los
/// separadores. Los separadores están aquí **a propósito**: un valor de
/// token no puede crear carpetas por su cuenta.
const FORBIDDEN: &[char] = &['<', '>', ':', '"', '/', '\\', '|', '?', '*'];

/// Nombres reservados por DOS que Windows sigue rechazando como nombre de
/// carpeta o archivo, con o sin extensión. Una cámara llamada "AUX" es
/// improbable; un archivo `NUL.JPG` en una tarjeta rara, no tanto.
const RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Lo que hace falta para rellenar una plantilla.
#[derive(Debug, Clone)]
pub struct LayoutContext {
    /// `YYYY-MM-DD`, del EXIF o del mtime. Ya resuelto por quien llama.
    pub year: u32,
    pub month: u32,
    pub day: u32,
    pub kind: MediaKind,
    /// Modelo de cámara, si se conoce.
    pub camera: Option<String>,
}

/// Convierte un valor de token en algo que puede ser un nombre de carpeta.
///
/// No se limita a quitar caracteres: si lo que queda no sirve como nombre
/// —vacío, solo puntos, un nombre reservado— devuelve `None` y quien
/// llama omite ese tramo. Devolver una cadena vacía crearía `2012//foto`,
/// que al normalizar se come un nivel sin que nadie lo note.
pub fn sanitize(value: &str) -> Option<String> {
    let cleaned: String = value
        .chars()
        .filter(|c| !FORBIDDEN.contains(c))
        // Los de control incluyen el NUL, que corta una ruta en seco en
        // las APIs de Win32.
        .filter(|c| !c.is_control())
        .collect();

    // Windows borra los espacios y puntos finales de un nombre al
    // crearlo, así que "foto." y "foto" acabarían en el mismo sitio. Se
    // quitan aquí para que el plan diga la verdad sobre el destino.
    let trimmed = cleaned.trim().trim_end_matches('.').trim();

    if trimmed.is_empty() {
        return None;
    }

    // "." y ".." desaparecen por completo con el trim de puntos, pero un
    // nombre reservado sobrevive intacto.
    let stem = trimmed.split('.').next().unwrap_or(trimmed);
    if RESERVED.iter().any(|r| r.eq_ignore_ascii_case(stem)) {
        return None;
    }

    Some(trimmed.to_string())
}

/// Construye la subruta **relativa** de un archivo.
///
/// Un tramo cuyo token no deja nada utilizable se omite entero, en vez de
/// quedar como carpeta vacía o como el literal `{camera}`.
pub fn render(template: &str, ctx: &LayoutContext) -> PathBuf {
    let mut path = PathBuf::new();

    for segment in split_name(template).0.split('/').filter(|s| !s.trim().is_empty()) {
        if let Some(rendered) = render_segment(segment, ctx) {
            path.push(rendered);
        }
    }

    path
}

/// Si el último tramo lleva `{name}`, no es una carpeta: es cómo se llamará
/// el archivo.
fn split_name(template: &str) -> (&str, Option<&str>) {
    let (folders, last) = template.rsplit_once('/').unwrap_or(("", template));
    if last.contains("{name}") { (folders, Some(last)) } else { (template, None) }
}

/// Con qué nombre se guarda. El de la cámara, salvo que la plantilla diga otro
/// y haya una fecha con la que hacerlo.
pub fn render_name(template: &str, ctx: &LayoutContext, dated: bool, file_name: &str) -> String {
    match split_name(template).1 {
        Some(pattern) if dated => {
            render_segment(&pattern.replace("{name}", file_name), ctx).unwrap_or_else(|| file_name.to_string())
        }
        _ => file_name.to_string(),
    }
}

fn render_segment(segment: &str, ctx: &LayoutContext) -> Option<String> {
    /* El rango se comprueba, no se recorta. Con `saturating_sub` el mes
     * 0 daría índice 0 y una fecha inválida aterrizaría en "January",
     * disfrazada de dato bueno. */
    let month_name = match ctx.month {
        1..=12 => MONTHS[(ctx.month - 1) as usize],
        _ => "Unknown",
    };

    let replaced = segment
        .replace("{year}", &format!("{:04}", ctx.year))
        .replace("{month_num}", &format!("{:02}", ctx.month))
        .replace("{month}", month_name)
        .replace("{day}", &format!("{:02}", ctx.day))
        .replace(
            "{date}",
            &format!("{:04}-{:02}-{:02}", ctx.year, ctx.month, ctx.day),
        )
        .replace("{type}", kind_folder(ctx.kind))
        .replace("{camera}", ctx.camera.as_deref().unwrap_or(""));

    sanitize(&replaced)
}

fn kind_folder(kind: MediaKind) -> &'static str {
    match kind {
        MediaKind::Video => "Videos",
        // Lo no soportado no llega hasta aquí, pero si llegara, una foto
        // es la suposición menos dañina.
        MediaKind::Image | MediaKind::Unsupported => "Photos",
    }
}

/// Hasta dónde se busca un hueco para KEEP BOTH antes de rendirse.
pub const MAX_KEEP_BOTH: u32 = 999;

/// La convención de Windows para "conservar los dos": `DSC01234 (2).JPG`.
///
/// Empieza en 2 porque el original es implícitamente el 1, que es lo que
/// hace el Explorador.
pub fn keep_both_name(file_name: &str, attempt: u32) -> String {
    let (stem, ext) = match file_name.rfind('.') {
        Some(dot) if dot > 0 => (&file_name[..dot], &file_name[dot..]),
        _ => (file_name, ""),
    };

    format!("{stem} ({attempt}){ext}")
}

/// Comprueba que una ruta relativa no se sale de su raíz.
///
/// Es un cinturón sobre los tirantes de [`sanitize`]: aunque un token
/// consiguiera colar un `..`, esto lo detendría. Se llama justo antes de
/// devolver un plan, porque una sola ruta escapada bastaría para escribir
/// donde no se debe.
pub fn is_contained(relative: &Path) -> bool {
    relative
        .components()
        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ctx() -> LayoutContext {
        LayoutContext {
            year: 2012,
            month: 9,
            day: 14,
            kind: MediaKind::Image,
            camera: Some("DSC-H70".to_string()),
        }
    }

    #[test]
    fn the_default_template_files_by_year_and_month() {
        let path = render(DEFAULT_TEMPLATE, &ctx());
        assert_eq!(path, PathBuf::from("2012").join("September").join("Photos"));
    }

    /// La razón de usar la fecha del EXIF: una foto de 2012 va a 2012, no
    /// a la carpeta de hoy.
    #[test]
    fn every_token_renders() {
        let c = ctx();
        assert_eq!(render("{year}", &c), PathBuf::from("2012"));
        assert_eq!(render("{month}", &c), PathBuf::from("September"));
        assert_eq!(render("{month_num}", &c), PathBuf::from("09"));
        assert_eq!(render("{day}", &c), PathBuf::from("14"));
        assert_eq!(render("{date}", &c), PathBuf::from("2012-09-14"));
        assert_eq!(render("{camera}", &c), PathBuf::from("DSC-H70"));
        assert_eq!(render("{type}", &c), PathBuf::from("Photos"));
    }

    #[test]
    fn videos_and_photos_split() {
        let mut c = ctx();
        c.kind = MediaKind::Video;
        assert_eq!(render("{type}", &c), PathBuf::from("Videos"));
    }

    /// El ataque que justifica el módulo: el modelo lo escribió un
    /// aparato ajeno y podría traer separadores dentro.
    #[test]
    fn a_camera_name_cannot_escape_the_destination() {
        let mut c = ctx();
        for evil in [
            r"..\..\Windows\System32",
            "../../etc",
            r"C:\Windows",
            "a/b/c",
            r"a\b\c",
        ] {
            c.camera = Some(evil.to_string());
            let path = render("{year}/{camera}", &c);

            assert!(is_contained(&path), "{evil} escapó: {path:?}");
            assert!(
                path.components().count() <= 2,
                "{evil} creó niveles de más: {path:?}"
            );
        }
    }

    #[test]
    fn forbidden_characters_are_stripped() {
        assert_eq!(sanitize(r#"a<b>c:d"e|f?g*h"#).as_deref(), Some("abcdefgh"));
        assert_eq!(sanitize("foto\0oculta").as_deref(), Some("fotooculta"));
    }

    /// Windows se come los puntos y espacios finales al crear el nombre,
    /// así que el plan mentiría sobre el destino si no se quitan aquí.
    #[test]
    fn trailing_dots_and_spaces_are_removed() {
        assert_eq!(sanitize("foto.").as_deref(), Some("foto"));
        assert_eq!(sanitize("foto   ").as_deref(), Some("foto"));
        assert_eq!(sanitize("  foto..  ").as_deref(), Some("foto"));
    }

    /// Un nombre reservado de DOS no se puede crear, ni con extensión.
    #[test]
    fn reserved_device_names_are_refused() {
        for name in ["CON", "con", "NUL", "aux", "COM1", "LPT9", "NUL.JPG", "con.txt"] {
            assert_eq!(sanitize(name), None, "{name}");
        }
        // Pero un nombre que solo los contiene sí vale.
        assert!(sanitize("CONCIERTO").is_some());
        assert!(sanitize("NULO").is_some());
    }

    /// Devolver "" crearía `2012//foto`, que al normalizar se come un
    /// nivel sin que nadie lo note. Por eso es `None` y el tramo se omite.
    #[test]
    fn a_value_that_sanitizes_to_nothing_is_none() {
        for empty in ["", "   ", "...", "///", "<>", "..", "."] {
            assert_eq!(sanitize(empty), None, "{empty:?}");
        }
    }

    /// Sin cámara conocida, el tramo desaparece en vez de dejar una
    /// carpeta vacía o el literal `{camera}`.
    #[test]
    fn an_unknown_camera_drops_its_segment() {
        let mut c = ctx();
        c.camera = None;

        let path = render("{year}/{camera}/{type}", &c);
        assert_eq!(path, PathBuf::from("2012").join("Photos"));
    }

    #[test]
    fn a_month_out_of_range_does_not_panic() {
        let mut c = ctx();
        c.month = 0;
        assert_eq!(render("{month}", &c), PathBuf::from("Unknown"));

        c.month = 13;
        assert_eq!(render("{month}", &c), PathBuf::from("Unknown"));
    }

    #[test]
    fn keep_both_follows_the_windows_convention() {
        assert_eq!(keep_both_name("DSC01234.JPG", 2), "DSC01234 (2).JPG");
        assert_eq!(keep_both_name("DSC01234.JPG", 3), "DSC01234 (3).JPG");
    }

    #[test]
    fn keep_both_handles_odd_names() {
        assert_eq!(keep_both_name("sin-extension", 2), "sin-extension (2)");
        assert_eq!(keep_both_name(".oculto", 2), ".oculto (2)");
        assert_eq!(keep_both_name("a.b.c.JPG", 2), "a.b.c (2).JPG");
    }

    #[test]
    fn containment_rejects_anything_that_climbs() {
        assert!(is_contained(Path::new("2012/September/Photos")));
        assert!(!is_contained(Path::new("../fuera")));
        assert!(!is_contained(Path::new(r"C:\Windows")));
        assert!(!is_contained(Path::new("/etc")));
    }

    /// Una plantilla con tramos vacíos o raros no produce una ruta rara.
    #[test]
    fn a_messy_template_still_yields_a_clean_path() {
        let c = ctx();
        assert_eq!(render("//{year}///{type}//", &c), PathBuf::from("2012").join("Photos"));
        assert_eq!(render("", &c), PathBuf::from(""));
        assert!(is_contained(&render("{year}/{camera}/{type}", &c)));
    }

    #[test]
    fn a_name_can_carry_its_date() {
        let c = ctx();
        let template = "{year}/{date} {name}";
        let day = format!("{:04}-{:02}-{:02}", c.year, c.month, c.day);
        assert_eq!(render(template, &c), PathBuf::from("2012"));
        assert_eq!(render_name(template, &c, true, "DSC1.JPG"), format!("{day} DSC1.JPG"));
        /* Sin fecha conocida, el suyo: `1970-01-01` sería mentira. */
        assert_eq!(render_name(template, &c, false, "DSC1.JPG"), "DSC1.JPG");
        assert_eq!(render_name("{year}/{type}", &c, true, "DSC1.JPG"), "DSC1.JPG");
        assert_eq!(render("{date} {name}", &c), PathBuf::new());
    }
}

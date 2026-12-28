//! El único punto por el que un fallo llega al usuario.
//!
//! Regla de AGENTS.md: nunca sale hacia la interfaz un `ENOENT`, un
//! `EACCES`, un `HRESULT` ni el mensaje de un panic. Todo error cruza por
//! aquí y sale como una frase en inglés, con la voz del SPEC §28
//! ("CyberView couldn't access this folder.").
//!
//! Tres capas, y que sean tres es deliberado:
//!
//! | | Qué es | Quién lo ve |
//! |---|---|---|
//! | [`CvError::code`] | cadena estable de máquina | el frontend |
//! | [`CvError::message`] | la frase en inglés | el usuario |
//! | [`CvError::detail`] | el texto crudo del sistema | solo el log |
//!
//! `detail` **no se serializa**. Es lo que hace que la garantía sea
//! estructural y no una promesa: aunque alguien haga `invoke()` y vuelque
//! el error entero en pantalla, no hay nada crudo que volcar.
//!
//! El `code` existe porque `scan:error` viaja como `{scan_id, path, code}`
//! —una entrada por archivo ilegible, y mandar la frase entera miles de
//! veces sería absurdo— y porque es el punto de anclaje para traducir:
//! cuando llegue el español, el frontend mapea `code` contra `strings.ts`
//! y `message` se queda como reserva.
//!
//! Los mensajes **no llevan la ruta dentro**. La ruta viaja por su lado
//! (`scan:error` la lleva en su propio campo) y así una ruta larga o con
//! kanji no puede romper la frase ni colarse donde no cabe.

use std::io;
use std::path::PathBuf;

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

/// Códigos crudos de Windows que `io::ErrorKind` todavía no distingue.
/// Se miran antes que el `kind()` porque son más específicos.
const ERROR_NOT_READY: i32 = 21; // unidad presente, medio ilegible
const ERROR_DISK_FULL: i32 = 112;
const ERROR_HANDLE_DISK_FULL: i32 = 39;

/// Las otras formas que tiene Windows de decir "ya no está": la unidad se
/// desconectó, el medio se expulsó o el lector desapareció.
const ERRORS_DEVICE_GONE: [i32; 6] = [ERROR_NOT_READY, 55, 433, 1112, 1167, 1617];

pub type CvResult<T> = Result<T, CvError>;

#[derive(Debug, thiserror::Error)]
pub enum CvError {
    #[error("CyberView couldn't access this folder. Check its permissions or choose another one.")]
    AccessDenied { path: PathBuf, detail: Option<String> },

    #[error("CyberView couldn't find this file or folder. It may have been moved: choose it again.")]
    NotFound { path: PathBuf, detail: Option<String> },

    #[error("This location isn't a folder. Choose a folder instead.")]
    NotADirectory { path: PathBuf },

    /// La tarjeta se retiró a media operación (riesgo 5 del PLAN).
    #[error("The memory card was removed. Put it back in and try again.")]
    DeviceUnavailable { path: PathBuf, detail: Option<String> },

    #[error("There isn't enough space left on the destination drive. Free some space or choose another folder.")]
    DiskFull { path: PathBuf, detail: Option<String> },

    #[error("CyberView couldn't read this file.")]
    Unreadable { path: PathBuf, detail: Option<String> },

    #[error("CyberView doesn't support this file format.")]
    UnsupportedFormat { path: PathBuf },

    /// El destino elegido es la propia tarjeta, o la carpeta de la que se
    /// está leyendo. Ver `import::guard`.
    #[error("CyberView never writes to the source. Choose a folder somewhere else.")]
    DestinationIsSource { path: PathBuf },

    /// Lo pidió el usuario. No es un fallo y no se cuenta como tal, pero
    /// viaja por `Err` porque corta igual que uno.
    #[error("The operation was cancelled.")]
    Cancelled,

    /// Último recurso. Existe para que ninguna ruta de código tenga
    /// excusa para devolver el error del sistema tal cual.
    #[error("Something went wrong inside CyberView. Try again.")]
    Unexpected { detail: Option<String> },
}

impl CvError {
    /// Cadena estable. **No se renombra**: viaja en eventos y el frontend
    /// la usa de clave.
    pub fn code(&self) -> &'static str {
        match self {
            Self::AccessDenied { .. } => "access-denied",
            Self::NotFound { .. } => "not-found",
            Self::NotADirectory { .. } => "not-a-directory",
            Self::DeviceUnavailable { .. } => "device-unavailable",
            Self::DiskFull { .. } => "disk-full",
            Self::Unreadable { .. } => "unreadable",
            Self::UnsupportedFormat { .. } => "unsupported-format",
            Self::DestinationIsSource { .. } => "destination-is-source",
            Self::Cancelled => "cancelled",
            Self::Unexpected { .. } => "unexpected",
        }
    }

    /// La frase para el usuario. Es el `Display` de `thiserror`, así que
    /// la fuente del mensaje es una sola: el atributo de cada variante.
    pub fn message(&self) -> String {
        self.to_string()
    }

    /// La ruta implicada, si la hay. Para `scan:error` y el log, nunca
    /// para incrustarla en la frase.
    pub fn path(&self) -> Option<&PathBuf> {
        match self {
            Self::AccessDenied { path, .. }
            | Self::NotFound { path, .. }
            | Self::NotADirectory { path }
            | Self::DeviceUnavailable { path, .. }
            | Self::DiskFull { path, .. }
            | Self::Unreadable { path, .. }
            | Self::DestinationIsSource { path }
            | Self::UnsupportedFormat { path } => Some(path),
            Self::Cancelled | Self::Unexpected { .. } => None,
        }
    }

    /// El texto del sistema, para el log y Tools → Diagnostics. Jamás
    /// para la interfaz — y no se serializa, así que no puede llegar.
    pub fn detail(&self) -> Option<&str> {
        match self {
            Self::AccessDenied { detail, .. }
            | Self::NotFound { detail, .. }
            | Self::DeviceUnavailable { detail, .. }
            | Self::DiskFull { detail, .. }
            | Self::Unreadable { detail, .. }
            | Self::Unexpected { detail } => detail.as_deref(),
            Self::NotADirectory { .. }
            | Self::UnsupportedFormat { .. }
            | Self::DestinationIsSource { .. }
            | Self::Cancelled => None,
        }
    }

    /// El caballo de batalla: traduce un error de IO junto a su ruta.
    ///
    /// `io::Error` no sabe sobre qué ruta falló, así que la recibe aparte.
    /// Esta es la única puerta por la que un error del sistema entra al
    /// programa; si aparece una segunda, la garantía deja de valer.
    pub fn from_io(path: impl Into<PathBuf>, err: &io::Error) -> Self {
        let path = path.into();
        let detail = Some(err.to_string());

        match err.raw_os_error() {
            Some(code) if ERRORS_DEVICE_GONE.contains(&code) => {
                return Self::DeviceUnavailable { path, detail }
            }
            Some(ERROR_DISK_FULL | ERROR_HANDLE_DISK_FULL) => return Self::DiskFull { path, detail },
            _ => {}
        }

        match err.kind() {
            io::ErrorKind::PermissionDenied => Self::AccessDenied { path, detail },
            io::ErrorKind::NotFound => Self::NotFound { path, detail },
            _ => Self::Unreadable { path, detail },
        }
    }
}

/// Lo que cruza el IPC: `{code, message}` y nada más.
///
/// Se escribe a mano en vez de derivarlo porque lo que importa aquí es lo
/// que **no** sale. Un `#[derive(Serialize)]` sobre el enum publicaría
/// `detail` y las rutas en cuanto alguien añadiera una variante.
impl Serialize for CvError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut state = serializer.serialize_struct("CvError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.message())?;
        state.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all_variants() -> Vec<CvError> {
        let p = PathBuf::from(r"E:\DCIM\100MSDCF");
        let d = Some("Access is denied. (os error 5)".to_string());
        vec![
            CvError::AccessDenied { path: p.clone(), detail: d.clone() },
            CvError::NotFound { path: p.clone(), detail: d.clone() },
            CvError::NotADirectory { path: p.clone() },
            CvError::DeviceUnavailable { path: p.clone(), detail: d.clone() },
            CvError::DiskFull { path: p.clone(), detail: d.clone() },
            CvError::Unreadable { path: p.clone(), detail: d.clone() },
            CvError::UnsupportedFormat { path: p.clone() },
            CvError::DestinationIsSource { path: p },
            CvError::Cancelled,
            CvError::Unexpected { detail: d },
        ]
    }

    /// La prueba que justifica el módulo: nada crudo llega al usuario.
    #[test]
    fn no_variant_leaks_system_noise() {
        const FORBIDDEN: [&str; 7] =
            ["os error", "ENOENT", "EACCES", "HRESULT", "panicked", "unwrap", "DCIM"];

        for err in all_variants() {
            let json = serde_json::to_string(&err).unwrap();
            for needle in FORBIDDEN {
                assert!(!json.contains(needle), "{} se cuela en {}", needle, err.code());
            }
        }
    }

    #[test]
    fn serializes_only_code_and_message() {
        let err = CvError::AccessDenied {
            path: PathBuf::from(r"E:\DCIM"),
            detail: Some("Access is denied. (os error 5)".into()),
        };
        let json: serde_json::Value = serde_json::to_value(&err).unwrap();

        assert_eq!(json["code"], "access-denied");
        assert_eq!(json["message"], err.message());
        assert_eq!(json.as_object().unwrap().len(), 2, "solo code y message");
    }

    #[test]
    fn messages_are_human_sentences() {
        for err in all_variants() {
            let m = err.message();
            assert!(m.ends_with('.'), "{} no acaba en punto", err.code());
            assert!(
                m.chars().next().unwrap().is_uppercase(),
                "{} no empieza en mayúscula",
                err.code()
            );
        }
    }

    #[test]
    fn codes_are_unique() {
        let mut codes: Vec<&str> = all_variants().iter().map(|e| e.code()).collect();
        let total = codes.len();
        codes.sort_unstable();
        codes.dedup();
        assert_eq!(codes.len(), total, "hay códigos repetidos");
    }

    #[test]
    fn io_kinds_map_to_the_right_variant() {
        let p = PathBuf::from(r"E:\DCIM");
        let cases = [
            (io::ErrorKind::PermissionDenied, "access-denied"),
            (io::ErrorKind::NotFound, "not-found"),
            (io::ErrorKind::InvalidData, "unreadable"),
            (io::ErrorKind::UnexpectedEof, "unreadable"),
        ];
        for (kind, expected) in cases {
            let err = CvError::from_io(&p, &io::Error::new(kind, "boom"));
            assert_eq!(err.code(), expected, "{:?}", kind);
        }
    }

    /// Los dos códigos de Windows ganan al `kind()`, que para ambos es
    /// genérico y los mandaría a `unreadable`.
    #[test]
    fn windows_raw_codes_win_over_kind() {
        let p = PathBuf::from(r"E:\DCIM");
        let not_ready = CvError::from_io(&p, &io::Error::from_raw_os_error(ERROR_NOT_READY));
        let disk_full = CvError::from_io(&p, &io::Error::from_raw_os_error(ERROR_DISK_FULL));

        assert_eq!(not_ready.code(), "device-unavailable");
        for code in ERRORS_DEVICE_GONE {
            let gone = CvError::from_io(&p, &io::Error::from_raw_os_error(code));
            assert_eq!(gone.code(), "device-unavailable", "{code}");
        }
        assert_eq!(disk_full.code(), "disk-full");
    }

    /// El detalle se conserva para el log aunque no se serialice.
    #[test]
    fn detail_survives_for_the_log_but_not_for_the_wire() {
        let err = CvError::from_io(
            PathBuf::from(r"E:\DCIM"),
            &io::Error::new(io::ErrorKind::PermissionDenied, "Access is denied. (os error 5)"),
        );
        assert!(err.detail().unwrap().contains("os error 5"));
        assert!(!serde_json::to_string(&err).unwrap().contains("os error 5"));
    }

    #[test]
    fn path_travels_apart_from_the_message() {
        let p = PathBuf::from(r"E:\DCIM\100MSDCF");
        let err = CvError::from_io(&p, &io::Error::from(io::ErrorKind::PermissionDenied));
        assert_eq!(err.path(), Some(&p));
        assert!(!err.message().contains("DCIM"));
    }
}

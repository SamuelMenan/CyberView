//! Qué unidades hay montadas, y cuál de ellas parece una cámara.
//!
//! `PLAN.md` §6: `sysinfo` da la lista, el punto de montaje, la etiqueta,
//! el espacio y el flag de extraíble. Lo que `sysinfo` no sabe —y es lo
//! único que de verdad importa aquí— es si esa unidad trae fotos, y eso
//! se responde mirando si hay una carpeta `DCIM` en la raíz.
//!
//! # No se adivina hardware
//!
//! `SPEC.md` §27 lo dice dos veces y las dos van en serio: *do not assume
//! every removable drive is a camera*, y *do not fake hardware
//! detection*. De ahí que aquí no haya ninguna heurística sobre la
//! etiqueta del volumen: un pendrive llamado `SONY` no es una cámara, y
//! una cámara cuya tarjeta se formateó en un PC se llama `SIN ETIQUETA`.
//! Lo que se publica es lo que se sabe: el punto de montaje, la etiqueta
//! si la hay, y si existe `DCIM`. El modelo de la cámara sale del EXIF
//! después de escanear, o no sale.
//!
//! # El `DCIM` solo se busca en lo extraíble
//!
//! Comprobar una carpeta son dos syscalls, pero hacerlo sobre cada disco
//! fijo del equipo cada dos segundos no tiene ningún sentido: nadie mete
//! una tarjeta en un `C:`. Sobre una unidad fija el campo vale `false`
//! sin haber mirado, que es distinto de "se miró y no había" solo en un
//! caso que no existe.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::filesystem::paths;
use sysinfo::Disks;

/// La carpeta que escribe toda cámara que cumple DCF.
const DCIM: &str = "DCIM";

/// Una unidad montada, tal y como la ve el usuario.
///
/// `PartialEq` no es decoración: el sondeo de `PLAN.md` §6 emite
/// `drives:changed` **solo cuando el conjunto cambia**, y esa comparación
/// es esta. Por eso el espacio disponible entra en la igualdad — si una
/// copia está llenando la tarjeta, el medidor tiene que moverse.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    /// La raíz montada: `E:\` en Windows. Es también el identificador:
    /// dos unidades no comparten punto de montaje.
    pub mount: PathBuf,

    /// La etiqueta del volumen. `None` si está vacía, para que la interfaz
    /// pueda caer a `SD CARD` en vez de enseñar una cadena vacía.
    pub label: Option<String>,

    pub total: u64,
    pub available: u64,
    pub removable: bool,

    /// Hay una carpeta `DCIM` en la raíz. Solo se mira en lo extraíble.
    pub has_dcim: bool,
}

impl Drive {
    /// Lo que la interfaz llama una tarjeta: extraíble y con fotos.
    pub fn is_camera_card(&self) -> bool {
        self.removable && self.has_dcim
    }
}

/// Las unidades montadas ahora mismo, ordenadas por punto de montaje.
///
/// El orden es fijo a propósito: `sysinfo` no promete ninguno, y sin
/// ordenar, dos lecturas del mismo conjunto podrían salir permutadas y
/// hacer que el sondeo emitiera un cambio que no hubo.
pub fn list() -> Vec<Drive> {
    let disks = Disks::new_with_refreshed_list();

    let mut drives: Vec<Drive> = disks
        .list()
        .iter()
        .map(|disk| {
            describe(
                disk.mount_point(),
                &disk.name().to_string_lossy(),
                disk.total_space(),
                disk.available_space(),
                disk.is_removable(),
            )
        })
        .collect();

    drives.sort_by(|a, b| a.mount.cmp(&b.mount));
    drives
}

/// Lo que queda libre en el disco donde caería `path`, exista o no todavía.
/// `None` si no es un disco de la lista: una carpeta de red, por ejemplo.
pub fn free_space(path: &Path) -> Option<u64> {
    space_on(&list(), path)
}

fn space_on(drives: &[Drive], path: &Path) -> Option<u64> {
    let volume = paths::volume(&paths::resolve(path))?;
    drives
        .iter()
        .find(|drive| paths::volume(&paths::resolve(&drive.mount)).as_ref() == Some(&volume))
        .map(|drive| drive.available)
}

/// Construye la entrada, mirando el `DCIM` si toca.
///
/// Separada de [`list`] porque `list` lee los discos de verdad y no se
/// puede probar: esta sí, contra una carpeta temporal.
fn describe(mount: &Path, label: &str, total: u64, available: u64, removable: bool) -> Drive {
    let trimmed = label.trim();

    Drive {
        mount: mount.to_path_buf(),
        label: if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        },
        total,
        available,
        removable,
        has_dcim: removable && has_dcim(mount),
    }
}

/// ¿Hay un `DCIM` en la raíz?
///
/// En Windows el sistema de archivos no distingue mayúsculas, así que
/// esto encuentra igual `DCIM` que `dcim`, que es como lo escriben
/// algunas cámaras. Un error de lectura —la unidad se retiró entre la
/// lista y esta comprobación, que es un segundo perfectamente posible—
/// se lee como "no hay", nunca como un fallo: quedarse sin panel es
/// mejor que quedarse sin programa.
fn has_dcim(mount: &Path) -> bool {
    mount.join(DCIM).is_dir()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempRoot;

    #[test]
    fn free_space_is_that_of_the_disk_the_folder_would_be_on() {
        let fx = TempRoot::new("space");
        let root = fx.path().canonicalize().unwrap();
        let mount = root.ancestors().last().unwrap().to_path_buf();
        let ours = Drive { available: 42, ..describe(&mount, "", 100, 42, false) };
        let other = describe(Path::new(r"\\?\Q:\"), "", 100, 7, false);

        assert_eq!(space_on(&[other.clone(), ours], &fx.path().join("aún/no/existe")), Some(42));
        assert_eq!(space_on(&[other], fx.path()), None);
    }

    #[test]
    fn listing_the_real_disks_does_not_panic() {
        // No se afirma nada sobre el contenido: la máquina que ejecuta
        // esto puede tener una unidad o nueve. Lo que se prueba es que
        // preguntar no tumba el programa.
        let _ = list();
    }

    #[test]
    fn the_real_disks_come_back_sorted() {
        let drives = list();
        let mut sorted = drives.clone();
        sorted.sort_by(|a, b| a.mount.cmp(&b.mount));
        assert_eq!(drives, sorted);
    }

    #[test]
    fn a_removable_drive_with_dcim_is_a_camera_card() {
        let fx = TempRoot::new("drives");
        std::fs::create_dir(fx.path().join(DCIM)).unwrap();

        let drive = describe(fx.path(), "CAM", 100, 50, true);

        assert!(drive.has_dcim);
        assert!(drive.is_camera_card());
    }

    #[test]
    fn a_removable_drive_without_dcim_is_not_a_camera_card() {
        let fx = TempRoot::new("drives");

        let drive = describe(fx.path(), "USB", 100, 50, true);

        assert!(!drive.has_dcim);
        assert!(!drive.is_camera_card());
    }

    /// El disco del sistema tiene carpetas de fotos y no es una tarjeta.
    /// Ni siquiera se mira: el `DCIM` solo se busca en lo extraíble.
    #[test]
    fn a_fixed_drive_is_never_a_camera_card_even_with_dcim() {
        let fx = TempRoot::new("drives");
        std::fs::create_dir(fx.path().join(DCIM)).unwrap();

        let drive = describe(fx.path(), "Windows", 100, 50, false);

        assert!(!drive.has_dcim);
        assert!(!drive.is_camera_card());
    }

    #[test]
    fn an_empty_label_is_none_not_an_empty_string() {
        let fx = TempRoot::new("drives");

        assert_eq!(describe(fx.path(), "", 1, 1, true).label, None);
        assert_eq!(describe(fx.path(), "   ", 1, 1, true).label, None);
        assert_eq!(
            describe(fx.path(), " CAM ", 1, 1, true).label,
            Some("CAM".to_string())
        );
    }

    /// La igualdad es lo que decide si se emite `drives:changed`. Si el
    /// espacio disponible no contara, el medidor se quedaría congelado
    /// mientras la tarjeta se llena.
    #[test]
    fn free_space_counts_as_a_change() {
        let fx = TempRoot::new("drives");

        let before = describe(fx.path(), "CAM", 100, 50, true);
        let after = describe(fx.path(), "CAM", 100, 49, true);

        assert_ne!(before, after);
    }

    #[test]
    fn the_same_drive_twice_is_not_a_change() {
        let fx = TempRoot::new("drives");

        assert_eq!(
            describe(fx.path(), "CAM", 100, 50, true),
            describe(fx.path(), "CAM", 100, 50, true)
        );
    }
}

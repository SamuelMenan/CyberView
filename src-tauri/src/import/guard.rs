//! El destino no puede ser la tarjeta.
//!
//! `CLAUDE.md`: el origen es de solo lectura. Que ninguna función reciba
//! una ruta de origen para escribir no basta: si el usuario elige como
//! destino una carpeta **de la propia tarjeta**, las mismas funciones que
//! escriben en el destino escriben en ella. Esto es lo que lo impide.
//!
//! Dos reglas:
//!
//! 1. Si un origen está en una unidad extraíble, **toda** esa unidad queda
//!    prohibida, no solo sus carpetas.
//! 2. En cualquier unidad, ningún archivo puede aterrizar en una carpeta de
//!    la que se está leyendo. Es lo que evita reemplazar un original
//!    consigo mismo al importar desde el disco duro.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::error::{CvError, CvResult};
use crate::filesystem::paths;
use crate::import::planner::ImportPlan;

pub struct SourceGuard {
    card_volumes: HashSet<String>,
    folders: HashSet<String>,
}

impl SourceGuard {
    /// `removable` son los puntos de montaje extraíbles. Llegan de fuera
    /// para que la regla se pueda probar sin una tarjeta.
    pub fn new<'a>(sources: impl Iterator<Item = &'a Path>, removable: &[PathBuf]) -> Self {
        let removable: HashSet<String> = removable
            .iter()
            .filter_map(|mount| paths::volume(&paths::resolve(mount)))
            .collect();

        // Miles de archivos, decenas de carpetas: se resuelve una vez cada una.
        let parents: HashSet<&Path> = sources.filter_map(Path::parent).collect();

        let mut guard = Self { card_volumes: HashSet::new(), folders: HashSet::new() };
        for parent in parents {
            let real = paths::resolve(parent);
            if let Some(volume) = paths::volume(&real).filter(|v| removable.contains(v)) {
                guard.card_volumes.insert(volume);
            }
            guard.folders.insert(paths::key(&real));
        }
        guard
    }

    pub fn check(&self, plan: &ImportPlan) -> CvResult<()> {
        self.check_folder(&plan.destination_root, false)?;

        let targets: HashSet<&Path> =
            plan.entries.iter().filter_map(|e| e.destination.parent()).collect();
        targets.into_iter().try_for_each(|folder| self.check_folder(folder, true))
    }

    fn check_folder(&self, folder: &Path, receives_files: bool) -> CvResult<()> {
        let real = paths::resolve(folder);
        let on_card = paths::volume(&real).is_some_and(|v| self.card_volumes.contains(&v));
        let over_source = receives_files && self.folders.contains(&paths::key(&real));

        if on_card || over_source {
            return Err(CvError::DestinationIsSource { path: folder.to_path_buf() });
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::import::planner;
    use crate::test_support::TempRoot;

    fn check(source: &Path, dest: &Path, template: &str, removable: &[PathBuf]) -> CvResult<()> {
        let plan = planner::plan(&[source.to_path_buf()], dest, template, "plan-0".into(), &mut ())?;
        SourceGuard::new([source].into_iter(), removable).check(&plan)
    }

    /// El fallo C1 de la auditoría: la importación escribía en la tarjeta.
    #[test]
    fn nothing_can_be_imported_anywhere_on_the_card() {
        let fx = TempRoot::new("guard");
        let source = fx.file("card/DCIM/DSC1.JPG", b"foto");
        // La unidad de la carpeta temporal hace de tarjeta.
        let card = [fx.path().to_path_buf()];

        for dest in ["card", "card/otra", "fuera-pero-misma-unidad"] {
            let error = check(&source, &fx.path().join(dest), "{year}", &card).unwrap_err();
            assert_eq!(error.code(), "destination-is-source", "{dest}");
        }
    }

    #[test]
    fn a_fixed_drive_can_import_into_itself() {
        let fx = TempRoot::new("guard");
        let source = fx.file("fotos/DSC1.JPG", b"foto");

        assert!(check(&source, &fx.path().join("fotos/CyberView"), "{year}", &[]).is_ok());
    }

    /// Destino igual al origen: REPLACE escribiría sobre el original.
    #[test]
    fn a_file_never_lands_in_the_folder_it_comes_from() {
        let fx = TempRoot::new("guard");
        let source = fx.file("Photos/DSC1.JPG", b"foto");

        assert!(check(&source, fx.path(), "{type}", &[]).is_err());
        // Y la caja no sirve para esquivarlo.
        let shouting = PathBuf::from(fx.path().to_string_lossy().to_uppercase());
        assert!(check(&source, &shouting, "{type}", &[]).is_err());
    }
}

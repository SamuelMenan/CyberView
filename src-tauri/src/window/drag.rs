//! Arrastrar archivos fuera de la ventana: a una carpeta, a un correo.
//!
//! Solo se ofrece COPIAR. Es lo que impide que el Explorador mueva las fotos,
//! que es lo que hace por su cuenta entre carpetas del mismo disco.

use std::path::PathBuf;

use crate::error::{CvError, CvResult};

fn failed(detail: impl ToString) -> CvError {
    CvError::Unexpected { detail: Some(format!("arrastrar: {}", detail.to_string())) }
}

/// Hasta cuándo dura el arrastre.
///
/// La de Windows no vale aquí: pregunta por el botón al hilo de la ventana, y
/// quien lo vio pulsar fue el proceso de la página. Esta mira el ratón.
#[cfg(windows)]
#[windows::core::implement(windows::Win32::System::Ole::IDropSource)]
struct Held;

#[cfg(windows)]
impl windows::Win32::System::Ole::IDropSource_Impl for Held_Impl {
    fn QueryContinueDrag(
        &self,
        escape: windows::core::BOOL,
        _keys: windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS,
    ) -> windows::core::HRESULT {
        use windows::Win32::Foundation::{DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, S_OK};
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};

        /* Los dos: con los botones cambiados, el principal es el derecho. */
        // SAFETY: solo consulta el estado del ratón.
        let held = [VK_LBUTTON, VK_RBUTTON].iter().any(|key| unsafe { GetAsyncKeyState(key.0.into()) } < 0);
        if escape.as_bool() {
            DRAGDROP_S_CANCEL
        } else if held {
            S_OK
        } else {
            DRAGDROP_S_DROP
        }
    }

    fn GiveFeedback(&self, _effect: windows::Win32::System::Ole::DROPEFFECT) -> windows::core::HRESULT {
        windows::Win32::Foundation::DRAGDROP_S_USEDEFAULTCURSORS
    }
}

/// Vuelve al soltar. Tiene que correr en el hilo de la ventana.
#[cfg(windows)]
pub fn copy_out(hwnd: windows::Win32::Foundation::HWND, paths: &[PathBuf]) -> CvResult<()> {
    use windows::core::HSTRING;
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{IDropSource, DROPEFFECT_COPY};
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{
        BHID_DataObject, ILCreateFromPathW, ILFree, SHCreateShellItemArrayFromIDLists, SHDoDragDrop,
    };

    struct Ids(Vec<*const ITEMIDLIST>);
    impl Drop for Ids {
        fn drop(&mut self) {
            for &id in &self.0 {
                // SAFETY: cada uno salió de `ILCreateFromPathW` y se suelta una vez.
                unsafe { ILFree(Some(id)) };
            }
        }
    }

    let mut ids = Ids(Vec::with_capacity(paths.len()));
    for path in paths {
        // SAFETY: la cadena vive durante la llamada.
        let id = unsafe { ILCreateFromPathW(&HSTRING::from(path.as_os_str())) };
        if id.is_null() {
            return Err(CvError::NotFound { path: path.clone(), detail: None });
        }
        ids.0.push(id);
    }
    // SAFETY: `ids` vive hasta el final, y la ventana es la nuestra.
    unsafe {
        let items = SHCreateShellItemArrayFromIDLists(&ids.0).map_err(failed)?;
        let data: IDataObject = items.BindToHandler(None, &BHID_DataObject).map_err(failed)?;
        let source: IDropSource = Held.into();
        SHDoDragDrop(Some(hwnd), &data, &source, DROPEFFECT_COPY).map_err(failed)?;
    }
    Ok(())
}

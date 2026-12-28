//! Lo que falla en la página también deja rastro. Ver `crate::log`.

#[tauri::command]
pub fn log_problem(place: String, detail: String) {
    crate::log::write(&format!("page: {place}"), detail);
}

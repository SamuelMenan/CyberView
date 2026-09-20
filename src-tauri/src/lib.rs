pub mod commands;
pub mod error;
pub mod filesystem;
pub mod media;
pub mod state;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(state::AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::formats::get_supported_formats,
            commands::scan::scan_folder,
            commands::scan::cancel_scan
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

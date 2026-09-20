pub mod commands;
pub mod error;
pub mod filesystem;
pub mod media;
pub mod state;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(state::AppState::default())
        .invoke_handler(tauri::generate_handler![
            greet,
            commands::formats::get_supported_formats,
            commands::scan::scan_folder,
            commands::scan::cancel_scan
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

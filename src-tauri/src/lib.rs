pub mod cache;
pub mod commands;
pub mod error;
pub mod filesystem;
pub mod import;
pub mod media;
pub mod metadata;
pub mod state;
pub mod window;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol(
            media::protocol::SCHEME,
            |ctx, request, responder| media::protocol::handle(ctx.app_handle(), request, responder),
        )
        /* El original, para el visor. Esquema aparte y no un parametro de
         * `cvthumb` a proposito: aquel redimensiona y cachea, este sirve
         * bytes por trozos y no escribe nada. */
        .register_asynchronous_uri_scheme_protocol(
            media::original::SCHEME,
            |ctx, request, responder| media::original::handle(ctx.app_handle(), request, responder),
        )
        .manage(state::AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::formats::get_supported_formats,
            commands::scan::scan_folder,
            commands::scan::cancel_scan,
            commands::metadata::read_metadata,
            commands::import::plan_import,
            commands::import::default_destination,
            commands::import::execute_import,
            commands::import::cancel_import,
            commands::playable::prepare_playable,
            commands::playable::cancel_playable,
            commands::window::set_window_shape,
            commands::window::clear_window_shape
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

use tauri::Manager;

pub mod app;
pub mod cache;
pub mod commands;
pub mod error;
pub mod filesystem;
pub mod import;
pub mod library;
pub mod log;
pub mod media;
pub mod metadata;
pub mod state;
#[cfg(test)]
mod test_support;
pub mod window;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol(
            media::protocol::thumbs::SCHEME,
            |ctx, request, responder| media::protocol::thumbs::handle(ctx.app_handle(), request, responder),
        )
        /* El original, para el visor. Esquema aparte y no un parametro de
         * `cvthumb` a proposito: aquel redimensiona y cachea, este sirve
         * bytes por trozos y no escribe nada. */
        .register_asynchronous_uri_scheme_protocol(
            media::protocol::originals::SCHEME,
            |ctx, request, responder| media::protocol::originals::handle(ctx.app_handle(), request, responder),
        )
        .manage(state::AppState::default())
        .manage(window::veil::Veil::default())
        .on_window_event(|window, event| {
            let Some(window) = window.get_webview_window(window.label()) else { return };
            match event {
                tauri::WindowEvent::Resized(_) => window::veil::on_resized(&window),
                tauri::WindowEvent::CloseRequested { api, .. } => app::closing::on_close(window, api),
                _ => {}
            }
        })
        /* Lo que tiene que estar en marcha antes de que se vea nada.
         *
         * Hoy solo el latido de las unidades: el programa se abre
         * *justo despues* de sacar la tarjeta de la camara (`PLAN.md`
         * §1), asi que enterarse de que hay una puesta no es una
         * funcion que el usuario pida, es lo primero que hace. */
        .setup(|app| {
            if let Ok(folder) = app::local_data_dir(app.handle()) {
                log::install(folder.join("logs"));
            }
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                window::bare::install(&window);
            }
            app::drives::watch(app.handle().clone());
            app::cache::sweep_on_startup(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::cache::cache_report,
            commands::cache::clear_thumb_cache,
            commands::drives::list_drives,
            commands::drives::detect_camera,
            commands::files::copy_files,
            commands::files::drag_files,
            commands::files::show_in_folder,
            commands::files::open_externally,
            commands::files::show_properties,
            commands::files::save_snapshot,
            commands::files::read_histogram,
            commands::files::launch_paths,
            commands::library::rate_files,
            commands::library::turn_files,
            commands::formats::get_supported_formats,
            commands::scan::scan_folder,
            commands::scan::open_paths,
            commands::scan::cancel_scan,
            commands::thumbs::look_at,
            commands::log::log_problem,
            commands::metadata::read_metadata,
            commands::import::plan_import,
            commands::import::cancel_plan,
            commands::import::default_destination,
            commands::import::execute_import,
            commands::import::cancel_import,
            commands::import::verify_entries,
            commands::playable::prepare_playable,
            commands::playable::cancel_playable,
            commands::window::set_window_shape,
            commands::window::clear_window_shape,
            commands::window::conceal_window,
            commands::window::reveal_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

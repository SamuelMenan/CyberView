//! Vídeos que WebView2 no reproduce. La lógica está en `app::playable`.

use std::path::PathBuf;

use tauri::{AppHandle, State};

use crate::app::{self, playable::PlayableJob};
use crate::error::CvResult;
use crate::state::AppState;

#[tauri::command]
pub async fn prepare_playable(app: AppHandle, path: PathBuf) -> CvResult<PlayableJob> {
    app::blocking(move || app::playable::prepare(app, path)).await
}

#[tauri::command]
pub fn cancel_playable(state: State<'_, AppState>, job_id: String) -> bool {
    state.playables.cancel(&job_id)
}

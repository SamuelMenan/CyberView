//! Tools → Cache. La lógica está en `app::cache`.

use tauri::AppHandle;

use crate::app::{self, cache::CacheReport};
use crate::error::CvResult;

#[tauri::command]
pub async fn cache_report(app: AppHandle) -> CvResult<CacheReport> {
    app::blocking(move || app::cache::report(&app)).await
}

#[tauri::command]
pub async fn clear_thumb_cache(app: AppHandle) -> CvResult<()> {
    app::blocking(move || app::cache::clear_thumbs(&app)).await
}

//! Recortar la ventana a la silueta.
//!
//! # Por qué Win32 y no transparencia
//!
//! Con `transparent: true` la ventana **sigue siendo un rectángulo**: el
//! compositor deja ver el escritorio por los píxeles alfa, pero la caja
//! está ahí. Los clics sobre la zona "vacía" los captura la aplicación en
//! vez de pasar al escritorio, y al arrastrar se nota que hay un
//! rectángulo detrás.
//!
//! `SetWindowRgn` es otra cosa: recorta la ventana de verdad. Fuera de la
//! región no hay ventana, así que no hay nada que dibujar, nada que
//! capturar clics y nada que asome al moverla.
//!
//! Es exactamente como lo hacían las skins de Windows Media Player en
//! 2002, y el canto queda **dentado**, sin suavizado — GDI no interpola
//! una región. Eso no es un defecto que haya que disimular: es el aspecto
//! de la época que el proyecto reproduce.
//!
//! # De dónde salen los puntos
//!
//! El trazado lo dibuja `ShellFrame` en el frontend, y ahí es donde vive
//! la geometría. Aplanarlo a una polilínea y mandarla es preferible a
//! reimplementar las curvas en Rust: dos copias de la misma silueta se
//! separarían en cuanto alguien tocara una.
//!
//! # En qué coordenadas van, que es lo que cuesta una noche
//!
//! `SetWindowRgn` recorta respecto a la esquina de la **VENTANA**. El
//! WebView pinta respecto a la esquina del **ÁREA CLIENTE**. Windows
//! puede dejar marco entre las dos **aunque `decorations` sea `false`**.
//!
//! Cuando lo deja, la región cae corrida respecto a lo pintado, y el
//! síntoma es cruel: una línea clara siguiendo todo el contorno mientras
//! *todos* los números cuadran entre sí —el trazado y el polígono
//! coinciden, la escala coincide, el tamaño coincide— porque cuadran en
//! el sistema equivocado.
//!
//! Por eso el frontend suma `innerPosition - outerPosition` a cada
//! vértice antes de llamar aquí (`services/window.ts::clientOffset`). Sin
//! marco es cero y no cambia nada.
//!
//! Se persiguió durante horas como si fuera geometría: el filo del canto,
//! medio píxel de redondeo, las tejas, el orbe, las dos placas. Todos
//! eran defectos reales y ninguno era éste.

#[cfg(windows)]
use windows::Win32::Foundation::{HWND, POINT};
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{CreatePolygonRgn, DeleteObject, SetWindowRgn, WINDING};

use crate::error::{CvError, CvResult};

/// Un punto del contorno, en píxeles físicos de la ventana.
#[derive(Debug, Clone, Copy, serde::Deserialize)]
pub struct ShapePoint {
    pub x: f64,
    pub y: f64,
}

/// Cota de cordura. Una silueta aplanada ronda los cientos de puntos; si
/// llegan cien mil es que algo va mal al otro lado, y `CreatePolygonRgn`
/// con un millón de vértices congela el proceso.
const MAX_POINTS: usize = 20_000;

/// Menos de tres puntos no encierran nada, y una región vacía **hace
/// desaparecer la ventana**. Es el fallo más caro posible aquí, así que
/// se rechaza antes de llegar a Win32.
const MIN_POINTS: usize = 3;

#[cfg(windows)]
pub fn apply(window: &tauri::WebviewWindow, points: &[ShapePoint]) -> CvResult<()> {
    validate(points)?;

    let hwnd = window.hwnd().map_err(|e| CvError::Unexpected {
        detail: Some(format!("sin handle de ventana: {e}")),
    })?;

    let native: Vec<POINT> = points
        .iter()
        .map(|p| POINT { x: p.x.round() as i32, y: p.y.round() as i32 })
        .collect();

    // SAFETY: `native` tiene al menos MIN_POINTS elementos —lo garantiza
    // `validate`— y vive hasta después de la llamada. WINDING es el modo
    // de relleno que corresponde a un trazado que puede cruzarse.
    let region = unsafe { CreatePolygonRgn(&native, WINDING) };
    if region.is_invalid() {
        return Err(CvError::Unexpected {
            detail: Some("CreatePolygonRgn devolvió una región inválida".into()),
        });
    }

    /* SAFETY: la región es válida. Con `true` el sistema **se queda con
     * la propiedad** de la región y la libera él, así que no se borra
     * aquí: hacerlo dejaría a la ventana con un handle colgando. */
    let applied = unsafe { SetWindowRgn(HWND(hwnd.0), Some(region), true) };

    if applied == 0 {
        // No se aplicó, así que la propiedad sigue siendo nuestra.
        unsafe {
            let _ = DeleteObject(region.into());
        }
        return Err(CvError::Unexpected {
            detail: Some("SetWindowRgn falló".into()),
        });
    }

    Ok(())
}

/// Quita el recorte y devuelve la ventana a su rectángulo.
///
/// Es lo que pasa al ir a tamaño completo: ahí la ventana **sí** es una
/// caja, con su franja de título y su barra de menús, y mantener la
/// silueta la dejaría estirada y recortada sobre un contenido que ya no
/// la necesita.
#[cfg(windows)]
pub fn clear(window: &tauri::WebviewWindow) -> CvResult<()> {
    let hwnd = window.hwnd().map_err(|e| CvError::Unexpected {
        detail: Some(format!("sin handle de ventana: {e}")),
    })?;

    // SAFETY: `None` es la forma documentada de retirar la región. El
    // sistema libera la anterior él mismo, igual que la adoptó.
    unsafe {
        SetWindowRgn(HWND(hwnd.0), None, true);
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn clear(_window: &tauri::WebviewWindow) -> CvResult<()> {
    Ok(())
}

/// Fuera de Windows no hay nada que recortar. No es un error: la
/// aplicación apunta a Windows, y que compile en otro sitio ayuda a
/// ejecutar las pruebas.
#[cfg(not(windows))]
pub fn apply(_window: &tauri::WebviewWindow, points: &[ShapePoint]) -> CvResult<()> {
    validate(points)
}

fn validate(points: &[ShapePoint]) -> CvResult<()> {
    if points.len() < MIN_POINTS {
        return Err(CvError::Unexpected {
            detail: Some(format!("silueta con {} puntos", points.len())),
        });
    }

    if points.len() > MAX_POINTS {
        return Err(CvError::Unexpected {
            detail: Some(format!("silueta con {} puntos, demasiados", points.len())),
        });
    }

    /* Un NaN o un infinito se convierten en basura al pasar a `i32`, y el
     * resultado sería una región arbitraria — o vacía, que esconde la
     * ventana. Vale más no recortar que recortar mal. */
    if points.iter().any(|p| !p.x.is_finite() || !p.y.is_finite()) {
        return Err(CvError::Unexpected {
            detail: Some("la silueta trae coordenadas no finitas".into()),
        });
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pts(n: usize) -> Vec<ShapePoint> {
        (0..n).map(|i| ShapePoint { x: i as f64, y: i as f64 }).collect()
    }

    /// El fallo más caro: una región vacía hace desaparecer la ventana.
    #[test]
    fn too_few_points_is_refused() {
        for n in 0..MIN_POINTS {
            assert!(validate(&pts(n)).is_err(), "{n} puntos");
        }
        assert!(validate(&pts(MIN_POINTS)).is_ok());
    }

    #[test]
    fn an_absurd_number_of_points_is_refused() {
        assert!(validate(&pts(MAX_POINTS)).is_ok());
        assert!(validate(&pts(MAX_POINTS + 1)).is_err());
    }

    /// NaN e infinito se vuelven basura al pasar a i32, y la región
    /// resultante podría esconder la ventana entera.
    #[test]
    fn non_finite_coordinates_are_refused() {
        for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            let mut p = pts(8);
            p[3].x = bad;
            assert!(validate(&p).is_err(), "{bad}");

            let mut p = pts(8);
            p[5].y = bad;
            assert!(validate(&p).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_normal_silhouette_passes() {
        assert!(validate(&pts(400)).is_ok());
    }
}

//! Que el equipo no se duerma a mitad de un trabajo largo.
//!
//! Copiar una tarjeta de 64 GB dura más que el tiempo de suspensión de un
//! portátil. La pantalla sí se puede apagar.

/// Mientras exista, Windows no suspende. Es del hilo que lo crea, así que
/// se crea dentro del trabajo y se suelta con él.
pub struct Awake(std::marker::PhantomData<*const ()>);

#[cfg(windows)]
impl Awake {
    pub fn hold() -> Self {
        use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
        unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) };
        Self(std::marker::PhantomData)
    }
}

#[cfg(windows)]
impl Drop for Awake {
    fn drop(&mut self) {
        use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS};
        unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
    }
}

#[cfg(not(windows))]
impl Awake {
    pub fn hold() -> Self {
        Self(std::marker::PhantomData)
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};

    #[test]
    fn it_holds_while_it_lives_and_lets_go_after() {
        /* La llamada devuelve lo que había puesto antes. */
        let set = || unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
        {
            let _awake = Awake::hold();
            let before = unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) };
            assert!(before.contains(ES_SYSTEM_REQUIRED));
        }
        assert!(!set().contains(ES_SYSTEM_REQUIRED));
    }
}

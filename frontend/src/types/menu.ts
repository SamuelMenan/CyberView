export interface MenuActions {
  onOpenFolder: () => void;
  /** Escanea la tarjeta detectada. SPEC §21. */
  onOpenCamera: () => void;
  onRescan: () => void;
  onImport: () => void;
  onSettings: () => void;
  /** Tools → Cache y Tools → Diagnostics. `SPEC.md` §21. */
  onCache: () => void;
  onDiagnostics: () => void;
  /** Solo lo usa el menú del orbe: la barra no lo necesita. */
  onFullSize: () => void;
  onExit: () => void;
  onFilter: (filter: "all" | "image" | "video") => void;
}

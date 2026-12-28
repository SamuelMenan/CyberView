/** Todo lo que se puede pedir desde un menú. */
export type CommandId =
  | "open" | "openCamera" | "rescan" | "import"
  | "viewAll" | "viewPhotos" | "viewVideos"
  | "fullSize" | "settings" | "cache" | "diagnostics" | "about" | "exit";

/** Qué hace cada orden ahora mismo. La que falta sale apagada: que esté
 * dice qué va a poder hacerse, y que esté apagada, que todavía no. */
export type Commands = Partial<Record<CommandId, () => void>>;

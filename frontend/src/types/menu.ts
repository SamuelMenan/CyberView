/** Todo lo que se puede pedir desde un menú o con el teclado. */
export type CommandId =
  | "open" | "openCamera" | "rescan" | "import" | "importSelected"
  | "undo" | "copy" | "copyPath" | "selectAll" | "invert" | "find" | "showInFolder" | "openExternally" | "properties"
  | "view" | "compare" | "turnLeft" | "turnRight"
  | "rate0" | "rate1" | "rate2" | "rate3" | "rate4" | "rate5"
  | "viewAll" | "viewPhotos" | "viewVideos"
  | "sortDate" | "sortName" | "sortSize" | "sortType" | "sortRating" | "sortReversed" | "groupByDay"
  | "min0" | "min1" | "min2" | "min3" | "min4" | "min5" | "onlyNew"
  | "pictureSettings" | "alwaysOnTop"
  | "playPause" | "stop" | "slow" | "normal" | "fast" | "faster" | "frameBack" | "frameForward"
  | "shuffle" | "repeat" | "continuous" | "snapshot" | "mute" | "volumeDown" | "volumeUp"
  | "fullSize" | "settings" | "cache" | "diagnostics" | "summary" | "shortcuts" | "about" | "exit";

export interface Command {
  run: () => void;
  /** Con esto la entrada lleva marca: está puesta o no. */
  checked?: boolean;
}

/** Qué hace cada orden ahora mismo. La que falta sale apagada: que esté
 * dice qué va a poder hacerse, y que esté apagada, que todavía no. */
export type Commands = Partial<Record<CommandId, Command>>;

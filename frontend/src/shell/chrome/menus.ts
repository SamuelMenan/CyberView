/* Las órdenes de los menús, una sola vez.
 *
 * El orbe, la barra y el botón derecho enseñan lo mismo repartido de otra
 * forma. Con una lista cada uno acababan diciendo cosas distintas. */

import { STRINGS } from "../../strings";
import type { CommandId } from "../../types/menu";

const T = STRINGS.menuTitles;

/** Un menú dentro de otro. */
export interface Submenu { title: string; groups: Groups }
/** `"recent"` son las últimas carpetas: no se saben hasta abrir el menú. */
export type Entry = CommandId | Submenu | "recent";
/** Grupos de entradas; entre uno y otro va un separador. */
export type Groups = Entry[][];

const RATE: Submenu = { title: T.rate, groups: [["rate5", "rate4", "rate3", "rate2", "rate1"], ["rate0"]] };
const SORT: Submenu = {
  title: T.sort,
  groups: [["sortDate", "sortName", "sortSize", "sortType", "sortRating"], ["sortReversed", "groupByDay"]],
};
const FILTER: Submenu = { title: T.filter, groups: [["min0", "min1", "min2", "min3", "min4", "min5"], ["onlyNew"]] };
const SPEED: Submenu = { title: T.speed, groups: [["slow", "normal", "fast", "faster"]] };
const VOLUME: Submenu = { title: T.volume, groups: [["volumeUp", "volumeDown", "mute"]] };
const PLAY: Groups = [
  ["playPause", "stop"],
  [SPEED, "frameBack", "frameForward"],
  ["continuous", "shuffle", "repeat"],
  ["snapshot", VOLUME],
];

/** La barra, a tamaño completo: los cinco menús de WMP 9. */
export const BAR: { title: string; groups: Groups }[] = [
  { title: T.file, groups: [["open", "openCamera", "recent", "import"], ["importSelected", "copy", "copyPath", "selectAll", "invert"], ["showInFolder", "properties"], ["exit"]] },
  { title: T.view, groups: [["viewAll", "viewPhotos", "viewVideos"], [SORT, FILTER, "find"], ["compare", "turnLeft", "turnRight", "pictureSettings"], ["alwaysOnTop"]] },
  { title: T.play, groups: PLAY },
  { title: T.tools, groups: [["rescan", RATE, "undo"], ["settings", "cache", "diagnostics", "summary"]] },
  { title: T.help, groups: [["shortcuts", "about"]] },
];

/** El orbe, en la ventana pequeña: todo en un solo menú. */
export const ORB: Groups = [
  ["open", "openCamera", "recent", "rescan"],
  ["viewAll", "viewPhotos", "viewVideos", "import"],
  /* Aquí no cabe más: la ventana es la silueta, y lo que sobresale se corta. */
  [{ title: T.view, groups: [[SORT, FILTER, "find"], ["compare", "turnLeft", "turnRight", "pictureSettings", "summary"], ["alwaysOnTop"]] }, { title: T.play, groups: PLAY }],
  ["fullSize", "settings", "cache", "diagnostics", "shortcuts", "about", "exit"],
];

/** El botón derecho sobre una foto o un vídeo. */
export const FILE: Groups = [
  ["view", "compare", "openExternally"],
  [RATE, "turnLeft", "turnRight"],
  ["copy", "copyPath", "importSelected"],
  ["snapshot", "pictureSettings"],
  ["showInFolder", "properties"],
];

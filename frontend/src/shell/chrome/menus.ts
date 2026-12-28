/* Las órdenes de los menús, una sola vez.
 *
 * El orbe y la barra enseñan lo mismo repartido de otra forma. Con una
 * lista cada uno acababan diciendo cosas distintas. */

import { STRINGS } from "../../strings";
import type { CommandId } from "../../types/menu";

const S = STRINGS.menu;

export const LABELS: Record<CommandId, string> = {
  open: S.open,
  openCamera: S.openCamera,
  rescan: S.rescan,
  import: S.importMedia,
  viewAll: S.viewAll,
  viewPhotos: S.viewPhotos,
  viewVideos: S.viewVideos,
  fullSize: S.fullSize,
  settings: S.settings,
  cache: S.cache,
  diagnostics: S.diagnostics,
  about: S.about,
  exit: S.exit,
};

/** Grupos de órdenes; entre uno y otro va un separador. */
type Groups = CommandId[][];

/** La barra, a tamaño completo. */
export const BAR: { title: string; groups: Groups }[] = [
  { title: S.file, groups: [["open", "openCamera", "import"], ["exit"]] },
  { title: S.view, groups: [["viewAll", "viewPhotos", "viewVideos"]] },
  { title: S.tools, groups: [["rescan"], ["settings", "cache", "diagnostics"]] },
  { title: S.help, groups: [["about"]] },
];

/** El orbe, en la ventana pequeña: todo en un solo menú. */
export const ORB: Groups = [
  ["open", "openCamera", "rescan"],
  ["viewAll", "viewPhotos", "viewVideos", "import"],
  ["fullSize", "settings", "cache", "diagnostics", "about", "exit"],
];

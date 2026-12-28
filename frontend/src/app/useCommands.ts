/* Qué hace cada orden de los menús. Los menús solo las pintan. */

import { useMemo } from "react";

import { useScan } from "../features/source/useScan";
import { cameraCards } from "../services/drives";
import { copyFiles, copyText, openExternally, saveSnapshot, showInFolder, showProperties } from "../services/files";
import type { Settings } from "../services/settings";
import { closeWindow } from "../services/window";
import { useDrives } from "../store/drives";
import { useLibrary } from "../store/library";
import { useNotice } from "../store/notice";
import { say } from "../store/osd";
import { usePlayable } from "../store/playable";
import { usePlayback } from "../store/playback";
import { useSelection } from "../store/selection";
import { useSettings } from "../store/settings";
import { rate, targets, turn, undo, useHistory, useTargets } from "../store/targets";
import { useReel } from "../store/useReel";
import { useUi } from "../store/ui";
import { useWindow } from "../store/window";
import { formatCount, STRINGS } from "../strings";
import type { Command, CommandId, Commands } from "../types/menu";
import type { SortKey } from "../utils/sort";
import { VOLUME_STEP } from "../utils/track";

const O = STRINGS.osd;
const when = (possible: unknown, run: () => void): Command | undefined => (possible ? { run } : undefined);
/** Si no se puede, se dice; si se puede, también. */
const doing = (work: Promise<unknown>, done?: string) =>
  void work.then(() => { if (done) say(done); }, useNotice.getState().report);

export function useCommands(): Commands {
  const program = useProgramCommands();
  const files = useFileCommands();
  const list = useListCommands();
  const play = usePlayCommands();
  return useMemo(() => ({ ...program, ...files, ...list, ...play }), [program, files, list, play]);
}

function useProgramCommands(): Commands {
  const hasMedia = useLibrary((s) => s.items.length > 0);
  const alwaysOnTop = useSettings((s) => s.alwaysOnTop);
  // Menú y arrastre comparten sesión y avisos de error.
  const { openSource, pickAndScan, rescan } = useScan();
  /* La primera tarjeta puesta: casi siempre hay cero o una, y la pantalla
   * de origen las ofrece todas. */
  const card = useDrives((s) => cameraCards(s.drives)[0]?.mount);

  return useMemo(() => {
    const { setView, setFilter } = useUi.getState();
    return {
      open: { run: () => void pickAndScan() },
      openCamera: card === undefined ? undefined : { run: () => void openSource(card) },
      rescan: when(hasMedia, () => void rescan()),
      import: when(hasMedia, () => setView("import")),
      viewAll: { run: () => setFilter("all") },
      viewPhotos: { run: () => setFilter("image") },
      viewVideos: { run: () => setFilter("video") },
      find: when(hasMedia, () => {
        const field = document.querySelector<HTMLInputElement>('input[type="search"]');
        if (field) field.focus();
        else useUi.getState().setFinding(true);
      }),
      fullSize: { run: useWindow.getState().enterFull },
      alwaysOnTop: { checked: alwaysOnTop, run: () => useSettings.getState().change({ alwaysOnTop: !alwaysOnTop }) },
      settings: { run: () => setView("settings") },
      cache: { run: () => setView("cache") },
      diagnostics: { run: () => setView("diagnostics") },
      summary: when(hasMedia, () => setView("summary")),
      shortcuts: { run: () => setView("shortcuts") },
      about: { run: () => setView("about") },
      exit: { run: () => void closeWindow() },
    };
  }, [alwaysOnTop, card, hasMedia, openSource, pickAndScan, rescan]);
}

/** Lo que se hace con los archivos elegidos. */
function useFileCommands(): Commands {
  const chosen = useTargets();
  const canUndo = useHistory((s) => s.changes.length > 0);
  const { items, index } = useReel();
  const view = useUi((s) => s.view);
  /* Desde Ajustes no se ve qué hay elegido: actuar sobre ello sería a ciegas. */
  const visible = view === "library" || view === "viewer" || view === "compare";

  return useMemo(() => {
    const files = visible ? chosen : [];
    const one = files.length === 1 ? files[0] : undefined;
    /* Con una sola foto se compara con la siguiente: es lo que se quiere
     * en una ráfaga. */
    const next = one && items.slice(index + 1).find(({ kind }) => kind === "image");
    const pair = (one && next ? [one, next] : files).filter(({ kind }) => kind === "image");
    const rating = files.length > 0 && files.every((file) => file.rating === files[0].rating) ? files[0].rating : null;
    const stars = (value: number): Command | undefined => (files.length === 0 ? undefined : {
      checked: rating === value,
      run: () => {
        rate(targets(), value);
        say(value === 0 ? O.notRated : "★".repeat(value));
      },
    });
    return {
      undo: when(canUndo, () => { if (undo()) say(O.undone); }),
      turnLeft: when(files.length > 0, () => turn(targets(), 3)),
      turnRight: when(files.length > 0, () => turn(targets(), 1)),
      view: one && when(view === "library", () => useUi.getState().setView("viewer")),
      importSelected: when(files.length > 0, () => useUi.getState().importOnlyChosen()),
      copy: when(files.length > 0, () => doing(copyFiles(files.map(({ path }) => path)), `${O.copied} · ${formatCount(files.length)}`)),
      copyPath: when(files.length > 0, () => doing(copyText(files.map(({ path }) => path).join("\r\n")), O.pathCopied)),
      selectAll: when(view === "library" && items.length > 0, () => useSelection.getState().choose(items.map(({ id }) => id))),
      invert: when(view === "library" && files.length > 0, () => {
        const out = new Set(files.map(({ id }) => id));
        useSelection.getState().choose(items.map(({ id }) => id).filter((id) => !out.has(id)));
      }),
      showInFolder: one && { run: () => doing(showInFolder(one.path)) },
      openExternally: one && { run: () => doing(openExternally(one.path)) },
      properties: one && { run: () => doing(showProperties(one.path)) },
      compare: when(view !== "compare" && pair.length === 2, () => useUi.getState().compare(pair[0].id, pair[1].id)),
      rate0: stars(0), rate1: stars(1), rate2: stars(2), rate3: stars(3), rate4: stars(4), rate5: stars(5),
    };
  }, [canUndo, chosen, index, items, view, visible]);
}

const SORTS: [CommandId, SortKey][] = [
  ["sortDate", "date"], ["sortName", "name"], ["sortSize", "size"], ["sortType", "type"], ["sortRating", "rating"],
];
const RATINGS = ["min0", "min1", "min2", "min3", "min4", "min5"] as const;

/** Cómo se enseña la lista. */
function useListCommands(): Commands {
  const by = useSettings((s) => s.sortBy);
  const reversed = useSettings((s) => s.sortReversed);
  const grouped = useSettings((s) => s.groupByDay);
  const minRating = useUi((s) => s.minRating);
  const onlyNew = useUi((s) => s.onlyNew);

  return useMemo(() => {
    const { change } = useSettings.getState();
    const { setMinRating, setOnlyNew } = useUi.getState();
    return {
      ...Object.fromEntries(SORTS.map(([id, key]) => [id, { checked: by === key, run: () => change({ sortBy: key }) }])),
      ...Object.fromEntries(RATINGS.map((id, value) => [id, { checked: minRating === value, run: () => setMinRating(value) }])),
      sortReversed: { checked: reversed, run: () => change({ sortReversed: !reversed }) },
      /* Por días solo tiene sentido en orden de fecha. */
      groupByDay: by === "date" ? { checked: grouped, run: () => change({ groupByDay: !grouped }) } : undefined,
      onlyNew: { checked: onlyNew, run: () => setOnlyNew(!onlyNew) },
    };
  }, [by, grouped, minRating, onlyNew, reversed]);
}

const SPEEDS = [["slow", 0.5], ["normal", 1], ["fast", 1.5], ["faster", 2]] as const;

/** El menú Play de WMP 9. */
function usePlayCommands(): Commands {
  const live = usePlayback((s) => s.active);
  const preparing = usePlayable((s) => s.status === "preparing");
  const speed = usePlayback((s) => s.rate);
  const { current } = useReel();
  const { repeat, shuffle, continuous } = useSettings();
  const watching = useUi((s) => s.view === "viewer");
  const pictureVisible = useUi((s) => s.pictureVisible);

  return useMemo(() => {
    const on = live && !preparing;
    const { toggle, stop, setRate, stepFrame } = usePlayback.getState();
    const { change } = useSettings.getState();
    const flip = (patch: Partial<Settings>, text: string) => { change(patch); say(text); };
    const volume = (delta: number) => {
      usePlayback.getState().setVolume(usePlayback.getState().volume + delta);
      say(`${O.volume} ${Math.round(usePlayback.getState().volume * 100)}%`);
    };
    const path = current?.path;
    return {
      playPause: when(on, toggle),
      stop: when(on, stop),
      ...Object.fromEntries(SPEEDS.map(([id, value]) => [id, on
        ? { checked: speed === value, run: () => { setRate(value); say(`${value}×`); } }
        : undefined])),
      frameBack: when(on, () => stepFrame(-1)),
      frameForward: when(on, () => stepFrame(1)),
      shuffle: { checked: shuffle, run: () => flip({ shuffle: !shuffle }, shuffle ? O.shuffleOff : O.shuffleOn) },
      repeat: { checked: repeat, run: () => flip({ repeat: !repeat }, repeat ? O.repeatOff : O.repeatOn) },
      continuous: { checked: continuous, run: () => change({ continuous: !continuous }) },
      snapshot: when(on && path, () => doing(saveSnapshot(path!, usePlayback.getState().position), O.frameSaved)),
      volumeUp: when(on, () => volume(VOLUME_STEP)),
      volumeDown: when(on, () => volume(-VOLUME_STEP)),
      mute: when(on, () => { usePlayback.getState().toggleMute(); if (usePlayback.getState().muted) say(O.muted); }),
      pictureSettings: watching
        ? { checked: pictureVisible, run: () => useUi.getState().setPictureVisible(!pictureVisible) }
        : undefined,
    };
  }, [continuous, current, live, pictureVisible, preparing, repeat, shuffle, speed, watching]);
}

import { cancelScan, scanFolder, openPaths, subscribeToScan } from "../services/scan";
import { toCvError } from "../services/errors";
import { bumpRevision } from "../services/revision";
import { useLibrary } from "./library";
import { useNotice } from "./notice";
import { useRecent } from "./recent";
import { useSelection } from "./selection";
import { useHistory } from "./targets";

let revision = 0;
let release: (() => void) | null = null;
let activeId: string | null = null;
let pending: Promise<void> = Promise.resolve();
let lastSource: { kind: "folder"; path: string } | { kind: "paths"; paths: string[] } | null = null;
function stopListening() { release?.(); release = null; }

/** Un dueño por aplicación: cambiar de vista no abandona un escaneo vivo. */
function start(begin: () => Promise<string>, label: string): Promise<void> {
  const ticket = ++revision;
  useNotice.getState().dismiss();
  const operation = pending.then(async () => {
    if (ticket !== revision) return;
    const previous = activeId ?? useLibrary.getState().scanId;
    activeId = null;
    stopListening();
    /* Que el anterior ya no exista es justo lo que se buscaba. */
    if (previous) await cancelScan(previous).catch(() => false);
    if (ticket !== revision) return;
    const current = () => ticket === revision;
    const sub = await subscribeToScan({
      onStarted: ({root}) => { if (current()) useLibrary.setState({root}); },
      onBatch: ({items}) => { if (current()) useLibrary.getState().addBatch(items); },
      onProgress: ({dirs,files,bytes}) => { if (current()) useLibrary.getState().setProgress({dirs,files,bytes}); },
      onError: ({path,code}) => { if (current()) useLibrary.getState().addSkipped({path,code}); },
      onFinished: ({totals}) => {
        /* El id se guarda: aún se están leyendo las fechas, y abrir otra
         * carpeta tiene que poder cortarlo. */
        if (current()) useLibrary.getState().finishScan(totals);
      },
      onCamera: ({model}) => {
        if (current()) useLibrary.getState().setCameraModel(model);
      },
      onDetails: ({items, done}) => {
        if (!current()) return;
        useLibrary.getState().addDetails(items, done);
        if (done) { activeId = null; stopListening(); }
      },
    });
    if (!current()) { sub.unlisten(); return; }
    release = sub.unlisten;
    let id: string;
    try { id = await begin(); }
    catch (reason) { stopListening(); throw reason; }
    if (!current()) {
      sub.unlisten();
      if (release === sub.unlisten) release = null;
      await cancelScan(id).catch(() => false);
      return;
    }
    activeId = id;
    bumpRevision();
    const selection = useSelection.getState();
    selection.select(selection.selectedId);
    /* Deshacer algo de una tarjeta que ya no se ve no se notaría. */
    useHistory.setState({ changes: [] });
    useLibrary.getState().startScan(id,label);
    sub.attach(id);
  }).catch(reason => {
    if (ticket === revision) {
      const error = toCvError(reason);
      useNotice.getState().report(error);
      throw error;
    }
  });
  /* El fallo ya se ha avisado arriba; esto solo ordena los turnos. */
  pending = operation.catch(() => {});
  return operation;
}

export function scanSource(path: string): Promise<void> {
  lastSource = {kind:"folder",path};
  return start(() => scanFolder(path),path).then(() => useRecent.getState().note(path));
}
export function scanDropped(paths: string[]): Promise<void> {
  if (!paths.length) return Promise.resolve();
  const source = paths.slice();
  lastSource = {kind:"paths",paths:source};
  return start(() => openPaths(source), source[0]);
}
export function rescanSource(): Promise<void> | null {
  if (!lastSource) return null;
  return lastSource.kind === "folder" ? scanSource(lastSource.path) : scanDropped(lastSource.paths);
}
export async function cancelScanSession(): Promise<void> {
  ++revision;
  const id = activeId ?? useLibrary.getState().scanId;
  activeId = null;
  stopListening();
  const library = useLibrary.getState();
  if (library.status === "scanning") library.finishScan({...library.totals,cancelled:true});
  if (id) await cancelScan(id);
}

/** Limpieza de sesión, también usada para aislar las pruebas. */
export async function disposeScanSession(): Promise<void> {
  await cancelScanSession().catch(() => {});
  await pending;
  lastSource = null;
}

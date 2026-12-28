import { useCallback, useMemo } from "react";
import { chooseFolder } from "../../services/dialog";
import { toCvError } from "../../services/errors";
import { cancelScanSession, rescanSource, scanDropped, scanSource } from "../../store/scanSession";
import { useNotice } from "../../store/notice";
import type { CvErrorPayload } from "../../types/ipc";

/** Adaptador de gestos de pantalla; la sesión y sus listeners viven en el store. */
export function useScan(onError?: (error: CvErrorPayload) => void) {
  const handle = useCallback((reason: unknown) => {
    const error = toCvError(reason);
    useNotice.getState().report(error);
    onError?.(error);
  }, [onError]);
  const openSource = useCallback((path: string) => scanSource(path).catch(handle), [handle]);
  const openDropped = useCallback((paths: string[]) => scanDropped(paths).catch(handle), [handle]);
  const pickAndScan = useCallback(async () => {
    useNotice.getState().dismiss();
    try {
      const folder = await chooseFolder();
      if (folder !== null) await scanSource(folder);
    } catch (reason) { handle(reason); }
  }, [handle]);
  const cancel = useCallback(() => cancelScanSession().catch(handle), [handle]);
  const rescan = useCallback(async () => {
    const operation = rescanSource();
    if (operation) await operation.catch(handle);
    else await pickAndScan();
  }, [handle, pickAndScan]);
  return useMemo(() => ({openSource, openDropped, pickAndScan, cancel, rescan}),
    [openSource, openDropped, pickAndScan, cancel, rescan]);
}

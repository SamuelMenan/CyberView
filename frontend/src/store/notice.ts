import { create } from "zustand";
import type { CvErrorPayload } from "../types/ipc";
import { toCvError } from "../services/errors";

export const useNotice = create<{
  error: CvErrorPayload | null;
  report: (reason: unknown) => void;
  dismiss: () => void;
}>(set => ({
  error: null,
  report: reason => set({ error: toCvError(reason) }),
  dismiss: () => set({ error: null }),
}));

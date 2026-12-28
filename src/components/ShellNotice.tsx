import { useNotice } from "../store/notice";
import { STRINGS } from "../strings";
import "./ShellNotice.css";

/** Avisos de operaciones iniciadas fuera de la vista activa. */
export default function ShellNotice() {
  const error = useNotice(s => s.error);
  const dismiss = useNotice(s => s.dismiss);
  if (!error) return null;
  return (
    <div className="shell-notice cv-in" role="alert">
      <span className="cv-err">{error.message}</span>
      <button type="button" className="cv-btn cv-out" onClick={dismiss}>
        {STRINGS.common.dismiss}
      </button>
    </div>
  );
}

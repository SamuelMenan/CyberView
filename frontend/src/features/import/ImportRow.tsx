import { memo } from "react";
import { formatSize, STRINGS } from "../../strings";
import type { ImportEntry, ImportStatus, Verification } from "../../types/import";
import type { Resolution } from "../../types/importRun";

export const RESOLUTIONS: { value: Resolution; label: string }[] = [
  { value: "skip", label: STRINGS.import.skip },
  { value: "replace", label: STRINGS.import.replace },
  { value: "keepBoth", label: STRINGS.import.keepBoth },
];

function statusLabel(status: ImportStatus): string {
  switch (status) {
    case "new":
      return STRINGS.import.statusNew;
    case "conflict":
      return STRINGS.import.statusConflict;
    case "identicalDuplicate":
      return STRINGS.import.statusDuplicate;
  }
}

function relativeTo(root: string, destination: string): string {
  return destination.startsWith(root) ? destination.slice(root.length + 1) : destination;
}

function ImportRow({
  entry,
  root,
  resolution,
  onResolve,
  onVerify,
  verdict,
  verifying,
  disabled,
}: {
  entry: ImportEntry;
  root: string;
  resolution: Resolution | undefined;
  onResolve: (id: string, value: Resolution) => void;
  onVerify: (id: string) => Promise<void>;
  verdict: Verification | undefined;
  verifying: boolean;
  disabled: boolean;
}) {
  const needsChoice = entry.status === "conflict";

  return (
    <div className={`plan-row is-${entry.status}`}>
      <span className="plan-name">{entry.fileName}</span>
      <span className="plan-dest">{relativeTo(root, entry.destination)}</span>
      <span className="plan-size">{formatSize(entry.size)}</span>

      {needsChoice ? (
        <span className="plan-choice">
          {RESOLUTIONS.map((option) => (
            <label key={option.value} className="plan-opt">
              <input
                type="radio"
                className="cv-radio"
                name={`res-${entry.id}`}
                value={option.value}
                checked={(resolution ?? "skip") === option.value}
                disabled={disabled}
                onChange={() => onResolve(entry.id, option.value)}
              />
              {option.label}
            </label>
          ))}

          {verdict === undefined ? (
            <button
              type="button"
              className="cv-btn cv-out plan-verify"
              disabled={disabled || verifying}
              onClick={() => void onVerify(entry.id)}
            >
              {verifying ? STRINGS.import.verifying : STRINGS.import.verify}
            </button>
          ) : (
            <span className={verdict.identical ? "plan-verdict is-same" : "plan-verdict"}>
              {verdict.identical
                ? verdict.sampled
                  ? STRINGS.import.sameQuick
                  : STRINGS.import.same
                : STRINGS.import.different}
            </span>
          )}
        </span>
      ) : (
        <span className="plan-status">{statusLabel(entry.status)}</span>
      )}
    </div>
  );
}

export default memo(ImportRow);

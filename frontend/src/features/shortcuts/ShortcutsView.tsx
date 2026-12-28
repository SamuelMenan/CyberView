import "./ShortcutsView.css";
import { STRINGS } from "../../strings";
import type { CommandId } from "../../types/menu";
import { fadeEdges } from "../../ui/fadeEdges";
import { SHORTCUTS } from "../../utils/shortcuts";

const S = STRINGS.shortcuts;

/** El orden en que se leen; las teclas salen de la misma tabla que las usa. */
const GROUPS: { title: string; ids: CommandId[] }[] = [
  { title: S.files, ids: ["open", "import", "rescan", "find", "selectAll", "invert", "copy", "copyPath", "compare", "turnLeft", "turnRight"] },
  { title: S.play, ids: ["playPause", "stop", "slow", "normal", "fast", "frameBack", "frameForward", "shuffle", "repeat", "snapshot", "mute", "volumeDown", "volumeUp"] },
  { title: S.rate, ids: ["rate1", "rate2", "rate3", "rate4", "rate5", "rate0", "undo"] },
];

export default function ShortcutsView() {
  return (
    <div className="shortcuts" ref={fadeEdges}>
      <h1 className="shortcuts-title">{S.title}</h1>
      <div className="shortcuts-groups">
        {GROUPS.map(({ title, ids }) => (
          <Group key={title} title={title} rows={ids.map((id) => [SHORTCUTS[id] ?? "", STRINGS.commands[id]])} />
        ))}
        <Group title={S.viewer} rows={S.keys} />
      </div>
    </div>
  );
}

function Group({ title, rows }: { title: string; rows: readonly (readonly [string, string])[] }) {
  return (
    <section>
      <h2 className="shortcuts-key">{title}</h2>
      <dl className="shortcuts-list cv-well cv-in">
        {rows.map(([keys, what]) => (
          <div key={keys} className="shortcuts-row"><dt>{what}</dt><dd>{keys}</dd></div>
        ))}
      </dl>
    </section>
  );
}

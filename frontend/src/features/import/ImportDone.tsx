import { wholeThumbUrl } from "../../services/thumbs";
import { useSettings } from "../../store/settings";
import { STRINGS } from "../../strings";
import type { ImportPlan } from "../../types/import";
import Rolling from "../../ui/Rolling";

const S = STRINGS.import;
const FAN = 5;
const THUMB_PX = 256;
const PHOTO = /\.(jpe?g|png)$/i;

/** El final de la copia: cuántas están a salvo, con unas cuantas en abanico. */
export default function ImportDone({ plan, copied }: { plan: ImportPlan; copied: number }) {
  /* De toda la tarjeta y no las cinco primeras, que suelen ser iguales. */
  const checked = useSettings((s) => s.verifyCopies);
  const photos = plan.entries.filter(({ status, fileName }) => status === "new" && PHOTO.test(fileName));
  const count = Math.min(FAN, photos.length);
  const shots = Array.from({ length: count }, (_, index) => photos[Math.floor((index * photos.length) / count)]);
  return (
    <div className="import-done">
      {count > 0 && <div className="import-fan" aria-hidden="true">
        {shots.map(({ id, source }, index) => (
          <img key={id} src={wholeThumbUrl(source, THUMB_PX)} alt="" style={{ "--fan-at": index - (count - 1) / 2 } as React.CSSProperties} />
        ))}
      </div>}
      <p className="import-safe"><Rolling value={copied} /></p>
      <p className="import-safe-text">{copied === 1 ? S.safeOne : S.safe}</p>
      {checked && <p className="import-checked">{S.checked}</p>}
    </div>
  );
}

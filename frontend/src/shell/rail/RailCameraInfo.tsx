import { cameraCards } from "../../services/drives";
import { useDrives } from "../../store/drives";
import { STRINGS } from "../../strings";
import { cameraPicture } from "../../utils/camera";

/** Connected camera identity, independent of the selected photograph. */
export default function RailCameraInfo() {
  const drives = useDrives((s) => s.drives);
  const models = useDrives((s) => s.cameraModels);
  const cards = cameraCards(drives);

  return (
    <section className="rail-camera" aria-label={STRINGS.meta.camera}>
      <h2 className="rail-camera-title">{STRINGS.meta.camera}</h2>
      {cards.length === 0 ? (
        <p className="rail-camera-model">{STRINGS.meta.noCameraConnected}</p>
      ) : cards.map((card) => (
        <div className="rail-camera-device" key={card.mount}>
          <img className="rail-camera-icon" key={cameraPicture(models[card.mount])} src={cameraPicture(models[card.mount])} alt="" draggable={false} />
          <CameraName model={models[card.mount]} />
        </div>
      ))}
    </section>
  );
}

/** La marca y el modelo en dos renglones: en uno, el riel lo partía por el
 * guion. */
function CameraName({ model }: { model: string | null | undefined }) {
  if (!model) {
    return <p className="rail-camera-model">{model === undefined ? STRINGS.meta.detectingCamera : STRINGS.meta.unknownCamera}</p>;
  }
  const [make, ...rest] = model.split(" ");
  if (rest.length === 0) return <p className="rail-camera-model">{model}</p>;
  return (
    <>
      <p className="rail-camera-make">{make}</p>
      <p className="rail-camera-model">{rest.join(" ")}</p>
    </>
  );
}

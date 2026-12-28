import { cameraCards } from "../../services/drives";
import { useDrives } from "../../store/drives";
import { STRINGS } from "../../strings";

/** Connected camera identity, independent of the selected photograph. */
export default function RailCameraInfo() {
  const drives = useDrives((s) => s.drives);
  const models = useDrives((s) => s.cameraModels);
  const cards = cameraCards(drives);

  return (
    <section className="rail-camera" aria-label={STRINGS.meta.camera}>
      <h2 className="rail-camera-title rail-section-title">{STRINGS.meta.camera}</h2>
      {cards.length === 0 ? (
        <p className="rail-camera-model">{STRINGS.meta.noCameraConnected}</p>
      ) : cards.map((card) => (
        <div className="rail-camera-device" key={card.mount}>
          <svg className="rail-camera-icon" viewBox="0 0 32 24" aria-hidden="true">
            <path d="M2 6h7l3-4h8l3 4h7v16H2z" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="16" cy="14" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M25 9h2" stroke="currentColor" strokeWidth="2" />
          </svg>
          <p className="rail-camera-model">{models[card.mount] === undefined
            ? STRINGS.meta.detectingCamera
            : models[card.mount] ?? STRINGS.meta.unknownCamera}</p>
        </div>
      ))}
    </section>
  );
}

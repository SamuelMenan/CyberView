import "./Stars.css";
import { STRINGS } from "../strings";
import MediaGlyph from "./MediaGlyph";

const S = STRINGS.rating;
const FIVE = [1, 2, 3, 4, 5];

const Star = () => <span className="star"><MediaGlyph name="star" /></span>;

/** Solo las que tiene: en una miniatura, las vacías son ruido. */
export function Stars({ value }: { value: number }) {
  return <span className="stars" role="img" aria-label={`${value} ${value === 1 ? S.star : S.stars}`}>
    {FIVE.slice(0, value).map((star) => <Star key={star} />)}
  </span>;
}

/** Las cinco, para puntuar. Pulsar la que ya está puesta la quita. */
export function StarRating({ value, onRate }: { value: number; onRate: (value: number) => void }) {
  return <span className="stars" role="group" aria-label={S.label}>
    {FIVE.map((star) => (
      <button key={star} type="button" className={star <= value ? "star-key is-on" : "star-key"}
        aria-pressed={star <= value} aria-label={`${star} ${star === 1 ? S.star : S.stars}`}
        onClick={() => onRate(star === value ? 0 : star)}><Star /></button>
    ))}
  </span>;
}

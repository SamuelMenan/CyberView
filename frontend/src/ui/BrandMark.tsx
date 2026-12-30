import "./BrandMark.css";

/** El símbolo de CyberView. Provisional: un objetivo con la inicial. */
export default function BrandMark({ label = "" }: { label?: string }) {
  return <img className="brand-mark" src="/metal/mark.webp" alt={label} draggable={false} />;
}

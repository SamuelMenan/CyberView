import { useRef } from "react";
import { useLeave } from "../../ui/useLeave";
import { play } from "../../utils/motion";

const HIDDEN: Keyframe = { opacity: 0 };
const SHOWN: Keyframe = { opacity: 1 };

/** La foto elegida. Al cambiar, la anterior se funde con la nueva. */
export default function CardArt({ src, alt }: { src: string; alt: string }) {
  const image = useRef<HTMLImageElement>(null);
  useLeave(image, { host: (element) => element.parentElement, frames: [SHOWN, HIDDEN], spring: "move" });
  return <img ref={image} src={src} alt={alt}
    onLoad={({ currentTarget }) => play(currentTarget, [HIDDEN, SHOWN], "move")} />;
}

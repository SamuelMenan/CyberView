import { useEffect } from "react";

import "./Osd.css";
import { useOsd } from "../../store/osd";

const SHOWN_MS = 1800;

/** Lo que el aparato acaba de hacer, un momento y sin tapar la foto. */
export default function Osd() {
  const { text, stamp, clear } = useOsd();
  useEffect(() => {
    if (text === null) return;
    const timer = setTimeout(clear, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [text, stamp, clear]);
  return text !== null && <div key={stamp} className="osd" role="status">{text}</div>;
}

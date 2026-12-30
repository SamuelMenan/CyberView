import "./TitleBar.css";

import { STRINGS } from "../../strings";
import BrandMark from "../../ui/BrandMark";

/* La franja de título, que Windows no pone porque la ventana no tiene
 * marco. Toda ella arrastra la ventana. */
export default function TitleBar() {
  return (
    <div className="title-bar" data-tauri-drag-region>
      <span className="title-icon"><BrandMark /></span>
      <span className="title-name">{STRINGS.app.name}</span>
    </div>
  );
}

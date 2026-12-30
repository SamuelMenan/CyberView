import type { ReactNode } from "react";

import "./TransportKeys.css";

/** Dos teclas que van juntas, en un mismo hueco labrado en la barra. */
export default function KeyPair({ children }: { children: ReactNode }) {
  return <div className="key-pair">{children}</div>;
}

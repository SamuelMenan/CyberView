import { useEffect, useState } from "react";

import "./AboutView.css";

import { appVersion } from "../../services/app";
import { STRINGS } from "../../strings";
import { usePointerLight } from "../../ui/usePointerLight";

/** Help → About: qué programa es, qué versión y qué promete. */
export default function AboutView() {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void appVersion().then((value) => {
      if (mounted) setVersion(value);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const light = usePointerLight();
  return (
    <section className="about" {...light} aria-label={STRINGS.about.title}>
      <img className="about-logo" src="/metal/mark.webp" alt="" />
      <h1 className="about-name">{STRINGS.about.name}</h1>
      {/* La línea está siempre: sin su alto, todo salta al llegar el número. */}
      <p className="about-version">{version !== null && `${STRINGS.about.version} ${version}`}</p>
      <p className="about-text">{STRINGS.about.purpose}</p>
      <p className="about-text">{STRINGS.about.guarantee}</p>
      <p className="about-text is-dim">{STRINGS.about.copyright}</p>
      <p className="about-text is-dim">{STRINGS.about.icons}</p>
    </section>
  );
}

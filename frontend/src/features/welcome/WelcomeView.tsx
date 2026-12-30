import "./WelcomeView.css";
import { useUi } from "../../store/ui";
import { STRINGS } from "../../strings";

const S = STRINGS.welcome;

/** Lo primero que se ve, y solo una vez: qué es esto y qué promete. */
export default function WelcomeView() {
  const setView = useUi((s) => s.setView);
  return (
    <section className="welcome" aria-label={S.title}>
      <img className="welcome-logo" src="/metal/mark.webp" alt="" />
      <h1 className="welcome-title">{S.title}</h1>
      <p className="welcome-text">{S.purpose}</p>
      <p className="welcome-text">{S.promise}</p>
      <button type="button" className="welcome-start cv-btn is-main" onClick={() => setView("home")}>{S.start}</button>
    </section>
  );
}

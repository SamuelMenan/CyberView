/* Los dos avisos del aparato, hechos al momento: sin archivos de audio. */

/** Cada nota: frecuencia y cuándo entra, en segundos. */
const NOTES = {
  card: [[659, 0], [988, 0.09]],
  done: [[784, 0], [988, 0.1], [1319, 0.2]],
} as const;

const VOLUME = 0.07;
const DECAY_S = 0.45;

export type Chime = keyof typeof NOTES;

export async function chime(name: Chime): Promise<void> {
  if (typeof AudioContext === "undefined") return;
  const context = new AudioContext();
  /* Hasta el primer clic la ventana no deja sonar nada, y lo guardaría
   * para entonces: un aviso tarde es peor que ninguno. */
  if (context.state !== "running") await Promise.race([context.resume(), new Promise((done) => setTimeout(done, 150))]);
  if (context.state !== "running") return context.close();
  const start = context.currentTime + 0.02;
  for (const [frequency, at] of NOTES[name]) {
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.frequency.value = frequency;
    level.gain.setValueAtTime(0, start + at);
    level.gain.linearRampToValueAtTime(VOLUME, start + at + 0.012);
    level.gain.exponentialRampToValueAtTime(0.0001, start + at + DECAY_S);
    tone.connect(level).connect(context.destination);
    tone.start(start + at);
    tone.stop(start + at + DECAY_S);
  }
  setTimeout(() => void context.close(), 1200);
}

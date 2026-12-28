/* Lo que el visor le pide al sistema. */

/** La pantalla no se apaga hasta que se llame a lo que devuelve. */
export function keepScreenOn(): () => void {
  let released = false;
  let lock: WakeLockSentinel | null = null;
  void navigator.wakeLock?.request("screen").then((got) => {
    lock = got;
    if (released) void got.release();
  }, () => {});
  return () => {
    released = true;
    void lock?.release();
  };
}

/** Las teclas multimedia y el panel de volumen de Windows: qué suena, y
 * a dónde llevan «anterior» y «siguiente». */
export function announceMedia(title: string, step: (delta: number) => void): () => void {
  const session = navigator.mediaSession;
  if (!session || typeof MediaMetadata === "undefined") return () => {};
  session.metadata = new MediaMetadata({ title });
  session.setActionHandler("previoustrack", () => step(-1));
  session.setActionHandler("nexttrack", () => step(1));
  return () => {
    session.metadata = null;
    session.setActionHandler("previoustrack", null);
    session.setActionHandler("nexttrack", null);
  };
}

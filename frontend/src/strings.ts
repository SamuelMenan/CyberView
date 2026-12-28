/* Todo el copy de interfaz, en un solo sitio.
 *
 * Regla de AGENTS.md: ninguna cadena visible se escribe dentro de un
 * componente. El español se añade más adelante *desde aquí*, no
 * buscándolas por el árbol.
 *
 * El registro es el de una cámara: mayúsculas, corto, técnico. `SCAN
 * COMPLETE`, no "¡Listo!". Nada de signos de exclamación ni de tono
 * conversacional — esto es un aparato, no una aplicación que te saluda.
 *
 * Los mensajes de error NO están aquí. Vienen de Rust, que garantiza que
 * son frases humanas (`error.rs`), y se muestran tal cual. Cuando llegue
 * el español se traducirán por su `code`, y entonces sí vivirán aquí.
 */

export const STRINGS = {
  common: { dismiss: "DISMISS", unexpected: "Something went wrong inside CyberView. Try again." },
  app: {
    name: "CYBERVIEW",
  },

  /* La barra de menús, como en la referencia WMP9. Vive DENTRO de la
   * carcasa: no hay marco de sistema del que colgar una de verdad.
   *
   * Los nombres siguen a la referencia donde tienen sentido y al dominio
   * donde no: un visor de fotos no tiene "Play". Solo entran las entradas
   * que hacen algo — una opción gris que no se puede pulsar enseña el
   * mismo tipo de mentira que un botón inerte. */
  menuTitles: {
    file: "File",
    view: "View",
    play: "Play",
    tools: "Tools",
    help: "Help",
    recent: "Open Recent",
    clearRecent: "Clear List",
    rate: "Rate",
    sort: "Sort By",
    filter: "Show Only",
    speed: "Play Speed",
    playlist: "After Each Video",
    volume: "Volume",
  },

  commands: {
    open: "Open Folder…",
    openCamera: "Open Camera",
    import: "Import…",
    importSelected: "Import Selected…",
    exit: "Exit",
    undo: "Undo Rating or Rotation",
    copy: "Copy",
    copyPath: "Copy File Path",
    selectAll: "Select All",
    invert: "Invert Selection",
    find: "Find…",
    showInFolder: "Show in Explorer",
    openExternally: "Open in Windows",
    properties: "Properties",
    view: "Open",
    compare: "Compare Photos",
    turnLeft: "Rotate Left",
    turnRight: "Rotate Right",
    rate0: "Not Rated",
    rate1: "1 Star",
    rate2: "2 Stars",
    rate3: "3 Stars",
    rate4: "4 Stars",
    rate5: "5 Stars",
    viewAll: "All Media",
    viewPhotos: "Photos",
    viewVideos: "Videos",
    sortDate: "Date Taken",
    sortName: "Name",
    sortSize: "Size",
    sortType: "Type",
    sortRating: "Rating",
    sortReversed: "Reverse Order",
    groupByDay: "Group by Day",
    min0: "Any Rating",
    min1: "1 Star or More",
    min2: "2 Stars or More",
    min3: "3 Stars or More",
    min4: "4 Stars or More",
    min5: "5 Stars",
    onlyNew: "Not Imported Yet",
    pictureSettings: "Picture Settings",
    alwaysOnTop: "Always on Top",
    playPause: "Play / Pause",
    stop: "Stop",
    slow: "Slow",
    normal: "Normal",
    fast: "Fast",
    faster: "Very Fast",
    frameBack: "Previous Frame",
    frameForward: "Next Frame",
    shuffle: "Shuffle",
    repeat: "Repeat",
    continuous: "Play Next Video",
    snapshot: "Save Frame as Picture",
    mute: "Mute",
    volumeDown: "Volume Down",
    volumeUp: "Volume Up",
    rescan: "Rescan Folder",
    settings: "Settings",
    cache: "Cache",
    diagnostics: "Diagnostics",
    summary: "Card Summary",
    fullSize: "Full Size",
    shortcuts: "Keyboard Shortcuts",
    about: "About CyberView",
  },

  osd: {
    undone: "UNDONE",
    cardRemoved: "CARD REMOVED",
    stillCopying: "STILL COPYING — CLOSE AGAIN TO STOP",
    copied: "COPIED",
    pathCopied: "PATH COPIED",
    frameSaved: "FRAME SAVED",
    resumed: "RESUMED AT",
    files: "FILES",
    file: "FILE",
    shuffleOn: "SHUFFLE ON",
    shuffleOff: "SHUFFLE OFF",
    repeatOn: "REPEAT ON",
    repeatOff: "REPEAT OFF",
    volume: "VOLUME",
    muted: "MUTED",
    notRated: "NOT RATED",
  },

  gallery: {
    selected: "SELECTED",
    showing: "SHOWING",
    of: "OF",
    importSelected: "IMPORT SELECTED",
    clearSelection: "CLEAR",
    showAll: "SHOW ALL",
    onlyNew: "NOT IMPORTED YET",
    imported: "ALREADY IMPORTED",
    unknownDay: "NO DATE",
    noFilterMatch: "NOTHING HERE",
    noFilterMatchHint: "No file passes this filter. Show all to see everything again.",
    selectDay: "SELECT THIS DAY",
  },

  rating: {
    label: "RATING",
    star: "STAR",
    stars: "STARS",
  },

  picture: {
    title: "PICTURE SETTINGS",
    brightness: "BRIGHTNESS",
    contrast: "CONTRAST",
    saturation: "SATURATION",
    hue: "HUE",
    reset: "RESET",
    close: "CLOSE",
    hint: "Only on screen. The file does not change.",
  },

  compare: {
    title: "COMPARE",
    back: "BACK",
    keep: "KEEP RIGHT",
    hint: "Wheel to zoom. Arrows change the right photo; up keeps it.",
    missing: "Choose two photos in the gallery to compare them.",
  },

  summary: {
    title: "CARD SUMMARY",
    show: "Show in the gallery",
    photos: "PHOTOS",
    videos: "VIDEOS",
    size: "TOTAL SIZE",
    playing: "VIDEO TIME",
    first: "FIRST",
    latest: "LATEST",
    rated: "RATED",
    imported: "ALREADY IMPORTED",
    days: "BY DAY",
    types: "BY TYPE",
    cameras: "BY CAMERA",
    unknownCamera: "UNKNOWN",
    reading: "READING DATES…",
  },

  shortcuts: {
    title: "KEYBOARD SHORTCUTS",
    files: "FILES",
    play: "PLAYBACK",
    rate: "RATING",
    viewer: "MOVING AROUND",
    help: "HELP",
    keys: [
      ["← → ↑ ↓", "Move"],
      ["Shift + arrows", "Select several"],
      ["Ctrl + click", "Add to the selection"],
      ["Page Up / Page Down", "Move a screen"],
      ["Home / End", "First or last"],
      ["Enter / Space", "Open"],
      ["Esc", "Close"],
      ["+ / −", "Zoom"],
      ["0", "Fit photo"],
      ["1", "Actual pixels"],
      ["Alt + Enter / F11", "Full screen"],
      ["Double click", "Full screen, on a video"],
      ["Space", "Play or pause a video"],
      ["M", "Mute"],
    ],
  },

  /* Los controles de la ventana. Con `decorations: false` no hay marco
   * de sistema, así que estos nombres son lo único que un lector de
   * pantalla va a encontrar. */
  window: {
    minimize: "MINIMIZE",
    maximize: "MAXIMIZE",
    close: "CLOSE",
  },

  /* La primera vez que se abre, y ninguna más. */
  welcome: {
    title: "Welcome to CyberView",
    purpose: "Connect your camera or its memory card to see your photos and videos, and copy them to this computer.",
    promise: "Your card is never touched: CyberView only reads from it.",
    start: "GET STARTED",
  },

  home: {
    /* La pantalla vacía del SPEC §27: sin tarjeta, se ofrece elegir
     * carpeta a mano. No se finge detección de hardware. */
    title: "NO SOURCE SELECTED",
    hint: "Choose a folder or drive to scan.",
    choose: "CHOOSE FOLDER",
  },

  /* La tarjeta detectada, SPEC §27.
   *
   * `unknown` es el que más importa: cuando no se sabe qué cámara es
   * —porque el modelo sale del EXIF y todavía no se ha escaneado nada—
   * el SPEC manda decir `SD CARD` y no inventarse un fabricante.
   */
  card: {
    title: "CAMERA STORAGE",
    unknown: "SD CARD",
    open: "OPEN",
    /* El medidor. `of` separa los dos números: "1.42 GB / 3.80 GB". */
    space: "SPACE",
    of: "/",
    free: "FREE",
  },

  scan: {
    scanning: "SCANNING",
    complete: "SCAN COMPLETE",
    cancelled: "SCAN CANCELLED",
    cancel: "CANCEL",
    empty: "NO MEDIA FOUND",
    /* El "3 folders skipped" de `PLAN.md` §6. Va detrás del número, así
     * que es plural siempre: con uno solo diría "1 folders", y arreglarlo
     * pide una regla de plural que el español y el inglés no comparten.
     * Cuando llegue la traducción, ahí se decide. */
    skipped: "FOLDERS SKIPPED",
  },

  library: {
    view: "VIEW MEDIA",
    back: "BACK",
    /* Las dos líneas de los estados vacíos. Dicen qué hacer, que es la
     * mitad que le falta a un título solo. */
    emptyHint: "This folder has no photos or videos CyberView can read.",
    /* Nada escaneado todavia: es distinto de "esta carpeta esta vacia",
     * y decir lo segundo manda a buscar un fallo donde no lo hay. */
    noSource: "NO SOURCE",
    noSourceHint: "Open a memory card or a folder to see what is on it.",
    noMatchHint: "No file matches that name, date or camera. Clear the search to see everything.",
    clearSearch: "CLEAR SEARCH",
    recent: "RECENT",
    chooseSource: "CHOOSE A SOURCE",
  },

  /* La barra de la banda del orbe. Ninguna de las dos referencias tiene
   * barra de herramientas, pero `SPEC.md` §22 pide búsqueda y `PLAN.md`
   * §5.6 tres pasos de miniatura. Los rótulos de tamaño son de una letra
   * porque el hueco disponible es el de la banda del orbe de WMP9, no el
   * de una tira propia. */
  toolbar: {
    size: "THUMBNAIL SIZE",
    small: "S",
    medium: "M",
    large: "L",
    search: "Search media…",
    noMatches: "NO MATCHES",
    /* El desplegable de la derecha de la banda. El rótulo visible es
     * siempre la vista activa, así que esto solo lo lee un lector de
     * pantalla y el `title`. */
    view: "CHANGE VIEW",
  },

  /* El visor. `SPEC.md` §12 los pide en mayúsculas, como el resto de
   * rótulos de control del aparato. */
  viewer: {
    loading: "LOADING PHOTO…",
    imageError: "CyberView couldn't display this photo. Try again or move to the next photo.",
    retry: "TRY AGAIN",
    zoom: "PHOTO ZOOM",
    zoomIn: "ZOOM IN (+)",
    zoomOut: "ZOOM OUT (−)",
    actualSize: "ACTUAL PIXELS (1)",
    fit: "FIT",
    fitHint: "FIT ENTIRE PHOTO (0)",
    rotate: "ROTATE VIEW — DOES NOT CHANGE THE FILE",
    navigator: "VISIBLE AREA OF THE PHOTO",
    thumbnails: "THUMBNAILS",
    showStatus: "SHOW STATUS STRIP",
    hideStatus: "HIDE STATUS STRIP",
    tools: "VIEWER OPTIONS",
    keepZoom: "KEEP ZOOM BETWEEN PHOTOS",
    picture: "PICTURE SETTINGS",
    slideshow: "START SLIDESHOW",
    pauseSlideshow: "PAUSE SLIDESHOW",
    interval: "SLIDESHOW INTERVAL",
    seconds: "SECONDS",
    info: "PHOTO INFORMATION",
    controls: "VIEWER CONTROLS",
    previous: "PREVIOUS",
    next: "NEXT",
    close: "CLOSE",
    /* Cuando el archivo suena pero no se ve. Lo que NO puede decir es
     * "codec" ni un número: es una frase, como manda `AGENTS.md` con los
     * errores. Lo que sí dice es que el archivo está bien y que lo que
     * falta es el descodificador de Windows, porque eso es accionable —
     * el usuario puede importarlo y verlo en otro reproductor. */
    noPicture: "WINDOWS CAN'T SHOW THIS VIDEO'S PICTURE — AUDIO ONLY",
    /* Mientras Windows prepara la copia que sí se puede reproducir. Dice
     * "picture" y no "converting" ni "transcoding": lo que le importa a
     * quien mira es que la imagen está en camino, no con qué se hace. */
    preparing: "PREPARING PICTURE…",
    /* La tarjeta tarda en contestar. No es un fallo. */
    reading: "READING VIDEO…",
    /* La única salida que queda cuando pasa lo de arriba: el archivo está
     * bien y Windows sí sabe reproducirlo. Solo sale en ese caso. */
    playInWindows: "PLAY IN WINDOWS",
    /* Dos rótulos y no uno con estado: el botón dice a dónde lleva. */
    fullscreen: "FULL SCREEN",
    exitFullscreen: "EXIT FULL SCREEN",
  },

  /* Las pestañas del riel. Solo las que hacen algo: una pestaña inerte
   * es la misma mentira que un botón inerte, y ya se aplicó ese criterio
   * al orbe. Son cinco, como en las dos referencias. */
  rail: {
    all: "ALL MEDIA",
    photos: "PHOTOS",
    videos: "VIDEOS",
    import: "IMPORT",
    settings: "SETTINGS",
  },

  /* Ajustes. `SPEC.md` §29 pide cinco; aquí van los tres que el programa
   * sabe usar hoy. El idioma llega con la traducción —un selector que no
   * cambia nada es peor que no tenerlo— y la organización de carpetas,
   * cuando `plan_import` acepte plantilla desde la interfaz. */
  settings: {
    title: "SETTINGS",
    theme: "THEME",
    themeSystem: "SYSTEM",
    themeLight: "LIGHT",
    themeDark: "DARK",
    thumbs: "THUMBNAIL SIZE",
    destination: "IMPORT DESTINATION",
    destinationHint: "Where COPY writes. The card is never touched.",
    choose: "CHOOSE FOLDER",
    unset: "NOT SET — CYBERVIEW WILL SUGGEST ONE",
    /* Accesibilidad, `PLAN.md` §5.2. Se llama "texto grande" y crece el
     * aparato entero, así que la pista lo dice: un texto grande dentro de
     * controles pequeños no se lee mejor, se lee apretado. */
    largeText: "LARGE TEXT",
    largeTextOn: "ON",
    largeTextOff: "OFF",
    sounds: "SOUNDS",
    soundsHint: "When a card connects or a copy ends.",
    largeTextHint: "Scales the whole device, not just the type.",
    cards: "WHEN A CAMERA CARD CONNECTS",
    cardsAsk: "SHOW IT",
    cardsOpen: "OPEN IT",
  },

  /* La ficha del archivo. Dos títulos: con datos de cámara es
   * CAMERA INFORMATION, sin ellos es FILE INFORMATION. `PLAN.md` §9 —
   * no se rompe nada por no haber EXIF, solo cambia el título. */
  meta: {
    duration: "DURATION",
    frameRate: "FRAME RATE",
    bitrate: "BITRATE",
    codec: "FORMAT",
    video: "VIDEO",
    histogram: "HISTOGRAM",
    noCameraConnected: "NO CAMERA CARD",
    detectingCamera: "DETECTING CAMERA",
    unknownCamera: "UNKNOWN CAMERA",
    exposure: "EXPOSURE",
    path: "PATH",
    format: "FORMAT",
    modified: "MODIFIED",
    /* El panel esta siempre, asi que tiene que saber decir que todavia
     * no hay nada elegido. */
    noSelection: "NO FILE SELECTED",
    /* Serigrafiado en el chasis sobre el panel, como en la referencia. */
    card: "CARD INFO",
    hideCardInfo: "HIDE CARD INFO",
    showCardInfo: "SHOW CARD INFO",
    camera: "CAMERA:",
    capture: "CAPTURE",
    lens: "LENS",
    compensation: "EXPOSURE COMP.",
    whiteBalance: "WHITE BALANCE",
    metering: "METERING",
    flash: "FLASH",
    focalEquivalent: "35 MM EQUIV.",
    file: "FILE INFORMATION",
    empty: "NO FILE SELECTED",
    iso: "ISO",
    shutter: "SHUTTER",
    aperture: "APERTURE",
    focal: "FOCAL",
    resolution: "RESOLUTION",
    size: "SIZE",
    date: "DATE",
    time: "TIME",
  },

  /* Tools → Diagnostics. `SPEC.md` §28 lo llama "technical diagnostics
   * may exist separately": es el sitio donde vive el detalle que el
   * mensaje amable esconde, no un segundo mensaje de error. */
  diagnostics: {
    title: "DIAGNOSTICS",
    source: "SOURCE",
    scanned: "FILES SCANNED",
    skipped: "ENTRIES SKIPPED",
    camera: "CAMERA",
    none: "NOTHING TO REPORT",
    noneHint: "Diagnostics fill in after a scan.",
    /* Los códigos que llegan por `scan:error`. La frase humana se queda
     * en Rust; aquí va el código, que es lo que sirve para buscar. */
    entries: "SKIPPED ENTRIES",
  },

  /* Help → About. */
  about: {
    title: "ABOUT",
    name: "CyberView",
    version: "VERSION",
    purpose: "View and import photos and videos from a camera card.",
    guarantee: "The card is read-only. CyberView copies from it and never writes to it.",
    copyright: "© 2026 Samuel Mena",
  },

  /* Tools → Cache. `SPEC.md` §21 y §26. */
  cache: {
    title: "CACHE",
    thumbs: "THUMBNAILS",
    budget: "BUDGET",
    clear: "EMPTY CACHE",
    clearing: "EMPTYING…",
    hint: "Thumbnails are regenerated as needed. Emptying frees space and costs nothing but time.",
  },

  /* La importación. Fase 1: se enseña lo que VA a pasar, y solo
   * después se escribe. `PLAN.md` §10. */
  import: {
    planning: "PREPARING IMPORT PLAN…",
    chosen: "SELECTED",
    folders: "FOLDERS",
    layouts: {
      "{year}/{month}/{type}": "YEAR / MONTH / TYPE",
      "{year}/{date}": "YEAR / DAY",
      "{date}": "DAY",
      "{camera}/{date}": "CAMERA / DAY",
      "{type}": "PHOTOS AND VIDEOS",
    },
    check: "CHECK EVERY COPY",
    dated: "DATE IN FILE NAMES",
    datedHint: "2012-09-13 DSC00003.JPG",
    checked: "EVERY COPY WAS COMPARED WITH THE CARD",
    openFolder: "OPEN FOLDER",
    reading: "READING",
    omitted: "SKIPPED",
    noSpace: "NOT ENOUGH SPACE ON THIS DRIVE",
    needed: "NEEDED",
    free: "FREE",
    title: "IMPORT PLAN",
    destination: "DESTINATION",
    change: "CHANGE",
    back: "BACK",
    /* No dice "IMPORT NOW" porque todavía no se puede: el comando que
     * escribe no existe. Mentir en un botón de esta operación sería
     * especialmente feo. */
    start: "COPY",
    cancel: "CANCEL",
    copying: "COPYING",
    left: "LEFT",
    done: "IMPORT COMPLETE",
    stopped: "IMPORT CANCELLED",
    /* El final feliz: la cifra va encima, en grande. */
    safe: "PHOTOS AND VIDEOS ARE SAFE ON THIS COMPUTER",
    safeOne: "FILE IS SAFE ON THIS COMPUTER",
    finish: "DONE",
    /* Las tres resoluciones de `PLAN.md` §10. Se resuelven EN la fila,
     * no en un modal: con 40 conflictos esto es una tabla de trabajo, y
     * un modal taparía justo lo que hay que juzgar. */
    skip: "SKIP",
    replace: "REPLACE",
    keepBoth: "KEEP BOTH",
    /* El nivel 3 de duplicados, `PLAN.md` §11.
     *
     * `sameQuick` es el que más cuidado pide: para un vídeo grande solo
     * se leen las dos puntas, y llamarlo "idéntico" a secas sería
     * prometer lo que no se ha mirado. */
    verify: "VERIFY",
    verifying: "CHECKING…",
    same: "SAME FILE",
    sameQuick: "SAME (QUICK CHECK)",
    different: "DIFFERENT",
    applyAll: "APPLY TO ALL CONFLICTS",
    copied: "COPIED",
    failed: "FAILED",
    unresolved: "UNRESOLVED CONFLICTS ARE SKIPPED",
    newFiles: "NEW",
    conflicts: "CONFLICTS",
    duplicates: "ALREADY IMPORTED",
    skipped: "UNREADABLE",
    toCopy: "TO COPY",
    empty: "NOTHING TO IMPORT",
    statusNew: "NEW",
    statusConflict: "CONFLICT",
    statusDuplicate: "ALREADY THERE",
  },

  /* La franja de estado y el transporte, al pie del chasis. En la
   * referencia dicen SCAN COMPLETE / 342 PHOTOS • 18 VIDEOS a la
   * izquierda y los totales a la derecha. */
  foot: {
    /* El botón redondo del pie. Con un vídeo abierto en el visor manda
     * sobre él; sin nada que reproducir va deshabilitado, con su nombre
     * puesto. */
    play: "PLAY",
    pause: "PAUSE",
    seek: "SEEK",
    /* Paro, que no es pausa: vuelve al principio. Dos rótulos para dos
     * botones, porque son dos cosas distintas. */
    stop: "STOP",
    /* Anterior y siguiente son de ARCHIVO, no de pista: no hay lista de
     * reproducción, hay una tarjeta. El rótulo lo dice para que no se
     * confundan con los saltos de aquí abajo, que sí son dentro del
     * vídeo — son lo único que un lector de pantalla va a encontrar. */
    previousFile: "PREVIOUS FILE",
    nextFile: "NEXT FILE",
    rewind: "BACK 10 SECONDS",
    forward: "FORWARD 10 SECONDS",
    /* El mando del volumen. El del altavoz dice lo que VA a hacer, no en
     * qué estado está: un botón rotulado PAUSE mientras está en pausa es
     * el error clásico de esta fila. */
    volume: "VOLUME",
    mute: "MUTE",
    unmute: "UNMUTE",
    playing: "PLAYING",
    paused: "PAUSED",
    /* Mientras Windows prepara la copia reproducible de un vídeo que el
     * navegador no sabe decodificar. Va por delante de PLAYING en el pie
     * porque es lo que el aparato está haciendo AHORA. */
    preparing: "PREPARING PICTURE",
    idle: "NO SOURCE",
    photos: "PHOTOS",
    videos: "VIDEOS",
    total: "TOTAL",
  },

  /* Rótulos de lectura. Van en un pozo, en monoespaciada, alineados a la
   * derecha — son valores técnicos, no prosa. */
  readout: {
    files: "FILES",
    folders: "FOLDERS",
    size: "SIZE",
    skipped: "SKIPPED",
  },
} as const;

/** Unidades en base 1024, como las cuenta Windows. */
const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/**
 * Tamaño legible para un pozo de lectura.
 *
 * Una cifra decimal a partir de KB y ninguna en bytes: "1.5 KB" informa,
 * "1.5 B" es ruido. Vive aquí y no en el componente porque el formato es
 * copy: cuando llegue el español, la coma decimal se decide en este
 * archivo.
 */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${UNITS[0]}`;

  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${UNITS[unit]}`;
}

/** "F3.5". El prefijo es copy, por eso vive aquí y no en Rust. */
/** Un día entero: `14 sept 2012`. */
export function formatDay(time: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(time));
}

export function formatCount(count: number): string {
  return `${count} ${count === 1 ? STRINGS.osd.file : STRINGS.osd.files}`;
}

/**
 * Segundos a `m:ss`, o `h:mm:ss` si pasa de la hora.
 *
 * Sin ceros a la izquierda en el primer grupo, como cualquier
 * reproductor: `1:07` y no `01:07`. Un vídeo de cámara compacta rara vez
 * llega al minuto, y `00:00:07` para siete segundos es ruido.
 *
 * Un `NaN` o un infinito devuelven `0:00` en vez de propagarse: la
 * duración de un `<video>` es `NaN` hasta que llegan los metadatos, y el
 * pie no puede enseñar "NaN:NaN" en ese hueco.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";

  const whole = Math.floor(seconds);
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);

  const pad = (value: number) => String(value).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatAperture(fNumber: number): string {
  return `F${fNumber.toFixed(1).replace(/\.0$/, "")}`;
}

/** "35 mm". */
export function formatFocal(mm: number): string {
  return `${Math.round(mm)} mm`;
}

/** "4000 × 3000". Con el signo de multiplicar, no una equis. */
export function formatResolution(width: number, height: number): string {
  return `${width} × ${height}`;
}

/** "12.0 MP". */
export function formatMegapixels(width: number, height: number): string {
  return `${((width * height) / 1_000_000).toFixed(1)} MP`;
}

/* La fecha del EXIF es local **ingenua** y no lleva zona horaria, así que
 * se parte en trozos en vez de pasarla por `new Date()`: el constructor
 * interpretaría una cadena ISO sin zona como local en unos motores y como
 * UTC en otros, y la foto saltaría de día. */
function parseNaive(stamp: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(stamp);
  if (match === null) return null;

  const [, y, mo, d, h, mi, sec] = match.map(Number);
  return new Date(y, mo - 1, d, h, mi, sec);
}

/** El grado marca una fecha que salió del mtime, no de la cámara. */
const FALLBACK_MARK = "°";

export function formatDate(stamp: string, isFallback: boolean): string | undefined {
  const date = parseNaive(stamp);
  if (date === null) return undefined;

  const text = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
  return isFallback ? `${text}${FALLBACK_MARK}` : text;
}

export function formatTime(stamp: string): string | undefined {
  const date = parseNaive(stamp);
  if (date === null) return undefined;

  return new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(date);
}

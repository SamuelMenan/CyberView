/* Todo el copy de interfaz, en un solo sitio.
 *
 * Regla de AGENTS.md: ninguna cadena visible se escribe dentro de un
 * componente. El español se añade más adelante *desde aquí*, no
 * buscándolas por el árbol.
 *
 * El registro es corto y técnico, en minúscula con iniciales, como los
 * rótulos de WMP: `Scan Complete`, no "¡Listo!". Nada de exclamaciones ni
 * de tono conversacional — esto es un aparato.
 *
 * Los mensajes de error NO están aquí. Vienen de Rust, que garantiza que
 * son frases humanas (`error.rs`), y se muestran tal cual. Cuando llegue
 * el español se traducirán por su `code`, y entonces sí vivirán aquí.
 */

export const STRINGS = {
  common: { dismiss: "DISMISS", unexpected: "Something went wrong inside CyberView. Try again." },
  app: {
    name: "CyberView",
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
    undone: "Undone",
    cardRemoved: "Card Removed",
    stillCopying: "Still copying — close again to stop",
    copied: "Copied",
    pathCopied: "Path Copied",
    frameSaved: "Frame Saved",
    resumed: "Resumed at",
    files: "Files",
    file: "File",
    shuffleOn: "Shuffle On",
    shuffleOff: "Shuffle Off",
    repeatOn: "Repeat On",
    repeatOff: "Repeat Off",
    volume: "Volume",
    muted: "Muted",
    notRated: "Not Rated",
  },

  gallery: {
    selected: "Selected",
    showing: "Showing",
    of: "of",
    importSelected: "Import Selected",
    clearSelection: "Clear",
    showAll: "Show All",
    onlyNew: "Not Imported Yet",
    imported: "Already Imported",
    unknownDay: "No Date",
    noFilterMatch: "Nothing Here",
    noFilterMatchHint: "No file passes this filter. Show all to see everything again.",
    selectDay: "Select This Day",
  },

  rating: {
    label: "Rating",
    star: "Star",
    stars: "Stars",
  },

  picture: {
    title: "Picture Settings",
    brightness: "Brightness",
    contrast: "Contrast",
    saturation: "Saturation",
    hue: "Hue",
    reset: "Reset",
    close: "Close",
    hint: "Only on screen. The file does not change.",
  },

  compare: {
    title: "Compare",
    back: "Back",
    keep: "Keep Right",
    hint: "Wheel to zoom. Arrows change the right photo; up keeps it.",
    missing: "Choose two photos in the gallery to compare them.",
  },

  summary: {
    title: "Card Summary",
    show: "Show in the gallery",
    photos: "Photos",
    videos: "Videos",
    size: "Total Size",
    playing: "Video Time",
    first: "First",
    latest: "Latest",
    rated: "Rated",
    imported: "Already Imported",
    days: "By Day",
    types: "By Type",
    cameras: "By Camera",
    unknownCamera: "Unknown",
    reading: "Reading Dates…",
  },

  shortcuts: {
    title: "Keyboard Shortcuts",
    files: "Files",
    play: "Playback",
    rate: "Rating",
    viewer: "Moving Around",
    help: "Help",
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
    minimize: "Minimize",
    maximize: "Maximize",
    close: "Close",
  },

  /* La primera vez que se abre, y ninguna más. */
  welcome: {
    title: "Welcome to CyberView",
    purpose: "Connect your camera or its memory card to see your photos and videos, and copy them to this computer.",
    promise: "Your card is never touched: CyberView only reads from it.",
    start: "Get Started",
  },

  home: {
    /* La pantalla vacía del SPEC §27: sin tarjeta, se ofrece elegir
     * carpeta a mano. No se finge detección de hardware. */
    title: "No Source Selected",
    hint: "Choose a folder or drive to scan.",
    choose: "Choose Folder",
  },

  /* La tarjeta detectada, SPEC §27.
   *
   * `unknown` es el que más importa: cuando no se sabe qué cámara es
   * —porque el modelo sale del EXIF y todavía no se ha escaneado nada—
   * el SPEC manda decir `SD CARD` y no inventarse un fabricante.
   */
  card: {
    title: "Camera Storage",
    unknown: "SD Card",
    open: "Open",
    /* El medidor. `of` separa los dos números: "1.42 GB / 3.80 GB". */
    space: "Space",
    of: "/",
    free: "Free",
  },

  scan: {
    scanning: "Scanning",
    complete: "Scan Complete",
    cancelled: "Scan Cancelled",
    cancel: "Cancel",
    empty: "No Media Found",
    /* El "3 folders skipped" de `PLAN.md` §6. Va detrás del número, así
     * que es plural siempre: con uno solo diría "1 folders", y arreglarlo
     * pide una regla de plural que el español y el inglés no comparten.
     * Cuando llegue la traducción, ahí se decide. */
    skipped: "Folders Skipped",
  },

  library: {
    view: "View Media",
    back: "Back",
    /* Las dos líneas de los estados vacíos. Dicen qué hacer, que es la
     * mitad que le falta a un título solo. */
    emptyHint: "This folder has no photos or videos CyberView can read.",
    /* Nada escaneado todavia: es distinto de "esta carpeta esta vacia",
     * y decir lo segundo manda a buscar un fallo donde no lo hay. */
    noSource: "No Source",
    noSourceHint: "Open a memory card or a folder to see what is on it.",
    noMatchHint: "No file matches that name, date or camera. Clear the search to see everything.",
    clearSearch: "Clear Search",
    recent: "Recent",
    chooseSource: "Choose a Source",
  },

  /* La barra de la banda del orbe. Ninguna de las dos referencias tiene
   * barra de herramientas, pero `SPEC.md` §22 pide búsqueda y `PLAN.md`
   * §5.6 tres pasos de miniatura. Los rótulos de tamaño son de una letra
   * porque el hueco disponible es el de la banda del orbe de WMP9, no el
   * de una tira propia. */
  toolbar: {
    size: "Thumbnail Size",
    small: "S",
    medium: "M",
    large: "L",
    search: "Search",
    noMatches: "No Matches",
  },

  /* El visor. `SPEC.md` §12 los pide en mayúsculas, como el resto de
   * rótulos de control del aparato. */
  viewer: {
    loading: "Loading Photo…",
    imageError: "CyberView couldn't display this photo. Try again or move to the next photo.",
    retry: "Try Again",
    zoom: "Photo Zoom",
    zoomIn: "Zoom In (+)",
    zoomOut: "Zoom Out (−)",
    actualSize: "Actual Pixels (1)",
    fit: "Fit",
    fitHint: "Fit Entire Photo (0)",
    rotate: "Rotate view — does not change the file",
    navigator: "Visible area of the photo",
    thumbnails: "Thumbnails",
    showStatus: "Show Status Strip",
    hideStatus: "Hide Status Strip",
    tools: "Viewer Options",
    keepZoom: "Keep Zoom Between Photos",
    picture: "Picture Settings",
    slideshow: "Start Slideshow",
    pauseSlideshow: "Pause Slideshow",
    interval: "Slideshow Interval",
    seconds: "Seconds",
    info: "Photo Information",
    controls: "Viewer Controls",
    previous: "Previous",
    next: "Next",
    close: "Close",
    /* Cuando el archivo suena pero no se ve. Lo que NO puede decir es
     * "codec" ni un número: es una frase, como manda `AGENTS.md` con los
     * errores. Lo que sí dice es que el archivo está bien y que lo que
     * falta es el descodificador de Windows, porque eso es accionable —
     * el usuario puede importarlo y verlo en otro reproductor. */
    noPicture: "Windows can't show this video's picture — audio only",
    /* Mientras Windows prepara la copia que sí se puede reproducir. Dice
     * "picture" y no "converting" ni "transcoding": lo que le importa a
     * quien mira es que la imagen está en camino, no con qué se hace. */
    preparing: "Preparing Picture…",
    /* La tarjeta tarda en contestar. No es un fallo. */
    reading: "Reading Video…",
    /* La única salida que queda cuando pasa lo de arriba: el archivo está
     * bien y Windows sí sabe reproducirlo. Solo sale en ese caso. */
    playInWindows: "Play in Windows",
    /* Dos rótulos y no uno con estado: el botón dice a dónde lleva. */
    fullscreen: "Full Screen",
    exitFullscreen: "Exit Full Screen",
  },

  /* Las pestañas del riel. Solo las que hacen algo: una pestaña inerte
   * es la misma mentira que un botón inerte, y ya se aplicó ese criterio
   * al orbe. Son cinco, como en las dos referencias. */
  rail: {
    all: "All Media",
    photos: "Photos",
    videos: "Videos",
    import: "Import",
    settings: "Settings",
  },

  /* Ajustes. `SPEC.md` §29 pide cinco; aquí van los tres que el programa
   * sabe usar hoy. El idioma llega con la traducción —un selector que no
   * cambia nada es peor que no tenerlo— y la organización de carpetas,
   * cuando `plan_import` acepte plantilla desde la interfaz. */
  settings: {
    title: "Settings",
    theme: "Theme",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    thumbs: "Thumbnail Size",
    destination: "Import Destination",
    destinationHint: "Where Copy writes. The card is never touched.",
    choose: "Choose Folder",
    unset: "Not set — CyberView will suggest one",
    /* Accesibilidad, `PLAN.md` §5.2. Se llama "texto grande" y crece el
     * aparato entero, así que la pista lo dice: un texto grande dentro de
     * controles pequeños no se lee mejor, se lee apretado. */
    largeText: "Large Text",
    largeTextOn: "On",
    largeTextOff: "Off",
    sounds: "Sounds",
    soundsHint: "When a card connects or a copy ends.",
    largeTextHint: "Scales the whole device, not just the type.",
    cards: "When a camera card connects",
    cardsAsk: "Show It",
    cardsOpen: "Open It",
  },

  /* La ficha del archivo. Dos títulos: con datos de cámara es
   * CAMERA INFORMATION, sin ellos es FILE INFORMATION. `PLAN.md` §9 —
   * no se rompe nada por no haber EXIF, solo cambia el título. */
  meta: {
    duration: "Duration",
    frameRate: "Frames",
    bitrate: "Bitrate",
    codec: "Format",
    video: "Video",
    histogram: "Histogram",
    noCameraConnected: "No Camera Card",
    detectingCamera: "Detecting Camera",
    unknownCamera: "Unknown Camera",
    exposure: "Exposure",
    path: "Path",
    format: "Format",
    modified: "Modified",
    /* El panel esta siempre, asi que tiene que saber decir que todavia
     * no hay nada elegido. */
    noSelection: "No File Selected",
    /* Serigrafiado en el chasis sobre el panel, como en la referencia. */
    card: "Card Info",
    hideCardInfo: "Hide Card Info",
    showCardInfo: "Show Card Info",
    camera: "Camera",
    capture: "Capture",
    lens: "Lens",
    compensation: "Exposure Comp.",
    whiteBalance: "White Balance",
    metering: "Metering",
    flash: "Flash",
    focalEquivalent: "35 mm Equiv.",
    file: "File Information",
    empty: "No File Selected",
    iso: "ISO",
    shutter: "Shutter",
    aperture: "Aperture",
    focal: "Focal",
    resolution: "Resolution",
    size: "Size",
    date: "Date",
    time: "Time",
  },

  /* Tools → Diagnostics. `SPEC.md` §28 lo llama "technical diagnostics
   * may exist separately": es el sitio donde vive el detalle que el
   * mensaje amable esconde, no un segundo mensaje de error. */
  diagnostics: {
    title: "Diagnostics",
    source: "Source",
    scanned: "Files Scanned",
    skipped: "Entries Skipped",
    camera: "Camera",
    none: "Nothing to Report",
    noneHint: "Diagnostics fill in after a scan.",
    /* Los códigos que llegan por `scan:error`. La frase humana se queda
     * en Rust; aquí va el código, que es lo que sirve para buscar. */
    entries: "Skipped Entries",
  },

  /* Help → About. */
  about: {
    title: "About",
    name: "CyberView",
    version: "Version",
    purpose: "View and import photos and videos from a camera card.",
    guarantee: "The card is read-only. CyberView copies from it and never writes to it.",
    copyright: "© 2026 Samuel Mena",
    icons: "Icons: Fluent by Microsoft (MIT). Cameras: Oxygen by KDE and Crystal by Everaldo Coelho (LGPL), MATE (CC BY-SA 3.0).",
  },

  /* Tools → Cache. `SPEC.md` §21 y §26. */
  cache: {
    title: "Cache",
    thumbs: "Thumbnails",
    budget: "Budget",
    clear: "Empty Cache",
    clearing: "Emptying…",
    hint: "Thumbnails are regenerated as needed. Emptying frees space and costs nothing but time.",
  },

  /* La importación. Fase 1: se enseña lo que VA a pasar, y solo
   * después se escribe. `PLAN.md` §10. */
  import: {
    planning: "Preparing Import Plan…",
    chosen: "Selected",
    folders: "Folders",
    layouts: {
      "{year}/{month}/{type}": "Year / Month / Type",
      "{year}/{date}": "Year / Day",
      "{date}": "Day",
      "{camera}/{date}": "Camera / Day",
      "{type}": "Photos and Videos",
    },
    check: "Check Every Copy",
    dated: "Date in File Names",
    datedHint: "2012-09-13 DSC00003.JPG",
    checked: "Every copy was compared with the card",
    openFolder: "Open Folder",
    reading: "Reading",
    omitted: "Skipped",
    noSpace: "Not enough space on this drive",
    needed: "Needed",
    free: "Free",
    title: "Import Plan",
    destination: "Destination",
    change: "Change",
    back: "Back",
    /* No dice "IMPORT NOW" porque todavía no se puede: el comando que
     * escribe no existe. Mentir en un botón de esta operación sería
     * especialmente feo. */
    start: "Copy",
    cancel: "Cancel",
    copying: "Copying",
    left: "Left",
    done: "Import Complete",
    stopped: "Import Cancelled",
    /* El final feliz: la cifra va encima, en grande. */
    safe: "Photos and videos are safe on this computer",
    safeOne: "File is safe on this computer",
    finish: "Done",
    /* Las tres resoluciones de `PLAN.md` §10. Se resuelven EN la fila,
     * no en un modal: con 40 conflictos esto es una tabla de trabajo, y
     * un modal taparía justo lo que hay que juzgar. */
    skip: "Skip",
    replace: "Replace",
    keepBoth: "Keep Both",
    /* El nivel 3 de duplicados, `PLAN.md` §11.
     *
     * `sameQuick` es el que más cuidado pide: para un vídeo grande solo
     * se leen las dos puntas, y llamarlo "idéntico" a secas sería
     * prometer lo que no se ha mirado. */
    verify: "Verify",
    verifying: "Checking…",
    same: "Same File",
    sameQuick: "Same (Quick Check)",
    different: "Different",
    applyAll: "Apply to All Conflicts",
    copied: "Copied",
    failed: "Failed",
    unresolved: "Unresolved Conflicts Are Skipped",
    newFiles: "New",
    conflicts: "Conflicts",
    duplicates: "Already Imported",
    skipped: "Unreadable",
    toCopy: "To Copy",
    empty: "Nothing to Import",
    statusNew: "New",
    statusConflict: "Conflict",
    statusDuplicate: "Already There",
  },

  /* La franja de estado y el transporte, al pie del chasis. En la
   * referencia dicen SCAN COMPLETE / 342 PHOTOS • 18 VIDEOS a la
   * izquierda y los totales a la derecha. */
  foot: {
    /* El botón redondo del pie. Con un vídeo abierto en el visor manda
     * sobre él; sin nada que reproducir va deshabilitado, con su nombre
     * puesto. */
    play: "Play",
    pause: "Pause",
    seek: "Seek",
    /* Paro, que no es pausa: vuelve al principio. Dos rótulos para dos
     * botones, porque son dos cosas distintas. */
    stop: "Stop",
    /* Anterior y siguiente son de ARCHIVO, no de pista: no hay lista de
     * reproducción, hay una tarjeta. El rótulo lo dice para que no se
     * confundan con los saltos de aquí abajo, que sí son dentro del
     * vídeo — son lo único que un lector de pantalla va a encontrar. */
    previousFile: "Previous File",
    nextFile: "Next File",
    rewind: "Back 10 Seconds",
    forward: "Forward 10 Seconds",
    /* El mando del volumen. El del altavoz dice lo que VA a hacer, no en
     * qué estado está: un botón rotulado PAUSE mientras está en pausa es
     * el error clásico de esta fila. */
    volume: "Volume",
    mute: "Mute",
    unmute: "Unmute",
    playing: "Playing",
    paused: "Paused",
    /* Mientras Windows prepara la copia reproducible de un vídeo que el
     * navegador no sabe decodificar. Va por delante de PLAYING en el pie
     * porque es lo que el aparato está haciendo AHORA. */
    preparing: "Preparing Picture",
    idle: "No Source",
    photos: "Photos",
    videos: "Videos",
    total: "Total",
  },

  /* Rótulos de lectura. Van en un pozo, en monoespaciada, alineados a la
   * derecha — son valores técnicos, no prosa. */
  readout: {
    files: "Files",
    folders: "Folders",
    size: "Size",
    skipped: "Skipped",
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
/** `29.97` -> `29.97 fps`. */
export function formatFrameRate(rate: number): string {
  return `${Number(rate.toFixed(2))} fps`;
}

/** `7548504` -> `7.5 Mbps`. */
export function formatBitrate(bits: number): string {
  return bits >= 1e6 ? `${(bits / 1e6).toFixed(1)} Mbps` : `${Math.round(bits / 1000)} kbps`;
}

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

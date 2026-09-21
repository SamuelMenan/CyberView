# CyberView — Project Instructions

## 1. Project concept

CyberView is a desktop application for viewing, exploring, and importing photos and videos from digital cameras, especially compact cameras from the 2000s such as Sony Cyber-shot.

The core problem:

1. Remove the SD/microSD card from the camera.
2. Connect it to the PC through an adapter.
3. Windows exposes the camera's folder structure.
4. The user has to navigate folders manually.
5. Photos and videos may be distributed across several folders.
6. It is inconvenient to identify and browse everything.

CyberView solves this with:

**CONNECT CARD → OPEN CYBERVIEW → SELECT CARD/FOLDER → SCAN → SEE ALL MEDIA → VIEW → SELECT → IMPORT**

The application should hide the complexity of the camera's DCIM/folder structure.

The user should not care whether files are inside:

- `100MSDCF`
- `101MSDCF`
- `102MSDCF`
- `PRIVATE`
- `AVCHD`
- or other camera-generated folders.

CyberView should recursively find supported media and present it as one coherent library.

---

## 2. Visual direction — critical

The primary visual reference is the provided Windows Media Player screenshot from the late 1990s / early 2000s.

The intended visual language is specifically:

- Windows Media Player-era software
- Sony digital-camera software
- PictureGear
- Picture Motion Browser
- Windows 2000/XP-era multimedia applications
- software shipped on CDs with digital cameras around 2000–2005

### The register is RETRO-FUTURIST, not period reproduction

An earlier version of this section banned neon, CRT, glitch, cyberpunk,
vaporwave and synthwave outright. That was too restrictive and it was
distorting the product: it pushed every decision toward a literal 2004
reproduction and left no room for the "cyber" half of Cyber-shot.

The chassis is the 2004 artifact — Sony camera software, WMP-era casing,
1px bevels, dense technical readouts. **The register laid over it is openly
cybernetic** — but it comes from the screen of the camera itself, not from
a futuristic palette. White data, amber for what is active, green for
confirmation, red for error. That set is specific, and specificity is what
keeps it from looking generated.

Explicitly allowed, and wanted:

- a camera's own on-screen display as the signal language
- long luminous gradients on the shell and chrome
- a retro-futurist reading of the 2000s, not a museum piece

A correction to an earlier draft of this list: it asked for neon as a
first-class colour, glow on every live readout, and scan lines and grids.
That produced generic science fiction — cyan with a halo is the default
look of every UI template, and it made the product read as generated
rather than designed. The register is specific or it is nothing: it comes
from the screen of a camera, not from a futuristic palette. Glow is for
lamps; scan lines over a photograph make no sense.

### Still wrong

- parody or pastiche of old software
- pixel art
- gamer aesthetics
- a modern SaaS UI with a retro filter dropped on top
- decoration that carries no information

The product should feel like:

> "The official software that could have shipped with a digital camera in
> 2004 — if that camera had been built for a future that never arrived."

Visual technology is nostalgic and futurist at once; engineering must be
modern.

### The window is a floating chassis

CyberView is **not** a classic window. It has no title bar and no menu bar.
The silhouette is non-rectangular and it flies over the desktop, clipped
against whatever is behind it. Every control is integrated into the casing:
the rail, the transport bar, the icon column, and the orb at the top left —
which is the menu, exactly as it is in the WMP reference.

---

## 3. Visual characteristics

The UI should be:

- compact
- metallic
- slightly glossy
- technical
- utilitarian
- information-dense
- nostalgic
- functional

Use primarily:

- cornflower blue for the casing — this is the Cyber-shot identity
- metallic grays, silver, chrome
- black for the stage and deep navy for panels
- white and pale blue for interior panels

And, as first-class colours rather than sparing accents:

- **white** for data — most of what is on screen
- **amber** for whatever is active or in progress: the selected mode, the
  running import, the chosen frame
- **phosphor green** for confirmation: counts, durations, completed work
- **red** for recording and for error

These four belong on the stage, in wells and on dark surfaces, where they
read. On the pale interior they do not contrast and they are the wrong
tool — that is a contrast fact, not a stylistic restriction.

Glow is for lamps only: an LED blooms, a number on a screen does not.
A halo on every value is what makes an interface look like an effect was
applied to it.

Controls may use:

- bevels
- borders
- subtle gradients
- shadows
- highlights
- pressed/unpressed states
- slightly three-dimensional appearance

Buttons should not look like flat modern SaaS controls.

Do not overdo skeuomorphism.

The interface should look like real commercial desktop software, not a parody of old software.

---

## 4. Desktop application, not a web app

CyberView must feel like a real installed Windows application.

Avoid the visual language of:

- SaaS
- dashboards
- Notion
- Linear
- Vercel
- generic Tailwind landing pages
- oversized rounded cards
- excessive empty space
- modern minimalist sidebars
- web-app layouts

Use:

- compact windows
- panels
- borders
- separators
- menus
- technical labels
- bevels
- status indicators
- classic controls
- dense but organized layouts

The application should make good use of the available screen.

---

## 5. Technology

Use:

- Tauri 2
- React
- TypeScript
- Vite

Use Rust/Tauri for native operations.

React/TypeScript should handle:

- UI
- navigation
- application state
- gallery
- filters
- viewers
- user interaction

Native functionality should be encapsulated in Tauri/Rust.

Do not use Electron unless there is a strong technical reason.

---

## 6. Main window

CyberView is a **floating chassis**, not a classic window. No title bar, no
menu bar, no system frame. The silhouette is non-rectangular and flies over
the desktop.

### Top

The casing itself. It carries, and nothing else:

- the **orb** at the top left — the menu (see §21)
- the window buttons at the top right: minimise, **full size** and close —
  the same three in both window modes
- the label over the information panel

> This line used to read "minimise and close, and no more", and the
> reference image for minimum size does show only two. It was built that
> way and then changed back on purpose: two different sets of window
> buttons depending on the mode is an inconsistency the user pays for
> every single time, and reaching full size only through a menu entry
> leaves anyone who does not open that menu shut inside the skin. The
> same three buttons everywhere is both more consistent and simpler, and
> that is worth more here than matching the screenshot exactly.

There is no strip of menu titles. Every command lives where it is used, or
behind the orb.

### Main area

Left:
- camera/library navigation

Center:
- media gallery

Right:
- contextual information / preview / metadata when appropriate

Bottom:
- selection/import/status controls

The exact layout can evolve, but it must preserve the early-2000s multimedia-software character.

---

## 7. Home screen

When no media source is loaded, show a compact software-style home screen.

Example content:

**CYBERVIEW**

**DIGITAL CAMERA MEDIA CENTER**

---

No camera media loaded.

Insert your camera's memory card and select the folder containing your photographs.

`OPEN CAMERA / MEMORY CARD`

`OPEN FOLDER`

---

SUPPORTED MEDIA

PHOTOS  
VIDEOS

This should not look like a modern landing page.

A small camera illustration is acceptable, preferably custom SVG rather than stock photography.

---

## 8. Media scanning

When the user selects a folder or drive, CyberView must recursively scan subdirectories.

Supported image formats should include where practical:

- JPG
- JPEG
- PNG
- WEBP
- HEIC
- TIFF

Supported video formats should include where practical:

- MP4
- MOV
- AVI
- M4V
- MKV

Centralize media-type detection so extensions are not duplicated throughout the codebase.

Represent media types clearly, e.g.:

- image
- video
- unsupported

The application must tolerate old camera file structures and incomplete metadata.

---

## 9. Virtual media library

Do not make the camera's physical folder tree the main browsing experience.

Create a virtual library with:

- ALL
- PHOTOS
- VIDEOS

For example:

CAMERA MEDIA

342 PHOTOS  
18 VIDEOS  
360 TOTAL

All files should appear together regardless of their original subfolder.

---

## 10. Gallery

The gallery is the heart of CyberView.

Show recognizable thumbnails.

Avoid an Instagram/Google Photos aesthetic.

Thumbnails should feel like classic multimedia software:

- small frame/border
- subtle shadow
- compact labels
- filename when useful
- date when useful
- video indicator
- video duration

The image itself remains the primary visual element.

The number of columns should adapt to the window size.

---

## 11. Videos

Videos must be visually distinguishable.

Example:

[ THUMBNAIL ]

▶  
VIDEO  
00:32

Generate a thumbnail when technically reasonable.

Videos must open in an integrated player.

---

## 12. Photo viewer

Opening a photo should create a dedicated viewer experience inspired by classic multimedia viewers.

The image should occupy most of the central area.

Optional right-side information panel:

PHOTO VIEWER

DSC01234.JPG

Sony DSC-H70  
4000 × 3000  
12 MP

[ PREVIOUS ] [ NEXT ]

Keyboard controls:

- `ESC` — close viewer
- `LEFT` — previous
- `RIGHT` — next

Also support sensible zoom controls.

Do not load every full-resolution image into memory.

---

## 13. Video viewer

Provide a simple integrated video player with:

- play/pause
- seek
- volume
- fullscreen
- duration

It does not need to be a professional media player.

Keep it consistent with the classic multimedia visual language.

---

## 14. Metadata

When available, read EXIF/media metadata such as:

- camera manufacturer
- camera model
- date
- time
- resolution
- ISO
- aperture
- shutter speed
- focal length
- file size
- dimensions

Example:

CAMERA INFORMATION

Sony DSC-H70

12 MP  
4000 × 3000

ISO 100  
1/250  
F3.5  
5.0 mm

12/09/2012  
14:32

If metadata is missing, simply show what is available.

The application must never fail because EXIF is incomplete.

Prefer EXIF capture date over file timestamps when valid.

---

## 15. Import system

Import is one of the main features.

The user can select:

- one photo
- multiple photos
- videos
- all media

Then press:

**IMPORT**

Allow the user to choose a destination.

Default suggestion:

`Pictures/CyberView/`

Possible organization:

```text
CyberView/
    2026/
        September/
            Photos/
            Videos/
```

The organization should be configurable later.

### Critical safety rule

Default operation is always **COPY**.

Never automatically:

- delete originals
- move originals
- modify the camera card

CyberView should treat camera media as read-only unless the user explicitly performs an operation that requires otherwise.

---

## 16. Duplicate handling

Never silently overwrite an existing destination file.

If a duplicate exists:

**FILE ALREADY EXISTS**

- SKIP
- REPLACE
- KEEP BOTH

Content-based duplicate detection may be implemented if practical, but must not unnecessarily hurt performance.

---

## 17. Import progress

During import show something like:

IMPORTING MEDIA

23 / 342

DSC00234.JPG

`██████████████░░░░░░`

The progress UI should feel like classic desktop software, not a modern web progress bar.

At completion:

IMPORT COMPLETE

342 photos  
18 videos

`OPEN DESTINATION`

---

## 18. Left navigation panel

The left panel should resemble a classic multimedia navigation panel.

Example:

```text
┌─────────────────────┐
│ CAMERA              │
│                     │
│ ▣ ALL MEDIA         │
│ ▣ PHOTOS            │
│ ▣ VIDEOS            │
│                     │
│ ─────────────────── │
│                     │
│ STORAGE             │
│                     │
│ 1.42 GB / 3.80 GB   │
│ █████████░░░░       │
│                     │
│ Sony DSC-H70        │
└─────────────────────┘
```

Do not turn this into a modern app sidebar.

---

## 19. Information panel

When media is selected, a contextual panel may show:

FILE INFORMATION

DSC01234.JPG

TYPE  
JPEG

SIZE  
3.42 MB

RESOLUTION  
4000 × 3000

DATE  
12/09/2012

CAMERA  
DSC-H70

It should not permanently consume space if it is not useful.

---

## 20. Bottom status/control bar

Use a bottom bar inspired by classic media players.

It can contain:

- previous/next controls
- selection count
- import button
- scan status
- media counts
- progress/status information

Example:

`◀  ▶`

`3 ITEMS SELECTED`

`[ IMPORT ]`

`SCAN COMPLETE`

`342 PHOTOS | 18 VIDEOS`

This is primarily a visual/UX element and should remain compact.

---

## 21. Menus

**There is no menu bar.** An earlier version of this section asked for a
classic strip of menu titles; that contradicts §6 — the chassis floats and
has no system frame to hang a menu bar on.

The single entry point is the **orb** at the top left of the casing. It is
the same control the WMP reference has in the same place, and it opens one
menu with everything in it. Secondary entry: right-click on the gallery, a
cell or a panel, for the actions that belong to that thing.

The groups below survive as the *structure of that menu*, not as titles in
a bar:

### File

- Open Folder
- Open Camera
- Import Selected
- Import All
- Exit

### View

- All Media
- Photos
- Videos
- Details

### Camera

- Scan Again
- Camera Information

### Tools

- Settings
- Cache
- Diagnostics

### Help

- About CyberView

Do not add unnecessary features just to populate menus.

---

## 22. Search

Provide a simple search field:

`Search media...`

Search by:

- filename
- date
- camera model

Do not implement AI or semantic search.

---

## 23. Filters

Keep filtering intentionally simple:

- ALL
- PHOTOS
- VIDEOS

Optional:

- DATE

Do not create dozens of filters.

---

## 24. Drag and drop

Support:

- dragging a folder into CyberView
- dragging a DCIM folder
- dragging files

For example, dragging:

`E:\DCIM`

onto CyberView should automatically begin scanning.

---

## 25. Performance

The application must remain responsive with:

- 100 files
- 500 files
- 1,000 files
- 5,000+ files

Avoid loading all full-resolution images into memory.

Use when appropriate:

- lazy loading
- thumbnail caching
- asynchronous scanning
- background processing
- virtualization for large libraries

The UI must not freeze during scanning.

---

## 26. Thumbnail cache

Cache generated thumbnails locally.

If the same card/folder is reopened, avoid regenerating everything unnecessarily.

Invalidate cache entries when source files change.

Keep the cache local.

---

## 27. Drive/camera detection

If practical with Tauri, detect available removable drives.

Possible display:

CAMERA STORAGE

Sony DSC-H70  
E:  
342 photos  
18 videos

`OPEN`

Do not assume every removable drive is a camera.

Always allow manual folder selection.

If the actual camera model cannot be detected, use:

SD CARD  
E:

Do not fake hardware detection.

---

## 28. Error handling

Do not expose raw system errors to normal users.

Avoid displaying:

- ENOENT
- EACCES
- HRESULT codes
- Rust stack traces

Instead:

**CyberView couldn't access this folder.**

**Please select another location.**

Technical diagnostics may exist separately.

---

## 29. Settings

Keep Settings small.

Possible options:

### General

- Theme: System / Light / Dark
- Language: English / Spanish

### Gallery

- Thumbnail size

### Import

- Default destination
- Folder organization

Do not create unnecessary settings.

---

## 30. Dark mode

Support dark mode.

But it must still resemble dark classic multimedia software.

Do not reduce it to:

`#111` background + `#222` cards.

Use:

- dark panels
- subtle gradients
- borders
- highlights
- metallic/physical controls

---

## 31. Accessibility

The aesthetic can be old-school while the implementation remains modern.

Support:

- keyboard navigation
- focus states
- accessible labels
- logical tab order
- adequate contrast
- meaningful buttons

Do not sacrifice accessibility for nostalgia.

---

## 32. Privacy

CyberView is local-first.

Do not implement:

- accounts
- login
- cloud
- remote storage
- image uploads
- facial recognition
- unnecessary analytics
- external image processing

Photos and metadata should stay on the user's computer.

The app should be usable offline after installation.

---

## 33. Windows compatibility

Priority:

- Windows 10
- Windows 11

Support:

- SD cards
- microSD cards
- USB card readers
- cameras mounted as drives
- DCIM folders
- old camera media formats

Do not assume Sony-only storage structures.

---

## 34. Architecture

Use a clean structure such as:

```text
src/
    components/
    features/
        gallery/
        viewer/
        import/
        camera/
        metadata/
    pages/
    hooks/
    services/
    types/
    utils/
    styles/

src-tauri/
    src/
        filesystem/
        media/
        metadata/
        import/
        commands/
```

Do not put the application into one huge `App.tsx`.

Keep responsibilities separated.

---

## 35. Core services

Create clear abstractions for:

- `FilesystemService`
- `MediaScanner`
- `MetadataService`
- `ThumbnailService`
- `ImportService`
- `DuplicateService`
- `CacheService`

The UI should not contain complex filesystem logic.

---

## 36. TypeScript

Use strict TypeScript.

Avoid `any` unless absolutely necessary.

Create clear domain types such as:

- `MediaItem`
- `PhotoItem`
- `VideoItem`
- `CameraDevice`
- `ImportJob`
- `ImportResult`
- `MediaMetadata`
- `ScanResult`

---

## 37. Tauri/Rust

Use real, documented Tauri APIs.

Do not invent APIs.

Native functionality should be properly encapsulated in Tauri/Rust.

Do not expose arbitrary filesystem access unnecessarily.

Use only the permissions/capabilities required.

---

## 38. Security

Follow Tauri security best practices.

Avoid:

- arbitrary filesystem access
- unnecessary commands
- arbitrary code execution
- unsafe APIs

Keep the frontend/native boundary explicit.

---

## 39. Demo/development mode

The app must work without a camera connected.

`OPEN FOLDER` should allow selecting any folder.

This is the primary development/testing mechanism.

Do not require a real camera to test the application.

---

## 40. Testing

Test critical logic:

- recursive scanning
- media type detection
- sorting
- filtering
- EXIF extraction
- import
- duplicate handling
- error handling

Visual testing can be lighter.

---

## 41. README

Create a `README.md` containing:

- project overview
- features
- prerequisites
- installation
- development
- build
- architecture
- permissions
- troubleshooting

Document important architectural decisions.

---

## 42. Development phases

Develop incrementally.

### Phase 1
- Tauri
- React
- TypeScript
- Vite
- project structure
- visual foundation

### Phase 2
- filesystem access
- open folder
- recursive scanning

### Phase 3
- image/video detection

### Phase 4
- gallery

### Phase 5
- photo viewer

### Phase 6
- video viewer

### Phase 7
- metadata

### Phase 8
- import

### Phase 9
- duplicate handling

### Phase 10
- thumbnail cache

### Phase 11
- performance

### Phase 12
- visual polish

### Phase 13
- accessibility

### Phase 14
- Windows packaging

Every phase should leave the project functional.

---

## 43. Architecture-first requirement

Before writing a large amount of code, analyze the project.

First explain:

1. technical architecture
2. folder structure
3. required dependencies
4. Tauri commands
5. filesystem strategy
6. media scanning strategy
7. thumbnail strategy
8. metadata strategy
9. import strategy
10. duplicate strategy
11. caching strategy
12. drive detection strategy
13. potential technical problems
14. proposed solutions

Then begin implementation.

Do not improvise the architecture halfway through the project without explaining why.

---

## 44. Important design rule

Do not simply use modern CSS and add a gradient, shadow, and border and call it retro.

The visual language must be coherent.

Study the provided Windows Media Player reference for:

- proportions
- density
- panel hierarchy
- controls
- borders
- contrast
- gradients
- depth
- information layout

Create an original CyberView identity inspired by that language.

Do not literally copy Windows Media Player.

CyberView must have its own branding and layout.

---

## 45. Product personality

CyberView should feel like:

> A digital-camera program from 2004 that somehow became extremely good.

The nostalgia should come from the interface's underlying design language, not from superficial effects.

The application should feel believable.

---

## 46. What CyberView is NOT

Do not turn CyberView into:

- Google Photos
- Lightroom
- a professional DAM
- a photo editor
- a social network
- a cloud platform
- an AI photo manager
- a SaaS product
- a generic file explorer

Its purpose is:

**VIEW + ORGANIZE + IMPORT DIGITAL CAMERA MEDIA**

---

## 47. Core UX principle

When choosing between:

A. more functionality

and

B. a simpler experience

choose B.

CyberView should do one thing extremely well.

If a feature does not directly improve:

- viewing
- organizing
- or importing

digital camera photos/videos, it probably does not belong.

---

## 48. Final experience

The ideal flow is:

1. Open CyberView.
2. Select camera/card.
3. Scan.
4. See:

   `Sony DSC-H70`
   `342 Photos`
   `18 Videos`

5. Open library.
6. Browse all media.
7. Filter All / Photos / Videos.
8. Open a photo.
9. Navigate between photos.
10. Select media.
11. Press Import.
12. Choose destination.
13. Copy files.
14. Show completion.
15. Open destination.

The entire experience should be understandable without a tutorial.

---

## 49. Final priorities

Prioritize in this order:

1. EXPERIENCE
2. VISUAL IDENTITY
3. SIMPLICITY
4. PERFORMANCE
5. ROBUSTNESS
6. MAINTAINABILITY

The final result should feel like:

**2000s desktop multimedia software**
+
**modern engineering**
+
**excellent local photo browsing**

CyberView should feel like it has always existed.

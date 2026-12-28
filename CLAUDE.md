# CyberView

Desktop app to view and import photos/videos from digital cameras
(especially 2000s compacts like Sony Cyber-shot).
Tauri 2 + React + TypeScript + Vite. Windows 10/11 is the target.

Visual language: Windows Media Player 7/8/9 — see `referencias/`.
Engineering: 2026.

**There are two window modes, and each has its own reference.** They are
not competing looks; they are the two modes WMP itself had, skin and
full. Reading one against the other is how the design goes wrong.

| Mode | Reference | What it is |
|---|---|---|
| **Min size** | `referenciafinal copy.jpg` | The floating chassis. Non-rectangular silhouette, wing and tiles on the left, **no title bar and no menu bar** — the top band holds only the orb and the window buttons. |
| **Full size** | `Windows-Media-Player-9.png` | The docked layout. Title strip, then menu bar in its own band, then the application. |

Use `referenciafinal copy.jpg` and not `referenciafinal.jpg` for the min
size: it is the same shot over a yellow background, and that contrast is
what makes the silhouette's edge readable at all. The plain one loses the
outline against a dark desktop.

`windows-media-player.webp` (WMP8) stays canonical for the **palette and
the airbrushed casing** in both modes.

The body is the same in both: wing and rail on the left, black stage in
the centre, panel on the right, status strip and transport bar at the
foot. What differs is only what sits above it.

NOT a Windows 2000 dialog box. The reference is a cornflower-blue
airbrushed shell around a pure black stage, not a silver chassis. If the
palette drifts toward warm grey, it is wrong.

**Retro-futurist, not period reproduction.** The chassis is the 2004
artifact; the register laid over it is openly cybernetic.

**The signal language is a camera's OSD, not a neon palette.** White for
data, amber (`--cv-active`) for whatever is active or in progress, green
for confirmation, red for recording or error. That set is specific, which
is the whole point — an earlier version used cyan with glow everywhere and
it read as generic sci-fi, the default output of any UI template. The
"cyber" in Cyber-shot was never cyan neon; it was silver-and-blue
industrial design with a white-amber-green screen.

Rules that follow from that:

- **Glow is for lamps only.** An LED blooms; a number on a screen does
  not. Today that means two LED dots and nothing else. If you find
  yourself adding `text-shadow` to a value, you are decorating.
- **No coloured seams on panels.** A 1px lit edge on every well is the
  sci-fi UI-kit move. The 1px hard bevel already separates them.
- **No scan lines over content, no background grids.** They were tried
  and removed: a CRT overlay on top of a photo makes no sense, and the
  grid was template filler.

What stays wrong: parody, pixel art, gamer aesthetics, and a modern SaaS
UI with a retro filter on top.

**The window is a floating chassis.** No *system* frame: the silhouette is
non-rectangular and flies over the desktop (`decorations: false` is
load-bearing). Every control is drawn by us and integrated into the
casing.

**The silhouette is the window, not a transparent picture of one.** The
window region is clipped to the outline with `SetWindowRgn`
(`window/shape.rs`), the way WMP skins did it in 2002. `transparent: true`
would leave a rectangle behind: the desktop shows through the alpha, but
the box is still there, still swallowing clicks over the empty corners and
still betraying itself when the window is dragged. With a region there is
no box — outside the outline there is no window at all.

The cost is a hard, aliased edge, because GDI does not antialias a region.
That is not a defect to hide; it is what the era looked like.

The points come from the frontend: `Casing` flattens the very `<path>`
it draws and sends it over. Reimplementing those curves in Rust would give
two silhouettes that drift apart the first time anyone edits one.

**At full size the chassis is three bands**, and getting the order wrong
is what makes it stop looking like the reference:

1. **Title strip** — app name on the left, window buttons on the right.
   Drawn by us, not by Windows. It is the drag region.
2. **Menu bar** — `File View Tools Help`, in a band of its own, directly
   under the title strip. This is how classic applications stack, and it
   is why the menu must not share a band with anything else.
3. **The application** — the orb at the top left, the wing and rail, the
   stage, the right panel, the status strip and the transport bar.

**At min size there are none of bands 1 and 2.** The top band holds the
orb on the left and the window buttons on the right, and nothing else.
The top edge dips in a scoop right where a title strip would go, so a
title strip there is not merely off-style — it gets clipped by the
silhouette. Putting either band into min size is a bug.

A rule here was reversed and the reasoning is worth keeping. This file
used to forbid a menu bar outright, everywhere, and route everything
through the orb; that holds for min size, and at full size the orb alone
had nowhere to put the dozen commands the layout needs.

The orb stays in both modes. At full size it belongs to band 3, not to
the title strip. It is the identity of the top-left corner throughout.

Reference docs, read on demand — do not load unless relevant to the task:
- `PLAN.md` — architecture decisions and rationale
- `SPEC.md` — full product specification
- `docs/CARCASA.md` — how to change each part of the casing safely
- `VISUAL.md` — the visual system as built: what each piece does, where it
  lives, and **what was tried and discarded**. Read it before touching
  anything visual; its last sections exist to stop the same three mistakes
  being repeated.

---

## Commands

```bash
npm run tauri dev                                    # dev with HMR
npm run tauri build                                  # Windows installer
npm run typecheck                                    # typecheck
npm run lint                                         # eslint
npm run look                                         # compare every screen with the approved captures
npm test                                             # vitest
cargo test   --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
```

---

## Safety invariant — never violate

The source card is **read-only**.

No function that moves, deletes, renames or writes to the source path
exists anywhere in `src-tauri/`. Not disabled, not behind a flag, not
unreachable — absent. The import operation is COPY, and COPY only.

If a task seems to require writing to the source, stop and ask.

---

## Visual rules — non-negotiable

- **Two depth systems, with an explicit border between them.**
  SHELL (outer casing, library rail, transport bar): airbrushed — long
  gradients, soft shading, rounded corners. INTERIOR (anything inside a
  panel: buttons, fields, wells, cells, bars): hard 1px bevel, square.
  A component belongs to one system or the other, never both. Collapsing
  them into one is what turns this into a Windows 2000 dialog.
- `border-radius: 0` on every interior control.
  Five exceptions, and only five: the outer window shell
  (`--cv-radius-shell`), the library rail tabs (right edge rounded), the
  transport bar's buttons, the radio button, and the LED dot. The rule
  exists so that **rectangles** never get rounded — that is what turns
  this into a 2020 UI. The last two are round because the shape *is* the
  meaning of the control: a square radio is a checkbox, a square LED is
  not an LED. When in doubt, it is square.
  The transport exception is the whole row and not only the big knob.
  It used to read "the circular transport button", singular, from when
  play was the only one built. In the reference every control in that
  bar is a disc — stop, previous, next and the two skips — and a square
  stop next to a round play reads as two devices sharing one bar. They
  are the keys of an appliance, and the shape is what says so.
- **Depth** comes from 1px hard offsets, never blur. Shell depth may use
  soft shading (`--cv-shell-shade`), as may menus and modals.
  **Light is not depth**, but it is also not free: emission is for lamps
  only — see the OSD rules above. A blurred *shadow* under an interior
  control is still wrong.
- Interior gradients stay under 12% luminance travel. Shell and chrome
  gradients have no limit — the reference transport bar travels 31.8%,
  and that travel *is* the gesture. Neon gradients on the stage are
  exempt: they are light, and the 12% rule is about shading a surface.
- Relief uses the `.cv-out` / `.cv-in` / pressed classes in
  `styles/chrome.css`. Do not invent new bevels inside components.
- `--cv-osd`, `--cv-active`, `--cv-phosphor`, `--cv-amber` and `--cv-red`
  are readout colors: **stage and well only**. This is arithmetic, not
  taste — no hex passes AA on both the pale chassis and the black stage.
  For error text on chassis use `--cv-red-ink`; for live values, put them
  in a well.
- Colors come from `--cv-*` tokens only. Zero literal hex in components.
- Type: Tahoma 11px for UI, monospace 10px for technical readouts
  (sizes, resolutions, durations, ISO), right-aligned.
- Spacing grid is 4px. Panel padding 6–8px. Nothing below 10px font size.
- `:focus-visible` is `outline: 1px dotted; outline-offset: -3px`.
- No Tailwind, shadcn, MUI, or any component library that ships styles.
  Radix is allowed for behavior only (dropdown menu, dialog, menubar)
  with zero imported CSS. `react-menubar` is allowed now that the menu
  bar exists — keyboard traversal across a menu bar is exactly the kind
  of behaviour worth not hand-rolling.

If something resembles a landing page, a dashboard, a SaaS card or a
2026 sidebar, it is wrong. Dense and utilitarian beats airy.

Dark mode is the same shell cast in navy — same geometry, same bevels,
same metrics. Only the token block changes. Never `#111` + cards.
WMP8 already contains its own dark palette in its deep panels (`#313C66`)
and transport strip (`#1D2239`); dark mode is taken from there, not
invented. Light is canonical and decides visual questions.

---

## Architecture rules

- **Rust owns the disk. React owns the screen.** No exceptions.
- Zero filesystem logic in TypeScript. `services/` is the only layer that
  calls `invoke()`; components never call it directly.
- Frontend imports go one way: `app` → `shell`, `features` → `ui` →
  `store` → `services` → `utils` → `types`. `shell` and `features` do not
  know each other. `layers.test.ts` enforces it.
- Only `shell/casing/` places things in the window. A region fills its
  slot and never positions itself. Read `docs/CARCASA.md` before touching
  the casing.
- `App.tsx` stays under 80 lines: shell plus view selection.
- No router. The active view derives from `store/ui.ts`.
- Thumbnails travel over the `cvthumb://` URI protocol. Originals travel
  over `cvmedia://` with Range support. **Never** over IPC, never base64.
- Scanning emits events (`scan:started`, `scan:batch`, `scan:progress`,
  `scan:finished`, `scan:error`). It does not return an array.
- Supported extensions live only in `src-tauri/src/media/formats.rs`,
  exposed to the frontend via `get_supported_formats()`. A second list in
  TypeScript is a bug.
- Import is two phases: `plan_import` computes and detects conflicts and
  writes nothing; `execute_import` writes after the UI resolves them.
- File copies are atomic: write `.cvpart`, verify size, restore mtime,
  then rename.
- Strict TypeScript. No `any` without a comment explaining why.

---

## Errors

Never surface `ENOENT`, `EACCES`, `HRESULT`, or a Rust panic message to
the user. Every error crosses `src-tauri/src/error.rs` and comes out as a
human sentence ("CyberView couldn't access this folder.").

Per-entry failures never abort an operation. A scan with 3 unreadable
folders still returns the other 4,997 files and reports the skips.

---

## Scope

CyberView does one thing: **view, organize and import camera media.**

It is not Google Photos, Lightroom, a DAM, an editor, or a file explorer.
When choosing between more capability and a simpler experience, choose
simpler. If a feature does not directly improve viewing, organizing or
importing, it does not belong — say so instead of building it.

No network. No accounts. No cloud. No AI. No telemetry. No auto-updater.
`tauri.conf.json` declares no HTTP capability, and that is the guarantee.

---

## Working agreement

- Do **not** re-propose the architecture at the start of a session. It is
  settled in `PLAN.md`. Raise a specific objection if you have one.
- Do not scaffold or regenerate project setup. It exists.
- Ask before adding any dependency. The dependency list in `PLAN.md`
  section 4 is deliberate and each entry was justified.
- Prefer editing existing files over creating new ones.
- Work in small, reviewable units. Stop and report rather than pushing
  through an ambiguous decision.
- UI copy is English (`ALL MEDIA`, `IMPORT`, `SCAN COMPLETE`), centralized
  in `frontend/src/strings.ts`. No hardcoded user-facing strings in components.
  Spanish is added later from that file.

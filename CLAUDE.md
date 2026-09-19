# CyberView

Desktop app to view and import photos/videos from digital cameras
(especially 2000s compacts like Sony Cyber-shot).
Tauri 2 + React + TypeScript + Vite. Windows 10/11 is the target.

Visual language: Windows 2000/XP-era multimedia software (Windows Media
Player, Sony PictureGear). Engineering: 2026.

Reference docs, read on demand — do not load unless relevant to the task:
- `PLAN.md` — architecture decisions and rationale
- `SPEC.md` — full product specification

---

## Commands

```bash
npm run tauri dev                                    # dev with HMR
npm run tauri build                                  # Windows installer
npx tsc --noEmit                                     # typecheck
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

- `border-radius: 0` everywhere. Two exceptions: window chassis (3px),
  circular transport button in the action bar.
- Depth comes from **1px hard offsets**, never blur. The only blur in the
  entire app is 3px under dropdown menus and modals.
- Relief uses the `.cv-out` / `.cv-in` / pressed classes in
  `styles/chrome.css`. Do not invent new bevels inside components.
- Colors come from `--cv-*` tokens only. Zero literal hex in components.
- Type: Tahoma 11px for UI, monospace 10px for technical readouts
  (sizes, resolutions, durations, ISO), right-aligned.
- Spacing grid is 4px. Panel padding 6–8px. Nothing below 10px font size.
- `:focus-visible` is `outline: 1px dotted; outline-offset: -3px`.
- No Tailwind, shadcn, MUI, or any component library that ships styles.
  Radix is allowed for behavior only (menubar, dialog) with zero imported CSS.

If something resembles a landing page, a dashboard, a SaaS card or a
2026 sidebar, it is wrong. Dense and utilitarian beats airy.

Dark mode is the same chassis cast in gunmetal — same geometry, same
bevels, same metrics. Only the token block changes. Never `#111` + cards.

---

## Architecture rules

- **Rust owns the disk. React owns the screen.** No exceptions.
- Zero filesystem logic in TypeScript. `services/` is the only layer that
  calls `invoke()`; components never call it directly.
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
  section D is deliberate and each entry was justified.
- Prefer editing existing files over creating new ones.
- Work in small, reviewable units. Stop and report rather than pushing
  through an ambiguous decision.
- UI copy is English (`ALL MEDIA`, `IMPORT`, `SCAN COMPLETE`), centralized
  in `src/strings.ts`. No hardcoded user-facing strings in components.
  Spanish is added later from that file.

# Sticky Notes Project Guide

## Features Overview

### Available

- **Independent sticky-note windows:** Each memo is a transparent, borderless Tauri window with saved location and size, pin/always-on-top, compact/expanded modes, and text or checklist content.
- **Minimal memo chrome:** A 15px top drag strip, subtle paper texture and shadow, and controls that appear on hover or keyboard focus.
- **Memo manager:** Search, categories, custom drag ordering, pinning, colors, open-window tracking, and note actions.
- **Attachments:** Add arbitrary files with the picker or drag/drop, open them with the system default app, and remove the attachment link without deleting the original file.
- **Organization and history:** Todo view, timeline, soft-delete trash with restore, and JSON/CSV export.
- **Pomodoro:** Stopwatch/countdown sessions, laps, history, statistics, and a compact always-on-top timer.
- **System features:** Global shortcuts, tray menu, edge docking, privacy-category lock, and signed in-app updates.
- **Language:** English base wording and a language selector for English or Hong Kong Traditional Chinese (`zh-HK`).
- **Priority management:** Red/yellow/green priority edges in the manager, a priority selector in each memo, priority-first sorting, optional auto-pin, and arranging visible memo windows by priority.
- **Typography and paper:** Per-note font family, 12–32px size, text color, pastel paper colors, and inline bold/italic/underline/text-color formatting.
- **Images:** Add images with the image picker, drag-and-drop, or Ctrl+V while editing. Images are resized/encoded as WebP in local app data, with in-note resizing and full-size preview.
- **Drawing overlay:** Pen and highlighter ink persist as normalized vector strokes; Ink Mode locks text editing and supports per-stroke erasing, undo, and Ctrl+Shift+D.

## User Guideline

### Current controls

- Default global shortcuts: `Ctrl+Shift+N` creates a text memo, `Ctrl+Shift+V` creates a memo from clipboard text, `Ctrl+Shift+Q` opens quick capture, and `Ctrl+Shift+P` toggles the Pomodoro window. Change these in **Settings → Shortcuts**.
- Pin a memo to keep it above other windows. Double-click its card/body to switch compact and expanded modes.
- Click the priority dot in a memo's header to select High, Medium, or Low. Manager card edges show red, yellow, or green respectively. Choose **Auto-pin high priority** in Settings → General to keep newly high-priority notes above other windows.
- Use the manager's sort menu to sort the list by priority or arrange currently open memos along the screen edge in priority order.
- Hover over or keyboard-focus a memo to reveal its controls; the uncluttered top edge remains a drag region.
- Choose a memo's accent color from the manager; it appears on the card's note icon. In an expanded memo, use the compact style controls to select font, size, text color, and paper color; select text and use the inline toolbar for formatting.
- Add general file attachments by dragging files onto a memo or using its attachment picker. Use the image button, drag an image, or paste a screenshot with Ctrl+V in the editor for an optimized preview; resize the preview from its lower-right corner and click it to inspect at full size.
- Toggle Draw Mode with the pencil button or Ctrl+Shift+D. Choose Pen, Highlighter, or Eraser; Ctrl+Z undoes the last stroke while Draw Mode is active. Text editing resumes when Draw Mode is off. Saved strokes remain visible in compact mode and scale with the memo.
- Deleted notes remain in Trash for restoration before automatic cleanup.
- New installations default to Hong Kong Traditional Chinese (`zh-HK`) and the light theme. Users can switch between English and Hong Kong Traditional Chinese in **Settings → General → Language**; saved preferences are retained.

## Developer Guideline

### Stack and layout

- Frontend: React 19, TypeScript, Vite, and Lucide icons.
- Desktop/backend: Tauri v2 and Rust. The manager, note, quick-capture, and Pomodoro windows have separate HTML entry points.
- Persistence: SQLite via `rusqlite`; commands are exposed from `src-tauri/src/main.rs`.

```text
index.html / note.html / capture.html / pomodoro.html
src/
  App.tsx, NoteApp.tsx, CaptureApp.tsx, PomodoroApp.tsx
  components/       Shared manager/settings/todo/timeline UI
  hooks/            Window and timer hooks
  pomodoro/         Timer data helpers and preferences
  types.ts          Frontend models matching Rust payloads
src-tauri/
  src/main.rs       Tauri setup, commands, tray, dynamic note windows
  src/db.rs         SQLite schema, migrations, models, and queries
  capabilities/     Tauri v2 window/API permissions
  tauri.conf.json   Window, frontend, security, and bundling configuration
```

### SQLite and local assets

- `db::init_db` creates base tables; `db::migrate` advances `meta.schema_version`. The current schema is version 5.
- Keep Rust database structs, `NOTE_COLS`/row mapping, TypeScript interfaces, and test fixtures synchronized when adding fields. Make migrations idempotent and preserve existing note/category data.
- Several note fields use dedicated atomic commands; priority, typography, paper color, ink strokes, pinning, category, and window style must not be added to a stale whole-note write path.
- `content` remains plain text for search/export; `rich_content` contains sanitized inline-formatting markup. Ink strokes are normalized vector points serialized as JSON.
- Installed builds store data under `%APPDATA%\com.stickynotes.app`; portable builds use `data\` beside the executable when `portable.txt` is present.
- Arbitrary file attachments retain their original file paths. Optimized image attachments live under `<resolved app data>\images\` as WebP; SQLite stores only relative paths and `managed = 1`. The asset protocol scope is granted only for managed image files.

### Localization

- English wording in `src/i18n/en.ts` is the source of truth. Use lowercase-first camelCase keys (for example, `deleteNote`) in `t()` calls and keep matching entries in `src/i18n/zh-HK.ts`.
- Support English (`en`) and Hong Kong Traditional Chinese (`zh-HK`) only. Preserve user-authored note content and stored category names.
- The database does not identify the original default categories individually. For display and CSV export, exact matches to the six legacy default names are localized, including custom categories with identical names; other names are unchanged. JSON exports retain the stored names. Previously generated titles and lap names are not rewritten.

### Windows development and packaging

Requirements: Windows 10/11, Node.js, stable Rust, WebView2, and the Tauri v2 Windows prerequisites.

```powershell
npm install
npm run build
npm run lint
node --test tests\i18n.test.cjs
node --test tests\fileDrop.test.cjs
npm run tauri dev
npm run tauri build
npm run tauri:portable
cargo test --offline --manifest-path src-tauri/Cargo.toml
```

`npm run build` runs `tsc -b` followed by the Vite production build. Use in-memory SQLite tests for migrations; do not run development tests against a user's AppData database. Keep `src-tauri/capabilities/default.json` in sync when frontend code starts calling additional Tauri APIs.

The development server uses `http://localhost:1420`, matching Tauri's `devUrl`. If port 1420 is occupied, Vite stops with an error instead of silently switching ports; free the port or update both configurations together.

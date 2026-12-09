---
name: sticky-memo-dev
description: Work safely on Sticky Notes, a Windows Tauri v2, React, Rust, and SQLite desktop memo app.
---

# Sticky Notes Development

Use this skill when changing this repository. It is a Windows-first Tauri v2 desktop app; preserve its local-first storage model, independent windows, and lightweight memo UX.

## Architecture

- React 19, TypeScript, and Vite frontends are in `src/`. `index.html`, `note.html`, `capture.html`, and `pomodoro.html` are separate Tauri webview entry points. `src/App.tsx` is the manager; `src/NoteApp.tsx` is each memo window.
- Tauri v2 and Rust commands are in `src-tauri/src/main.rs`. SQLite structs, row mapping, schema initialization, migrations, queries, and CRUD are in `src-tauri/src/db.rs`. Frontend/Rust payloads are mirrored in `src/types.ts` and Rust `Serialize` structs.
- `tauri.conf.json` configures bundling and the manager window. Note windows are created dynamically in Rust; update their builder when changing note-window behavior. Keep `src-tauri/capabilities/default.json` aligned with any new Tauri API permissions.
- `src/note.css` styles memo windows; `src/App.css` styles the manager. Keep memos quiet and paper-like: minimize persistent chrome and reveal controls contextually.
- User data is stored in `sticky_notes.db` under AppData, except portable mode, which uses the executable's `data` directory when `portable.txt` exists. Attachments and other user assets must follow the same resolved data directory.
- The current SQLite schema is v5. Note priorities sort high-to-low (1–3); typography, paper color, and ink use dedicated atomic commands. Images are compressed in the frontend and stored as managed WebP files under the resolved data directory.

## Persistence and migrations

- `db::init_db` creates baseline tables; `db::migrate` applies ordered, idempotent migrations using `meta.schema_version`. Increment the version and preserve existing rows/defaults.
- Migration tests use in-memory SQLite. Add tests for both upgrading an older schema with existing data and running the latest migration repeatedly.
- Whenever a note field changes, update the Rust `Note`, `NOTE_COLS`, `row_to_note`, inserts/updates, TypeScript `Note`, and relevant test fixtures together.
- Some fields are intentionally changed only through atomic commands (`is_pinned`, category, color/style, ordering) to prevent stale note-window snapshots from overwriting manager changes. Preserve that boundary; use dedicated commands for concurrently edited fields.
- Use parameterized SQL. Resolve managed file paths against the app's data directory and reject path traversal. Do not store image bytes in SQLite.
- Keep plain `content` synchronized for search/export when updating sanitized `rich_content`. Ink points remain normalized to 0–1 so overlays survive memo resizing. Grant asset-protocol access only to managed image files, including portable-mode paths.

## Localization

- English is the source wording. User-facing UI supports English (`en`) and Hong Kong Traditional Chinese (`zh-HK`) only; Windows `zh-HK` selects the Chinese dictionary and other locales fall back to English. Persist the user's selection and keep independent webviews and native tray labels in sync.
- Keep both project guides current: update `PROJECT_GUIDE.md` in English and `PROJECT_GUIDE.zh-HK.md` in Hong Kong Traditional Chinese together whenever features, user instructions, developer workflows, or supported behavior described by either guide changes. Preserve matching section structure and meaning; keep code paths, identifiers, commands, and locale codes unchanged.
- Keep translations in the shared i18n dictionaries. Do not translate note content or user-defined category names. Existing seeded category labels may be translated at the presentation boundary; do not rewrite user data as a localization shortcut.
- Use lowercase-first camelCase lookup keys (for example, `deleteNote`) in `t()` calls; keep the English source wording in `src/i18n/en.ts` and matching Hong Kong translations in `src/i18n/zh-HK.ts`.
- Localize tooltips, placeholders, errors, dialogs, tray menus, and accessibility text, not just visible headings.

## Windows development and verification

- Install JavaScript dependencies only when required by a package-manifest change: `npm install`.
- Frontend type-check/build: `npm run build`. Lint: `npm run lint`.
- Rust unit tests: from the repository root run `cargo test --offline --manifest-path src-tauri/Cargo.toml` when dependencies are available offline; otherwise report the missing dependency rather than silently switching to network access.
- Run the desktop app with `npm run tauri dev`; package Windows installers with `npm run tauri build` after verifying Tauri/Rust prerequisites. Avoid destructive operations on AppData or user databases; exercise migrations against in-memory test databases.
- If `npm run tauri build` fails because `cargo metadata` cannot run `cargo` ("program not found"), check `Get-Command cargo` before reinstalling Rust. On Windows, Rustup normally puts Cargo in `$env:USERPROFILE\.cargo\bin`; if `cargo.exe` exists there but is missing from `PATH`, add it to the current PowerShell session with `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`, verify with `cargo --version`, then retry the build. For a permanent fix, add `%USERPROFILE%\.cargo\bin` to the user `Path` and restart the terminal or VS Code. If Cargo is not installed, install Rust via Rustup; Tauri Windows builds also require the Visual Studio C++ build tools and Windows SDK.
- For changes spanning React and Rust, run the focused Rust tests and frontend build before broader checks. Report failures explicitly.

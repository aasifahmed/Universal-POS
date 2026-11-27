# Universal POS (Tauri + SQLite)
Offline Windows POS for restaurants, clothing/shoe stores, clinics, hardware stores and schools.

## Get the .exe (no setup on your PC)
1. Create a free GitHub repo and upload this folder.
2. Open the **Actions** tab → **Build Windows EXE** → **Run workflow**.
3. After ~10 min download the artifact **Universal-POS-Setup** (the installer .exe).

## Build locally (Windows)
Install Node 20, Rust (rustup), then: `npm install` → `npx tauri icon app-icon.png` → `npm run tauri build`.
Installer: `src-tauri/target/release/bundle/nsis/`. Dev mode: `npm run dev`.

## Where to edit
- `src/app.js` – screens & logic. Business presets are at the top (`PRESETS`).
- `src/style.css` – look and feel.
- `src-tauri/src/lib.rs` – database schema (`SCHEMA`) and commands.
Data lives in `%APPDATA%\com.universalpos.app\pos.db`; backups in the `backups` folder beside it.

## v1.1 additions
Logins & roles (cashier / manager / admin, PIN-based), split payments with change, Tables/Appointments (held orders), returns & refunds (restock automatically), Reports (date range, by method/item/cashier), CSV export to `Documents\UniversalPOS-Exports`. Extra code lives in `src/extra.js`; new tables in `lib.rs`. Existing v1.0 data upgrades automatically. The first launch asks you to create the owner (admin) account.

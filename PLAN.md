# Electron → Tauri Migration Plan

## Objectives
- Replace the Electron runtime with a Tauri shell while preserving MarkText core functionality.
- Shift backend responsibilities handled through Axios in the renderer to Rust commands executed inside Tauri.
- Maintain the Vue 2 renderer UX and existing build/test workflows where possible, while introducing Tauri build tooling.
- Ensure the migrated application runs on macOS, Windows, and Linux with feature parity for priority flows (launch, open files/folders, editing, theme switching, preferences, notifications, printing, spell checking).

## Phase 0 – Discovery & Prerequisites
1. **Inventory Electron usage**
   - Map all Electron-specific APIs used in `src/main/**` (BrowserWindow, Tray, Menu, ipcMain, protocol handlers, clipboard, nativeTheme, shell, dialog, app lifecycle, single-instance lock, etc.).
   - Catalogue helpers relying on Node integration (filesystem watchers, child processes, native modules like `keytar`, `native-keymap`).
   - Classify features into (a) Required for initial Tauri MVP, (b) Nice-to-have for later parity, (c) Can be replaced with web alternatives.
2. **Document renderer dependencies on Electron/Node**
   - Flag imports of `electron`, `@electron/remote`, `vue-electron`, and Node modules exposed in the renderer via webpack aliases.
   - Identify IPC channels and custom events the renderer expects.
3. **Audit Axios usage**
   - Track modules piping network calls through `src/renderer/axios` and other libraries performing HTTP (Unsplash, GitHub REST API, update checks, etc.).
   - For each remote feature, note request methods, payloads, authentication, and error handling expectations.
4. **Check toolchain prerequisites**
   - Ensure Rust toolchain (>=1.75), `cargo`, `npm/yarn`, and `@tauri-apps/cli` availability or plan to vendor the CLI locally.
   - Decide on using Yarn 1 with `workspace-root` install or switching to npm; document any blockers.

## Phase 1 – Establish Tauri Scaffold
1. **Generate `src-tauri` workspace**
   - Use `tauri init` (or manual scaffold if offline) to create `src-tauri/Cargo.toml`, `src-tauri/src/main.rs`, and `tauri.conf.json`.
   - Configure Cargo package metadata (name, bundle identifiers, version) to mirror `package.json`.
2. **Configure Tauri app entry**
   - Inside `src-tauri/src/main.rs`, create Tauri builder that:
     - Sets the main window label (`main`) and loads frontend from `dist/index.html`.
     - Registers global state/single-instance logic to mirror existing behavior.
     - Hooks theme change, file open, system events using Tauri APIs/plugins.
3. **Add front-end dev/build integration**
   - Update `package.json` scripts (`dev`, `build`, `release:*`) to run `tauri dev`/`tauri build`, delegating renderer bundling to webpack before invoking Tauri.
   - Ensure `.electron-vue` scripts either adapt to emit static assets into `dist/renderer` and copy to `dist`, or replace with a simplified webpack config for Tauri.
4. **Prune Electron tooling**
   - Remove Electron-specific dev dependencies (`electron`, `electron-builder`, `electron-rebuild`, etc.) gradually once Tauri build scripts pass.
   - Double-check native modules—plan to substitute with Rust or tauri-plugin equivalents.
5. **Update documentation/config**
   - Replace `electron-builder.yml` with equivalent entries in `tauri.conf.json` (icons, bundler settings, file associations).
   - Document new dev workflow in `README.md`/`CONTRIBUTING.md`.

## Phase 2 – Renderer Adaptation
1. **Remove Electron renderer glue**
   - Swap out `vue-electron` usage for vanilla Vue + Tauri IPC wrappers.
   - Replace `global.marktext.env` injection with Tauri-managed state (e.g., `tauri::api::process::Command`, window labels, environment plugin).
2. **Introduce Tauri JS API**
   - Add `@tauri-apps/api` imports for clipboard, shell open, dialogs, notifications, filesystem, theme.
   - Build a small adapter layer in `src/renderer/tauriBridge` exposing former Electron APIs.
3. **Refactor IPC calls**
   - List ipcRenderer channels; create matching Tauri `invoke` commands or event listeners.
   - Update renderer services/stores to call the new bridge.
4. **Adjust build pipeline**
   - Ensure webpack outputs static assets (index.html, css/js) compatible with Tauri’s asset loader (no dynamic protocol usage).
   - Update environment variable handling to use `.env` files consumed by both webpack and Tauri config.

## Phase 3 – Recreate Main-Process Features in Rust
1. **Window and menu system**
   - Port `EditorWindow` and `SettingWindow` management into Rust (possibly with multi-window Tauri APIs).
   - Rebuild menus, dock/jump list, tray integration using `tauri::menu` and platform-specific conditional compilation.
2. **State & preferences**
   - Migrate settings storage from existing Node modules to Rust (leverage `tauri-plugin-store` or custom serde with JSON files under app directories).
   - Mirror `Accessor` responsibilities: file system helpers, menu access, window manager, data center (recent documents, watchers).
3. **File I/O and watchers**
   - Implement file opening/saving, folder navigation, watchers through Rust (e.g., `notify` crate) and expose via commands/events.
   - Ensure screenshot/image utilities (if still required) are either ported or deferred with deprecation plan.
4. **System integrations**
   - Replace usage of Electron `nativeTheme`, `shell`, `dialog`, `clipboard`, `app` events with Tauri equivalents.
   - Add single-instance guard via `tauri::generate_handler!` or plugin.
5. **Error handling & logging**
   - Leverage `tauri::async_runtime` and `tracing`/`log` crates to replicate `electron-log` functionality.
   - Pipe Rust errors to the renderer via events; maintain crash dialogs as needed.

## Phase 4 – Rust HTTP Backend Migration
1. **Design HTTP command API**
   - Enumerate HTTP use cases (Unsplash, GitHub, update checks, license retrieval, etc.). Group them into command categories.
   - Define Rust structs/enums for request parameters and responses, aiming for minimal surface area exposed to JS.
2. **Implement Rust clients**
   - Add `reqwest` (with optional TLS feature), handle async requests inside Tauri commands, respect rate limits and environment proxies.
   - Support cancellation/timeouts and map errors to friendly renderer messages.
3. **Replace Axios layer**
   - Build a JS wrapper around `invoke` to call Rust commands, returning promises with typed data.
   - Remove `src/renderer/axios` and update all call sites to use the new bridge.
4. **Testing**
   - Add unit/integration tests in Rust (using `tokio::test`) for HTTP commands, mocking external APIs where necessary.
   - Update JS unit/e2e tests to cover new flows; adapt Playwright config to launch Tauri app if feasible.

## Phase 5 – Validation & Cleanup
1. **Cross-platform builds**
   - Run `yarn tauri build` for macOS, Windows, Linux targets (CI or local cross-compilation where possible).
   - Verify app signing/notarization requirements and note follow-up tasks.
2. **QA checklist**
   - Smoke test core editor flows: launch, open folder/file, edit, save, theme toggles, settings, search, file tree, image insertion, printing, spellchecking.
   - Validate HTTP features (Unsplash, GitHub Gist, update checks) run through Rust backend.
3. **Remove legacy artifacts**
   - Delete unused Electron configs, scripts, and dependencies.
   - Update `resources/THIRD-PARTY-LICENSES.txt` and packaging metadata to reflect new crates and removed packages.
4. **Documentation & handoff**
   - Document new command surfaces (Rust + JS) and migration notes for future contributors.
   - Provide upgrade guide for downstream packagers referencing Tauri commands.

## Milestones & Deliverables
- **Milestone 1:** Tauri scaffold builds and loads existing renderer (without Electron-only features).
- **Milestone 2:** Core window/file flows functional in Tauri; majority of Electron runtime removed.
- **Milestone 3:** Rust HTTP backend replaces Axios; all network-dependent features operational.
- **Milestone 4:** Cross-platform packaging succeeds; documentation updated; Electron dependencies purged.

## Risks & Mitigations
- **Scope creep:** Freeze feature additions; migrate minimum viable set first, backlog advanced features.
- **Native module gaps:** Identify Electron native modules early; research Tauri plugins or Rust replacements before cutting Electron.
- **Build pipeline disruption:** Maintain dual electron/tauri scripts until Tauri parity reached to unblock development.
- **Performance regressions:** Benchmark startup and editor operations pre/post migration; enable profiler if regressions detected.
- **API rate limits / TLS differences:** Ensure `reqwest` is configured with user-agent, timeout, and proxy support to match Axios behavior.

## Next Steps
1. Validate Rust/Tauri toolchain availability in the dev environment.
2. Implement Phase 1 tasks to create a minimal Tauri app loading the existing Vue bundle.
3. Start porting window management & IPC pathways per Phase 3 while building the Rust HTTP command layer in parallel.

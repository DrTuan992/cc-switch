# Architecture and verification handoff

## Files and responsibility

- `src/domain.ts`: strict YAML import, open provider objects, scoped extract/merge, validators, credential-safe route changes, masked advanced editing, native/custom route construction, semantic drift.
- `src/manager.ts`: independent desired store lifecycle, initial import without live writes, root+profile canonical snapshot keys, individual/all restore, explicit sanitized source-to-all, preflight planning and idempotence.
- `src/bridge.ts`: exactly five Tauri IPC calls; no filesystem access or fake data in browser mode.
- `src/App.tsx`: Vietnamese profile/root/scope controls, target paths, native dict CRUD, custom list CRUD, primary/fallback editor, ordering, masked advanced JSON, confirmations, drift and per-target outcomes.
- `src-tauri/src/lib.rs`: native trust boundary, official identity discovery, explicit root allowlist, reparse/link/traversal rejection, independently validated YAML, unowned-config equality check, CAS, backups, private atomic replacements, best-effort rollback, native desired store.
- `src-tauri/src/tests.rs`: temporary-directory native tests. No test depends on user Hermes homes.
- `tests/domain.test.ts`, `tests/manager.test.ts`, `tests/App.test.tsx`: executable renderer and orchestration tests. Bridge mocks in component/manager tests represent the IPC boundary; they are not evidence of native filesystem execution.

## Native IPC contract

All payload keys are explicit; no arbitrary read-file/write-file command exists.

| Command | Parameters | Result |
|---|---|---|
| `hints` | none | existing recognized root candidates from HERMES_HOME, OS local data/Hermes, home/.hermes |
| `discover` | `{root: string}` | `{root: canonicalPath, profiles: [{name,path,text: string|null}]}` and registers selected canonical root |
| `load_store` | none | `{version:1,root:string,snapshots:Record<canonicalConfigPath,Desired>}` from app's own data directory |
| `save_store` | `{store: Store}` | void; private atomic app-data write, one previous-store backup |
| `commit` | `{root:string,edits:[{path:string,before:string|null,after:string}]}` | `[{path,status,backup?:string|null}]`; only discovered configs of an explicitly registered root |

`Desired = {providers: Record<string,openObject>, custom_providers: openObject[], model: string|openObject, fallback_providers: openObject[]}`.

`model: null` on import normalizes to the same unconfigured desired sentinel as `model: ""`. Explicit null provider containers fail closed. Modern empty fallback list wins over legacy fallback_model. The next real write deletes fallback_model. Unknown fields survive extract/edit/reorder/merge. Non-provider YAML semantic values must compare equal in the native boundary. Comments/formatting are not preserved.

Provider dict endpoints accept official `api`/`transport` and aliases `base_url`/`url`/`api_mode`. Explicit custom routes copy that entry's endpoint/credential references; native IDs with no endpoint remain native (including OAuth). The app does not execute provider helpers or auth refresh.

## Sync semantics

1. Re-discover explicitly selected root (no launch-time live writes).
2. Select one profile or all discovered profiles. For all, fetch **each profile's own desired snapshot**.
3. Parse and validate every live config plus desired slice before native commit. New unimported profiles refuse sync rather than inherit another profile.
4. Native repeats filesystem allowlist, CAS, YAML validation, and semantic unowned-config checks for all edits before backup/live write.
5. Back up every existing target, then atomic same-directory replace each file with immediate readback.
6. If a later write fails, report failure and reverse prior writes only when the current bytes still equal this operation's output. Report `rolled-back` or `rollback-failed`, never pretend global atomicity. Backups remain retained.
7. UI shows per-file status and backup paths. Semantic no-op skips writing and backup creation.

Source-to-all is **not** sync. It updates other profiles' desired slices only, after confirmation, recursively removing credential-like keys, headers, key commands, key_env and environment-reference values. No .env/auth copying occurs. Unrecognized arbitrary fields cannot be classified perfectly as secrets; administrators must not embed credentials under unlabelled non-credential fields. Use key_env.

## Verification performed locally (final feature commit)

- Repeated real RED→GREEN Vitest runs for import, validation, safe routing, canonical lifecycle, own-snapshot all restore, drift/reset restore, malformed-final-target preflight, source propagation, nested reference stripping and UI native deletion.
- Regression mutation: deliberately restored the broken `primary.model=undefined` assignment; the component test then failed because sync raised invalid JSON and never called commit. Reinstated property deletion and the suite passed.
- Final suite on the commit below: `pnpm test` → **23 tests / 23 passed** in 3 files (`tests/domain.test.ts` 14, `tests/manager.test.ts` 6, `tests/App.test.tsx` 3); `pnpm typecheck` (`tsc --noEmit`) → 0 errors; `pnpm build:renderer` → vite build OK (109 modules; `dist/index.html` 0.40 kB, `assets/index-*.css` 4.20 kB, `assets/index-*.js` 262.19 kB / 82.99 kB gzip).
- Harness-remnant sweep over the whole remaining tree (`src`, `tests`, `src-tauri`, `docs`, root configs, `pnpm-lock.yaml`, production bundle): 0 hits for `copilot|qoder|kimi|zcode|workbuddy|omo|openclaw|agy|deeplink|aggregation|\bpi\b`. Remaining pattern matches are allowed Hermes vocabulary only: provider ID `openai-codex` (OAuth provider kept per official docs) and the Hermes transport value `codex_responses` in a `routeFor` fixture. `pnpm-lock.yaml` was regenerated for the minimal dependency graph (react, react-dom, yaml, @tauri-apps/api + test tooling); bundle contains React/yaml/Tauri runtime and app code only. Upstream harness ignore rules were removed from `.gitignore`.
- `pnpm tauri info` parsed dedicated identity/config; it reports WebView2 installed but **Rust/Cargo/MSVC absent**.
- Attempted `cargo test --manifest-path src-tauri/Cargo.toml`: command not found. No native test, rustfmt, desktop launch, Windows ACL/rollback runtime or release executable is claimed verified locally. Parent owns native CI/package/release. Cargo.lock was removed with the obsolete dependency graph; regenerate and commit in native CI/review stage.

## Required release gates

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm build:renderer
cargo fmt --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
pnpm build
```

Run native tests/build on Windows with MSVC and Windows SDK. Test fixture desktop operation on an explicit temporary root (never a live config). Confirm original CC Switch can run alongside this app. Parent adds relevant Windows CI and release packaging only after review; all obsolete upstream workflows and release automation were intentionally deleted. Include LICENSE, Vietnamese instructions, BUILD-INFO and SHA256 in portable ZIP, not runtime desired.json/backups/auth/env files.

## Known boundaries

- Single-instance and Rust mutex serialize this app only; concurrent external Hermes writers are not OS-locked. CAS narrows but cannot eliminate a check/rename race. Pause external config writers during restore.
- No cross-file ACID transaction; rollback is best-effort and conflicts preserve backups. Backups have no automatic retention pruning.
- Private local storage is ACL/mode-restricted, **not encrypted**. It is not a credential manager or OAuth manager.
- Web preview has no native functionality; browser tests do not substitute for Windows desktop/native execution.
- Dedicated build currently targets Windows NSIS. Parent supplies portable packaging and exact release artifact verification.

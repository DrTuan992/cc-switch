# Hermes fallback chain

In **Hermes → Providers**, choose **Fallback chain**. Add providers in priority
order, select a saved CC Switch provider or enter a native Hermes provider ID,
edit the model, and use the arrow buttons to reorder. Remove all entries and save
to disable fallback. New Hermes sessions use the saved chain; this does not
restart Hermes or change the primary provider.

## Config target / profiles

The dialog displays the exact resolved `config.yaml` path. Resolution reuses
`hermes_config::get_hermes_dir()` unchanged: CC Switch's Hermes config-directory
override, isolated test home, `HERMES_HOME`, then the platform default. To manage
a named Hermes profile, select its directory in the existing Hermes directory
setting (or start CC Switch with `HERMES_HOME` pointing at that profile). Reopen
the dialog after changing the target. Save rejects a target changed since load;
the IPC cannot be used to write an arbitrary filename. No profile environment or
user configuration is changed by installation/build/tests.

## Routing and credentials

Native/OAuth provider cards preserve their canonical Hermes provider ID.
Explicit custom provider cards become `provider: custom` entries with that card's
`base_url`, first/default model and `api_mode`. `key_env` is preferred; otherwise
its stored `api_key` is retained without rendering it. This avoids routing a
custom endpoint through a different native provider's credentials. Choose the
saved provider again to refresh its routing information; saved fallback entries
are independent snapshots, not live links to cards. Custom routes need an
explicit endpoint. For new remote manual routes configure a key environment
variable in the target Hermes profile's environment. Local unauthenticated
endpoints may leave it blank. No secret-entry field is exposed by this dialog.

Editing a model or reordering preserves unknown options and existing hidden API
keys. Selecting a different saved provider or changing the provider ID clears the
previous route's endpoint/credentials/API mode. Setting `key_env` replaces any
inline key in that entry. Errors are intentionally generic in the renderer and
no fallback entries or credentials are logged.

## Persistence and compatibility

Schema: top-level ordered `fallback_providers`, with required non-empty string
`provider` and `model`, optional `base_url`, `key_env`, `api_key`, `api_mode`.
Unknown per-entry keys survive a load/edit/save round trip. A legacy
`fallback_model` mapping is loaded only when the modern key is absent. Save
writes the modern list and removes all legacy copies in **one atomic write**.
An explicit empty modern list wins even when legacy configuration is present.

Read/modify/write uses the existing Hermes file-operation mutex, section-level
YAML replacement, atomic writer, backup directory and retention policy. Before a
changed nonempty file is written, its complete original bytes are backed up
under CC Switch's `backups/hermes`. Unrelated sections/comments are preserved;
formatting/comments within fallback sections may be normalized. Malformed YAML,
invalid entries, and unusual layouts the section editor cannot safely rewrite
are rejected rather than replaced with defaults. The lock coordinates CC Switch
writers; independent external editors are not locked.

Reference: https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers

## Verification

- `pnpm typecheck`
- `pnpm exec vitest run tests/components/HermesFallbackDialog.test.tsx tests/hermesFallbackApi.test.ts`
- `pnpm build:renderer`
- With a Rust/MSVC toolchain: `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib hermes_config::tests -- --test-threads=1`

Rust tests use isolated temporary homes, not real Hermes config directories.

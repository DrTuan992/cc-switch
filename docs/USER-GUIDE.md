# CCSW Tuan V1 — User Guide

CCSW Tuan V1 is an independent desktop provider manager for Hermes Agent.

## Start

1. Extract the entire portable ZIP and run `ccsw-tuan-v1.exe`. Windows requires the Microsoft WebView2 Runtime. The executable is unsigned; verify the published SHA256 rather than disabling Windows protection.
2. Enter your Hermes root or a profile's `HERMES_HOME`, then click **Open Hermes root**. Valid profiles must contain `config.yaml` or `profile.yaml`; `.env` or `auth.json` alone is not sufficient.
3. Select the profile you want to manage. Its current provider settings are imported into the separate CCSW store the first time you open it. This does not modify Hermes.
4. Edit native provider overrides, custom endpoints, the primary model and the ordered fallback chain. Keep original provider IDs such as `openai-codex`. Hermes continues to manage native OAuth.
5. Save the managed configuration, then explicitly click the restore/sync button when you want to update Hermes.

## Safety and scope

- Starting the application never writes Hermes configuration.
- Sync only manages `providers`, `custom_providers`, `model` and `fallback_providers`, and removes the old `fallback_model`. Other YAML values are preserved.
- The selected-profile scope updates only that profile. The all-profiles scope restores **each profile's own saved configuration**, not a copy of the selected profile.
- Applying one configuration to all profiles is a separate, confirmed operation. It removes credential fields and embedded environment references; pure endpoint references such as `${ENDPOINT}` remain unexpanded. It only updates the CCSW store until you explicitly sync.
- Use `key_env` for credentials, and configure the corresponding environment variable through Hermes. The app never reads or copies `.env`, `auth.json`, memories or sessions.
- Changing a provider identity or endpoint clears old credentials. Enter the new `key_env` afterward.
- Advanced JSON hides secrets with placeholders. Do not reuse hidden credentials after changing a route.

## Backups and recovery

Before each changed configuration is written, CCSW creates a private `config.yaml.ccsw-<uuid>.bak` next to it. Writes are atomic per file and read back for verification. A second sync with no changes does not create another backup. Never run multiple configuration writers at the same time.

If another process changes a file during sync, CCSW stops instead of silently overwriting it. Review the per-profile results and backup paths. A multi-profile operation is not a single atomic transaction; earlier writes are rolled back when possible, and any failed rollback is reported.

The independent source of truth is `desired.json` in the application's data directory for `com.tuan.ccsw-hermes-v1`, with `desired.previous.json` as the previous version. It is user-restricted but not encrypted. Do not treat CCSW as a password manager.

## Portable limitations

`portable.ini` indicates a no-installer package. It does **not** mean application data is stored beside the executable. This fork has its own identity and no upstream updater. The browser preview displays the interface only; real configuration operations require the desktop application.

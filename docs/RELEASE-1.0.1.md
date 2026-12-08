# CCSW Tuan V1 — Portable 2 (1.0.1)

- Entire built-in interface, accessibility labels, status messages and native errors are now English. User-defined provider and endpoint names are preserved.
- Fixed stale endpoint selection after deletion, editing during asynchronous save, stale notices and native error display.
- Blocked credential-bearing endpoint query parameters and redacted unsafe URLs; aligned renderer/native provider field types.
- Fixed rollback after a write succeeds but verification fails; blocked oversized writes that cannot be reopened.
- Restore can repair invalid managed values in syntactically valid YAML while preserving unrelated settings.

Verified commit: `260f2c84cf01ec7f65a0e1a8c2669465c2c33435`.
Windows CI: https://github.com/DrTuan992/cc-switch/actions/runs/48107565812
41 frontend tests + 15 native Rust tests passed; typecheck, renderer build and Windows release build succeeded.
Executable SHA256: `3906ac65d28026e50743b212a1cd39aaa1a3b44f2b06932b8e8573103f1e54db`.

The application was launched and closed successfully on Windows. End-to-end interaction with real Hermes profiles and paid API/OAuth calls was not performed. No live Hermes configuration was changed.

Extract the ZIP and run `ccsw-tuan-v1.exe`. Microsoft WebView2 Runtime is required. Unsigned executable: verify the published checksum; do not disable Windows protection. `portable.ini` means no installer, not data stored beside the executable. This fork has its own identity and does not use the upstream updater.

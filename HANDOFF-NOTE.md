# CCSW Tuan V1 — Ghi chú bàn giao (phiên 2026-12-08)

## Cập nhật 1.0.1 — giao diện English và sửa lỗi
- Mã ứng dụng đã push: `260f2c84cf01ec7f65a0e1a8c2669465c2c33435`.
- CI Windows xanh: https://github.com/DrTuan992/cc-switch/actions/runs/48107565812 — 41 frontend + 15 Rust tests; typecheck, renderer và native release build OK.
- Exe artifact `artifacts-ci-1.0.1/src-tauri/target/release/ccsw-tuan-v1.exe`, SHA256 `3906ac65d28026e50743b212a1cd39aaa1a3b44f2b06932b8e8573103f1e54db` khớp BUILD-INFO.
- ZIP `artifacts/portable/CCSW-Tuan-V1-1.0.1-Windows-x64-Portable.zip` CRC và exe hash OK; có USER-GUIDE.md English.
- Đã sửa lỗi chọn endpoint sau xóa; khóa editor khi lưu; báo lỗi native dạng chuỗi; thông báo cũ; credential query URL; schema aliases; rollback target đã persist; giới hạn write 4 MiB; restore managed value sai kiểu khi YAML vẫn hợp lệ.
- Native exe đã mở thật, đọc được GUI English v1.0.1 và đóng exit 0. Chưa thực hiện sync GUI end-to-end. Browser-harness bị chặn bởi Chrome remote-debugging consent, không tự bấm quyền.
- Release mới đã upload và đọc lại digest assets khớp local: https://github.com/DrTuan992/cc-switch/releases/tag/ccsw-tuan-v1-portable-2
- ZIP SHA256: `597dac69b1d54abc3fbbee7efd346b5cf746c41f96d1464d46cf902ac80e5e13`.
- Rà soát độc lập cuối cùng trên commit `260f2c84c`: PASS, không phát hiện lỗi logic hoặc bảo mật chặn phát hành; 41/41 frontend tests và typecheck được kiểm tra lại.
- Không ghi config Hermes thật. Phần bên dưới là bàn giao V1 cũ; ưu tiên phần cập nhật này.


Đọc file này trước khi làm anything tiếp theo về CCSW Tuan V1 / cc-switch fork.

## Dự án là gì
- Fork cá nhân **DrTuan992/cc-switch** từ `farion1231/cc-switch` (4.0.50).
- **CCSW Tuan V1** = app Tauri riêng (identifier `com.tuan.ccsw-hermes-v1`, version 1.0.0, tên hiển thị "CCSW Tuan V1"), chỉ làm 1 việc: **quản lý toàn bộ provider/model/fallback cho Hermes Agent**.
- 5 yêu cầu của sếp đã hoàn tất: (1) chọn áp dụng theo profile riêng hoặc tất cả profile; (2) sửa/xóa được provider native khai thẳng trong Hermes (providers dict); (3) nút đồng bộ 1-click khôi phục cấu hình sau khi update Hermes (desired-state lưu riêng, mỗi profile khôi phục bản của nó; "áp 1 nguồn cho tất cả" là thao tác riêng có tách khóa); (4) xóa tận gốc code harness khác (copilot, qoder, kimi, zcode, workbuddy, agy, omo, deeplink… — giữ `openai-codex` vì là provider gốc của Hermes); (5) kiểm thử đến hết lỗi.

## Đường dẫn, nhánh, bản phát hành
- Worktree chính: `G:/Projects/ccsw-tuan-v1` — nhánh `feat/ccsw-tuan-v1` (đã push).
- Worktree cũ (tính năng fallback đầu tiên trong CC Switch nguyên bản): `G:/Projects/cc-switch` — nhánh `feat/hermes-fallback` (release `hermes-fallback-portable-1`).
- Commit cuối đã push: `7e7d942447e559f9d6adb232b5d44c96a761c5d8` (script đóng gói). **exe trong release được CI build từ commit `4af5398a8f7e18779bde44599881a690dc08b2ca`.**
- CI Windows xanh: https://github.com/DrTuan992/cc-switch/actions/runs/48050689139
- Release portable V1: https://github.com/DrTuan992/cc-switch/releases/tag/ccsw-tuan-v1-portable-1
  - ZIP sha256: `8886c67cde37d7eef83527e6329e022670f9722d6ff80b4c55d741d73c18fdf2`
  - exe sha256: `e19695b58a5896a8218d36d1c2395e58c6b422100423fa821c90dfda1322605d` (khớp BUILD-INFO của CI)
- File trong repo: `docs/ARCHITECTURE.md`, `docs/HUONG-DAN-SU-DUNG.md`, `docs/hermes-fallback.md`, `scripts/package-ccsw-v1-portable.py`, CI `.github/workflows/ccsw-tuan-v1-windows.yml`.
- Tests: `tests/domain.test.ts`, `tests/manager.test.ts`, `tests/App.test.tsx` (frontend); `src-tauri/src/tests.rs` (Rust, temp dirs).

## Đã xác minh bằng công cụ (không phải tự khai)
- Local (pnpm 10.12.3): `pnpm test` 26/26, `tsc --noEmit` sạch, `vite build` OK.
- CI Windows (runner thật): pnpm install/test/typecheck/vite build + `cargo generate-lockfile` + `cargo fmt` + `cargo test` 12/12 + `pnpm tauri build --no-bundle` → artifact `ccsw-tuan-v1-windows-x64`.
- exe tải từ artifact khớp SHA256 với BUILD-INFO; ZIP kiểm tra CRC + hash trước khi upload release.

## Chưa làm / giới hạn (nói thẳng với người dùng)
- Chưa chạy GUI thật trên máy người dùng với profile Hermes thật — suốt quá trình **không đụng vào cấu hình Hermes thật** (mọi test Rust dùng temp dirs).
- Chưa thử OAuth thật / API trả phí.
- Chưa mở PR về upstream `farion1231/cc-switch` (chỉ fork cá nhân).
- `Cargo.lock` không commit (CI tự generate và upload kèm artifact).

## Lỗi môi trường đã gặp & cách xử lý (đã ghi vào skill `hermes-fallback-editor`)
- pnpm 9 fail `pnpm store path` khi `pnpm-workspace.yaml` không có `packages` → **ghim pnpm 10.12.3** trong workflow.
- `cmd mklink /J` có thể fail trên runner → test junction **fallback PowerShell `New-Item -ItemType Junction`**, nếu cả hai không tạo được thì skip có diagnostics.
- `gh run watch` phải chạy **background (notify=true)**; chạy foreground 60s là timeout; exit 1 = run đã fail → đọc `gh run view <id> --log-failed`.
- Máy local **không có cargo/MSVC** — mọi xác minh Rust phải qua CI Windows, không cài SDK hệ thống.

## Gợi ý bước tiếp theo
1. Người dùng chạy thử bản portable thật (đọc `docs/HUONG-DAN-SU-DUNG.md`): chọn Hermes root/profile, sửa provider native, thử nút sync 1-click sau khi update Hermes.
2. Nếu phát hiện lỗi khi dùng thật → sửa + thêm test hồi quy (RED→GREEN) + đẩy lại CI + release bump `ccsw-tuan-v1-portable-N` (nhớ bump version trong `tauri.conf.json` + `package.json` trước khi build).
3. Cân nhắc mở PR mô tả tính năng cho upstream (tùy người dùng).
4. Đừng để updater upstream ghi đè fork: app V1 có identifier riêng, không dùng updater.

## Ràng buộc người dùng (nhắc lại bắt buộc)
- Trả lời tiếng Việt, ngắn gọn, chỉ kết quả cuối cùng; không báo tiến độ giữa chừng.
- Không sửa cấu hình Hermes thật khi test; không tự cài đặt hệ thống; test Rust luôn dùng thư mục tạm.
- Muốn kiểm chứng thật bằng tool output, không chấp nhận mô phỏng.

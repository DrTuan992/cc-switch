# CCSW Tuan V1

Ung dung desktop React + Tauri **chi quan ly provider Hermes**. Dinh danh doc lap `com.tuan.ccsw-hermes-v1`, tieu de **CCSW Tuan V1**. Khong dung data, updater, proxy, single-instance ID hay dang nhap cua CC Switch cu. Toan bo harness cu (frontend, Rust, tests, assets, scripts, workflows, dependency) da duoc go bo khoi cay nguon. Giu lich su Git va MIT notice goc trong [LICENSE](LICENSE).

## Cach dung

1. Chon/nhap **root Hermes** (hoac duong dan `HERMES_HOME` cua named profile), bam **Mo root Hermes**. Goi y doc tu `HERMES_HOME`, thu muc du lieu local cua OS va `~/.hermes`; khong tu ghi root goi y. Root hop le va lua chon duoc luu trong kho CCSW rieng.
2. Chon **Profile dang quan ly**. UI hien ro duong dan dich. Lan mo root dau tien chi nhap snapshot vao CCSW; **khong ghi config Hermes**. Snapshot da co khong bi thay bang config live sau restart/update.
3. Them/sua/xoa `providers` dict, endpoint `custom_providers`, model chinh va fallback theo thu tu. Ho tro model ID thu cong va JSON nang cao de giu/sua truong la. Provider IDs nhu `openai-codex`, `opencode-zen` van la Hermes providers; khong lien quan harness da xoa.
4. **Luu ban quan ly** luu vao CCSW, chua ghi Hermes. Sau do **Khoi phuc / Dong bo 1 click** ghi config dich da chon. **Tat ca profiles** khoi phuc **ban rieng cua tung profile**, khong nhan ban profile dang mo.
5. **Ap dung ban nay cho tat ca...** la lenh rieng, co xac nhan va danh sach dich: thay ban quan ly cac dich, loai bo credential fields/headers, `key_env`, `key_cmd`, va `${VAR}` references. Khong dong bo live ngay. Can khai bao key reference cua tung dich truoc khi dong bo. **Nhap lai tu Hermes** co xac nhan vi se thay source-of-truth cua profile dang chon.

## Pham vi va an toan

- Chi thay cac muc `providers`, `custom_providers`, `model`, `fallback_providers`; xoa `fallback_model` legacy trong cung lan ghi. Cac muc khac (memory, tools, gateway, alias ngoai model...) giu nguyen **gia tri YAML**. Comment/dinh dang YAML co the thay doi. `model: ""` va `model: null` duoc coi la chua cau hinh, khong bi tu choi.
- **Khong doc/copy/ghi .env hay auth.json** (chi kiem tra ten identity file de nhan dien profile). Khong dang nhap OAuth, khong goi inference/fallback check, khong chay `key_cmd`. Native OAuth van do Hermes xu ly. Khong dong bo login/token giua profiles.
- Nen dung `key_env` va tao API key trong `.env` bang Hermes. Credential inline cu duoc bao toan an khi sua khong lien quan. Doi host/provider se xoa credential cu (ca auth headers/key_cmd); doi key_env xoa inline/command cu. JSON nang cao che secrets va tu choi tai su dung credential cu voi route da doi.
- Kho nguon chuan: Tauri app-data cho ID moi, file `desired.json`; `desired.previous.json` la ban truoc. Key snapshot la **duong dan config canonical day du**, khong chi ten profile. Secrets inline neu co duoc luu local, khong ma hoa; quyen user-only (0600/0700 Unix, ACL user-only Windows). Khong dong goi kho nguoi dung vao release.
- Root phai duoc chon ro rang. Chi profile co `config.yaml`, `.env`, `SOUL.md`, `profile.yaml`, `auth.json` hoac `state.db` duoc nhan dien. Tu choi traversal va tat ca symlink/junction/reparse point tren duong ghi (fail closed, ke ca link hop le).
- Prevalidate tat ca YAML va scope truoc khi ghi; tu choi duplicate keys, nhieu document, sai shape. Native IPC so sanh toan bo cac muc ngoai scope, va noi dung truoc ghi (CAS). Backup user-only `config.yaml.ccsw-<uuid>.bak` cung thu muc; atomic replace tung tep va doc lai. Loi I/O muon co rollback best-effort va ket qua tung tep, khong bao thanh cong gia. Khong xoa backup tu dong.
- Nen dung Hermes khi khong co writer khac dang sua config. CAS + single-instance chi giam tranh chap, khong khoa duoc process Hermes ben ngoai; khong cam ket transaction atomic nhieu file hay phong thu attacker cung OS user doi filesystem dung thoi diem giua check/rename.

## Phat trien va kiem thu

Can Node 22+, pnpm; desktop can Rust stable, MSVC + Windows SDK, WebView2. Khong cai toolchain vao he thong tu ung dung.

```sh
pnpm install --frozen-lockfile
pnpm test                  # Vitest: domain, manager va React UI
pnpm typecheck
pnpm build:renderer        # dist/, production renderer
pnpm dev:renderer          # web preview KHONG truy cap config that
pnpm dev                   # desktop Tauri
cargo test --manifest-path src-tauri/Cargo.toml
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
pnpm build                 # Windows NSIS, parent release pipeline
```

Nguon an toan/native tests chi dung temp dirs; khong chay test vao Hermes home that. Native IPC API, schema, va han che kiem chung: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Huong dan su dung chi tiet cho nguoi dung: [docs/HUONG-DAN-SU-DUNG.md](docs/HUONG-DAN-SU-DUNG.md). Ban native Windows phai qua CI va review truoc khi phat hanh. Repo khong giu upstream release/updater workflow.

## Tai lieu Hermes chuan

- [Profiles va identity files](https://hermes-agent.nousresearch.com/docs/user-guide/profiles/)
- [Providers dict, custom endpoints va fallback](https://hermes-agent.nousresearch.com/docs/integrations/providers/)
- [Configuration va secret references](https://hermes-agent.nousresearch.com/docs/user-guide/configuration/)

MIT. Derived from CC Switch; original copyright (c) 2025 Jason Young retained. No affiliation or automatic updates from upstream.

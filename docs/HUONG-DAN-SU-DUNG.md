# Huong dan su dung CCSW Tuan V1

Ung dung desktop quan ly provider cho **Hermes Agent**, hoat dong doc lap voi
dinh danh rieng `com.tuan.ccsw-hermes-v1`. Khong dung du lieu, updater, proxy
hay ID cua CC Switch goc; co the chay song song CC Switch.

## Nguyen tac

- **Ban quan ly (kho CCSW) la nguon chuan.** Sau khi Hermes nang cap va reset
  config, bam mot nut la khoi phuc dung cau hinh cua ban.
- **Khong ghi gi khi khoi dong.** Ung dung chi doc de nhan dien profile. Moi
  thay doi ghi Hermes phai do ban bam nut dong bo.
- **Khong dong den auth.json, .env, memory, session.** Chi cac muc
  `providers`, `custom_providers`, `model`, `fallback_providers` duoc ghi;
  dong thoi xoa `fallback_model` legacy. Cac muc khac giu nguyen gia tri YAML.
- Khong nhap API key truc tiep. Dung `key_env` va khai bao bien trong `.env`
  bang chinh Hermes. OAuth native (vi du `openai-codex`) van do Hermes tu quan
  ly.

## Cac buoc co ban

1. **Mo root Hermes** - nhap duong dan root (vi du `C:\Users\<ban>\.hermes`)
   hoac `HERMES_HOME` cua mot profile cu the, bam `Mo root Hermes`. Ung dung
   goi y cac root hop le nhung khong tu ghi vao root goi y. Chi thu muc co
   tep identity (`config.yaml`, `.env`, `SOUL.md`, `profile.yaml`, `auth.json`
   hoac `state.db`) moi duoc nhan dien la profile; khong quet thu tu tinh.
2. **Chon profile dang quan ly** - danh sach chi gom profile da phat hien.
   Lan mo dau tien, cau hinh hien tai duoc nhap vao kho CCSW lam ban mong
   muon; chua co ghi nao ra Hermes.
3. **Chinh sua cau hinh mong muon**:
   - `Provider native (providers dict)`: them/sua/xoa tung muc, giu nguyen ID
     goc va cac truong la (JSON nang cao giu nguyen truong khong nhan dang).
   - `Endpoint tuy chinh (custom_providers)`: danh sach endpoint rieng voi
     `name`, `base_url`, `api_mode`.
   - `Model chinh & fallback co thu tu`: chon route tu provider native hoac
     endpoint tuy chinh, nhap model ID, sap xep lai/xoa fallback bang cac nut
     mui ten.
   - `JSON nang cao`: xem/sua toan bo cac muc quan ly; secret dang bi an thanh
     placeholder, doi route se bat xoa placeholder va khai bao `key_env` moi.
4. **Luu ban quan ly** - ghi vao kho CCSW doc lap (thu muc data cua ung dung,
   file `desired.json`, kem ban truoc `desired.json`... duoc gioi han quyen
   user-only). Hermes chua thay doi sau buoc nay.
5. **Khoi phuc / Dong bo 1 click** - ghi cau hinh mong muon vao tep config
   cua pham vi da chon. Truoc ghi, tat ca tep dich duoc kiem tra YAML va so
   khop noi dung (neu tep da doi ben ngoai, dong bo tu choi de bao toan du
   lieu). Moi tep co backup rieng `config.yaml.ccsw-<uuid>.bak` cung thu muc
   truoc khi ghi; ghi tung tep theo kieu atomic va doc lai kiem tra. Sau
   update/reset cua Hermes, chi can bam nut nay la khoi phuc.

## Pham vi dong bo

- `Chi profile dang chon`: chi tep config cua profile do duoc ghi.
- `Tat ca profiles da phat hien`: MOI profile duoc khoi phuc ve ban quan ly
  RIENG cua no, khong nhan ban profile dang mo. Danh sach dich ghi ro rang
  (ten, trang thai drift, duong dan) hien ben trai truoc khi bam.
- `Ap dung ban nay cho tat ca...` la thao tac KHAC: sao chep ban quan ly cua
  profile dang chon sang cac profile khac, sau khi loai bo moi dang
  credentials (`api_key`, `key_env`, `key_cmd`, headers, `${VAR}`...). Moi
  dich can tu khai bao tham chieu key rieng truoc khi dong bo. Khong bao gio
  sao chep `.env` hay `auth.json`.
- `Nhap lai tu Hermes` (co xac nhan): thay ban quan ly cua profile dang chon
  bang cau hinh live hien tai. Dung khi muon lay trang thai moi lam chuan.

## Khi co loi

- Thong bao loi luon kem y nghia; khong bao thanh cong gia. Neu mot tep ghi
  loi giua cac tep khac, cac tep da ghi truoc do duoc quay nguoc (neu con
  lam duoc) va ket qua tung tep ghi ro `written` / `rolled-back` /
  `rollback-failed (kiem tra backup)`. Backup khong bao gio bi xoa tu dong.
- Dong bo lan 2 khi khong co gi thay doi se khong ghi va khong tao backup.
- Neu tep config bi nguoi khac doi sau khi doc, dong bo tu choi; bam `Kiem
  tra drift` roi dong bo lai.
- Ban web (mo file index.html ngoai ung dung) chi xem giao dien, khong doc
  ghi config that.

## Han che da biet

- Windows: can WebView2; build release can Rust stable + MSVC + Windows SDK.
- Kho nguon chuan luu local, khong ma hoa; khong phai trinh quan ly mat khau.
- Khong co transaction atomic nhieu tep; tranh chay cong cu khac ghi config
  cung luc.
- Khong telemetry, khong proxy, khong dang nhap OAuth trong ung dung nay.

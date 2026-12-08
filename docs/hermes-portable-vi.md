# CC Switch — Hermes Fallback Portable

Bản fork không chính thức từ farion1231/cc-switch 4.0.50, bổ sung cấu hình fallback Hermes.

## Chạy

1. Giải nén toàn bộ ZIP vào thư mục có quyền ghi.
2. Thoát CC Switch đang mở, kể cả biểu tượng ở khay hệ thống, rồi chạy `cc-switch.exe` trong thư mục vừa giải nén.
3. Nếu máy thiếu Microsoft Edge WebView2 Runtime, cài runtime chính thức của Microsoft. Không cần cài Node, Python, Rust hoặc Hermes để chỉ mở CC Switch; muốn chạy agent phải có Hermes riêng.
4. Mở Hermes → Providers → Fallback chain.
5. Kiểm tra đường dẫn `config.yaml` trong hộp thoại trước khi lưu. Nếu dùng profile riêng, vào thiết lập thư mục Hermes của CC Switch và chọn đúng thư mục profile. Thiết lập này ưu tiên hơn HERMES_HOME.
6. Thêm các provider/model dự phòng, dùng mũi tên để xếp thứ tự ưu tiên rồi Save. Mở phiên Hermes mới để sử dụng cấu hình.

Không yêu cầu chạy bằng quyền Administrator. Không kèm tài khoản, API key, database hoặc cấu hình cá nhân.

## Portable nghĩa là gì?

Đây là bản không cần trình cài đặt theo cách đóng gói portable của upstream: executable và `portable.ini`. Giao diện được nhúng trong executable; WebView2 dùng runtime hệ thống. Dữ liệu CC Switch vẫn dùng vị trí dữ liệu người dùng/đường dẫn tùy chỉnh hiện có, KHÔNG tự chuyển tất cả dữ liệu vào thư mục ZIP. Khi chạy có thể đọc dữ liệu CC Switch đã cài trước đó. Không ghi đè executable bản cũ.

Không dùng nút cập nhật để cài bản upstream nếu muốn giữ tính năng fork: cập nhật upstream có thể làm mất phần bổ sung. Tải các bản fork sau từ https://github.com/DrTuan992/cc-switch/releases.

## Nguyên lý

- CC Switch chỉ là trình chỉnh sửa cấu hình; không phải proxy và không tự gửi thử yêu cầu tới từng provider.
- Model/provider chính vẫn được cấu hình như trước. Hộp thoại mới lưu danh sách ưu tiên `fallback_providers` vào đúng `config.yaml` Hermes đang được chọn.
- Khi chạy, chính Hermes đọc danh sách và quyết định chuyển sang các mục dự phòng khi gặp tình huống lỗi mà cơ chế fallback của Hermes hỗ trợ. Không phải mọi lỗi công cụ/tác vụ đều kích hoạt đổi model.
- Provider native/OAuth giữ định danh gốc và cơ chế xác thực Hermes; custom giữ endpoint, model và thông tin xác thực của dịch vụ đó. Cấu hình lưu là ảnh chụp tại thời điểm chọn, không tự đồng bộ khi thẻ provider đổi sau này.
- Khi sửa endpoint, khóa/API-key và tham chiếu key_env cũ bị bỏ để tránh gửi nhầm khóa sang dịch vụ khác. Cần chọn lại provider hoặc nhập lại tên biến môi trường.
- Save kiểm tra dữ liệu, kiểm tra lại đích config, sao lưu file cũ nếu thay đổi, rồi ghi thay thế atomic. Giữ các phần cấu hình không liên quan. Cấu hình cũ fallback_model được chuyển sang danh sách mới; xóa hết danh sách và Save sẽ tắt fallback.
- Không tự khởi động lại Hermes hoặc thay đổi phiên đang chạy; mở phiên mới sau khi lưu.

## Kiểm thử và giới hạn

Commit ứng dụng: `0bce121eb7a76854e0e99b5b203f08445a59bed9`.
CI: https://github.com/DrTuan992/cc-switch/actions/runs/47881026281

Đã kiểm tra typecheck, build giao diện, hồi quy GUI/API/bản dịch; 85 tests frontend trong lần xác nhận độc lập; 63 tests backend Rust; build native Windows release thành công. Rà soát độc lập đã xác nhận hai lỗi bảo mật/định tuyến được sửa. Kiểm tra ZIP bao gồm CRC và so khớp SHA256 binary với artifact CI. Có kiểm thử toàn bộ suite, các lỗi timeout rải rác ngoài phạm vi fallback đã đạt khi chạy lại riêng; không tuyên bố toàn suite ổn định tuyệt đối.

Chưa thử gây sự cố provider thật để quan sát Hermes đổi model, chưa kiểm thử đăng nhập OAuth thật hay gọi API trả phí và chưa xác nhận thao tác bằng tay trong GUI bản portable trên máy sếp. Không thay đổi cấu hình Hermes thật để thực hiện kiểm thử. Binary fork chưa ký chứng thư Windows; Windows có thể hiển thị cảnh báo nhà phát hành không xác định. Không tắt bảo vệ hệ thống.

`BUILD-INFO.json` ghi nguồn build; file `.sha256` đi kèm ZIP dùng kiểm tra tải xuống.

Mã nguồn: https://github.com/DrTuan992/cc-switch/tree/feat/hermes-fallback
Tài liệu cơ chế Hermes: https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers

# SQLite local cho GiftMate

Schema này cho phép mobile lưu người nhận, dịp, mốc nhắc, quà và chi tiêu trong một file SQLite cho mỗi hồ sơ. Khách có thể tạo dữ liệu ngay từ lần mở đầu tiên. Việc gắn tài khoản vào hồ sơ giữ nguyên dữ liệu và trạng thái đồng bộ tắt trong GĐ1.

## 1. Chạy thử trên máy lập trình

Chạy các lệnh sau từ **thư mục gốc `app-f5`** bằng PowerShell hoặc Bash. Cần SQLite CLI hỗ trợ `STRICT` (từ 3.37) và hàm `json_valid`. Trên Windows, giải nén gói `sqlite-tools-win-x64`, thêm thư mục chứa `sqlite3.exe` vào `PATH` rồi mở lại PowerShell. Trên Ubuntu/WSL, có thể cài bằng `sudo apt install sqlite3`. [Tải SQLite](https://sqlite.org/download.html)

```sh
sqlite3 -bail ":memory:" "SELECT sqlite_version(), json_valid('{}');"
sqlite3 -bail ":memory:" ".read backend/src/main/resources/db/setup/03-local.sql" ".read backend/src/main/resources/db/setup/04-kiem-tra-local.sql"
```

Lệnh đầu trả phiên bản và giá trị `1`. Lệnh thứ hai tạo schema, thử luồng khách tạo người nhận và dịp, đặt nhắc, mua quà, kiểm tra tổng chi và ánh xạ ID. Kết quả mong đợi là **Đạt kiểm tra CRUD local GiftMate.** Dữ liệu thử nằm trong bộ nhớ.

## 2. Tạo database để dùng lại

Lệnh đầu tạo file **mới** cạnh thư mục repo. Chỉ chạy nó một lần cho từng file. Những lần sau, dùng lệnh thứ hai để mở lại và kiểm tra.

```sh
sqlite3 -bail "../giftmate-dev.sqlite" ".read backend/src/main/resources/db/setup/03-local.sql"
sqlite3 -bail "../giftmate-dev.sqlite" "PRAGMA foreign_keys = ON;" "PRAGMA user_version;" "SELECT slot, server_user_id, sync_enabled FROM local_profile;" "PRAGMA foreign_key_check;"
```

File mới có phiên bản `3`. Hàng hồ sơ là `1||0` (`slot = 1`, `server_user_id = NULL`, `sync_enabled = 0`). Kiểm tra khóa ngoại thành công trả về **0 dòng**. Để xem các bảng, chạy `sqlite3 "../giftmate-dev.sqlite" ".tables"`.

## 3. Khi tích hợp vào app Expo

Ứng dụng dùng `openGuestProfile` và `openAccountProfile` trong `mobile/src/services/storage/local-storage.ts` để chọn file hồ sơ và chạy schema đã bundle trước khi mở CRUD. Nếu thay đổi SQL, chạy `node scripts/bundle-local-schema.cjs` từ `mobile` để cập nhật bundle.

File `giftmate-template.db` đi kèm là mẫu trống để đối chiếu. Lệnh sau chạy từ gốc repo và tạo một bản mẫu v3 mới ở đường dẫn trống.

```sh
sqlite3 -bail "../giftmate-template-v3.db" ".read backend/src/main/resources/db/setup/03-local.sql"
```

Tầng lưu trữ trả về `LocalProfile.dbName` ổn định để các module mở đúng file. Khi người dùng khách liên kết với tài khoản chưa có hồ sơ trên thiết bị, app giữ tên file và ghi `server_user_id` vào `local_profile`. Nếu tài khoản đã có file riêng, app ghép dữ liệu khách vào file đó trong một giao dịch. Khi đổi tài khoản, app chọn file của đúng hồ sơ. [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/)

## 4. Mở và nâng cấp file hồ sơ

Mỗi kết nối bật `PRAGMA foreign_keys = ON`. Với file trống, khởi tạo từ `03-local.sql` hoặc bản mẫu v3. File v3 mở trực tiếp. File v2 chạy `08-nang-cap-v3.sql`. File v1 chạy bước v1 → v2 đã phát hành rồi nâng v2 → v3. Chạy các script trên **cùng một kết nối riêng** trước khi cho phép CRUD.

```sh
# Từ backend/src/main/resources/db/setup, trên file hồ sơ v1
sqlite3 -bail "ho-so-v1.sqlite" ".read 05-chuan-bi-v1.sql" ".read 07-schema-v2.sql" ".read 06-khoi-phuc-v2.sql" ".read 08-nang-cap-v3.sql" "PRAGMA user_version;" "PRAGMA foreign_key_check;"

# Trên file hồ sơ đã ở v2
sqlite3 -bail "ho-so-v2.sqlite" ".read 08-nang-cap-v3.sql" "PRAGMA user_version;" "PRAGMA foreign_key_check;"
```

Mỗi bước nâng phiên bản giữ khóa ghi bằng `BEGIN IMMEDIATE`, kiểm tra phiên bản và khóa ngoại trước khi thay bảng, rồi kiểm tra khóa ngoại lần nữa trước khi commit. Khi lỗi, Expo rollback giao dịch đang mở và bật lại kiểm tra khóa ngoại. Đóng kết nối giữa chừng cũng rollback bước chưa commit. Lần mở lại tiếp tục từ phiên bản đã commit. Kết quả thành công là phiên bản 3 và 0 dòng lỗi FK.

Ở bước v1 → v2, mỗi bảng có ánh xạ UUID cũ sang số nguyên dương riêng. Migration khôi phục cả hai bảng nối, người nhận chính, khóa ngoại tùy chọn, lịch hệ điều hành và lịch sử chi. `legacy_sync_outbox_v1` trên file nâng cấp giữ các snapshot v1 nguyên văn để đối chiếu. Bản ghi nguồn còn tồn tại có thêm `local_id_v2`. Hàng chờ v2 trống và `sync_enabled=0`. Các trường JSON của nháp/cache được bảo toàn nguyên văn.

Ở bước v2 → v3, bảng người nhận giữ nguyên ID, giá trị ngày sinh cũ và liên kết. V3 cho phép bỏ trống quan hệ, thêm giới tính tùy chọn và lưu nhiều nghề nghiệp ở `recipient_occupations`. Hai cột tùy chọn `pending_snooze_id` và `pending_snooze_at` lưu trạng thái chờ khi đổi giờ nhắc. Tạo người nhận qua app cần nhập đủ ngày, tháng, năm hợp lệ. Hồ sơ cũ có thể bổ sung phần còn thiếu và phải xác nhận khi thay đổi phần đã lưu.

## 5. Ánh xạ ERD v2.2 cho giai đoạn 1

| Nhóm dữ liệu trong ERD | Nơi lưu và quan hệ |
| --- | --- |
| Tài khoản, xác thực, quyền dịch vụ | PostgreSQL giữ `users`, `refresh_tokens` (hash của token), `user_settings` (tên hiển thị và gói). SQLite giữ một hàng `local_profile` cho mỗi file. `server_user_id` trống khi dùng thử, có giá trị khi liên kết tài khoản. |
| Người nhận, sở thích, nghề nghiệp | SQLite giữ `recipients`, `recipient_preferences` và `recipient_occupations`. Hai bảng giá trị liên kết với người nhận qua `recipient_id`. Phạm vi sở hữu là file hồ sơ, kể cả trước khi có tài khoản. |
| Dịp và lần diễn ra | SQLite giữ `events`, `event_recipients`, `event_occurrences` và `occurrence_recipients`. Hai bảng nối dùng khóa chính ghép. FK trì hoãn từ bản ghi cha tới thành viên giữ ít nhất một người nhận khi commit. `local_date` là ngày dương theo múi giờ sự kiện. |
| Quà, chi phí và ngân sách | SQLite giữ `gifts`, `expenses` và `budgets`. FK `occurrence_id` chỉ một lần diễn ra. Tổng năm và tổng theo dịp lấy từ ba view thực chi. Giá dự kiến thuộc món quà. |
| Quy tắc và lịch nhắc | SQLite giữ `reminder_rules` và `notification_schedules`. Mỗi cặp `(occurrence_id, days_before)` ứng với tối đa một lịch, `local_notification_id` là chuỗi do hệ điều hành cấp. GĐ1 hẹn trực tiếp trên thiết bị. |
| Tùy chọn, checklist và hạn mức thử | Tùy chọn lịch, hiển thị và đơn vị của hồ sơ nằm trong `app_settings_local`. Checklist dùng `occurrence_tasks`. Bộ đếm khách thuộc bản cài, do #10 quản lý bên ngoài file hồ sơ. |

Flyway V4 chuẩn bị đủ 19 bảng ERD PostgreSQL trong `appdb.public`. Sự hiện diện của các bảng này độc lập với luồng CRUD mobile, vốn đọc và ghi SQLite theo phạm vi GĐ1. Xem [hướng dẫn Flyway](../../../../../../FLYWAY.md) để khởi động và kiểm tra PostgreSQL.

### Quy ước giao ID, ngày và tiền

- `id BIGINT IDENTITY` của thực thể trong ERD ánh xạ sang `local_id INTEGER PRIMARY KEY` trong bảng SQLite `STRICT`. SQLite tự cấp ID dương theo từng bảng và file. Khi ghép hai hồ sơ, TV1/TV2 ánh xạ từng khóa nguồn sang khóa đích, gồm cả các khóa trong bảng nối và lịch. Dùng mã thao tác ổn định để thử lại sau gián đoạn.
- Ở biên SQLite/JavaScript và JSON xuất từ thiết bị, dùng chuỗi thập phân cho ID 64 bit. Ví dụ, đọc `CAST(local_id AS TEXT) AS local_id`, bind chuỗi ID vào truy vấn tham số. Khi tạo mới, dùng `INSERT ... RETURNING CAST(local_id AS TEXT) AS local_id`. Để SQLite tính số nguyên chính xác thay vì truyền qua JavaScript `Number`. ID tài khoản qua API cũng dùng chuỗi. ID hệ điều hành và mã thao tác là các giá trị độc lập với khóa nghiệp vụ.
- `NUMERIC(18,2)` ánh xạ sang `INTEGER` với hậu tố `_x100`. Ví dụ 320.000 VND lưu bằng 32000000. Ngày dùng `TEXT` dạng YYYY-MM-DD, thời điểm dùng UTC ISO 8601, múi giờ lưu theo tên IANA. Boolean dùng `INTEGER` với `CHECK (... IN (0,1))`.

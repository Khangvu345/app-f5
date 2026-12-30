# Flyway và PostgreSQL trong GiftMate

Flyway quản lý schema PostgreSQL của backend. SQLite trên điện thoại có [lịch sử nâng cấp riêng](../api/local-storage.md). Nếu chỉ dùng ứng dụng với API chung, xem [cấu hình mobile](../../mobile/README.md#cài-đặt).

## Các phiên bản

| Phiên bản | Thay đổi |
| --- | --- |
| V1–V2 | Tạo tài khoản và phiên làm mới. |
| V3–V4 | Mở rộng tài khoản, chuyển cài đặt sang schema public và tạo các bảng nghiệp vụ GĐ1. |
| V5–V7 | Chống ghi trùng khoản chi, đồng bộ cấu trúc tài khoản và giữ phản hồi ban đầu khi gửi lại yêu cầu. |
| V8–V12 | Thêm hạn mức AI, danh mục và phiên bản sản phẩm, giữ lượt và nhật ký vận hành. |
| V13 | Lưu lịch sử kết quả AI và tập ứng viên. |
| V13.1–V13.3 | Với profile mobile-cloud, kiểm tra và gỡ các bảng cá nhân trống, thêm ngữ cảnh tặng quà và vector E5. |
| V14 | Lưu phiên bản đơn giá AI theo mô hình. |
| V15 | Thêm reset_version và password_resets cho luồng quên mật khẩu. |

Đối chiếu [từng migration GĐ2](../api/gd2.md#migration-postgresql) với [SQL dùng chung](../../backend/src/main/resources/db/migration/) và [SQL riêng cho mobile-cloud](../../backend/src/main/resources/db/mobile-cloud/). Database cũ có V3 oauth_identities và V4 account_deletion_receipts dùng [chuỗi tương thích riêng](../../backend/README.md#cấu-trúc). Giữ nguyên checksum gốc.

## Chạy trên máy phát triển

1. Làm theo [hướng dẫn Docker](docker.md) để tạo project riêng với volume mới. Kiểm tra profile và tên DB trước khi khởi động backend.
2. Khi Flyway được bật, backend kiểm tra lịch sử và áp dụng các migration còn thiếu. Hibernate dùng `ddl-auto: validate` để kiểm tra schema.
3. Đọc log khởi động và mở [pgAdmin](van-hanh.md). Chạy truy vấn chỉ đọc sau trên đúng database để đối chiếu thứ tự thực tế với bảng trên.

```sql
SELECT installed_rank, version, script, success
FROM flyway_schema_history
ORDER BY installed_rank;
```

Nếu cần chạy lại từ đầu, tạo một project Compose khác. Giữ volume cũ cho tới khi xác nhận không còn dữ liệu cần dùng.

## Nâng cấp database dùng chung

- Kiểm tra cấu hình triển khai thực tế, trạng thái Flyway và bảng lịch sử. [Bộ mẫu EC2](../../deploy/aws/README.md) dành cho máy mới. Máy chủ đang dùng có thể tắt Flyway và đã phục hồi schema từ bản sao lưu.
- Sao lưu và thử khôi phục trên môi trường riêng. Dùng đúng profile, phiên bản backend và dữ liệu tương đương để thử nâng cấp trước khi áp dụng trên cloud.
- V13.1 dừng nếu còn dữ liệu hoặc liên kết không phù hợp. Migration này không chuyển bản ghi sang SQLite. Tắt profile cũng không khôi phục bảng đã gỡ. Khi bị chặn, giữ nguyên dữ liệu để nhóm xác minh.
- Nếu Flyway đang tắt, đối chiếu schema thực tế và lịch sử với bản phát hành trước khi quyết định cách nâng cấp. Không tự bật lại trên DB đã phục hồi. Kiểm tra [điều kiện của V15](../api/password-reset.md) trước khi dùng chức năng đặt lại mật khẩu.
- Sau nâng cấp, kiểm tra lịch sử, log backend, trạng thái `/actuator/health` và các luồng bị ảnh hưởng trên tài khoản thử.

## Thêm migration và xử lý lỗi

1. Kiểm tra số phiên bản đã dùng trên các nhánh liên quan. Với mốc hiện tại là V15, ví dụ tên mới là `V16__mo_rong_schema.sql` nếu V16 còn trống. Chọn đúng thư mục theo phạm vi profile.
2. Giữ nguyên các file đã áp dụng. Thêm migration mới để thay đổi schema, kiểm tra khóa ngoại, giá trị mặc định và khả năng giữ dữ liệu cũ. Không đưa khóa API hoặc mật khẩu vào SQL.
3. Thử cả DB trống và bản sao DB đã có dữ liệu. Commit migration cùng mã sử dụng nó.
4. Nếu checksum sai, đối chiếu file đã triển khai với lịch sử Git và khôi phục đúng file gốc. Không dùng `repair` để che sai lệch schema.
5. Nếu xác thực PostgreSQL thất bại, kiểm tra đúng máy chủ, cổng, tên DB, người dùng và mật khẩu đã dùng khi tạo volume. Không xóa volume để xử lý lỗi đăng nhập.

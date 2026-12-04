# Người nhận (Recipients)

Module triển khai API người nhận và sở thích trên PostgreSQL. Đọc cùng [API Contract](../../../src/main/resources/openapi/GiftMate_API_Contract_v1.yaml), [quy ước backend](../../../CONVENTIONS.md) và [hướng dẫn backend](../../../README.md).

## Hiện trạng

- CRUD người nhận tại `/api/v1/recipients`: danh sách có phân trang, tìm tên không phân biệt hoa thường, lọc mối quan hệ; xem, tạo, sửa từng phần và xóa mềm.
- CRUD sở thích tại `/api/v1/recipients/{id}/preferences`, gồm lọc polarity, mặc định chỉ lấy sở thích hoạt động và hỗ trợ `includeInactive=true`.
- Mọi thao tác kiểm tra tài khoản đang hoạt động và giới hạn dữ liệu theo `user_id` lấy từ JWT. Người dùng khác hoặc bản ghi đã xóa mềm nhận `404`.
- ID PostgreSQL `BIGINT` trả về dưới dạng chuỗi thập phân để tránh mất chính xác ở client JavaScript.
- Lỗi dùng chung theo contract `{code, message, details}`; HTTP status nằm trong response.
- Ngày/tháng sinh phải đi cùng nhau và được kiểm tra theo lịch thực tế; ngày 29/02 hợp lệ khi chưa biết năm. Cập nhật từng phần giữ nguyên trường không gửi và kiểm tra ngày sinh sau khi gộp.
- Sở thích trùng theo chỉ mục duy nhất của DB trả `409 PREFERENCE_ALREADY_EXISTS`. Cập nhật người nhận tăng `version`; xóa người nhận và sở thích là xóa mềm.
- Bảng `recipients` và `recipient_preferences` đã có trong migration `V4__add_giftmate_tables_to_public.sql`; module không thêm migration.

## Ghi chú triển khai

Ứng dụng GĐ1 đọc và ghi người nhận qua SQLite v3 trong file của hồ sơ đang mở. Form và màn hình tạo từ luồng quà dùng chung quy tắc ngày sinh và hạn mức Khách. Module gợi ý có thể lấy tuổi, giới tính, sở thích, điều cần tránh và toàn bộ nghề nghiệp qua `getRecipientDetail(profile, id)`. [Hướng dẫn tích hợp trên thiết bị](../../../../docs/api/local-storage.md#người-nhận-cho-12-14-và-18) · [Kết quả nghiệm thu #11](../../issues/11.md#bàn-giao-nghiệm-thu-backend-gđ1)

Issue #11 ban đầu mô tả CRUD SQLite cục bộ và ghi nhận `/recipients` trong Swagger là hợp đồng cloud dự kiến. Theo yêu cầu bổ sung, phần backend cloud này được triển khai theo đúng đường dẫn, phương thức, tham số và DTO của Swagger; không thay thế CRUD SQLite trên thiết bị.

## Kiểm tra

- `cd backend && ./gradlew test openApiValidate` — thành công.
- Test dịch vụ bao gồm ngày sinh không hợp lệ, ngày nhuận khi thiếu năm, cập nhật một phần, ID lớn hơn giới hạn số nguyên an toàn JavaScript, quyền sở hữu và cập nhật trạng thái sở thích.
- Đã chạy đủ 4 ca `PostgresBackendTest` trên PostgreSQL 18. Phần người nhận trong bộ này gọi dịch vụ tạo người nhận, tìm theo tên và quan hệ, rồi đọc sở thích trực tiếp trên cơ sở dữ liệu thử. [Mã kiểm thử](../../../src/test/java/com/example/backend/PostgresBackendTest.java)

## Quyết định dùng cho các issue sau

- Khi trả ID bản ghi `BIGINT` qua API, dùng chuỗi thập phân trong DTO; chỉ parse thành `long` ở backend.
- Không để lộ bản ghi của tài khoản khác: truy vấn theo `user_id` và dùng `404` khi không thuộc tài khoản hoặc đã xóa mềm.

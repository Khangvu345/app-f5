# User

Module quản lý dữ liệu tài khoản và cung cấp thông tin người dùng đang đăng nhập. Bắt đầu từ [code user](../../../src/main/java/com/example/backend/user/).

## Hiện trạng

- UserRepository và UserService phục vụ truy cập dữ liệu tài khoản. [Auth](../auth/README.md) sử dụng dữ liệu này trong luồng đăng ký và đăng nhập.
- GET /api/v1/users/me yêu cầu Bearer token và trả thông tin của người dùng hiện tại. Khi thay đổi dữ liệu trả về, kiểm tra DTO, contract áp dụng và nơi mobile đọc phản hồi.
- Schema được quản lý qua [migration Flyway](../../../src/main/resources/db/migration/). Quy ước DTO và migration nằm trong [CONVENTIONS.md](../../../CONVENTIONS.md).

## Quyết định dùng cho các issue sau

Từ [#19](../../issues/19.md), `PATCH /admin/users/{id}/plan` chỉ nhận `planType` của USER. Việc đổi gói khóa dòng tài khoản và cập nhật `user_settings`. Giữ số lượt dùng trong ngày. Dùng [hướng dẫn ghép dịch vụ tính lượt](../../../../docs/api/gd2.md) khi triển khai yêu cầu gợi ý.

Từ [#79](../../issues/79.md), giao dịch kiểm tra trạng thái sau khi khóa dòng. USER ở trạng thái `ACTIVE` hoặc `DISABLED` được đổi gói. USER ở trạng thái `DELETED` nhận `409 USER_DELETED` trước khi cập nhật gói.

## Quyết định từ issue #10

- Biên API dùng ID tài khoản là chuỗi thập phân, cùng `displayName`, `role`, `status` và `planType`. Không chuyển ID qua kiểu số JavaScript. Role, status và planType được lưu cho từng tài khoản, giá trị mặc định lần lượt là USER, ACTIVE và FREE; tài khoản không ACTIVE nhận 401.
- Dữ liệu quà tặng thuộc SQLite theo hồ sơ trên thiết bị. Đăng nhập chỉ liên kết hoặc gộp dữ liệu khách cục bộ, không tải dữ liệu quà lên server; tài khoản trên máy khác không tự nhận dữ liệu quà.

## Quyết định từ issue #13

- `displayName` và `planType` thuộc tài khoản server; múi giờ, ngôn ngữ, tiền tệ và tùy chọn nhắc thuộc SQLite của từng hồ sơ trên máy. `GET /users/me/settings` chỉ trả hai trường server; đổi tên qua `PATCH /users/me`.
- Server chỉ xuất phần tài khoản. Mobile ghép dữ liệu quà và cài đặt của đúng hồ sơ trên máy, giữ khóa SQLite 64 bit và số tiền `_x100` ở dạng chuỗi thập phân. Bản xuất dùng danh sách trường cho phép để bảo vệ mật khẩu và token. Dữ liệu quà giữ trên thiết bị.
- Xóa GĐ1 chỉ hỗ trợ tài khoản có mật khẩu. Sai mật khẩu trả `WRONG_PASSWORD` và giữ phiên. Tài khoản không có mật khẩu trả `PASSWORD_NOT_AVAILABLE`. Tài khoản được xóa mềm, loại bỏ thông tin nhận dạng cá nhân và thu hồi phiên. Server giữ bản ghi `DELETED` cùng bản băm biên nhận. Mobile lưu secret trong SecureStore để đối soát khi mất phản hồi. Sau `204` hoặc `deleted: true`, mobile dọn riêng hồ sơ và lịch nhắc tương ứng. Logout thông thường giữ dữ liệu.

- Đổi mật khẩu thành công thu hồi toàn bộ refresh token của tài khoản. Access token đã cấp còn hiệu lực đến hết hạn.
- Màn hình Cá nhân nối thao tác tùy chọn, xuất JSON và xóa với hồ sơ đang mở. Với yêu cầu xóa đang chờ, người dùng có thể kiểm tra lại từ màn hình này. [Hồ sơ issue #13](../../issues/13.md)

## Đồng bộ cài đặt tài khoản trên mobile · 20/12/2026

- Các tùy chọn cài đặt như múi giờ, ngôn ngữ, tiền tệ, bật nhắc, giờ nhắc và quyền riêng tư thông báo được lưu trong SQLite theo từng hồ sơ trên thiết bị, không chuyển thành dữ liệu cài đặt dùng chung trên server.
- Màn hình cài đặt tải dữ liệu cấu hình của hồ sơ độc lập với dữ liệu ngân sách. Chỉ cho phép lưu sau khi đọc thành công cài đặt của đúng hồ sơ đang mở. Nếu tải ngân sách thất bại, cấu hình đã lưu vẫn được giữ nguyên và người dùng có thể thử tải lại ngân sách.
- Khi lưu, mobile đọc lại cấu hình hiện tại rồi chỉ cập nhật các trường người dùng chỉnh sửa, giữ nguyên những tùy chọn không chỉnh sửa, chẳng hạn `remindersEnabled`. Lỗi tải dữ liệu hoặc lỗi đồng bộ thông báo không được làm cấu hình đã lưu bị thay bằng giá trị mặc định.

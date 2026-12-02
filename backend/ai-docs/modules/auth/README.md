# Auth

Module xử lý đăng ký, đăng nhập và cấp access token. Bắt đầu từ [code auth](../../../src/main/java/com/example/backend/auth/). Xem [backend README](../../../README.md) để chạy ứng dụng và thử API.

## Hiện trạng
- Đăng ký, đăng nhập và refresh trả access token, refresh token cùng thông tin user. Refresh token được lưu dạng hash, xoay một lần khi refresh và có hạn 30 ngày. Logout thu hồi refresh token gửi kèm của tài khoản; access token còn hiệu lực đến hết hạn.
- Auth dùng dữ liệu tài khoản của [module user](../user/README.md). Khi sửa thông tin user trong phản hồi hoặc cấu trúc token, kiểm tra cả nơi mobile sử dụng.
- Khi thay đổi xử lý lỗi, đối chiếu mã lỗi, HTTP status và quy ước lỗi trong [CONVENTIONS.md](../../../CONVENTIONS.md).

## Quyết định dùng cho các issue sau
Ghi quyết định đã được xác nhận tại đây khi phát sinh, kèm lý do và issue nguồn.

## Quyết định từ issue #10
- Đăng ký nhận `displayName`; `fullName` là alias tương thích cho request cũ. Auth trả `accessToken`, `refreshToken`, `tokenType`, `expiresIn` và `user`.
- Google/Apple dùng ID token của provider và audience đã cấu hình. Nếu email trùng tài khoản khác, trả `409 EMAIL_ALREADY_USED`, không tự gộp; người dùng đăng nhập bằng phương thức ban đầu.
- Mobile khôi phục đúng hồ sơ SQLite đã liên kết khi mất mạng và access token còn hạn. Các request đồng thời nhận `401` từ lớp Bearer dùng chung một lần refresh. Gửi lại request tối đa một lần trong phiên ban đầu. Phiên đã bị thu hồi hoặc tài khoản không hoạt động cần xác thực lại. Phản hồi của phiên cũ chỉ tác động đến phiên đó. [Hướng dẫn HTTP](../../../../docs/api/README.md#http-cho-tài-khoản-và-phiên-gđ1)
- SecureStore giữ access token, refresh token và thời hạn. Logout xóa phiên trên máy, thử thu hồi refresh token trên server và giữ dữ liệu SQLite của hồ sơ. `/auth/sync` dành cho cloud về sau. Luồng đăng nhập GĐ1 liên kết hồ sơ trên máy.

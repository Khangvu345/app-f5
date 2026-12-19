# Auth

Module xử lý đăng ký, đăng nhập và cấp access token. Bắt đầu từ [code auth](../../../src/main/java/com/example/backend/auth/). Xem [backend README](../../../README.md) để chạy ứng dụng và thử API.

## Hiện trạng
- [Khôi phục mật khẩu qua email](../../../../docs/api/password-reset.md) nằm trong `auth/reset`.
  Backend gửi qua HTTPS của Resend với `RESEND_API_KEY` và `RESEND_FROM`. Thiếu một biến thì API yêu cầu mã trả 503.
  Mỗi tài khoản có một mã hiệu lực ở PostgreSQL. Chỉ lưu HMAC, không lưu mã rõ.
  Khi đặt lại thành công, tăng `reset_version` và thu hồi refresh token trong cùng giao dịch.
  JWT không có claim `rv` được xem là phiên bản 0 để giữ phiên trước V15.
- Đăng ký, đăng nhập và refresh trả access token, refresh token cùng thông tin user. Refresh token được lưu dạng hash, xoay một lần khi refresh và có hạn 30 ngày. Logout thu hồi refresh token gửi kèm của tài khoản; access token còn hiệu lực đến hết hạn.
- Auth dùng dữ liệu tài khoản của [module user](../user/README.md). Khi sửa thông tin user trong phản hồi hoặc cấu trúc token, kiểm tra cả nơi mobile sử dụng.
- Khi thay đổi xử lý lỗi, đối chiếu mã lỗi, HTTP status và quy ước lỗi trong [CONVENTIONS.md](../../../CONVENTIONS.md).
- API bảo vệ trả `401 UNAUTHENTICATED` cùng `WWW-Authenticate` khi Bearer token bị từ chối. `ACCOUNT_INACTIVE`, `INVALID_REFRESH_TOKEN` và `WRONG_PASSWORD` có cách xử lý riêng trong mobile. [Các mã lỗi tài khoản](../../../../docs/api/README.md#bàn-giao-fe-tài-khoản-và-dữ-liệu-trên-máy)

## Quyết định dùng cho các issue sau
Từ [#19](../../issues/19.md), Bearer JWT cấp ID tài khoản. SecurityConfig đọc vai trò và trạng thái ACTIVE hiện tại trong PostgreSQL cho từng yêu cầu. ADMIN chỉ dùng UC-16 và xác thực phiên. USER không thể gọi `/admin/**` dù dùng PREMIUM. Mọi API cá nhân mới đặt dưới `/api/v1` sẽ yêu cầu USER theo mặc định. Mobile chuyển ADMIN vào `/admin` và bỏ qua việc gộp, mở hồ sơ SQLite và gọi `/users/me`.

## Quyết định từ issue #10
- Đăng ký dùng và kiểm tra `displayName` khi trường này có mặt trong JSON, bất kể thứ tự của hai trường. Nếu chỉ gửi `fullName`, backend dùng tên đó để tương thích với client cũ. Auth trả `accessToken`, `refreshToken`, `tokenType`, `expiresIn` (giây) và `user`. Các trường của `user` là `id` (chuỗi thập phân), `email`, `displayName`, `role`, `status`, `planType` và `canDeleteWithPassword`. Xem [ví dụ API](../../../../docs/api/README.md#xác-thực-và-hồ-sơ-tài-khoản).
- Từ 14/12/2026, #10 và #13 chỉ mở đăng nhập email và Google. Giữ nút Apple bị khóa, không gọi SDK. Client cũ gọi Apple nhận `503 OAUTH_NOT_CONFIGURED`. Bảo toàn tài khoản hiện có.
- Google dùng ID token và Web client ID làm audience. Khi thiếu biến mobile, lấy mã công khai từ `GET /auth/oauth/google/config`. Thiếu cấu hình backend trả `503 OAUTH_NOT_CONFIGURED`. Nếu email trùng tài khoản khác, trả `409 EMAIL_ALREADY_USED` và người dùng đăng nhập bằng phương thức ban đầu. Nghiệm thu đăng nhập thật cần bản staging có cấu hình và ký ứng dụng phù hợp.
- Bàn giao FE: khi mất mạng, cần cho phép mở hồ sơ Free đã liên kết đến khi access token hết hạn; không thể phát hiện thu hồi trong lúc offline. Khi online gặp 401 do phiên hết hạn, client cần thử refresh một lần; refresh không hợp lệ mới yêu cầu xác thực lại. Lỗi mạng cần giữ phiên và hồ sơ cục bộ. Dữ liệu quà vẫn ở SQLite trên máy; `/auth/sync` là dự kiến cho cloud, không thuộc luồng đăng nhập MVP.
- PostgreSQL giữ tài khoản, phiên và quyền gói. Mobile lưu bốn bộ đếm Khách cục bộ theo bản cài. Cấu hình và tính lượt AI thuộc [#19](../../issues/19.md) trong GĐ2. Xem [quyền theo use case](../../../../docs/api/gd2.md) để phân biệt vai trò ADMIN với gói FREE và PREMIUM.

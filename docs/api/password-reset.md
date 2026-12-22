# Đặt lại mật khẩu qua email

AWS EC2 xử lý yêu cầu mã và xác nhận mật khẩu mới. APK Final dùng
`EXPO_PUBLIC_PASSWORD_RESET_API_BASE_URL` cho hai yêu cầu này. Các bản mobile
chỉ gọi Railway cần cập nhật trước khi dùng tính năng quên mật khẩu.

Hai API công khai trên EC2 dùng tiền tố `/api/v1/auth`. Không gửi Bearer token,
không ghi email, mã hoặc mật khẩu vào log và không lưu mã ở SQLite.

## 1. Yêu cầu mã

Gọi `POST /api/v1/auth/forgot-password` với email đã bỏ khoảng trắng ở hai đầu.

```json
{ "email": "demo@example.invalid" }
```

- **202** không có nội dung. Hiện “Nếu tài khoản đủ điều kiện, bạn sẽ nhận được mã qua email”.
  Chuyển sang màn nhập mã và cho gửi lại sau 60 giây.
  Phản hồi này chỉ xác nhận đã xếp hàng. Kiểm tra hộp thư và nhật ký SMTP trên EC2 nếu không nhận được mã.
- **400** yêu cầu sửa email. **503 PASSWORD_RESET_UNAVAILABLE** báo dịch vụ
  chưa được cấu hình hoặc đang bận. Giữ người dùng ở bước nhập email.

Chỉ tài khoản đang hoạt động có mật khẩu mới nhận mã. Tài khoản chỉ dùng Google
tiếp tục đăng nhập bằng Google. Tối đa 5 lần cấp mỗi tài khoản trong cửa sổ
một giờ kể từ lần đầu. Yêu cầu quá hạn mức cũng trả 202 và không tạo mã mới.

## 2. Xác nhận mã

Gọi `POST /api/v1/auth/reset-password`. Giữ mã ở dạng chuỗi để không mất số 0 đầu.

```json
{
  "email": "demo@example.invalid",
  "code": "01234567",
  "newPassword": "mat-khau-vi-du"
}
```

- Mã mới nhất có hiệu lực 10 phút, tối đa 5 lần thử.
  Kiểm tra mật khẩu nhập lại ở mobile. Mật khẩu dài 8–72 ký tự,
  không toàn khoảng trắng, tối đa 72 byte UTF-8 như đăng ký.
- **204** xóa dữ liệu nhập tạm và về màn đăng nhập. Không tự tạo phiên.
  Access token và refresh token cũ đều bị từ chối khi gọi backend.
  Giữ nguyên hồ sơ SQLite và xử lý đăng nhập lại như khi phiên hết hạn.
- **400 INVALID_RESET_CODE** dùng chung cho mã sai, đã dùng, quá số lần thử
  hoặc hết hạn. Cho phép nhập lại hoặc yêu cầu mã khác.
  **400 VALIDATION_ERROR** và **400 INVALID_PASSWORD** yêu cầu kiểm tra dữ liệu nhập.

## Triển khai với PostgreSQL đã có dữ liệu

1. Kiểm tra lịch sử Flyway và bản sao lưu trước khi nâng cấp. Giữ nguyên DB,
   profile, JWT_SECRET và thông tin kết nối hiện tại. Trên bản mobile-cloud V14,
   Flyway áp dụng V15 từ thư mục migration chung. V15 thêm bảng password_resets
   và cột users.reset_version mặc định 0. Không chạy lại migration cũ hay xóa volume.
2. Cập nhật đồng bộ các backend trước khi bật gửi thư. Bản cũ không kiểm tra
   phiên bản JWT sau khi đặt lại. Các máy cần dùng chung JWT_SECRET và DB.
3. Giữ SMTP trên EC2. Kiểm tra bằng tài khoản thử đăng ký trên Railway, đặt
   lại trên EC2 rồi đăng nhập trên Railway. Kiểm tra mật khẩu cũ và phiên cũ
   đều bị từ chối trước khi dọn tài khoản thử.

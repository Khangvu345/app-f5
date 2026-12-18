# Đặt lại mật khẩu qua email

Hai API công khai dùng tiền tố `/api/v1/auth`. Không gửi Bearer token,
không ghi email, mã hoặc mật khẩu vào log và không lưu mã ở SQLite.

## 1. Yêu cầu mã

Gọi `POST /api/v1/auth/forgot-password` với email đã bỏ khoảng trắng ở hai đầu.

```json
{ "email": "demo@example.invalid" }
```

- **202** không có nội dung. Hiện “Nếu tài khoản đủ điều kiện, bạn sẽ nhận được mã qua email”.
  Chuyển sang màn nhập mã và cho gửi lại sau 60 giây.
  Phản hồi này chỉ xác nhận đã xếp hàng. Không đảm bảo SMTP đã gửi thành công.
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
3. Đặt SMTP_HOST, SMTP_PORT (mặc định 587), SMTP_USERNAME, SMTP_PASSWORD và
   SMTP_FROM ở môi trường backend. Dùng địa chỉ gửi đã xác minh, bật STARTTLS.
   Với Compose, đặt biến trong .env ở gốc rồi tạo lại riêng dịch vụ backend.
   Với cloud, đặt biến trong cấu hình bí mật của dịch vụ. Không đưa vào ứng dụng mobile.
4. Thử với hộp thư kiểm thử. Kiểm tra mã nhận được, đăng nhập bằng mật khẩu mới,
   mã dùng lại và phiên cũ. Nếu nhà cung cấp từ chối thư, kiểm tra nhật ký giao thư
   bên SMTP. Hàng đợi nội bộ không tồn tại sau khi dịch vụ khởi động lại.
   Giới hạn tần suất theo IP tại gateway để tránh làm đầy hàng đợi.

# Gói backend EC2 của GiftMate

Mã nguồn tại `b0d1fc8` dùng SMTP theo PR #70 của Khang. APK Final gửi
`POST /api/v1/auth/forgot-password` và `POST /api/v1/auth/reset-password`
đến EC2. Railway phục vụ đăng nhập và kiểm tra phiên. Giữ hai bản triển khai riêng.

## Bản đã kiểm tra trên EC2 ngày 22/12/2026

Container vẫn mang nhãn `giftmate-api:b0d1fc8`. JAR mà tiến trình Java đang
chạy sử dụng có thêm `@DynamicUpdate` trên entity `User`. SHA-256 của JAR
khớp với bản build cục bộ dùng JDK 21 và có mã nguồn `backend/src/main` giống
nhánh này. Gradle của repo vẫn mặc định dùng JDK 25. Khi đối chiếu bản đã
triển khai, dùng SHA-256 của JAR thay vì chỉ dựa vào nhãn image.

- JAR trên EC2 `94621169cc35a2131db85040398f1eef20304e1e741f53ba49f314e6546c00dd`
- User.class trên EC2 `5b01ad9574f60c0fa0fccbfa3bfaa91a6c0ee0e98d167963350e2549c106bb64`

## Tệp đóng gói

- `compose.ec2.yaml` ở gốc repo là bản sao của `compose.yaml` trong hai gói EC2 ngày 21/12. Đường dẫn build trỏ đến `./backend`. Dùng `docker compose -f compose.ec2.yaml config --quiet` để kiểm tra sau khi thiết lập biến môi trường.
- `backend/Dockerfile` build từ mã nguồn bằng JDK 25.
- `deploy/ec2/Dockerfile.prebuilt` là Dockerfile trong gói đã build sẵn. Để tái tạo gói này, chạy `./gradlew bootJar` tại `backend`. Trong một thư mục đóng gói riêng, đặt `compose.ec2.yaml` thành `compose.yaml`, Dockerfile prebuilt thành `backend/Dockerfile`, JAR vừa build thành `backend/app.jar` và giữ `backend/tools/encode_product.py` đúng đường dẫn.

## Dữ liệu và cấu hình

Compose đặt `DB_HOST=db` và tạo PostgreSQL riêng theo mặc định. Đây là cấu hình trong gói lưu trên máy. Chưa xác minh các thiết lập ghi đè trên EC2. Trước khi triển khai lại, đối chiếu kết nối DB hiện tại để EC2 và Railway tiếp tục dùng chung dữ liệu tài khoản. Không tạo DB trống thay cho DB đang dùng.

Các biến SMTP, DB và JWT cần được cấp ngoài Git. Xem [hướng dẫn khôi phục mật khẩu](../../docs/api/password-reset.md). Không đưa tệp .env, khóa SSH, mật khẩu, OTP hoặc JAR vào commit.

Kiểm tra sau triển khai bằng tài khoản thử đăng ký trên Railway. Yêu cầu và xác nhận mã trên EC2, sau đó kiểm tra đăng nhập trên Railway bằng mật khẩu mới. Mật khẩu và phiên cũ phải bị từ chối.

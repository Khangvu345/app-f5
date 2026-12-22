# Triển khai GiftMate GĐ2 trên EC2

Bộ mẫu này dành cho **máy Linux mới** chạy Docker Engine và Docker Compose v2.
Mobile gọi Nginx qua HTTPS trên cổng 443. Nginx chuyển yêu cầu tới Spring Boot
ở `127.0.0.1:18081`. Backend dùng profile `mobile-cloud` và kết nối PostgreSQL 18
qua `db:5432` trong mạng Compose. PostgreSQL chỉ công bố cổng 5432 trên loopback.

**Tránh chạy đè lên EC2 của nhóm.** Máy hiện tại dùng hai dự án Compose, một JAR
gắn từ máy chủ và Nginx riêng. DB đã phục hồi, Flyway đang tắt. Bộ mẫu gom ba
dịch vụ trong dự án `giftmate-aws`, build từ [Dockerfile](../../backend/Dockerfile)
và tạo volume mới. Chạy trên máy hiện tại sẽ trùng cổng và không tự nhận dữ liệu cũ.
Để chỉ chạy mobile, xem [hướng dẫn nghiệm thu](../../README.md#dùng-aws-của-nhóm).

### Phiên bản Java

Gradle trong [backend](../../backend/build.gradle.kts) dùng toolchain Java 25.
Dockerfile build bằng JDK 25 và chạy bằng JRE 25. JAR đang triển khai trên EC2
tại thời điểm bàn giao được biên dịch bằng JDK 21 và chạy trên OpenJDK 25.0.5.1.
Dùng JDK 25 khi build lại từ PR. Máy chỉ chạy Docker không cần cài thêm Java.
Mobile mặc định chờ API 60 giây. Với `mobile/.env` cũ, đổi
`EXPO_PUBLIC_API_TIMEOUT_MS=60000` rồi khởi động lại Expo.

## 1. Chuẩn bị máy mới

- Dùng bản checkout đầy đủ của repo. Chạy các lệnh dưới đây bằng Bash từ thư mục
  `deploy/aws`. Cần Docker có quyền chạy qua `sudo`, OpenSSL và curl.
- Trong Security Group, mở TCP 443 cho người dùng và giới hạn SSH cho máy quản trị.
  Giữ 5432 và 18081 ở nội bộ. Cho phép kết nối ra ngoài để build image, gọi
  Gemini, Google và máy chủ SMTP hỗ trợ STARTTLS.
- Cấp chứng chỉ TLS cho đúng tên miền hoặc IP. Đặt bản sao chuỗi chứng chỉ
  `fullchain.pem` và khóa `privkey.pem` trong thư mục riêng `/etc/giftmate/tls`.
  Dùng file thật hoặc liên kết có đích nằm trong thư mục được mount. Chỉ root
  được đọc khóa riêng. Nếu dùng IP công khai, làm bước cấp lần đầu ở mục 4
  sau khi tạo thư mục bên dưới và trước khi khởi động Nginx.

```bash
sudo install -d -m 700 /etc/giftmate /etc/giftmate/tls
sudo test -e /etc/giftmate/aws.env || sudo install -m 600 .env.example /etc/giftmate/aws.env
sudoedit /etc/giftmate/aws.env
```

Điền các trường trống trong file trên máy chủ. Với máy mới, chạy `openssl rand -hex 32`
riêng cho từng biến `POSTGRES_PASSWORD`, `DB_PASSWORD` và `JWT_SECRET`.
Nếu di chuyển hệ thống đang dùng, giữ đúng JWT secret và issuer để xác thực phiên cũ.
Điền Google Web Client ID, SMTP, địa chỉ gửi và Gemini API key. Dùng nháy đơn
quanh giá trị chứa ký tự đặc biệt như `$`. Không đưa file thật, bản dump hoặc đầu ra
`docker compose config` có giá trị đã thay thế vào Git hay nhật ký hỗ trợ.

## 2. Khởi động và kiểm tra

```bash
giftmate_compose() {
  sudo docker compose --env-file /etc/giftmate/aws.env -f compose.yaml "$@"
}
giftmate_compose config --quiet
giftmate_compose build api
giftmate_compose run --rm --no-deps https -t
giftmate_compose up -d --wait --wait-timeout 240
giftmate_compose ps
curl -fsS http://127.0.0.1:18081/actuator/health
```

Khi mở phiên shell khác, khai báo lại hàm trên. Nếu máy nhỏ thiếu RAM khi build,
có thể build trên máy khác cùng kiến trúc với `docker build -t giftmate-aws-api ../../backend`,
chuyển image bằng `docker save` và `docker load`, bỏ bước build trên EC2 rồi thêm
`--no-build` vào lệnh `up`.

Từ thiết bị khác, thay `HOST` bằng địa chỉ có trong chứng chỉ. Kiểm tra
`https://HOST/actuator/health` trả `UP` và `https://HOST/api/v1/auth/oauth/google/config`
trả HTTP 200. Đặt `EXPO_PUBLIC_API_BASE_URL=https://HOST/api/v1` trong `mobile/.env`.
Dùng tài khoản thử để kiểm tra đăng nhập, OTP, đặt lại mật khẩu và gợi ý quà.
Health không kiểm tra việc gửi email hay khả năng gọi Gemini.

## 3. Dữ liệu và vận hành

- [init.sql](init.sql) chỉ chạy khi volume trống. Nó tạo tài khoản `giftmate_app`
  sở hữu DB `giftmate` và không có quyền superuser. Đổi mật khẩu trong file env
  sau khi tạo volume không tự đổi mật khẩu PostgreSQL.
- Trên DB mới, giữ `SPRING_FLYWAY_ENABLED=true` để tạo schema. Biến
  `GIFT_AI_DEMO_CATALOG=true` bật khởi tạo danh mục mẫu. Khi phục hồi dữ liệu,
  khởi động riêng `giftmate_compose up -d --wait db`, phục hồi vào DB trống
  trước khi bật API, rà lại lịch sử Flyway và tắt danh mục mẫu nếu cần giữ nguyên
  dữ liệu. Chỉ tắt Flyway khi schema đã khớp bản backend.
- Sao lưu trước khi nâng cấp. Lưu bản sao ngoài EC2 ở nơi được bảo vệ và thử
  phục hồi trên máy riêng. Không chạy `down -v` với dữ liệu cần giữ.

```bash
umask 077
backup_dir=$(mktemp -d)
giftmate_compose exec -T db pg_dump -U postgres -d giftmate -Fc --no-owner --no-acl > "$backup_dir/giftmate.dump"
giftmate_compose exec -T db pg_restore -l < "$backup_dir/giftmate.dump" >/dev/null
```

Chỉ chạy lệnh sau trên **DB đích trống**, dùng bản dump đã kiểm tra.

```bash
giftmate_compose exec -T db pg_restore -U postgres -d giftmate --role=giftmate_app \
  --single-transaction --no-owner --no-acl < "$backup_dir/giftmate.dump"
```

Xem log bằng `giftmate_compose logs --tail=100 api https`. Sau khi thay chứng chỉ
trong `TLS_DIR`, chạy `giftmate_compose exec https nginx -t && giftmate_compose exec https nginx -s reload`.
Với chứng chỉ tên miền, cấu hình công cụ gia hạn của bạn chạy bước này sau mỗi lần gia hạn.

## 4. Tự gia hạn HTTPS cho IP công khai

Áp dụng cho dự án Compose `giftmate-aws` trên máy mới có IP cố định, systemd và
OpenSSL. Máy của nhóm đã có timer riêng. Không cài đè vì tên container và đường
dẫn chứng chỉ khác nhau. Certbot standalone cần TCP 80 từ Internet để xác minh
HTTP-01 mỗi lần cấp và gia hạn. Đảm bảo cổng 80 không bị dịch vụ khác chiếm.

### Cấp lần đầu trước khi chạy Nginx

Các lệnh sau dùng `TLS_DIR=/etc/giftmate/tls`. Nhập IP thật khi được hỏi.
Chỉ thực hiện trên máy mới. Giữ thư mục ACME và các khóa bên ngoài repo.

```bash
read -rp 'IP công khai của EC2: ' public_ip
sudo install -d -m 700 /etc/giftmate-acme /var/lib/giftmate-acme
sudo docker run --rm -it --network host \
  -v /etc/giftmate-acme:/etc/letsencrypt \
  -v /var/lib/giftmate-acme:/var/lib/letsencrypt \
  certbot/certbot@sha256:413b8d8eecba42541b89c2e0fa9bcc858ac110447371a7f4fd79b789283344dc \
  certonly --standalone --preferred-profile shortlived --cert-name giftmate-ip \
  --ip-address "$public_ip"
sudo install -m 600 /etc/giftmate-acme/live/giftmate-ip/{fullchain,privkey}.pem /etc/giftmate/tls/
sudo install -m 600 /dev/null /etc/giftmate/https.env
printf 'GIFTMATE_PUBLIC_IP=%s\nTLS_DIR=/etc/giftmate/tls\n' "$public_ip" | sudo tee /etc/giftmate/https.env >/dev/null
```

### Bật lịch sau khi HTTPS hoạt động

Chạy từ `deploy/aws`. Nếu đổi thư mục TLS, dùng cùng đường dẫn trong
`/etc/giftmate/https.env` và `/etc/giftmate/aws.env`.

```bash
sudo install -m 755 giftmate-renew-https /usr/local/sbin/
sudo install -m 644 giftmate-https.service giftmate-https.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start giftmate-https.service
sudo systemctl enable --now giftmate-https.timer
systemctl list-timers giftmate-https.timer
sudo journalctl -u giftmate-https.service -n 30 --no-pager
```

Timer kiểm tra mỗi 6 giờ, trễ ngẫu nhiên tối đa 15 phút. Khi còn tối đa 72 giờ,
script gọi Certbot. Script kiểm tra IP và chuỗi tin cậy, chỉ thay bộ file khi cần,
kiểm tra cấu hình Nginx và đối chiếu chứng chỉ được phục vụ trên cổng 443.
Nếu kiểm tra Nginx hoặc nạp lại thất bại, script khôi phục cặp file trước đó.
Khi service báo lỗi, kiểm tra nhật ký, IP và cổng 80 rồi chạy lại lệnh
`systemctl start` ở trên. Timer chỉ tự chạy lại vào kỳ tiếp theo.

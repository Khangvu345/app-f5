# Backend

Backend sử dụng Java 25, Spring Boot, Gradle và PostgreSQL 18.

[Hướng dẫn dùng API GiftMate cho FE, BE và QA](../docs/api/README.md).

## Chạy backend bằng Docker

| Tệp | Vai trò |
| --- | --- |
| [Dockerfile](Dockerfile) | Build JAR bằng Gradle, chuẩn bị mô hình E5 và đóng gói Java, Python cùng ứng dụng vào image backend. |
| [docker-compose.yml](../docker-compose.yml) | Build image từ Dockerfile, chạy PostgreSQL, backend và tùy chọn pgAdmin trên máy phát triển. |
| [Compose trên AWS](../deploy/aws/compose.yaml) | Dùng cùng Dockerfile cho service `api`, chạy PostgreSQL và Nginx phục vụ HTTPS. |
| `.env` ở gốc repo | Cung cấp biến cho Compose local, gồm thông tin DB, JWT và pgAdmin. |
| `mobile/.env` | Cung cấp URL API cho ứng dụng Expo. |

Compose local chờ PostgreSQL báo `healthy` trước khi khởi động backend và pgAdmin. Trong mạng Compose, cả hai kết nối tới `db:5432`. Trên máy phát triển, dùng `localhost` và cổng `DB_HOST_PORT` (mặc định `5432`) để kết nối PostgreSQL.

API dùng cổng `8080`. Trên máy phát triển, gọi `localhost:8080`. Android Emulator dùng `10.0.2.2:8080` để tới máy chủ. iPhone cùng Wi-Fi dùng IPv4 LAN của máy tính vì `localhost` trên điện thoại trỏ về chính điện thoại.

Chạy PowerShell tại **thư mục gốc repository**. Chuẩn bị `.env` và chọn tên dự án theo [Chạy nhanh](../README.md#chạy-nhanh). Khi mở terminal mới, chạy `docker compose ls -a` rồi đặt lại `$project` đúng tên đã chọn, ví dụ `$project = 'giftmate-demo'`. Đổi tên dự án sẽ dùng bộ volume khác.

| Lệnh | Công dụng |
| --- | --- |
| `docker compose -p $project up -d --build db backend` | Build và chạy API cùng PostgreSQL |
| `docker compose -p $project up -d pgadmin` | Mở pgAdmin tại http://localhost:5050 sau khi khởi động |
| `docker compose -p $project ps` | Xem trạng thái các service |
| `docker compose -p $project logs -f backend` | Theo dõi log backend, nhấn `Ctrl+C` để thoát |
| `docker compose -p $project up -d --build backend` | Build lại và chạy backend |
| `docker compose -p $project down` | Dừng và xóa container, giữ volume dữ liệu |

## Lệnh Gradle thường dùng

Các lệnh trong phần này chạy tại thư mục `backend`. Máy cần có JDK 25.

| Công dụng | Windows PowerShell | Git Bash / Linux / macOS |
| --- | --- | --- |
| Xem phiên bản Gradle và JVM | `.\gradlew.bat --version` | `./gradlew --version` |
| Chạy test | `.\gradlew.bat test` | `./gradlew test` |
| Build và chạy kiểm tra | `.\gradlew.bat build` | `./gradlew build` |
| Tạo JAR Spring Boot | `.\gradlew.bat bootJar` | `./gradlew bootJar` |
| Xóa kết quả build | `.\gradlew.bat clean` | `./gradlew clean` |
| Chạy backend trên máy | `.\gradlew.bat bootRun` | `./gradlew bootRun` |

Kết quả build nằm trong `backend/build`. Báo cáo test HTML nằm tại
`backend/build/reports/tests/test/index.html`.

Trước khi mở PR có thay đổi backend, chạy `test` và kiểm tra kết quả.

## Chạy backend trên máy, dùng database Docker

Cách này dành cho khi cần chạy hoặc debug Java trực tiếp trên máy.

1. Tạo và điền `.env` ở gốc repo theo [README gốc](../README.md).
2. Tại gốc repo, đặt `$project` trong PowerShell theo [hướng dẫn Docker](#chạy-backend-bằng-docker). Khởi động database và dừng container backend nếu đang chạy.

   ```powershell
   docker compose -p $project up -d db
   docker compose -p $project stop backend
   ```

3. Sao chép `backend/.env.example` thành `backend/.env`.
4. Trong `backend/.env`, đặt `DB_HOST=localhost`. Các giá trị `DB_NAME`,
   `DB_USER`, `DB_PASSWORD` và `JWT_SECRET` phải khớp cấu hình đang dùng.
   `DB_PORT` phải bằng `DB_HOST_PORT` trong `.env` ở gốc repo. Nếu dùng mặc
   định thì cả hai là `5432`.
5. Mở terminal tại `backend`, chạy `bootRun` bằng lệnh trong bảng ở trên.

Backend container và backend chạy trên máy cùng dùng cổng `8080` theo mặc định.

## Cấu trúc

```
src/main/java/com/example/backend/
  BackendApplication.java
  config/    JwtProperties, JwtConfig (ký/kiểm tra JWT), SecurityConfig
  auth/      AuthController, AuthService, TokenService, dto/
  user/      User (entity), UserRepository, UserService, UserController
  recipient/ RecipientController, RecipientService, RecipientRepository, DTOs
  common/    ApiException, ApiError, GlobalExceptionHandler
src/main/resources/
  application.yaml
  db/migration/                        # Chuỗi Flyway mặc định
  db/auth-history/                     # Nâng cấp DB đã chạy V3 OAuth và V4 xóa tài khoản
  db/setup/02-server.sql               # Bản SQL thủ công tương ứng V4
```

Flyway áp dụng schema PostgreSQL khi backend khởi động. Sau V4, toàn bộ 19 bảng
ERD cùng `refresh_tokens` nằm trong `appdb.public`. Xem [hướng dẫn Flyway](../docs/deployment/flyway.md).

Khi V3 trong `public.flyway_schema_history` là `V3__oauth_identities.sql`, backend tự chọn chuỗi tương thích. V4.1 chuyển tên và gói cũ sang `user_settings`, V4.2 áp dụng cùng schema ERD. Cả hai chuỗi sau đó dùng chung V5 trở đi.

Có thể chạy thủ công `PostgresBackendTest` trên PostgreSQL 18 để kiểm tra DB mới và cả hai lịch sử V4. Với PostgreSQL thử nghiệm trên localhost, đặt `GIFTMATE_TEST_POSTGRES_PORT` và `GIFTMATE_TEST_POSTGRES_PASSWORD` cho tài khoản `postgres`, rồi chạy `./gradlew test --tests '*PostgresBackendTest' --rerun-tasks`. Mỗi ca tự tạo và dọn database riêng.

## API đã triển khai trong backend mẫu

| Method | Đường dẫn               | Auth   | Mô tả                                                           |
| ------ | ----------------------- | ------ | --------------------------------------------------------------- |
| POST   | `/api/v1/auth/register` | không  | Body `{displayName, email, password}` → `201 AuthResponse` |
| POST   | `/api/v1/auth/login`    | không  | Body `{email, password}` → `200 AuthResponse` |
| GET    | `/api/v1/auth/oauth/google/config` | không | `200` với Web client ID công khai hoặc `503` khi thiếu cấu hình |
| POST   | `/api/v1/auth/oauth/google` | không | Google → `200 AuthResponse`. Apple đang tạm dừng, đường dẫn cũ `/apple` trả `503` |
| POST   | `/api/v1/auth/refresh`  | không  | Body `{refreshToken}` → `200 AuthResponse` |
| POST   | `/api/v1/auth/logout`   | Bearer | Thu hồi refresh token gửi kèm → `204` |
| GET/POST | `/api/v1/recipients` | có | Tìm, lọc, phân trang hoặc tạo người nhận |
| GET/PATCH/DELETE | `/api/v1/recipients/{id}` | có | Xem, sửa hoặc xóa mềm người nhận |
| GET/POST | `/api/v1/recipients/{id}/preferences` | có | Liệt kê hoặc thêm sở thích |
| GET/PATCH/DELETE | `/api/v1/recipients/{id}/preferences/{preferenceId}` | có | Xem, sửa hoặc xóa mềm sở thích |
| GET    | `/api/v1/users/me`      | Bearer | Trả `{id, email, displayName, role, status, planType, canDeleteWithPassword}` |
| GET    | `/actuator/health`      | không  | Kiểm tra sống/chết                                              |

Lỗi trả về dạng `{code, message, details}`; HTTP status nằm trong response. App hiển thị trường `message`.
Mã lỗi chính: `VALIDATION_ERROR` (400), `INVALID_CREDENTIALS` (401), `EMAIL_ALREADY_USED` (409), `PREFERENCE_ALREADY_EXISTS` (409), `OAUTH_NOT_CONFIGURED` (503).
Chi tiết module người nhận và các ràng buộc API: [ai-docs/modules/recipients](ai-docs/modules/recipients/README.md).
Đặt `GOOGLE_CLIENT_ID` bằng Google OAuth **Web client ID** tại `.env` gốc cho Docker Compose hoặc `backend/.env` cho Gradle. Khởi động lại backend sau khi đổi cấu hình. Bỏ trống biến này vẫn đăng nhập email được. [Hướng dẫn bản Android](../mobile/README.md#đăng-nhập-google-trên-android).

Ví dụ JSON, quy tắc tương thích `fullName` và ca gọi thử OAuth có trong [hướng dẫn xác thực](../docs/api/README.md#xác-thực-và-hồ-sơ-tài-khoản).

Thử nhanh:

```bash
curl -X POST localhost:8080/api/v1/auth/register -H 'Content-Type: application/json' \
  -d '{"displayName":"Test","email":"test@example.com","password":"password123"}'
```

## Ghi chú

- Mật khẩu băm bằng BCrypt (tối đa 72 ký tự do giới hạn của BCrypt).
- Email được chuẩn hóa về chữ thường trước khi lưu/so khớp.
- Access token mặc định có hạn 1 giờ. Server lưu refresh token dạng băm, cấp token mới mỗi lần refresh và thu hồi token gửi kèm khi logout.
- `JWT_SECRET` phải dài từ 32 ký tự; app sẽ không khởi động nếu ngắn hơn.
- Quy ước code: xem [CONVENTIONS.md](CONVENTIONS.md).

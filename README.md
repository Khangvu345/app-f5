# Android App — Monorepo

```
mobile/    React Native (Expo SDK 58, TypeScript)   → mobile/README.md · mobile/CONVENTIONS.md
backend/   Spring Boot 4.1.1, Java 25, PostgreSQL 18 → backend/README.md · backend/CONVENTIONS.md
```

Quy trình Git và commit: [CONTRIBUTING.md](CONTRIBUTING.md).

[Hướng dẫn dùng API GiftMate cho FE, BE và QA](docs/api/README.md).

## Chạy backend + database bằng Docker 

Yêu cầu duy nhất: Docker Desktop đang chạy. Không cần cài Java hay PostgreSQL trên máy.

1. Copy `.env.example` thành `.env`, điền `DB_PASSWORD`, `JWT_SECRET`, `PGADMIN_EMAIL`, `PGADMIN_PASSWORD`.
2. Chạy `docker compose up --build`.
3. Kiểm tra: `docker compose ps` báo `db` và `backend` đều `(healthy)`, `curl localhost:8080/actuator/health` trả `{"status":"UP"}`.
4. Mở pgAdmin ở http://localhost:5050, đăng nhập bằng `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` trong `.env`, rồi thêm server theo hướng dẫn ở dưới.
5. Dừng bằng `docker compose down`. Không thêm `-v` nếu muốn giữ dữ liệu, chỉ thêm `-v` khi muốn xóa sạch database và làm lại từ đầu.

### Thêm server vào pgAdmin (làm một lần duy nhất)

- Bấm Add New Server, tab General đặt Name là `app-f5 db`.
- Tab Connection điền: Host name/address là `db`, Port là `5432`, Username là giá trị `DB_USER` trong `.env`, Password là giá trị `DB_PASSWORD` trong `.env`, tích chọn Save password rồi Save.
- Host phải là `db`.
- Mở **Servers → app-f5 db → Databases → appdb → Schemas → public → Tables**. Sau khi Flyway chạy, ở đây có 19 bảng từ ERD, gồm `users` và `user_settings`, cùng với `refresh_tokens` và `flyway_schema_history`. [Hướng dẫn kiểm tra Flyway](FLYWAY.md).

## Chạy mobile trên host (kết nối tới backend trong Docker)

Mobile không chạy trong Docker. Backend và database chạy bằng Docker theo phần trên, mobile chạy trên máy phát triển và kết nối tới backend đó.

Khi backend đã chạy ở cổng 8080, mở terminal mới, vào `cd mobile` và chạy `npm ci` để cài thư viện.

- **iPhone dùng Expo Go cùng Wi-Fi**. Chạy `npm run ios:go`, quét QR bằng Camera và cấp quyền Mạng cục bộ. Lệnh tự chọn địa chỉ LAN cho Metro và API. Dùng email để thử tài khoản và phiên. [Hướng dẫn kết nối iPhone](mobile/README.md#expo-go-trên-iphone-cùng-wi-fi).
- **Android cắm USB**. Cấu hình `GOOGLE_CLIENT_ID` trên backend rồi chạy `npm run android:usb` để kiểm tra Google trên bản cài native. [Cấu hình Android, SHA-1 và kiểm tra đăng nhập](mobile/README.md#đăng-nhập-google-trên-android).
- **Android Emulator**. Tạo `mobile/.env` từ `mobile/.env.example` nếu chưa có. Đặt `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8080/api/v1` rồi chạy `npm run android`.

Expo Go không có SDK Google Sign-In. Nút Apple hiện ở trạng thái chưa hỗ trợ.

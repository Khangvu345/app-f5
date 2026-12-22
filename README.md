# GiftMate

GiftMate giúp bạn nhớ dịp quan trọng, chọn quà theo sở thích của từng người và theo dõi chi tiêu.
Bạn có thể lưu ý tưởng khi chưa có mạng, rồi tìm sản phẩm theo ngân sách khi kết nối lại.

[Ảnh demo](#ảnh-demo) · [Chạy nhanh](#chạy-nhanh) · [Dùng Gemini](#dùng-gemini) · [Tài liệu](#tài-liệu)

## Nghiệm thu GĐ2 trên một backend

### Dùng AWS của nhóm

Backend và PostgreSQL cùng chạy trên EC2. Mobile gọi một API HTTPS cho đăng nhập,
khôi phục mật khẩu, AI và quản trị. API Railway cũ đang bảo trì.

1. Mở [health trên AWS](https://52.77.185.53/actuator/health) và kiểm tra trạng thái `UP`.
2. Trong thư mục `mobile`, cài thư viện bằng `npm ci` nếu chưa cài. Nếu chưa có
   `.env`, sao chép `.env.example` thành `.env`. Thay dòng URL hiện có để chỉ còn một giá trị:

   ```dotenv
   EXPO_PUBLIC_API_BASE_URL=https://52.77.185.53/api/v1
   ```

3. Khởi động lại Expo bằng `npm start -- --clear`. Các lệnh `android:usb` và `ios:go`
   tự đặt URL backend local cho phiên chạy đó. APK đã đóng gói URL Railway không đọc lại `.env`.
4. Dùng email thử của bạn để đăng ký, đăng nhập và [đặt lại mật khẩu](docs/api/password-reset.md).
   Kiểm tra mật khẩu mới đăng nhập được, mật khẩu cũ và phiên cũ bị từ chối.

Dữ liệu trên AWS dùng chung cho cả nhóm. Không cần chạy Docker hay cấu hình DB, SMTP
hoặc khóa API trên máy để thử bằng mobile. Không đưa thông tin bí mật vào `EXPO_PUBLIC_*`.

### Chạy riêng trên máy để phát triển

1. Làm theo [Chạy nhanh](#chạy-nhanh) với DB thử riêng. Trước khi khởi động backend,
   điền `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` và `SMTP_FROM`
   trong `.env` ở gốc repo để thử nhận mã. Dùng SMTP hỗ trợ STARTTLS.
   Nếu bỏ trống cấu hình gửi thư, yêu cầu gửi mã trả 503. Không đặt thông tin SMTP trong mobile.
2. Mở `http://localhost:8080/actuator/health` trên máy chạy backend và kiểm tra trạng thái `UP`.
   Với Android Emulator, đặt `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8080/api/v1` trong `mobile/.env`.
   Khởi động lại Expo khi đổi URL. Đăng ký và đăng nhập bằng email thử.
3. [Yêu cầu mã và đặt lại mật khẩu](docs/api/password-reset.md) trên cùng backend.
   Kiểm tra đăng nhập lại bằng mật khẩu mới đúng tài khoản. Mật khẩu cũ và phiên cũ phải bị từ chối.
   Khi báo lỗi, ghi commit, URL gốc, bước lỗi và mã HTTP. Che OTP, token và thông tin tài khoản.

## Ảnh demo

| Trang chủ | Lịch tặng quà | Thêm nhanh |
| :---: | :---: | :---: |
| <img src="docs/screenshots/gd1/trang-chu.png" width="220" alt="Trang chủ GiftMate"> | <img src="docs/screenshots/gd1/lich-thang.png" width="220" alt="Các dịp tặng quà trên lịch tháng"> | <img src="docs/screenshots/gd1/them-nhanh.png" width="220" alt="Thao tác thêm nhanh"> |

### Gợi ý quà

| 1. Chọn người nhận và dịp | 2. Xem gợi ý trong ngân sách | 3. Lưu ý tưởng |
| :---: | :---: | :---: |
| *Chờ ảnh biểu mẫu* | *Chờ ảnh kết quả* | *Chờ ảnh ý tưởng đã lưu* |

<!--
Thêm ba ảnh PNG dọc từ cùng một lần demo, dùng hồ sơ thử và che thông tin riêng.
Thay dòng "Chờ ảnh" trong bảng trên bằng dòng bên dưới khi đã có đủ tệp.
| <img src="docs/screenshots/gd2/tim-qua.png" width="220" alt="Điều kiện tìm quà"> | <img src="docs/screenshots/gd2/goi-y.png" width="220" alt="Gợi ý và lý do chọn quà"> | <img src="docs/screenshots/gd2/da-luu.png" width="220" alt="Ý tưởng đã lưu"> |
-->

### Quản trị

| Sản phẩm | Đơn giá Gemini | Chi phí theo tháng |
| :---: | :---: | :---: |
| <img src="docs/api/gd2/admin-19/san-pham.png" width="220" alt="Tìm và lọc sản phẩm"> | <img src="docs/api/gd2/admin-19/don-gia.png" width="220" alt="Giá đầu vào và đầu ra theo mô hình"> | <img src="docs/api/gd2/admin-19/chi-phi.png" width="220" alt="Thống kê chi phí AI theo phiên bản giá"> |

Ảnh quản trị minh họa bằng dữ liệu thử trên React Native Web.

## Cách GiftMate hoạt động

- **Trên điện thoại**, bạn tạo hồ sơ người nhận, ghi sở thích, đặt lịch nhắc và quản lý quà, ngân sách, chi tiêu. SQLite lưu dữ liệu này trên thiết bị.
- **Khi tìm quà**, ứng dụng gửi tiêu chí đã chọn tới API. Backend lọc sản phẩm theo ngân sách và nơi mua trước khi xếp hạng. Mỗi gợi ý có lý do và đường dẫn bán lẻ trực tiếp hoặc địa chỉ cửa hàng.
- **Với tài khoản Admin**, bạn quản lý danh mục và giá sản phẩm, gói Free/Premium, hạn mức, đơn giá AI và nhật ký. PostgreSQL lưu tài khoản, phiên, danh mục, vector tìm kiếm, yêu cầu AI và chi phí ước tính.

## Chạy nhanh

Các lệnh dưới đây dùng PowerShell 7 tại thư mục gốc. Cần Docker Desktop cho backend và PostgreSQL,
Node.js 24 cùng npm cho ứng dụng Expo. Nếu dùng API chung, chuyển thẳng đến [bước 3](#3-chạy-ứng-dụng)
và đặt URL API của nhóm trong `mobile/.env`.

### 1. Chuẩn bị môi trường

Dùng một tên dự án Compose mới cho lần thử đầu tiên. Kiểm tra tên đã có trước khi chọn.
Giữ cùng giá trị `$project` cho mọi lệnh trong phiên PowerShell.

```powershell
docker context show
docker compose ls -a
$project = 'giftmate-demo'
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Trong [tệp cấu hình mẫu](.env.example), xem các giá trị cần thay rồi sửa **`.env` ở gốc repo**.
Đặt mật khẩu riêng cho `DB_PASSWORD` và `PGADMIN_PASSWORD`, điền `PGADMIN_EMAIL` hợp lệ
và tạo `JWT_SECRET` ngẫu nhiên ít nhất 32 byte. Compose kiểm tra cả biến pgAdmin dù bạn chỉ chạy API.
Không commit tệp `.env`.

Để thử với 1.000 sản phẩm mẫu mà không gọi Google, chỉnh các dòng sau.
Kiểm tra cả biến môi trường trong terminal vì chúng được ưu tiên hơn `.env`.

```dotenv
SPRING_PROFILES_ACTIVE=mobile-cloud
GIFT_AI_DEMO_CATALOG=true
GIFT_AI_ALLOW_FALLBACK=true
GEMINI_API_KEY=
GEMINI_MODEL=
```

> [!WARNING]
> Chỉ bật danh mục mẫu trên DB thử. Với `mobile-cloud`, backend tắt API quản lý người nhận và quà cũ.
> Flyway V13.1 gỡ các bảng tương ứng trong PostgreSQL và không chuyển dữ liệu sang SQLite.
> Nếu DB cũ có dữ liệu cần giữ, chọn dự án Compose mới. Tắt profile không khôi phục các bảng đã gỡ.

### 2. Khởi động API và cơ sở dữ liệu

```powershell
docker compose -p $project config --quiet
docker compose -p $project up -d --build db backend
docker compose -p $project ps
Invoke-RestMethod http://localhost:8080/actuator/health
```

Lần đầu cần mạng để tải thư viện và mô hình E5. Chờ `db` và `backend` báo `healthy`,
sau đó kiểm tra API trả `UP`. Nếu chưa sẵn sàng, xem `docker compose -p $project logs --tail 100 backend`.
Nếu cổng 5432 đang bận, đổi `DB_HOST_PORT` trong `.env`. API dùng cổng 8080.

### 3. Chạy ứng dụng

Mở terminal khác tại thư mục gốc. Chạy Expo trên máy phát triển.

```powershell
cd mobile
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

| Thiết bị | Cách kết nối |
| --- | --- |
| Android Emulator | Đặt `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8080/api/v1` trong `mobile/.env`, mở máy ảo rồi chạy `npm run android`. |
| Android qua USB | Bật USB debugging, kiểm tra `adb devices` rồi chạy `npm run android:usb -- --go` với Expo Go hoặc `npm run android:usb` để build bản native. |
| iPhone cùng Wi-Fi | Chạy `npm run ios:go`, quét mã QR bằng Camera và cho phép truy cập mạng cục bộ. |
| Thiết bị dùng API chung | Làm theo [Dùng AWS của nhóm](#dùng-aws-của-nhóm) rồi mở bằng Expo Go tương thích SDK 58. |

Các lệnh USB và iPhone ở trên dành cho backend cục bộ. Dùng email để đăng nhập qua Expo Go.
Đăng nhập Google cần bản Android native và `GOOGLE_CLIENT_ID` trên backend.
Xem [hướng dẫn thiết bị và Google Sign-In](mobile/README.md).

### 4. Thử một lượt tìm quà

1. Đăng ký bằng email, tạo hồ sơ một người bạn thích đọc sách và chọn dịp sinh nhật.
2. Nhập ngân sách từ **300.000 đến 500.000 đồng** rồi bấm **Gợi ý sản phẩm**.
3. Kiểm tra giá và nơi mua, chọn một món rồi lưu ý tưởng. Mở lại danh sách đã lưu khi mất mạng.
4. Với cấu hình mẫu, ứng dụng dùng danh mục dự phòng. Để thử xếp hạng bằng Gemini, làm theo phần dưới.

Khi kết thúc, dừng Expo bằng `Ctrl+C`. Trong terminal chạy Docker, dùng
`docker compose -p $project down` để giữ dữ liệu. Tránh `down -v` vì tùy chọn này xóa cả volume.

## Dùng Gemini

Người vận hành backend tạo khóa trong [Google AI Studio](https://aistudio.google.com/apikey)
và chọn [mô hình](https://ai.google.dev/gemini-api/docs/models) hỗ trợ `generateContent` với đầu ra JSON có schema.
Chỉ sửa `.env` ở gốc repo. Thay hai giá trị minh họa bằng khóa và ID mô hình, bỏ tiền tố `models/`.

```dotenv
GEMINI_API_KEY=THAY_BANG_KHOA_RIENG
GEMINI_MODEL=THAY_BANG_ID_MODEL
GIFT_AI_ALLOW_FALLBACK=false
```

Tạo lại backend bằng `docker compose -p $project up -d --force-recreate backend`.
Giữ nguyên DB. Không đưa khóa vào ứng dụng, ảnh hoặc log. Lượt gọi thật có thể phát sinh phí.
Nếu bật dự phòng và cấu hình đủ khóa cùng mô hình, backend vẫn gọi Gemini trước.

Trong **Admin → Hạn mức AI → Cấu hình chi phí**, kiểm tra tên mô hình và nhập giá đầu vào, đầu ra
theo [bảng giá Google](https://ai.google.dev/gemini-api/docs/pricing) cho đúng mô hình và gói.
Đơn vị là USD trên một triệu token.

```text
Chi phí ước tính (USD) = (token vào × giá vào + token ra × giá ra) / 1.000.000
```

Mỗi yêu cầu giữ phiên bản giá lúc gửi. Khi đổi giá giữa tháng, Admin cộng chi phí từng lượt theo giờ Việt Nam
rồi mới làm tròn tổng tháng. Nếu có token nhưng chưa cấu hình giá, chi phí để trống. Giá 0 biểu thị miễn phí.
Xem [cách đối chiếu đơn giá](docs/api/gd2/don-gia-ai.md).

## Tài liệu

| Phần | Tài liệu |
| --- | --- |
| Ứng dụng | [React Native, Expo SDK 58 và TypeScript](mobile/README.md) · [Quy ước mobile](mobile/CONVENTIONS.md) |
| Backend | [Spring Boot, Java 25 và PostgreSQL 18](backend/README.md) · [Quy ước backend](backend/CONVENTIONS.md) |
| API | [Hợp đồng API](docs/api/README.md) · [Gợi ý quà và tìm kiếm E5](docs/api/gd2/uc14.md) |
| Kiểm thử | [Tiêu chí nghiệm thu](backend/ai-docs/issues/20.md) · [Báo cáo thử nghiệm](docs/api/gd2/nghiem-thu-lan-anh.md) |
| Vận hành | [pgAdmin, kiểm tra danh mục và nhật ký AI](docs/van-hanh.md) |
| Phát triển | [Quy trình đóng góp](CONTRIBUTING.md) · [Kiểm tra Flyway](FLYWAY.md) |

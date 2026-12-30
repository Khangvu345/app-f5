# GiftMate

GiftMate giúp bạn nhớ những dịp quan trọng, tìm quà theo sở thích của người nhận
và theo dõi số tiền đã chi. Bạn có thể lưu ý tưởng khi ngoại tuyến và tìm sản phẩm
bằng AI khi có mạng.

[Ảnh demo](#ảnh-demo) · [Chạy nhanh](#chạy-nhanh) · [Tự chạy backend](#tự-chạy-backend) · [Dùng Gemini](#dùng-gemini) · [Tài liệu](#tài-liệu) · [Nhóm phát triển](#nhóm-phát-triển)

## Ảnh demo

### Chuẩn bị sinh nhật

Còn ba ngày đến sinh nhật Mẹ. Từ trang chủ, bạn có thể xem việc cần làm,
mở lịch và chọn thời điểm nhận thông báo.

| Hôm nay | Lịch sự kiện | Nhắc nhở |
| :---: | :---: | :---: |
| <img src="docs/screenshots/giftmate/sinh-nhat-me.png" width="220" alt="Sinh nhật Mẹ và các việc cần làm hôm nay"> | <img src="docs/screenshots/giftmate/lich-su-kien.png" width="220" alt="Sinh nhật Mẹ trên lịch tháng"> | <img src="docs/screenshots/giftmate/nhac-nho.png" width="220" alt="Chọn ngày và giờ nhắc trước sinh nhật"> |

### Tìm quà bằng AI

Mẹ thích đọc sách và uống trà hoa. Với ngân sách từ 200.000 đến 500.000 đồng,
GiftMate gợi ý một bộ ấm trà gốm giá 460.000 đồng. Bạn có thể xem nơi mua
hoặc lưu món quà vào Bộ sưu tập để cân nhắc sau.

| Chọn sở thích và ngân sách | Xem gợi ý và lý do | Mở lại ý tưởng đã lưu |
| :---: | :---: | :---: |
| <img src="docs/screenshots/giftmate/chon-ngan-sach.png" width="220" alt="Chọn Mẹ, dịp sinh nhật, khoảng giá và sở thích"> | <img src="docs/screenshots/giftmate/goi-y-ai.png" width="220" alt="Gợi ý bộ ấm trà gốm và đường dẫn nơi mua"> | <img src="docs/screenshots/giftmate/bo-suu-tap.png" width="220" alt="Bộ ấm trà trong danh sách ý tưởng đã lưu"> |

### Theo dõi chi tiêu và phản hồi

Khi mua quà, bạn ghi lại giá thực tế để theo dõi ngân sách cả năm.
Sau khi tặng, bạn có thể lưu phản hồi của người nhận để lần sau dễ chọn hơn.

| Ngân sách năm | Thống kê chi tiêu | Phản hồi sau khi tặng |
| :---: | :---: | :---: |
| <img src="docs/screenshots/giftmate/quan-ly-ngan-sach.png" width="220" alt="Tổng ngân sách, số tiền đã chi và số dư"> | <img src="docs/screenshots/giftmate/thong-ke.png" width="220" alt="Chi tiêu theo tháng và nhóm quan hệ"> | <img src="docs/screenshots/giftmate/phan-hoi-sau-khi-tang.png" width="220" alt="Giá mua thực tế và phản hồi của Mẹ về bộ ấm trà"> |

### Quản trị

| Sản phẩm | Đơn giá Gemini | Chi phí theo tháng |
| :---: | :---: | :---: |
| <img src="docs/screenshots/gd2/admin/san-pham.png" width="220" alt="Tìm và lọc sản phẩm"> | <img src="docs/screenshots/gd2/admin/don-gia.png" width="220" alt="Giá đầu vào và đầu ra theo mô hình"> | <img src="docs/screenshots/gd2/admin/chi-phi.png" width="220" alt="Thống kê chi phí AI theo phiên bản giá"> |

Các ảnh dùng dữ liệu minh họa trên React Native Web. Giao diện người dùng được trình bày trong khung iPhone.

## Cách GiftMate hoạt động

- **Trên điện thoại**, bạn tạo hồ sơ người nhận, ghi sở thích, đặt lịch nhắc và quản lý quà, ngân sách, chi tiêu. SQLite lưu dữ liệu này trên thiết bị.
- **Khi tìm quà**, ứng dụng gửi tiêu chí đã chọn tới API. Backend lọc sản phẩm theo ngân sách và nơi mua trước khi xếp hạng. Mỗi gợi ý có lý do và đường dẫn bán lẻ trực tiếp hoặc địa chỉ cửa hàng.
- **Với tài khoản Admin**, bạn quản lý danh mục và giá sản phẩm, gói Free/Premium, hạn mức, đơn giá AI và nhật ký. PostgreSQL lưu tài khoản, phiên, danh mục, vector tìm kiếm, yêu cầu AI và chi phí ước tính.

## Chạy nhanh

Nếu đã có API GiftMate, bạn chỉ cần Node.js 24, npm và Expo Go tương thích SDK 58.
Để chạy cả hệ thống trên máy, xem [Tự chạy backend](#tự-chạy-backend).

### Cài ứng dụng

Từ thư mục gốc dự án, chạy trong PowerShell 7.

```powershell
cd mobile
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

### Kết nối API có sẵn

Trong `mobile/.env`, thay giá trị bên phải dấu `=` bằng URL gốc do nhóm cung cấp.
Địa chỉ phải kết thúc bằng `/api/v1` đúng một lần.

```dotenv
EXPO_PUBLIC_API_BASE_URL=<URL_GỐC_API>
```

Khi điện thoại và máy tính dùng chung Wi-Fi, chạy lệnh sau trong thư mục `mobile`
rồi quét mã QR để mở ứng dụng.

```powershell
npm start -- --clear --go --lan
```

Nếu dùng 4G/5G hoặc Wi-Fi khác, chạy `npm start -- --clear --go --tunnel`.
Sau khi đổi URL, dừng Metro bằng `Ctrl+C`, chạy lại lệnh và quét mã QR mới.
Xem [hướng dẫn kết nối](mobile/README.md#expo-go-và-kết-nối-mạng) nếu điện thoại không mở được ứng dụng.

Dùng email để đăng nhập trên Expo Go. Đăng nhập Google cần bản Android native
và `GOOGLE_CLIENT_ID` trên backend. Chỉ lưu khóa Gemini, thông tin SMTP và mật khẩu
cơ sở dữ liệu trên máy chủ.

## Tự chạy backend

Cài Docker Desktop và mở PowerShell 7 tại thư mục gốc dự án.
Các bước dưới đây khởi động Spring Boot và PostgreSQL trên máy của bạn.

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

Để gửi mã [khôi phục mật khẩu](docs/api/password-reset.md), cấu hình `SMTP_HOST`,
`SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` và `SMTP_FROM` trong `.env` ở gốc repo.
Dùng nhà cung cấp hỗ trợ STARTTLS. Nếu chưa cấu hình, API gửi mã trả về HTTP 503.

### 2. Khởi động API và cơ sở dữ liệu

```powershell
docker compose -p $project config --quiet
docker compose -p $project up -d --build --wait db backend
docker compose -p $project ps
Invoke-RestMethod http://localhost:8080/actuator/health
```

Lần đầu cần mạng để tải thư viện và mô hình E5. Chờ `db` và `backend` báo `healthy`,
sau đó kiểm tra API trả `UP`. Nếu chưa sẵn sàng, xem `docker compose -p $project logs --tail 100 backend`.
Nếu cổng 5432 đang bận, đổi `DB_HOST_PORT` trong `.env`. API dùng cổng 8080.

### 3. Kết nối ứng dụng với API cục bộ

Mở terminal khác và làm theo [Cài ứng dụng](#cài-ứng-dụng) nếu chưa cài.
Trong thư mục `mobile`, chọn cách chạy theo thiết bị.

| Thiết bị | Cách kết nối |
| --- | --- |
| Android Emulator | Đặt `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8080/api/v1` trong `mobile/.env`, mở máy ảo rồi chạy `npm run android`. |
| Android qua USB | Bật USB debugging, kiểm tra `adb devices` rồi chạy `npm run android:usb -- --go` với Expo Go hoặc `npm run android:usb` để build bản native. |
| iPhone cùng Wi-Fi, API local | Chạy `npm run ios:go`, quét mã QR bằng Camera và cho phép truy cập mạng cục bộ. |

Xem [hướng dẫn thiết bị và Google Sign-In](mobile/README.md).

### 4. Thử một lượt tìm quà

1. Đăng ký bằng email, tạo hồ sơ người nhận thích đọc sách và uống trà và chọn dịp sinh nhật.
2. Nhập ngân sách từ **200.000 đến 500.000 đồng** rồi bấm **Gợi ý sản phẩm**.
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

[Mục lục đầy đủ](docs/README.md) · [Kết quả kiểm thử](docs/testing/README.md)

| Phần | Tài liệu |
| --- | --- |
| Ứng dụng | [React Native, Expo SDK 58 và TypeScript](mobile/README.md) · [Quy ước mobile](mobile/CONVENTIONS.md) |
| Backend | [Spring Boot, Java 25 và PostgreSQL 18](backend/README.md) · [Quy ước backend](backend/CONVENTIONS.md) |
| API | [Hợp đồng API](docs/api/README.md) · [Gợi ý quà và tìm kiếm E5](docs/api/gd2/uc14.md) |
| Kiểm thử | [Tiêu chí kiểm thử](backend/ai-docs/issues/20.md) · [Báo cáo thử nghiệm](docs/testing/ai/nghiem-thu-lan-anh.md) |
| Vận hành | [pgAdmin, kiểm tra danh mục và nhật ký AI](docs/deployment/van-hanh.md) |
| Phát triển | [Quy trình đóng góp](CONTRIBUTING.md) · [Kiểm tra Flyway](docs/deployment/flyway.md) |

## Nhóm phát triển

| Họ và tên | GitHub |
| --- | --- |
| **Vũ Minh Khang** (Nhóm trưởng) | [@Khangvu345](https://github.com/Khangvu345) |
| Bùi Phạm Nam Khánh | [@Kkhanh-06](https://github.com/Kkhanh-06) |
| Trần Thị Lan Anh | [@lananhtran123](https://github.com/lananhtran123) |
| Nguyễn Thị Lan | [@Lan03-NT](https://github.com/Lan03-NT) |
| Vũ Thị Thương | [@gojo1509](https://github.com/gojo1509) |

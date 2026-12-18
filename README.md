# GiftMate

GiftMate giúp bạn nhớ dịp quan trọng, chọn quà theo sở thích của từng người và theo dõi chi tiêu.
Bạn có thể lưu ý tưởng khi chưa có mạng, rồi tìm sản phẩm theo ngân sách khi kết nối lại.

[Ảnh demo](#ảnh-demo) · [Chạy nhanh](#chạy-nhanh) · [Dùng Gemini](#dùng-gemini) · [Tài liệu](#tài-liệu)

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
$project = 'giftmate-gd2-test'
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
| Thiết bị dùng API chung | Đặt `EXPO_PUBLIC_API_BASE_URL` thành URL HTTPS của nhóm có đuôi `/api/v1`, chạy `npm start` rồi mở bằng Expo Go tương thích SDK 58. |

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
| Phát triển | [Quy trình đóng góp](CONTRIBUTING.md) · [Kiểm tra Flyway](FLYWAY.md) |

## Môi trường tích hợp GĐ2

Lan Anh phụ trách bản tích hợp, migration, danh mục, E5 và Gemini. Khánh đối chiếu lịch sử quà,
yêu thích và SQLite. Khang kiểm tra hạn mức, nhật ký và chi phí trên Admin.
Khi bàn giao, ghi SHA, thiết bị, mô hình, phiên bản danh mục và mã yêu cầu để nhóm đối chiếu cùng một lượt.

### Kết nối pgAdmin

Chạy `docker compose -p $project up -d pgadmin` rồi mở [pgAdmin](http://localhost:5050).
Đăng nhập bằng `PGADMIN_EMAIL` và `PGADMIN_PASSWORD`. Chọn **Add New Server**, đặt tên tùy ý,
nhập host `db`, cổng `5432`, tên người dùng `DB_USER` và mật khẩu `DB_PASSWORD` của PostgreSQL.

### Kiểm tra migration và danh mục

Flyway áp dụng V13.1–V13.3 cho dữ liệu thiết bị, hồ sơ sản phẩm và vector E5.
V14 lưu phiên bản đơn giá AI. Các lệnh dưới đây dùng cùng dự án đã khởi động ở bước 2.

```powershell
docker compose -p $project exec -T backend printenv SPRING_PROFILES_ACTIVE
docker compose -p $project logs backend | Select-String 'profile|Flyway|E5 catalog synchronized'
docker compose -p $project exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Xác nhận profile là `mobile-cloud`. Trong psql, chạy các truy vấn sau. Dùng `\q` để thoát.

```sql
SELECT version, success FROM flyway_schema_history
 WHERE version IN ('13.1','13.2','13.3','14') ORDER BY installed_rank;
SELECT to_regclass('public.recipients') AS removed, to_regclass('public.catalog_embeddings') AS present;
SELECT count(*) AS active, count(*) FILTER (WHERE octet_length(e.embedding)=384) AS ready
 FROM catalog_products p JOIN catalog_product_versions v ON (p.id,p.current_version)=(v.product_id,v.version)
 LEFT JOIN catalog_embeddings e ON (e.product_id,e.version)=(p.id,p.current_version) WHERE v.active;
```

Kỳ vọng 4 dòng thành công, `removed` là NULL, `present` có tên bảng. DB mẫu mới có 1.000 món và 1.000 vector.

Nếu chưa có tài khoản Admin trên DB thử, đăng ký một tài khoản QA riêng, đăng xuất, nhờ người quản trị DB cấp quyền cho đúng tài khoản rồi đăng nhập lại.
Trong Admin → Danh mục sản phẩm, thêm một món thử có tên, giá, địa chỉ, mô tả và thẻ.
Thay 1001 bằng mã vừa tạo và chạy lại truy vấn này sau mỗi lần lưu.

```sql
SELECT p.current_version, e.version, octet_length(e.embedding) AS bytes,
       md5(e.embedding) AS checksum, e.failures, e.due_at
 FROM catalog_products p LEFT JOIN catalog_embeddings e ON e.product_id=p.id
 WHERE p.id=1001;
```

Đợi hai phiên bản bằng nhau và `bytes=384`.
Đổi riêng giá hoặc ảnh phải giữ checksum. Thay đổi rõ rệt nội dung ở đầu mô tả phải tạo vector mới. Khi ẩn, dòng sản phẩm còn nhưng các cột của e là NULL.
Nếu vector đang chờ, xem `failures`, `due_at` và `docker compose -p $project logs backend | Select-String 'E5'`. Xem [chi tiết E5 và quy tắc nguồn mua](docs/api/gd2/uc14.md).

### Đối chiếu nhật ký AI

Gửi yêu cầu bằng tài khoản thường, mở nhật ký Admin và đối chiếu với truy vấn sau trong psql.

```sql
SELECT request_id, operation, status, model, fallback_used, error_code,
       token_input, token_output, price_version_id, cost_usd, catalog_version
 FROM ai_operation_logs WHERE operation IN ('AI_REQUEST','AI_FALLBACK')
 ORDER BY id DESC LIMIT 10;
```

- Gemini trả kết quả khi `AI_REQUEST` có trạng thái `GENERATED` hoặc `PARTIAL`, đúng model, `fallback_used=false`. Đối chiếu số token và chi phí.
- Dự phòng có `fallback_used=true`, thêm sự kiện `AI_FALLBACK` cùng request_id và cảnh báo trong app. Khi thiếu cấu hình sẽ thấy `catalog-only` và `AI_NOT_CONFIGURED`. Không cộng hai lần chi phí cho cùng yêu cầu. Khi tắt dự phòng và model lỗi, kiểm tra `FAILED` cùng mã lỗi. `EMPTY` do không có ứng viên không chứng minh đã gọi Gemini.
- Gửi lại cùng khóa và tiêu chí trả kết quả đã lưu, kể cả khi hết lượt. Khóa mới lúc hết lượt trả 429. Cả hai trường hợp đều bỏ qua truy xuất và xếp hạng. Thay đổi nội dung với khóa cũ trả 409.

<details>
<summary>Tùy chọn nâng cao · Tạo lại DB thử cũ và xóa dữ liệu trong volume PostgreSQL</summary>

### Chỉ khi cần tạo lại DB thử cũ

Bỏ qua mục này nếu dùng project mới. Chỉ dùng trên Docker Desktop cục bộ với DB bỏ được. **Không thực hiện trên Railway, DB chung, DB có dữ liệu cần giữ hay Docker context từ xa.** Không xóa dữ liệu để vượt qua lỗi migration. Nếu có dữ liệu thật, giữ nguyên DB đó và chọn project thử mới.

1. Thay tên mẫu bằng tên project **đã xác minh** từ `docker compose ls -a`. Đối chiếu đường dẫn Compose trong cột Config Files với repo đang dùng. Các lệnh dưới đây đọc tên container, volume gắn vào PostgreSQL 18 và nhãn project. Nếu DB thử đang dừng thì chạy `docker compose -p $project start db` trước câu lệnh SQL.

```powershell
$project = 'giftmate-gd2-test'
docker compose -p $project ps -a
$db = docker compose -p $project ps -aq db
if (!$db) { throw 'Không tìm thấy container db để xác minh' }
$volume = docker inspect $db --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql"}}{{.Name}}{{end}}{{end}}'
if (!$volume) { throw 'Không xác định được volume PostgreSQL' }
docker volume inspect $volume --format '{{.Name}} {{json .Labels}}'
docker compose -p $project exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT current_database(),current_user;" -c "SELECT version,success FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 5;"'
```

2. Chỉ tiếp tục nếu đúng DB thử, nhãn `com.docker.compose.project` bằng `$project`, nhãn `com.docker.compose.volume` là `pgdata` và toàn bộ dữ liệu trong volume đều có thể tạo lại. **Dòng cuối xóa vĩnh viễn tất cả database trong volume PostgreSQL này** gồm tài khoản thử, sản phẩm, lịch sử AI và vector. Volume pgAdmin được giữ nguyên.

```powershell
$labels = docker volume inspect $volume --format '{{json .Labels}}' | ConvertFrom-Json
if ($labels.'com.docker.compose.project' -ne $project -or $labels.'com.docker.compose.volume' -ne 'pgdata') { throw 'Sai volume' }
docker compose -p $project down
if ($LASTEXITCODE -ne 0) { throw 'Chưa dừng được project' }
docker volume rm $volume
```

Sau khi xóa, chạy lại [bước 2](#2-khởi-động-api-và-cơ-sở-dữ-liệu) với đúng tên dự án đã xác minh.

</details>

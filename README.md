# Android App — Monorepo

```
mobile/    React Native (Expo SDK 58, TypeScript)   → mobile/README.md · mobile/CONVENTIONS.md
backend/   Spring Boot 4.1.1, Java 25, PostgreSQL 18 → backend/README.md · backend/CONVENTIONS.md
```

Quy trình Git và commit: [CONTRIBUTING.md](CONTRIBUTING.md).

[Hướng dẫn dùng API GiftMate cho FE, BE và QA](docs/api/README.md).

## Chạy backend + database bằng Docker

Yêu cầu duy nhất: Docker Desktop đang chạy. Không cần cài Java hay PostgreSQL trên máy.

Với GĐ2, đọc [hướng dẫn chọn profile và DB thử](#môi-trường-tích-hợp-gđ2) trước khi chạy.

1. Nếu chưa có `.env`, copy `.env.example` thành `.env`, điền `DB_PASSWORD`, `JWT_SECRET`, `PGADMIN_EMAIL`, `PGADMIN_PASSWORD`.
2. Chạy `docker compose up --build`.
3. Kiểm tra: `docker compose ps` báo `db` và `backend` đều `(healthy)`, `curl localhost:8080/actuator/health` trả `{"status":"UP"}`.
4. Mở pgAdmin ở http://localhost:5050, đăng nhập bằng `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` trong `.env`, rồi thêm server theo hướng dẫn ở dưới.
5. Dừng bằng `docker compose down` để giữ dữ liệu. Không dùng `down -v` vì lệnh đó xóa cả volume DB và pgAdmin.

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

## Môi trường tích hợp GĐ2

Lan Anh điều phối [#20](backend/ai-docs/issues/20.md), cấu hình môi trường tích hợp chung, chọn bản backend và kiểm tra migration, danh mục, E5 và Gemini. Khang đối chiếu đơn giá, hạn mức và nhật ký Admin của #19. Khánh kiểm tra lịch sử quà, yêu thích và SQLite của #18. Mỗi thành viên dùng một trong hai cách sau.

- **Thử trên bản chung.** Dùng APK của nhóm hoặc trỏ `EXPO_PUBLIC_API_BASE_URL` của mobile tới URL API tích hợp có đuôi `/api/v1`. Ghi lại SHA, thiết bị và kết quả. Không cần cài PostgreSQL hay lấy key Gemini về điện thoại.
- **Thử backend trên máy riêng.** Chuẩn bị `.env` ở gốc repo, chạy Compose trên DB thử riêng theo hướng dẫn bên dưới, kiểm tra profile và phiên bản, rồi kết nối mobile tới máy mình. Mỗi người tự quản lý file `.env` và dữ liệu thử của mình.

### Chọn profile và database

Profile `mobile-cloud` dành cho kiến trúc GĐ2. SQLite trên điện thoại giữ người nhận, sự kiện, lịch nhắc, quà, chi tiêu và dữ liệu cá nhân phục vụ dùng offline. PostgreSQL giữ tài khoản, phiên, cấu hình gói, danh mục và vector, yêu cầu và kết quả AI, hạn mức và nhật ký. API CRUD cho người nhận và quà trên server bị tắt trong profile này. Để trống `SPRING_PROFILES_ACTIVE` giữ cấu hình cũ cho DB cũ. Compose chuyển biến này vào backend, còn Spring tự chọn thư mục migration theo profile. **Không bật rồi tắt profile trên cùng DB để chuyển qua lại.** V13.1 gỡ các bảng và khóa ngoại dành cho thiết bị, không di chuyển dữ liệu sang điện thoại. Nếu có dữ liệu hay tham chiếu lịch sử cần bảo vệ, migration dừng.

Các lệnh sau dùng PowerShell 7 tại gốc repo. Trong trường hợp chưa rõ DB cũ thuộc dự án nào, ưu tiên tạo một project Compose mới với tên riêng, ví dụ `giftmate-gd2-test`. Dừng dịch vụ đang chiếm cổng 8080 hoặc 5050 trước khi chạy. Nếu 5432 đang bận, đổi `DB_HOST_PORT` trong `.env`.

```powershell
docker context show
docker compose ls -a
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Điền các thông tin DB, JWT và pgAdmin như phần chạy Docker ở trên. Đặt các giá trị sau trong **`.env` cạnh docker-compose.yml** để thử với 1.000 món và không gọi Gemini.

```dotenv
SPRING_PROFILES_ACTIVE=mobile-cloud
GIFT_AI_DEMO_CATALOG=true
GIFT_AI_ALLOW_FALLBACK=true
GEMINI_API_KEY=
GEMINI_MODEL=
```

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

### Khởi tạo và kiểm tra

Dùng cùng tên project trong suốt lần thử. Compose tạo lại volume còn thiếu. Khi khởi động, Flyway tự áp dụng các migration nền rồi V13.1 (gỡ bảng local), V13.2 (hồ sơ sản phẩm JSONB), V13.3 (vector và hàng đợi E5). Lần build đầu cần mạng để tải thư viện và model.

```powershell
$project = 'giftmate-gd2-test'
docker compose -p $project config --quiet
docker compose -p $project up -d --build db backend
docker compose -p $project ps
docker compose -p $project exec -T backend printenv SPRING_PROFILES_ACTIVE
docker compose -p $project logs backend | Select-String 'profile|Flyway|13\.3|E5 catalog synchronized'
Invoke-RestMethod http://localhost:8080/actuator/health
```

Chờ backend báo healthy, profile hiện `mobile-cloud`, health trả `UP` và log E5 đã đồng bộ. Vào psql bằng lệnh dưới, chạy các truy vấn SQL rồi dùng `\q` để thoát.

```powershell
docker compose -p $project exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
SELECT version, success FROM flyway_schema_history
 WHERE version IN ('13.1','13.2','13.3') ORDER BY installed_rank;
SELECT to_regclass('public.recipients') AS removed, to_regclass('public.catalog_embeddings') AS present;
SELECT count(*) AS active, count(*) FILTER (WHERE octet_length(e.embedding)=384) AS ready
 FROM catalog_products p JOIN catalog_product_versions v ON (p.id,p.current_version)=(v.product_id,v.version)
 LEFT JOIN catalog_embeddings e ON (e.product_id,e.version)=(p.id,p.current_version) WHERE v.active;
```

Kỳ vọng 3 dòng thành công, `removed` là NULL, `present` có tên bảng. DB mẫu mới có 1.000 món và 1.000 vector. Nếu chưa có tài khoản Admin trên DB thử, đăng ký một tài khoản QA riêng, đăng xuất, nhờ người quản trị DB cấp quyền cho đúng tài khoản rồi đăng nhập lại. Trong Admin → Danh mục sản phẩm, thêm một món thử có tên, giá, địa chỉ, mô tả và thẻ. Thay 1001 bằng mã vừa tạo và chạy lại truy vấn này sau mỗi lần lưu.

```sql
SELECT p.current_version, e.version, octet_length(e.embedding) AS bytes,
       md5(e.embedding) AS checksum, e.failures, e.due_at
 FROM catalog_products p LEFT JOIN catalog_embeddings e ON e.product_id=p.id
 WHERE p.id=1001;
```

Đợi hai phiên bản bằng nhau và `bytes=384`. Đổi riêng giá hoặc ảnh phải giữ checksum. Thay đổi rõ rệt nội dung ở đầu mô tả phải tạo vector mới. Khi ẩn, dòng sản phẩm còn nhưng các cột của e là NULL. Nếu vector đang chờ, xem `failures`, `due_at` và `docker compose -p $project logs backend | Select-String 'E5'`. Xem [chi tiết E5 và quy tắc nguồn mua](docs/api/gd2/uc14.md). Dừng môi trường bằng `docker compose -p $project down` để giữ dữ liệu.

### Gemini, dự phòng và thống kê chi phí #19

1. Đăng nhập [Google AI Studio](https://aistudio.google.com/apikey), chọn hoặc tạo dự án, tạo API key theo [hướng dẫn của Google](https://ai.google.dev/gemini-api/docs/api-key). Chọn [model](https://ai.google.dev/gemini-api/docs/models) mà dự án được phép gọi, hỗ trợ generateContent và đầu ra JSON có schema. Dùng ID model không kèm tiền tố `models/`.
2. Trong `.env` ở gốc repo, đặt `GEMINI_API_KEY` bằng khóa riêng và `GEMINI_MODEL` bằng ID đã chọn. Ví dụ dưới chỉ minh họa định dạng. Đặt `GIFT_AI_ALLOW_FALLBACK=false` để kiểm tra Gemini thật. Yêu cầu có thể tiêu hạn mức hoặc phát sinh phí của dự án Google. Tuyệt đối không commit key, đưa vào mobile, ảnh chụp hoặc log. Lệnh `docker compose config` có thể in bí mật, dùng `config --quiet` để kiểm tra.
3. Trên bản đã tích hợp [#66](https://github.com/Khangvu345/app-f5/pull/66) và migration V14, vào **Hạn mức AI → Cấu hình chi phí** trong Admin. Tra [bảng giá Google](https://ai.google.dev/gemini-api/docs/pricing) cho đúng model và gói. Nhập USD trên một triệu token, ví dụ giả định 0,25 đầu vào và 1,50 đầu ra. Chi phí ước tính bằng (token vào × giá vào + token ra × giá ra) / 1.000.000. Mỗi yêu cầu giữ phiên bản giá lúc giữ lượt. Đổi giá chỉ áp dụng cho yêu cầu mới. Có token nhưng chưa có giá thì để trống chi phí, giá 0 là miễn phí. Khi chưa ghép #66, chưa dùng số tiền trên #57 để nghiệm thu.

```dotenv
GEMINI_API_KEY=THAY_BANG_KHOA_RIENG
GEMINI_MODEL=THAY_BANG_ID_MODEL
GIFT_AI_ALLOW_FALLBACK=false
```

Compose nội suy biến từ shell hoặc `.env` gốc vào `services.backend.environment`. Biến đã đặt trong shell được ưu tiên. `backend/.env` dành cho chạy backend trực tiếp. Sau khi thay cấu hình, tạo lại container bằng `docker compose -p $project up -d --force-recreate backend`. Không cần xóa DB.

Gửi yêu cầu mới từ tài khoản thường với ngân sách có món phù hợp. Để thử dự phòng mà không gọi Google, đặt `GIFT_AI_ALLOW_FALLBACK=true`, để trống cả key lẫn model, tạo lại container rồi gửi yêu cầu với khóa mới. Nếu có key và model hợp lệ, bật dự phòng vẫn ưu tiên gọi Gemini. Kiểm tra Nhật ký vận hành trong Admin hoặc chạy truy vấn sau trong psql sau V14. Trước V14, bỏ hai cột price_version_id và cost_usd khi kiểm tra token.

```sql
SELECT request_id, operation, status, model, fallback_used, error_code,
       token_input, token_output, price_version_id, cost_usd, catalog_version
 FROM ai_operation_logs WHERE operation IN ('AI_REQUEST','AI_FALLBACK')
 ORDER BY id DESC LIMIT 10;
```

- Gemini trả kết quả khi `AI_REQUEST` có trạng thái `GENERATED` hoặc `PARTIAL`, đúng model, `fallback_used=false`. Đối chiếu số token và chi phí.
- Dự phòng có `fallback_used=true`, thêm sự kiện `AI_FALLBACK` cùng request_id và cảnh báo trong app. Khi thiếu cấu hình sẽ thấy `catalog-only` và `AI_NOT_CONFIGURED`. Không cộng hai lần chi phí cho cùng yêu cầu. Khi tắt dự phòng và model lỗi, kiểm tra `FAILED` cùng mã lỗi. `EMPTY` do không có ứng viên không chứng minh đã gọi Gemini.
- Gửi lại cùng khóa và tiêu chí trả kết quả đã lưu, kể cả khi hết lượt. Khóa mới lúc hết lượt trả 429. Cả hai trường hợp đều bỏ qua truy xuất và xếp hạng. Thay đổi nội dung với khóa cũ trả 409.

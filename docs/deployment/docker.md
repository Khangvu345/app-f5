# GiftMate GĐ2 · Chạy PostgreSQL và thử gợi ý quà từ đầu

Nếu dùng **API chung của nhóm**, lấy URL backend đang chạy, kiểm tra `/actuator/health` rồi chuyển đến [bước 5](#buoc-5). Người chạy backend cấu hình DB và Gemini. Điện thoại chỉ cần địa chỉ API.

Nếu chạy **trên máy riêng**, làm lần lượt từ bước 1. Thử gợi ý từ danh mục trước để kiểm tra đường đi từ app qua backend tới PostgreSQL. Sau đó bật Gemini ở [bước 4](#buoc-4). Nếu đang gặp lỗi, xem [bảng chẩn đoán](#loi).

## 1. Chuẩn bị DB thử riêng

Dùng Docker Desktop đang chạy Linux containers và PowerShell 7. Mở terminal tại thư mục có `docker-compose.yml`. Nếu chưa có repo, chạy hai lệnh sau trong thư mục cha để lấy bản nghiệm thu GĐ2. Nếu đã có repo, kiểm tra nhánh và commit hiện tại trước khi dùng dữ liệu thử.

```powershell
git clone --branch nghiem-thu-gd2 https://github.com/Khangvu345/app-f5.git
Set-Location app-f5
```

```powershell
git log -1 --oneline
docker info --format '{{.OSType}}'
docker compose version
docker compose ls -a
docker volume ls --filter name=gm-ai
```

Dùng Docker trên máy mình. Hướng dẫn này dùng project `gm-ai` và file `.env.gd2` riêng. Nếu đã chạy theo README gốc, tránh chạy hai backend cùng cổng 8080. Nếu đã có project hoặc volume `gm-ai` của lần khác, thay `gm-ai` bằng tên mới trong tất cả lệnh trước khi chạy.

**Không chuyển DB GĐ1 đang dùng sang `mobile-cloud`**. Migration V13.1 gỡ các bảng dành cho thiết bị. SQLite trên điện thoại giữ hồ sơ, còn PostgreSQL giữ tài khoản, danh mục, vector và lịch sử AI.

Tạo file `.env.gd2` cạnh `docker-compose.yml` bằng khối sau. File này được Git bỏ qua. Không chạy lại để đổi mật khẩu khi DB đã được tạo.

```powershell
@"
DB_HOST_PORT=15438
DB_NAME=giftmate_ai
DB_USER=app
DB_PASSWORD=$([guid]::NewGuid().ToString('N'))
JWT_SECRET=$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))
PGADMIN_EMAIL=admin@example.com
PGADMIN_PASSWORD=$([guid]::NewGuid().ToString('N'))
SPRING_PROFILES_ACTIVE=mobile-cloud
GIFT_AI_DEMO_CATALOG=true
GIFT_AI_ALLOW_FALLBACK=true
GEMINI_API_KEY=
GEMINI_MODEL=
"@ | Out-File -Encoding ascii -LiteralPath '.env.gd2' -NoClobber
```

File này dành cho lệnh Compose có `--env-file .env.gd2`. Giữ trống cả hai biến Gemini ở lần đầu. Nếu từng đặt biến cùng tên trong PowerShell, hãy gỡ giá trị ghi đè trước khi thử. Không gửi file cấu hình, token hay kết quả `docker compose config` đầy đủ vào nhóm.

## 2. Khởi động và kiểm tra dữ liệu

```powershell
docker compose --env-file .env.gd2 -p gm-ai config --quiet
docker compose --env-file .env.gd2 -p gm-ai up -d --build --wait --wait-timeout 240 db backend
docker compose --env-file .env.gd2 -p gm-ai ps
Invoke-RestMethod http://127.0.0.1:8080/actuator/health
```

Chờ hai dịch vụ báo `healthy` và health trả `UP`. Lần build đầu cần mạng để tải Java, thư viện và mô hình E5. Backend tự chạy Flyway và nạp danh mục. Không cần import SQL, CSV hay cài pgAdmin. Đợi log đồng bộ E5 rồi kiểm tra số dòng.

```powershell
docker compose --env-file .env.gd2 -p gm-ai logs backend | Select-String 'profile|Flyway|E5 catalog synchronized'
@'
SELECT version, success FROM flyway_schema_history
WHERE version IN ('13.1','13.2','13.3','14') ORDER BY installed_rank;

SELECT count(*) AS active,
       count(*) FILTER (WHERE octet_length(e.embedding) = 384) AS ready
FROM catalog_products p
JOIN catalog_product_versions v ON (p.id,p.current_version) = (v.product_id,v.version)
LEFT JOIN catalog_embeddings e ON (e.product_id,e.version) = (p.id,p.current_version)
WHERE v.active;
'@ | docker compose --env-file .env.gd2 -p gm-ai exec -T db psql -U app -d giftmate_ai -v ON_ERROR_STOP=1
```

DB mới cần profile `mobile-cloud`, bốn phiên bản 13.1, 13.2, 13.3, 14 đều `success = t` và **active = 1000, ready = 1000**. Nếu backend vừa lên, đợi nạp xong và chạy lại truy vấn. Health `UP` một mình chưa xác nhận có sản phẩm.

| Nơi kết nối | Host | Cổng | Database và tài khoản |
| --- | --- | --- | --- |
| DBeaver hoặc pgAdmin cài trên máy | `127.0.0.1` | `15438` | `giftmate_ai`, user `app`, mật khẩu `DB_PASSWORD` |
| Backend hoặc pgAdmin trong cùng Compose | `db` | `5432` | Cùng database và tài khoản |

Nếu muốn dùng pgAdmin trong Docker, chạy `docker compose --env-file .env.gd2 -p gm-ai up -d pgadmin`. Mở [pgAdmin](http://localhost:5050), đăng nhập bằng `PGADMIN_EMAIL` và `PGADMIN_PASSWORD`, chọn **Add New Server** và nhập dòng thứ hai.

## 3. Thử API ngay trên máy, chưa cần điện thoại

Mở PowerShell tại gốc repo. Đoạn này tạo một tài khoản thử mới trên **DB cục bộ**. Giữ cửa sổ này cho bước 4.

```powershell
$api = 'http://127.0.0.1:8080/api/v1'
$account = @{
  displayName = 'QA'
  email = "qa-$([guid]::NewGuid().ToString('N'))@example.invalid"
  password = "Qa1!$([guid]::NewGuid().ToString('N'))"
} | ConvertTo-Json
$auth = Invoke-RestMethod -Method Post -Uri "$api/auth/register" -ContentType 'application/json' -Body $account -ErrorAction Stop
if (!$auth.accessToken) { throw 'Chưa có accessToken' }
```

Gửi một yêu cầu. Mỗi lần chạy lại khối này tạo khóa mới và có thể tiêu một lượt của tài khoản.

```powershell
$headers = @{
  Authorization = "Bearer $($auth.accessToken)"
  'Idempotency-Key' = [guid]::NewGuid().ToString()
}
$body = @{
  occasion = 'Sinh nhật'
  interests = @('đọc sách')
  budgetMin = 300000
  budgetMax = 500000
} | ConvertTo-Json
$result = Invoke-RestMethod -Method Post -Uri "$api/ai/suggestions" -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 40 -ErrorAction Stop
$result | Format-List requestId, status, catalogVersion
$result.suggestions | Format-Table productId, title, priceVnd, caution -Wrap
```

Kỳ vọng có `requestId`, danh sách món trong khoảng 300.000–500.000 đ và cảnh báo dự phòng. Tài khoản Free mới có thể nhận 3 món. Xem log theo đúng `requestId` vừa nhận.

```powershell
@'
SELECT request_id, operation, status, model, fallback_used, error_code,
       token_input, token_output, catalog_version
FROM ai_operation_logs WHERE operation IN ('AI_REQUEST','AI_FALLBACK')
ORDER BY id DESC LIMIT 6;
'@ | docker compose --env-file .env.gd2 -p gm-ai exec -T db psql -U app -d giftmate_ai
```

Ở bước này, `catalog-only`, `fallback_used = t` và `AI_NOT_CONFIGURED` là kết quả dự kiến. Backend đã đọc được danh mục và ghi yêu cầu. Chưa có cuộc gọi Gemini.

<a id="buoc-4"></a>
## 4. Bật Gemini thật

Chỉ làm khi cần thử Gemini và được phép dùng hạn mức của dự án Google. Mở `.env.gd2`, sửa ba dòng đã có. Lấy khóa của dự án từ [Google AI Studio](https://aistudio.google.com/apikey). Dùng ID model mà khóa được phép gọi, hỗ trợ `generateContent` và JSON có schema. Dưới đây là model nhóm đã dùng cho R06. Thay giá trị mẫu của khóa trước khi chạy.

```dotenv
GEMINI_API_KEY=THAY_BANG_KHOA_RIENG
GEMINI_MODEL=gemini-3.5-flash-lite
GIFT_AI_ALLOW_FALLBACK=false
```

Giữ nguyên `SPRING_PROFILES_ACTIVE=mobile-cloud` và `GIFT_AI_DEMO_CATALOG=true`. ID model không có tiền tố `models/`. Không đặt khóa trong mobile, biến `EXPO_PUBLIC_*` hay tin nhắn nhóm. Tạo lại riêng backend để nạp cấu hình mới.

```powershell
docker compose --env-file .env.gd2 -p gm-ai up -d --force-recreate --wait --wait-timeout 240 backend
```

Đợi E5 đồng bộ. Trong cửa sổ còn `$auth`, chạy lại khối **Gửi một yêu cầu** và truy vấn log ở bước 3. Nếu phiên đã hết hạn, đăng nhập lại hoặc tạo tài khoản thử khác trên máy. Đối chiếu dòng `AI_REQUEST` theo `requestId` mới. Gemini thành công khi trạng thái là `GENERATED` hoặc `PARTIAL`, model đúng, `fallback_used = f` và có thông tin token. `EMPTY` nghĩa là không có ứng viên để gửi cho model.

<a id="buoc-5"></a>
## 5. Kết nối điện thoại

Điện thoại gọi API cổng **8080**. Không mở cổng PostgreSQL cho điện thoại. Với máy thật dùng Wi-Fi, chạy `ipconfig` trên máy tính, tìm IPv4 của mạng đang kết nối. Ví dụ nếu IP là `192.168.1.23`, mở `http://192.168.1.23:8080/actuator/health` trên trình duyệt điện thoại trước. Nếu dùng backend chung, thay phần host và cổng bằng địa chỉ chung.

Mở terminal mới tại gốc repo, cài Node.js cùng phiên bản nhóm dùng (Node 24) rồi chạy lần đầu.

```powershell
Set-Location mobile
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Sửa `EXPO_PUBLIC_API_BASE_URL` trong **`mobile/.env`** rồi chạy lệnh tương ứng trong `mobile`.

| Thiết bị | Giá trị API | Lệnh |
| --- | --- | --- |
| Android Emulator | `http://10.0.2.2:8080/api/v1` | `npm run android` |
| Android thật cùng Wi-Fi, Expo Go | `http://192.168.1.23:8080/api/v1` với IP máy mình | `npm start -- --clear` rồi quét QR |
| Android cắm USB | Script tự đặt `http://127.0.0.1:8080/api/v1` qua adb reverse | [Chuẩn bị Android SDK](../../mobile/README.md) rồi `npm run android:usb -- --go` cho Expo Go hoặc `npm run android:usb` cho bản native |
| iPhone cùng Wi-Fi, Expo Go | Script tự chọn IP LAN khi thử backend trên máy | `npm run ios:go` |
| Dùng API chung với Expo Go | URL của nhóm có đuôi `/api/v1` | `npm start -- --clear` rồi quét QR |

Sau khi đổi URL, dừng Metro và chạy lại. Đăng ký bằng email trên đúng backend mới, đăng nhập, tạo người nhận có sở thích **đọc sách**, chọn **Sinh nhật**, nhập 300.000–500.000 đ rồi bấm **Gợi ý sản phẩm**. Đối chiếu log ở bước 3 trên máy chạy backend. Đổi DB không mang theo tài khoản hoặc phiên cũ.

<a id="loi"></a>
## Khi app báo không kết nối được

| Dấu hiệu | Cách kiểm tra |
| --- | --- |
| Docker báo cổng đang bận | Dùng `docker ps` để xác định dịch vụ. Nếu 15438 bận, đổi `DB_HOST_PORT` trong `.env.gd2`. Nếu 8080 bận, giải phóng cổng backend trước khi chạy lại. |
| Backend không healthy, lỗi xác thực DB hoặc Flyway | Xem `docker compose --env-file .env.gd2 -p gm-ai logs --tail 100 db backend` tại máy. Kiểm tra đúng project, mật khẩu ban đầu và profile. Dùng project mới nếu đang trỏ vào DB cũ. |
| Máy tính trả UP, điện thoại không mở được health | Kiểm tra IP LAN, cùng Wi-Fi, mạng khách chặn thiết bị và tường lửa cổng 8080 trên mạng riêng. Điện thoại qua Wi-Fi dùng IP máy tính. |
| Health được nhưng app lỗi 404 hoặc 401 | Kiểm tra đuôi `/api/v1`, khởi động lại Metro và đăng nhập lại trên đúng backend. |
| `EMPTY` hoặc không có sản phẩm | Kiểm tra `active`, `ready`, cờ demo và khoảng giá ở bước 2–3. |
| App trả 503 `AI_UNAVAILABLE` | Tra `error_code` của yêu cầu. `AI_NOT_CONFIGURED` khi tắt dự phòng cần kiểm tra key, model và tạo lại container. `GEMINI_HTTP_503` là lỗi phía dịch vụ Gemini, đợi rồi gửi yêu cầu mới. |
| `GEMINI_HTTP_400/403/404`, `GEMINI_HTTP_429` | Kiểm tra quyền của khóa, ID model và cấu hình yêu cầu. Với 429 từ Gemini, kiểm tra hạn mức Google. HTTP 429 từ API app cũng có thể do tài khoản hết lượt. |
| `GEMINI_TIMEOUT` hoặc `GEMINI_IO_ERROR` | Kiểm tra máy chạy backend có thể ra Internet, DNS và proxy đến `generativelanguage.googleapis.com`. |

Khi báo lỗi cho nhóm, gửi SHA từ `git rev-parse --short HEAD`, loại thiết bị, kết quả health trên máy và điện thoại, số `active/ready`, thời điểm, `requestId` nếu có và `error_code`. Che thông tin riêng trước khi gửi.

## Dừng và chạy lại

Tại gốc repo, dùng cùng file và project. Lệnh dừng giữ dữ liệu. Tránh `down -v` vì sẽ xóa volume.

```powershell
docker compose --env-file .env.gd2 -p gm-ai down
```

Lần sau chạy lại lệnh `up` ở bước 2. Có thể bỏ `--build` nếu mã backend không đổi.

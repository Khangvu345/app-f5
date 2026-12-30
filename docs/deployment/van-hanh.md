# Vận hành GiftMate trên máy phát triển

Khởi động API và PostgreSQL theo [hướng dẫn chạy nhanh](../../README.md#chạy-nhanh).
Chạy các lệnh PowerShell 7 từ thư mục gốc với cùng tên dự án Compose đã dùng lúc khởi động.
Nếu mở terminal mới, dùng `docker compose ls -a` để kiểm tra tên rồi đặt lại biến `$project`.
Ví dụ, nếu tên dự án là `giftmate-demo`, chạy `$project = 'giftmate-demo'`.

## Kết nối pgAdmin

Chạy `docker compose -p $project up -d pgadmin` rồi mở [pgAdmin](http://localhost:5050).
Đăng nhập bằng `PGADMIN_EMAIL` và `PGADMIN_PASSWORD`. Chọn **Add New Server**, đặt tên tùy ý,
nhập host `db`, cổng `5432`, tên người dùng `DB_USER` và mật khẩu `DB_PASSWORD` của PostgreSQL.

## Kiểm tra migration và danh mục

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
Nếu vector đang chờ, xem `failures`, `due_at` và `docker compose -p $project logs backend | Select-String 'E5'`. Xem [chi tiết E5 và quy tắc nguồn mua](../api/gd2/uc14.md).

## Đối chiếu nhật ký AI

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

## Chỉ khi cần tạo lại DB thử cũ

Bỏ qua mục này nếu dùng project mới. Chỉ dùng trên Docker Desktop cục bộ với DB bỏ được. **Không thực hiện trên Railway, DB chung, DB có dữ liệu cần giữ hay Docker context từ xa.** Không xóa dữ liệu để vượt qua lỗi migration. Nếu có dữ liệu thật, giữ nguyên DB đó và chọn project thử mới.

1. Thay tên mẫu bằng tên project **đã xác minh** từ `docker compose ls -a`. Đối chiếu đường dẫn Compose trong cột Config Files với repo đang dùng. Các lệnh dưới đây đọc tên container, volume gắn vào PostgreSQL 18 và nhãn project. Nếu DB thử đang dừng thì chạy `docker compose -p $project start db` trước câu lệnh SQL.

```powershell
$project = 'giftmate-demo'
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

Sau khi xóa, chạy lại [bước 2](../../README.md#2-khởi-động-api-và-cơ-sở-dữ-liệu) với đúng tên dự án đã xác minh.

</details>

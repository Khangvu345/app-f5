# Dùng API GiftMate

FE, BE và QA dùng chung [hợp đồng OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml) để thống nhất app gửi gì và backend trả gì. Tên trường JSON dùng camelCase. ID do server cấp là chuỗi, ví dụ `"42"`.

## Tra API trên Swagger

> **API có biểu tượng khóa yêu cầu đăng nhập.** Gọi `POST /auth/login`, sao chép giá trị `accessToken` trong **Server response**, rồi bấm **Authorize** ở đầu Swagger và dán token vào ô **BearerAuth**. Swagger tự thêm tiền tố `Bearer` khi gửi request.

1. Chuẩn bị `.env` theo [README gốc](../../README.md). Từ gốc repo chạy `docker compose up -d --build --wait backend`, rồi mở [Swagger UI](http://127.0.0.1:8080/swagger-ui/index.html).
2. Chọn chức năng cần làm. Xem **Parameters / Request body** để biết dữ liệu cần gửi và **Responses → Schema** để biết kiểu dữ liệu nhận về.
3. Với API đã triển khai, bấm **Try it out → Execute** để gọi backend thật. Thử `GET /users/me` để kiểm tra token và xem hồ sơ tài khoản. Nhóm `Quà và chi` gồm API cloud CRUD quà, chuyển trạng thái, kiểm tra trùng và ghi/sửa/xóa khoản chi; API này không thay thế dữ liệu SQLite của MVP.

## Thử API khi backend chưa viết xong

FE và QA có thể chạy Prism từ gốc repo để nhận dữ liệu mẫu theo hợp đồng:

```sh
npx --yes @stoplight/prism-cli mock ./backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml
```

Ví dụ gửi `POST http://127.0.0.1:4010/auth/login` với JSON `{"email":"khanh@example.com","password":"matkhau123"}`. Prism trả phản hồi mẫu theo schema. Trạng thái dữ liệu, xác thực mật khẩu và token hợp lệ cần được kiểm tra trên backend thật.

## Xác thực và hồ sơ tài khoản

`POST /auth/register` trả `201`. `POST /auth/login`, `POST /auth/oauth/{provider}` và `POST /auth/refresh` thành công trả `200` cùng cấu trúc sau. `expiresIn` tính bằng giây. `GET /users/me` với Bearer access token trả trực tiếp đối tượng `user`.

```json
{
  "accessToken": "<access token>",
  "refreshToken": "<refresh token>",
  "tokenType": "Bearer",
  "expiresIn": 3600,
  "user": {
    "id": "9007199254740993",
    "email": "khanh@example.com",
    "displayName": "Khánh",
    "role": "USER",
    "status": "ACTIVE",
    "planType": "FREE",
    "canDeleteWithPassword": true
  }
}
```

Giữ `user.id` dưới dạng chuỗi thập phân từ JSON đến `server_user_id` trong SQLite, kể cả ID lớn hơn giới hạn số nguyên an toàn của JavaScript. `email` có thể là `null` với tài khoản OAuth. Refresh token được xoay khi refresh và token gửi kèm được thu hồi khi logout. Access token đã cấp còn hiệu lực đến hết hạn.

### Kiểm tra tên khi đăng ký

`displayName` là trường chuẩn. Khi có mặt, backend kiểm tra và dùng giá trị này ở cả hai thứ tự JSON. Giá trị `null`, rỗng hoặc chỉ có khoảng trắng trả `400 VALIDATION_ERROR`, kể cả khi `fullName` hợp lệ. Nếu gửi riêng `fullName`, backend dùng giá trị đó. Phản hồi luôn dùng `user.displayName`.

Chạy các lệnh sau với `curl`, `jq` và backend local đã kết nối PostgreSQL. Mỗi request dùng email riêng. Lệnh in mã HTTP, tên, ID và gói, đồng thời lọc token khỏi đầu ra. Hai request đầu kỳ vọng `201` và tên `Khánh`, request cuối kỳ vọng `201` và tên `Tên cũ`.

```sh
signup_run=$(date +%s)
auth_base=${AUTH_BASE_URL:-http://127.0.0.1:8080/api/v1}
signup() {
  curl -sS -w '%{stderr}HTTP %{http_code}\n' "$auth_base/auth/register" \
    -H 'Content-Type: application/json' -d "$1" |
    jq 'if .user then .user | {id, displayName, planType} else . end'
}
signup '{"displayName":"Khánh","fullName":"Tên cũ","email":"auth-'"$signup_run"'-a@example.com","password":"matkhau123"}'
signup '{"fullName":"Tên cũ","displayName":"Khánh","email":"auth-'"$signup_run"'-b@example.com","password":"matkhau123"}'
signup '{"fullName":"Tên cũ","email":"auth-'"$signup_run"'-c@example.com","password":"matkhau123"}'
```

Để kiểm tên đã lưu, đăng nhập lại từng email và đối chiếu `user.displayName`. Đặt `AUTH_BASE_URL=http://127.0.0.1:4010` trước khi chạy lại đoạn lệnh để kiểm kiểu request/response trên Prism. Kỳ vọng về tên theo thứ tự trường áp dụng cho backend thật.

### Kiểm tra cấu hình OAuth

Google và Apple dùng `idToken` do provider cấp. Backend xác minh audience theo `GOOGLE_CLIENT_ID` (Web OAuth client ID) hoặc `APPLE_CLIENT_ID` (bundle identifier đối với luồng native iOS). Apple cần thêm `nonce` gốc đã dùng khi yêu cầu token. Nếu email trùng tài khoản khác, API trả `409 EMAIL_ALREADY_USED` và người dùng cần đăng nhập bằng phương thức ban đầu. [Cấu hình bản mobile](../../mobile/README.md#thử-đăng-nhập-google-và-apple)

Để kiểm lỗi thiếu cấu hình trên backend local, khởi động backend khi hai biến client ID để trống rồi gửi request có `idToken` mẫu. Để kiểm phản hồi mẫu theo hợp đồng trên Prism, dùng cùng request và chọn mã lỗi bằng `Prefer: code=503`.

```sh
for provider in google apple; do
  curl -sS -i "http://127.0.0.1:8080/api/v1/auth/oauth/$provider" \
    -H 'Content-Type: application/json' \
    -d '{"idToken":"token-mau","nonce":"nonce-mau"}'
  curl -sS -i "http://127.0.0.1:4010/auth/oauth/$provider" \
    -H 'Content-Type: application/json' -H 'Prefer: code=503' \
    -d '{"idToken":"token-mau","nonce":"nonce-mau"}'
done
```

Kỳ vọng HTTP `503` với JSON `{"code":"OAUTH_NOT_CONFIGURED","message":"Đăng nhập này chưa được cấu hình.","details":[]}`. Nghiệm thu đăng nhập thành công cần bản ký staging và cấu hình thật. Đăng nhập hai lần bằng cùng danh tính trên từng provider và đối chiếu `user.id` dạng chuỗi. Ghi riêng kết quả của Google và Apple.

## Phạm vi HTTP và SQLite trong GĐ1

PostgreSQL lưu tài khoản, dữ liệu xác thực, refresh token dạng băm và quyền gói. Tài khoản mới có `planType: FREE`. Mobile lưu bốn bộ đếm Khách theo bản cài. Lượt cộng dồn gồm 2 lượt tạo người nhận, 3 lượt tạo sự kiện, 3 lượt đặt mốc nhắc và 5 lượt lưu ý tưởng thủ công. Chỉ tính lượt sau khi tạo thành công, với mốc nhắc chỉ tính lần đầu thiết bị nhận lịch. Sửa, xóa, mở lại app và đăng xuất giữ nguyên số lượt đã dùng. Việc cấu hình `plan_limits` và tính lượt AI thuộc [#17](https://github.com/Khangvu345/app-f5/issues/17) trong GĐ2.

Sau xác thực, Free mở các chức năng cơ bản với dữ liệu quà tặng trong SQLite của đúng hồ sơ trên máy. API cloud người nhận và quà/chi đã triển khai, còn luồng đăng nhập GĐ1 chỉ trao đổi tài khoản và phiên qua HTTP. `POST /auth/sync` là hợp đồng dự kiến cho cloud về sau.

Với API quà, lần tạo bắt đầu ở `IDEA`; chuyển trạng thái đi theo các bước của SQLite, và chuyển thẳng sai trả `409`. Giá dự kiến không phải chi thực tế. Khi ghi khoản chi, gửi `Idempotency-Key` ổn định cho lần thao tác đó: gửi lại cùng khóa/nội dung trả khoản chi đã ghi, còn dùng khóa đó với nội dung khác trả `409`. Nếu khoản chi không gửi `occurrenceId`, API lấy dịp từ món quà; nếu gửi thì phải nhất quán với dịp của quà. API nhóm các khoản đủ điều kiện trong `v_actual_expenses` theo mã tiền. Ví dụ, `actualSpendByCurrency` trả `{"VND": 150000, "USD": 12.50}`. Trường `actualSpend` trả tổng nếu có đúng một loại tiền và trả `null` trong các trường hợp còn lại. Khi chưa có thực chi, `actualSpendByCurrency` trả `{}`.

## Khi thay đổi hợp đồng

Sửa file YAML, rồi chạy từ thư mục `backend` với JDK 25:

```powershell
.\gradlew.bat openApiValidate openApiGenerate generateMobileApi test
```

Trên macOS/Linux dùng `./gradlew openApiValidate openApiGenerate generateMobileApi test`. FE mở `backend/build/generated-mobile-api/` để tra kiểu trong `models/` và hàm gọi trong `apis/` (ví dụ `createRecipient`). Sửa ở YAML rồi sinh lại khi cần đổi kiểu hoặc tên trường.

## Bàn giao FE: tài khoản và dữ liệu trên máy

`GET /users/me/settings` chỉ trả tên hiển thị và gói từ server; đổi tên qua `PATCH /users/me`. Múi giờ, ngôn ngữ, tiền tệ và tùy chọn nhắc thuộc SQLite của hồ sơ đang mở. `GET /users/me/export` trả phần tài khoản (`user`, `settings`, `exportedAt`); FE cần ghép dữ liệu và cài đặt cục bộ của đúng hồ sơ để xuất JSON. ID và khóa ngoại 64 bit phải giữ nguyên dưới dạng chuỗi thập phân. Không đưa mật khẩu hoặc token vào bản xuất.

Xóa GĐ1 chỉ dành cho tài khoản có mật khẩu (`canDeleteWithPassword`). FE cần tạo `deletionSecret` ngẫu nhiên riêng cho yêu cầu xóa và lưu an toàn để đối soát nếu mất phản hồi. `POST /users/deletion-status` trả `deleted: true` khi xóa đã hoàn tất; `false` không chứng minh thất bại vì yêu cầu có thể vẫn đang xử lý. Server xóa mềm tài khoản, loại bỏ thông tin nhận dạng cá nhân và thu hồi phiên, giữ tombstone trạng thái DELETED. Chỉ dọn hồ sơ và lịch tương ứng sau xác nhận. Sai mật khẩu trả `WRONG_PASSWORD` và giữ phiên; OAuth-only trả `PASSWORD_NOT_AVAILABLE`. Logout chỉ kết thúc phiên và giữ dữ liệu cục bộ. Đổi mật khẩu thành công thu hồi toàn bộ refresh token của tài khoản; access token đã cấp còn hiệu lực đến hết hạn.

Ngân sách và cảnh báo thực chi: xem [Bàn giao ngân sách và cảnh báo thực chi](./ngan-sach.md) (Issue #16) để biết cách gọi `saveBudget` và `getBudgetSummary`, cách lấy hồ sơ hiện tại, đơn vị tiền `_x100` và cách hiển thị khi cần đăng nhập, chưa có ngân sách hoặc đã chạm ngưỡng.

# Dùng API GiftMate

[Quên mật khẩu qua email](password-reset.md) · Hai bước cho mobile, cấu hình SMTP và nâng cấp DB cloud.

**[Thiết lập DB và chạy thử AI GĐ2 từ đầu](../deployment/docker.md)** · Tạo PostgreSQL riêng, kiểm tra 1.000 sản phẩm, thử API, bật Gemini và xử lý lỗi kết nối trên điện thoại.

FE, BE và QA dùng chung [hợp đồng OpenAPI v2](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v2.yaml) để thống nhất app gửi gì và backend trả gì. Tên trường JSON dùng camelCase. ID do server cấp là chuỗi, ví dụ `"42"`.

Mặc định dùng v2 với tiền tố HTTP `/api/v1`. Xem [quyền UC-01 đến UC-16 và hướng dẫn ghép AI, Admin](gd2.md). Giữ nguyên [v1](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml) để đối chiếu.

**Phân luồng theo vai trò trong thiết kế v2.** Kiểm tra `AuthResponse.user.role` trước khi xét gói hay mở SQLite. ADMIN chỉ vào trang quản trị UC-16, bất kể gói. Đăng nhập, làm mới phiên và đăng xuất chỉ phục vụ phiên quản trị. ADMIN không có UC-01 đến UC-15. Bỏ qua giới thiệu, đăng ký, dùng thử, gộp hồ sơ Khách, menu cá nhân, xuất JSON, xóa tài khoản, quà và gợi ý AI. Cần kiểm tra trên backend thật rằng API nghiệp vụ người dùng trả `403` khi ADMIN gọi trực tiếp.

## Phạm vi hiện hành của GĐ2

Mobile dùng [một URL gốc](../../mobile/README.md#cài-đặt) cho xác thực, tài khoản, AI và quản trị. PostgreSQL lưu tài khoản, phiên, danh mục, hạn mức, giá và nhật ký AI. Với profile `mobile-cloud`, backend tắt các controller `/recipients`, `/gifts` và đường dẫn con. Người nhận, sự kiện, quà, chi tiêu, ngân sách và cấu hình lịch nhắc nằm trong SQLite theo hồ sơ. Hệ điều hành lên lịch thông báo.

Để khôi phục mật khẩu, mobile gọi `POST /auth/forgot-password` rồi `POST /auth/reset-password`. Backend gửi mã qua SMTP với STARTTLS. Xem [luồng và cấu hình](password-reset.md) và [migration GĐ2](gd2.md#migration-postgresql).

## Phạm vi HTTP và SQLite trong GĐ1

Phần này ghi lại kiến trúc GĐ1 để đối chiếu. Khi tích hợp GĐ2, dùng phạm vi bên trên.

Cloud trong bảng là API Spring Boot dùng PostgreSQL.

| Issue | Backend trên PostgreSQL | Luồng điện thoại trong GĐ1 |
| --- | --- | --- |
| #10 và #13 | Đã thực nghiệm xác thực và vòng đời tài khoản email qua HTTP/PostgreSQL. Server lưu tài khoản, `planType` và refresh token dạng băm. | SecureStore giữ phiên. Bốn hạn mức Khách tính ngoại tuyến theo bản cài. SQLite giữ dữ liệu hồ sơ trên máy. |
| #11 | Đã có CRUD cloud cho người nhận và sở thích, đã chạy ca HTTP riêng. | CRUD người nhận và migration thuộc SQLite. Cloud chưa được thực nghiệm trong luồng ứng dụng GĐ1. |
| #12 | Sự kiện và lịch có schema và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. | Lịch, ngày lặp và các lần diễn ra đọc từ SQLite. |
| #14 | Đã có CRUD cloud cho quà và khoản chi, gồm đổi trạng thái và dò trùng. Đã chạy ca HTTP riêng. | Sổ quà, Bộ sưu tập và thực chi dùng SQLite. Cloud chưa được thực nghiệm trong luồng ứng dụng GĐ1. |
| #15 | Quy tắc nhắc, thông báo và thiết bị có schema và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. | SQLite giữ cấu hình và mã lịch, hệ điều hành đặt hoặc hủy thông báo. |
| #16 | Ngân sách có schema và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. | Ngân sách và tổng thực chi lấy từ SQLite của hồ sơ đang mở. |

Mỗi bản cài có 2 lượt tạo người nhận, 3 lượt tạo sự kiện, 3 lượt đặt mốc nhắc và 5 lượt lưu ý tưởng quà. Tạo thành công mới tính lượt. Với mốc nhắc, thiết bị tính lượt khi hệ điều hành nhận lịch lần đầu. Sửa, xóa, mở lại ứng dụng và đăng xuất giữ nguyên số lượt đã dùng.

Tài khoản mới có `planType: FREE`. Khi đăng nhập, ứng dụng chỉ trao đổi dữ liệu tài khoản và phiên qua HTTP. Free mở các chức năng cơ bản trên dữ liệu SQLite của hồ sơ đang dùng. `POST /auth/sync` là hợp đồng dự kiến. Khi đăng nhập GĐ1, mobile tự liên kết hồ sơ Khách trên máy. Xem [bàn giao nghiệm thu theo issue](../../backend/ai-docs/PROJECT.md#bàn-giao-nghiệm-thu-backend-gđ1).

Migration V4 đã tạo `public.plan_limits`. Backend GĐ1 chưa seed dữ liệu quota, đếm hoặc trừ lượt AI. Phần quota AI thuộc GĐ2 [#19](../../backend/ai-docs/issues/19.md).

## Tra API trên Swagger

> **API có biểu tượng khóa yêu cầu đăng nhập.** Gọi `POST /auth/login`, sao chép giá trị `accessToken` trong **Server response**, rồi bấm **Authorize** ở đầu Swagger và dán token vào ô **BearerAuth**. Swagger tự thêm tiền tố `Bearer` khi gửi request.

1. Chuẩn bị `.env` và đặt `$project` theo [README gốc](../../README.md#chạy-nhanh). Trong cùng phiên PowerShell tại gốc repo, chạy `docker compose -p $project up -d --build --wait backend`, rồi mở [Swagger UI](http://127.0.0.1:8080/swagger-ui/index.html).
2. Chọn chức năng cần làm. Xem **Parameters / Request body** để biết dữ liệu cần gửi và **Responses → Schema** để biết kiểu dữ liệu nhận về.
3. Với API đã triển khai, bấm **Try it out → Execute** để gọi backend thật. Với `role=USER`, thử `GET /users/me` để kiểm tra token và xem hồ sơ tài khoản. Nhóm `Quà và chi` gồm API cloud CRUD quà, chuyển trạng thái, kiểm tra trùng và ghi/sửa/xóa khoản chi; API này không thay thế dữ liệu SQLite của MVP.

## Thử API khi backend chưa viết xong

FE và QA có thể chạy Prism từ gốc repo để nhận dữ liệu mẫu theo hợp đồng:

```sh
npx --yes @stoplight/prism-cli mock ./backend/src/main/resources/openapi/GiftMate_API_Contract_v2.yaml
```

Ví dụ gửi `POST http://127.0.0.1:4010/auth/login` với JSON `{"email":"khanh@example.com","password":"matkhau123"}`. Prism trả phản hồi mẫu theo schema. Trạng thái dữ liệu, xác thực mật khẩu và token hợp lệ cần được kiểm tra trên backend thật.

## Xác thực và hồ sơ tài khoản

`POST /auth/register` trả `201`. `POST /auth/login`, `POST /auth/oauth/google` và `POST /auth/refresh` thành công trả `200` cùng cấu trúc sau. `expiresIn` tính bằng giây. `GET /users/me` với Bearer access token trả trực tiếp đối tượng `user`.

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

Hai API sau không cần Bearer token. [Android USB và bản native](../../mobile/README.md#đăng-nhập-google-trên-android) · [iPhone dùng Expo Go cùng Wi-Fi](../../mobile/README.md#expo-go-trên-iphone-cùng-wi-fi).

1. `GET /auth/oauth/google/config` trả `200 {"webClientId":"123456789-example.apps.googleusercontent.com"}` khi cấu hình đúng định dạng. Chỉ giá trị Web client ID công khai được trả về. Đường dẫn này không xác nhận package/SHA-1 đã được Google cấp quyền. Nếu mobile đã có Web client ID trùng máy chủ thì bỏ qua bước này.
2. `POST /auth/oauth/google` nhận `{"idToken":"<ID token Google>"}`. Backend xác minh chữ ký, issuer, audience, hạn và subject. Thành công trả `200 AuthResponse`. Đăng nhập lại dùng cùng `user.id` theo Google subject. Token sai trả `401 INVALID_ID_TOKEN`. Nếu email đã xác minh trùng tài khoản khác, trả `409 EMAIL_ALREADY_USED`, không gộp tự động.
3. Để trống hoặc đặt sai định dạng `GOOGLE_CLIENT_ID` thì cả hai API trả `503 OAUTH_NOT_CONFIGURED` với request đúng cấu trúc. Apple đã tạm dừng. Màn Đăng nhập và Đăng ký đều ẩn Apple. Nếu client cũ vẫn gửi `POST /auth/oauth/apple` với `idToken`, trả `503 OAUTH_NOT_CONFIGURED` ngay cả khi cấu hình Google hợp lệ. Không xóa tài khoản cũ.

Chạy thử trên backend local với dữ liệu giả. Khi Google đã cấu hình, POST Google dưới đây phải trả 401 vì token mẫu không hợp lệ. Nếu dùng Prism, đổi tiền tố thành `http://127.0.0.1:4010` và thêm header `Prefer: code=503` để xem mẫu lỗi.

```sh
base=http://127.0.0.1:8080/api/v1
curl -sS -i "$base/auth/oauth/google/config"
for provider in google apple; do
  curl -sS -i "$base/auth/oauth/$provider" -H 'Content-Type: application/json' -d '{"idToken":"token-mau"}'
done
```

**Nghiệm thu #10 và #13 trên thiết bị**

- Android native có Google Play Services. Tạo dữ liệu Khách, hủy chọn tài khoản rồi thử lại. Chỉ lần thành công mới mở Free và gộp dữ liệu trên máy. Vào từ cả Đăng nhập và Tạo tài khoản. Đăng xuất và vào lại cùng Google phải giữ ID chuỗi, đúng hồ sơ và không nhân đôi quà.
- Làm mới phiên, thử lại refresh token cũ, đăng xuất và xác minh refresh token vừa thu hồi bị từ chối. Tài khoản B không đọc được dữ liệu của A. Tài khoản Google có `canDeleteWithPassword=false`. Không mở thao tác đổi hoặc xóa bằng mật khẩu.
- Với iPhone dùng backend local cùng Wi-Fi, chạy `npm run ios:go` trong `mobile`, quét QR và cấp quyền Mạng cục bộ. Kiểm tra URL cấu hình trên Safari. HTTP 200 hoặc 503 với `OAUTH_NOT_CONFIGURED` cho thấy đã tới server. Expo Go hiển thị lý do khóa Google. Thử email từ cả hai màn. Cả Expo Go và bản native đều ẩn Apple. Ghi phiên bản app, thiết bị, trạng thái và mã lỗi đã loại thông tin cá nhân. Không ghi token.

## Gọi API cloud người nhận và quà

**Chỉ tham khảo cho GĐ1.** Các ví dụ sau cần backend cũ còn bảng dữ liệu cá nhân. Không dùng chúng để nghiệm thu mobile-cloud. Tắt profile không khôi phục bảng đã gỡ.

Với API quà, lần tạo bắt đầu ở `IDEA`; chuyển trạng thái đi theo các bước của SQLite, và chuyển thẳng sai trả `409`. Giá dự kiến không phải chi thực tế. Khi ghi khoản chi, gửi `Idempotency-Key` ổn định cho lần thao tác đó: gửi lại cùng khóa/nội dung trả khoản chi đã ghi, còn dùng khóa đó với nội dung khác trả `409`. Nếu khoản chi không gửi `occurrenceId`, API lấy dịp từ món quà; nếu gửi thì phải nhất quán với dịp của quà. API nhóm các khoản đủ điều kiện trong `v_actual_expenses` theo mã tiền. Ví dụ, `actualSpendByCurrency` trả `{"VND": 150000, "USD": 12.50}`. Trường `actualSpend` trả tổng nếu có đúng một loại tiền và trả `null` trong các trường hợp còn lại. Khi chưa có thực chi, `actualSpendByCurrency` trả `{}`.

- `POST /recipients` nhận `name` và `relationship` bắt buộc. Ví dụ `{"name":"An","relationship":"FRIEND","birthDay":29,"birthMonth":2}` hợp lệ khi chưa biết năm. `GET /recipients?search=An&relationship=FRIEND&page=0&size=20` trả `{ items, page, size, total }`. Các trường nghiệp vụ người nhận trên máy theo #11 thuộc hợp đồng SQLite. [Module người nhận](../../backend/ai-docs/modules/recipients/README.md)
- `GET /recipients/{id}/preferences` mặc định lấy sở thích đang hoạt động. Dùng `includeInactive=true` để xem cả mục đã tắt hoặc dùng `polarity` để lọc. `POST` nhận `category`, `value`, `polarity` và tùy chọn `source`. Giá trị trùng theo ràng buộc của DB trả `409 PREFERENCE_ALREADY_EXISTS`. [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v2.yaml)
- `PATCH /gifts/{id}/status` nhận `toStatus` và ngày tương ứng, ví dụ `{"toStatus":"PURCHASED","purchasedOn":"2026-12-01"}` khi quà ở `SELECTED`. `GET /gifts/duplicate-check?recipientId=42&name=S%C3%A1ch` trả `{ isDuplicate, matches }` từ quà đã tặng cho người nhận đó. Có thể gửi `category` để lọc thêm. Client quyết định tiếp tục hay hủy khi có kết quả trùng. [Module quà và chi](../../backend/ai-docs/modules/gifts/README.md)
- `POST /gifts/{id}/expenses` yêu cầu `Idempotency-Key`, ví dụ `gift-42-purchase-1`, và JSON như `{"expenseType":"GIFT","amount":150000,"currency":"VND","occurredAt":"2026-12-01"}`. Thành công trả `201` với `id`, `giftId`, `occurrenceId`, `expenseType`, `amount`, `currency`, `occurredAt` và các trường chi tiết. Tiền HTTP là số thập phân JSON, còn hồ sơ SQLite lưu số nguyên `_x100`. [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v2.yaml)

## Khi thay đổi hợp đồng

Sửa file YAML, rồi chạy từ thư mục `backend` với JDK 25:

```powershell
.\gradlew.bat openApiValidate openApiGenerate generateMobileApi test
```

Trên macOS/Linux dùng `./gradlew openApiValidate openApiGenerate generateMobileApi test`. FE mở `backend/build/generated-mobile-api/` để tra kiểu trong `models/` và hàm gọi trong `apis/` (ví dụ `createRecipient`). Sửa ở YAML rồi sinh lại khi cần đổi kiểu hoặc tên trường.

## Bàn giao FE: tài khoản và dữ liệu trên máy

Các đường dẫn trong bảng dùng tiền tố `/api/v1`. Endpoint ghi **Bearer** cần `Authorization: Bearer <accessToken>`.

| Phương thức và đường dẫn | Dữ liệu gửi | Phản hồi thành công |
| --- | --- | --- |
| `POST /auth/register` | `{ email, password, displayName }`, còn hỗ trợ alias `fullName` | `201`, `AuthResponse` |
| `POST /auth/login` | `{ email, password }` | `200`, `AuthResponse` |
| `GET /auth/oauth/google/config` | Không | `200`, `{ webClientId }` |
| `POST /auth/oauth/google` | `{ idToken }` | `200`, `AuthResponse` |
| `POST /auth/refresh` | `{ refreshToken }` | `200`, `AuthResponse` với cặp token mới |
| `POST /auth/logout` | Bearer, `{ refreshToken }` để thu hồi token tương ứng | `204` |
| `GET /users/me` | Bearer | `200`, `UserProfile` |
| `PATCH /users/me` | Bearer và `{ displayName }` | `200`, `UserProfile` |
| `GET /users/me/settings` | Bearer | `200`, `{ displayName, planType }` |
| `PATCH /users/me/password` | Bearer và `{ currentPassword, newPassword }` | `204` |
| `GET /users/me/export?format=json` | Bearer | `200`, `{ user, settings, exportedAt }` |
| `DELETE /users/me` | Bearer và JSON `{ password, deletionSecret }` | `204` |
| `POST /users/deletion-status` | `{ deletionSecret }` | `200`, `{ deleted: boolean }` |

`AuthResponse` gồm `accessToken`, `refreshToken`, `tokenType`, `expiresIn` tính bằng giây và `user` theo `UserProfile`. `UserProfile` gồm `id`, `email`, `displayName`, `role`, `status`, `planType`, `canDeleteWithPassword`. Ví dụ `id` có thể là `"9007199254740993"` và `email` có thể là `null`. Dùng chuỗi ID khi ghi chủ hồ sơ SQLite.

Refresh token được xoay sau mỗi lần dùng thành công. Token đã dùng, hết hạn hoặc bị thu hồi trả `401 INVALID_REFRESH_TOKEN`. Logout thu hồi refresh token gửi kèm. Đổi mật khẩu thành công thu hồi tất cả refresh token của tài khoản. Access token đã cấp tiếp tục tuân theo thời hạn hiện có.

| Phản hồi | Ý nghĩa đối với ứng dụng |
| --- | --- |
| `401 UNAUTHENTICATED` | API bảo vệ từ chối access token Bearer. Với yêu cầu đã gắn phiên, mobile dùng một lần refresh chung cho các yêu cầu đang chờ và phát lại mỗi yêu cầu nhiều nhất một lần trong cùng phiên. |
| `401 ACCOUNT_INACTIVE` | Tài khoản của phiên không còn hoạt động. Mobile đóng phiên tương ứng. |
| `401 INVALID_REFRESH_TOKEN` | Refresh token hết hạn, đã xoay hoặc bị thu hồi. Mobile yêu cầu đăng nhập lại. |
| `400 WRONG_PASSWORD` hoặc `401 WRONG_PASSWORD` | Mật khẩu hiện tại sai khi đổi mật khẩu hoặc xác nhận xóa tương ứng. Mobile giữ phiên và hồ sơ hiện tại. |

Đối chiếu mã lỗi và schema tại [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v2.yaml).

FE nối các thao tác trên màn hình **Cá nhân** với `refreshAccount`, `updateDisplayName`, `changeAccountPassword`, `exportAndShareAccount` và `requestAccountDeletion`, truyền hồ sơ của phiên đang mở. Dùng `readLocalAccountSettings` và `saveLocalAccountSettings` để đọc và lưu múi giờ, mã ngôn ngữ, mã tiền tệ và quyền riêng tư thông báo trong SQLite của hồ sơ. [Thao tác tài khoản](../../mobile/src/store/account-actions.ts) · [Lưu trữ hồ sơ](../../mobile/src/services/storage/local-storage.ts)

`exportAndShareAccount` ghép `user`, `settings` và `exportedAt` từ HTTP với `deviceSettings` và `data` của đúng hồ sơ SQLite, rồi tạo tệp tạm để chia sẻ qua hệ điều hành. SQLite chuyển khóa chính, khóa ngoại 64 bit và số tiền `_x100` sang chuỗi thập phân trước khi chuyển dữ liệu sang JavaScript. Bản xuất chỉ chứa các trường tài khoản và bảng cục bộ được phép.

`data` gồm người nhận, sở thích, sự kiện và lần diễn ra, liên kết người nhận với dịp, quy tắc nhắc, quà, khoản chi, ngân sách, công việc và sở thích dự thảo. Danh sách trường xuất nằm ở [mã xuất dữ liệu SQLite](../../mobile/src/services/storage/profile-export.ts).

Xóa GĐ1 dành cho tài khoản có `canDeleteWithPassword`. FE cần hiện thông báo đang chờ hỗ trợ cho tài khoản chỉ dùng Google hoặc Apple. API trả `409 PASSWORD_NOT_AVAILABLE` nếu tài khoản này yêu cầu xóa bằng mật khẩu. Mobile tạo `deletionSecret` từ 32 byte ngẫu nhiên an toàn, mã hóa thành 64 ký tự hex chữ thường và lưu cùng ID tài khoản trong SecureStore trước khi gửi `DELETE`. Server lưu hash của secret, loại thông tin nhận dạng cá nhân và thu hồi phiên, giữ bản ghi `DELETED`. Nếu mất phản hồi, mobile dùng lại secret để tra trạng thái. `deleted: false` có thể là yêu cầu còn xử lý. `204` từ `DELETE` hoặc `deleted: true` xác nhận thành công và cho phép dọn hồ sơ và lịch nhắc hệ điều hành của tài khoản đó. Logout thông thường giữ dữ liệu trên máy.

Mở app hoặc quay lại từ nền sẽ tự đối soát những biên nhận xóa đang chờ. `requestAccountDeletion` trả `pending` khi chưa có xác nhận từ server, `cleanup-pending` khi server đã xác nhận và thiết bị còn phải dọn dữ liệu, hoặc `deleted` khi đã dọn xong. FE có thể dùng `hasPendingDeletion(userId)` để hiện trạng thái đang chờ và `recoverAccountDeletions(userId)` cho thao tác kiểm tra lại.

Ngân sách và cảnh báo thực chi: xem [Bàn giao ngân sách và cảnh báo thực chi](./ngan-sach.md) (Issue #16) để biết cách gọi `saveBudget` và `getBudgetSummary`, cách lấy hồ sơ hiện tại, đơn vị tiền `_x100` và cách hiển thị khi cần đăng nhập, chưa có ngân sách hoặc đã chạm ngưỡng.

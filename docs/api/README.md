# Dùng API GiftMate

FE, BE và QA dùng chung [hợp đồng OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml) để thống nhất app gửi gì và backend trả gì. Tên trường JSON dùng camelCase. ID do server cấp là chuỗi, ví dụ `"42"`.

## Phạm vi HTTP và SQLite trong GĐ1

Cloud trong bảng là API Spring Boot dùng PostgreSQL.

| Issue | Backend trên PostgreSQL | Luồng điện thoại trong GĐ1 |
| --- | --- | --- |
| #10 và #13 | Đã thực nghiệm xác thực và vòng đời tài khoản email qua HTTP/PostgreSQL. Server lưu tài khoản, `planType` và refresh token dạng băm. | SecureStore giữ phiên. Bốn hạn mức Khách tính ngoại tuyến theo bản cài. SQLite giữ dữ liệu hồ sơ trên máy. |
| #11 | Đã có CRUD cloud cho người nhận và sở thích, đã chạy ca HTTP riêng. | CRUD người nhận và migration thuộc SQLite. Cloud chưa được thực nghiệm trong luồng ứng dụng GĐ1. |
| #12 | Sự kiện và lịch có schema và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. | Lịch, ngày lặp và các lần diễn ra đọc từ SQLite. |
| #14 | Đã có CRUD cloud cho quà và khoản chi, gồm đổi trạng thái và dò trùng. Đã chạy ca HTTP riêng. | Sổ quà, Bộ sưu tập và thực chi dùng SQLite. Cloud chưa được thực nghiệm trong luồng ứng dụng GĐ1. |
| #15 | Quy tắc nhắc, thông báo và thiết bị có schema và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. | SQLite giữ cấu hình và mã lịch, hệ điều hành đặt hoặc hủy thông báo. |
| #16 | Ngân sách có schema và hợp đồng OpenAPI tham chiếu, chưa có HTTP controller. | Ngân sách và tổng thực chi lấy từ SQLite của hồ sơ đang mở. |

`POST /auth/sync` là hợp đồng dự kiến. Khi đăng nhập GĐ1, mobile tự liên kết hồ sơ Khách trên máy. Xem [bàn giao nghiệm thu theo issue](../../backend/ai-docs/PROJECT.md#bàn-giao-nghiệm-thu-backend-gđ1).

Migration V4 đã tạo `public.plan_limits`. Backend GĐ1 chưa seed dữ liệu quota, đếm hoặc trừ lượt AI. Phần quota AI thuộc GĐ2 [#17](https://github.com/Khangvu345/app-f5/issues/17).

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

Ví dụ gửi `POST http://127.0.0.1:4010/auth/login` với JSON `{"email":"khanh@example.com","password":"matkhau123"}`. Prism trả phản hồi mẫu theo schema, không xác thực mật khẩu và token mẫu không dùng được với backend thật. Backend thật trả `accessToken`, `refreshToken`, `tokenType`, `expiresIn` và `user`. ID trong `user` là chuỗi thập phân, kể cả khi lớn hơn giới hạn số nguyên an toàn của JavaScript.

Prism giả lập endpoint theo hợp đồng và dùng dữ liệu mẫu cho từng request. Khách có lần lượt 2, 3, 3 và 5 lượt cộng dồn theo bản cài cho tạo người nhận, tạo sự kiện, đặt mốc nhắc và lưu ý tưởng thủ công. Lần tạo mới thành công tính một lượt. Sửa hoặc xóa giữ nguyên số lượt đã dùng. Sau xác thực, Free mở chức năng cơ bản.

Với API quà, lần tạo bắt đầu ở `IDEA`; chuyển trạng thái đi theo các bước của SQLite, và chuyển thẳng sai trả `409`. Giá dự kiến không phải chi thực tế. Khi ghi khoản chi, gửi `Idempotency-Key` ổn định cho lần thao tác đó: gửi lại cùng khóa/nội dung trả khoản chi đã ghi, còn dùng khóa đó với nội dung khác trả `409`. Nếu khoản chi không gửi `occurrenceId`, API lấy dịp từ món quà; nếu gửi thì phải nhất quán với dịp của quà. API nhóm các khoản đủ điều kiện trong `v_actual_expenses` theo mã tiền. Ví dụ, `actualSpendByCurrency` trả `{"VND": 150000, "USD": 12.50}`. Trường `actualSpend` trả tổng nếu có đúng một loại tiền và trả `null` trong các trường hợp còn lại. Khi chưa có thực chi, `actualSpendByCurrency` trả `{}`.

## Gọi API cloud người nhận và quà

- `POST /recipients` nhận `name` và `relationship` bắt buộc. Ví dụ `{"name":"An","relationship":"FRIEND","birthDay":29,"birthMonth":2}` hợp lệ khi chưa biết năm. `GET /recipients?search=An&relationship=FRIEND&page=0&size=20` trả `{ items, page, size, total }`. Các trường nghiệp vụ người nhận trên máy theo #11 thuộc hợp đồng SQLite. [Module người nhận](../../backend/ai-docs/modules/recipients/README.md)
- `GET /recipients/{id}/preferences` mặc định lấy sở thích đang hoạt động. Dùng `includeInactive=true` để xem cả mục đã tắt hoặc dùng `polarity` để lọc. `POST` nhận `category`, `value`, `polarity` và tùy chọn `source`. Giá trị trùng theo ràng buộc của DB trả `409 PREFERENCE_ALREADY_EXISTS`. [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml)
- `PATCH /gifts/{id}/status` nhận `toStatus` và ngày tương ứng, ví dụ `{"toStatus":"PURCHASED","purchasedOn":"2026-12-01"}` khi quà ở `SELECTED`. `GET /gifts/duplicate-check?recipientId=42&name=S%C3%A1ch` trả `{ isDuplicate, matches }` từ quà đã tặng cho người nhận đó. Có thể gửi `category` để lọc thêm. Client quyết định tiếp tục hay hủy khi có kết quả trùng. [Module quà và chi](../../backend/ai-docs/modules/gifts/README.md)
- `POST /gifts/{id}/expenses` yêu cầu `Idempotency-Key`, ví dụ `gift-42-purchase-1`, và JSON như `{"expenseType":"GIFT","amount":150000,"currency":"VND","occurredAt":"2026-12-01"}`. Thành công trả `201` với `id`, `giftId`, `occurrenceId`, `expenseType`, `amount`, `currency`, `occurredAt` và các trường chi tiết. Tiền HTTP là số thập phân JSON, còn hồ sơ SQLite lưu số nguyên `_x100`. [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml)

## Khi thay đổi hợp đồng

Sửa file YAML, rồi chạy từ thư mục `backend` với JDK 25:

```powershell
.\gradlew.bat openApiValidate generateMobileApi test
```

Trên macOS/Linux dùng `./gradlew openApiValidate generateMobileApi test`. FE mở `backend/build/generated-mobile-api/` để tra kiểu trong `models/` và hàm gọi trong `apis/` (ví dụ `createRecipient`). Sửa ở YAML rồi sinh lại khi cần đổi kiểu hoặc tên trường.

Backend tài khoản hỗ trợ đăng ký, đăng nhập email, Google/Apple và xem hồ sơ; OAuth cần cấu hình audience của provider. Client mới gửi `displayName`, client cũ có thể gửi `fullName`. Xác thực không tự liên kết tài khoản khác có cùng email. Refresh token được xoay khi refresh và thu hồi khi logout; access token đã cấp còn hiệu lực đến hết hạn.

## Bàn giao FE: tài khoản và dữ liệu trên máy

Các đường dẫn trong bảng dùng tiền tố `/api/v1`. Endpoint ghi **Bearer** cần `Authorization: Bearer <accessToken>`.

| Phương thức và đường dẫn | Dữ liệu gửi | Phản hồi thành công |
| --- | --- | --- |
| `POST /auth/register` | `{ email, password, displayName }`, còn hỗ trợ alias `fullName` | `201`, `AuthResponse` |
| `POST /auth/login` | `{ email, password }` | `200`, `AuthResponse` |
| `POST /auth/oauth/{provider}` | `{ idToken }` với `google`, `{ idToken, nonce }` với `apple` | `200`, `AuthResponse` |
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

Refresh token được xoay sau mỗi lần dùng thành công. Token đã dùng, hết hạn hoặc bị thu hồi trả `401 INVALID_REFRESH_TOKEN`. Sau logout hoặc đổi mật khẩu, access token đã cấp còn hiệu lực đến hết hạn. Đổi mật khẩu sai trả `400 WRONG_PASSWORD`, còn xác nhận xóa sai trả `401 WRONG_PASSWORD`. Mobile cần giữ phiên với lỗi xác nhận mật khẩu và xử lý riêng lỗi Bearer hết hạn. Đối chiếu lỗi và đầy đủ schema tại [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml).

Múi giờ, ngôn ngữ, tiền tệ và tùy chọn nhắc thuộc SQLite của hồ sơ đang mở. Mobile cần ghép dữ liệu cục bộ của đúng hồ sơ với phần tài khoản từ HTTP để xuất JSON. Khóa 64 bit giữ dạng chuỗi thập phân. Bản xuất cần loại mật khẩu và token.

Xóa GĐ1 dành cho tài khoản có `canDeleteWithPassword`. OAuth-only trả `409 PASSWORD_NOT_AVAILABLE`. Tạo `deletionSecret` từ 32 byte ngẫu nhiên an toàn, mã hóa thành 64 ký tự hex chữ thường và giữ an toàn để đối soát. Server lưu hash của secret, loại thông tin nhận dạng cá nhân và thu hồi phiên, giữ bản ghi `DELETED`. Nếu mất phản hồi, mobile dùng lại secret đó để tra trạng thái. `deleted: false` có thể là yêu cầu còn xử lý. `204` từ `DELETE` hoặc `deleted: true` là xác nhận để dọn hồ sơ và lịch của tài khoản đó. Logout thông thường giữ dữ liệu trên máy.

Ngân sách và cảnh báo thực chi: xem [Bàn giao ngân sách và cảnh báo thực chi](./ngan-sach.md) (Issue #16) để biết cách gọi `saveBudget` và `getBudgetSummary`, cách lấy hồ sơ hiện tại, đơn vị tiền `_x100` và cách hiển thị khi cần đăng nhập, chưa có ngân sách hoặc đã chạm ngưỡng.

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

Ví dụ gửi `POST http://127.0.0.1:4010/auth/login` với JSON `{"email":"khanh@example.com","password":"matkhau123"}`. Prism trả phản hồi mẫu theo schema, không xác thực mật khẩu và token mẫu không dùng được với backend thật. Backend thật trả `accessToken`, `refreshToken`, `tokenType`, `expiresIn` và `user`. ID trong `user` là chuỗi thập phân, kể cả khi lớn hơn giới hạn số nguyên an toàn của JavaScript.

Prism có thể giả lập mọi endpoint trong hợp đồng nhưng không lưu dữ liệu giữa các request. API cloud người nhận và quà/chi đã triển khai; các luồng dữ liệu cho MVP vẫn dùng SQLite theo hồ sơ trên thiết bị và không gọi các API này khi đăng nhập. Khách có lần lượt 2, 3, 3 và 5 lượt cộng dồn cho tạo người nhận, tạo sự kiện, đặt mốc nhắc và lưu ý tưởng thủ công. Chỉ lần tạo mới bị tính lượt; sửa/xóa không làm giảm lượt. Sau xác thực, Free mở chức năng cơ bản. `POST /auth/sync` dành cho cloud về sau và không thuộc đường chạy đăng nhập MVP.

Với API quà, lần tạo bắt đầu ở `IDEA`; chuyển trạng thái đi theo các bước của SQLite, và chuyển thẳng sai trả `409`. Giá dự kiến không phải chi thực tế. Khi ghi khoản chi, gửi `Idempotency-Key` ổn định cho lần thao tác đó: gửi lại cùng khóa/nội dung trả khoản chi đã ghi, còn dùng khóa đó với nội dung khác trả `409`. Nếu khoản chi không gửi `occurrenceId`, API lấy dịp từ món quà; nếu gửi thì phải nhất quán với dịp của quà. API nhóm các khoản đủ điều kiện trong `v_actual_expenses` theo mã tiền. Ví dụ, `actualSpendByCurrency` trả `{"VND": 150000, "USD": 12.50}`. Trường `actualSpend` trả tổng nếu có đúng một loại tiền và trả `null` trong các trường hợp còn lại. Khi chưa có thực chi, `actualSpendByCurrency` trả `{}`.

## Khi thay đổi hợp đồng

Sửa file YAML, rồi chạy từ thư mục `backend` với JDK 25:

```powershell
.\gradlew.bat openApiValidate generateMobileApi test
```

Trên macOS/Linux dùng `./gradlew openApiValidate generateMobileApi test`. FE mở `backend/build/generated-mobile-api/` để tra kiểu trong `models/` và hàm gọi trong `apis/` (ví dụ `createRecipient`). Sửa ở YAML rồi sinh lại khi cần đổi kiểu hoặc tên trường.

Backend tài khoản hỗ trợ đăng ký, đăng nhập email, Google/Apple và xem hồ sơ; OAuth cần cấu hình audience của provider. Client mới gửi `displayName`, client cũ có thể gửi `fullName`. Xác thực không tự liên kết tài khoản khác có cùng email. Refresh token được xoay khi refresh và thu hồi khi logout; access token đã cấp còn hiệu lực đến hết hạn.

## HTTP cho tài khoản và phiên GĐ1

Các đường dẫn trong bảng tương đối với `/api/v1`. Gửi `Authorization: Bearer <accessToken>` cho các đường dẫn cần xác thực.

| Phương thức và đường dẫn | Dữ liệu gửi | Phản hồi thành công |
| --- | --- | --- |
| `POST /auth/register` | `{ email, password, displayName }` | `201`, `AuthResponse` |
| `POST /auth/login` | `{ email, password }` | `200`, `AuthResponse` |
| `POST /auth/oauth/{provider}` | `{ idToken }` với `google`, `{ idToken, nonce }` với `apple` | `200`, `AuthResponse` |
| `POST /auth/refresh` | `{ refreshToken }` | `200`, `AuthResponse` với refresh token mới |
| `POST /auth/logout` | Bearer và `{ refreshToken }` khi client có token để thu hồi | `204` |
| `GET /users/me` | Bearer | `200`, `UserProfile` |
| `PATCH /users/me` | Bearer và `{ displayName }` | `200`, `UserProfile` |
| `GET /users/me/settings` | Bearer | `200`, `{ displayName, planType }` |
| `PATCH /users/me/password` | Bearer và `{ currentPassword, newPassword }` | `204` |
| `GET /users/me/export?format=json` | Bearer | `200`, `{ user, settings, exportedAt }` |
| `DELETE /users/me` | Bearer và `{ password, deletionSecret }` | `204` |
| `POST /users/deletion-status` | `{ deletionSecret }` | `200`, `{ deleted: boolean }` |

`AuthResponse` gồm `accessToken`, `refreshToken`, `tokenType`, `expiresIn` (giây) và `user` theo `UserProfile`. `UserProfile` gồm `id`, `email`, `displayName`, `role`, `status`, `planType` và `canDeleteWithPassword`. ID là chuỗi thập phân, `email` có thể là `null`. Đối chiếu yêu cầu của từng endpoint trong [OpenAPI](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v1.yaml).

`POST /auth/refresh` xoay refresh token. Token cũ, sai, hết hạn hoặc đã thu hồi trả `401 INVALID_REFRESH_TOKEN`. `POST /auth/logout` thu hồi refresh token của phiên gửi kèm. Đổi mật khẩu thu hồi toàn bộ refresh token của tài khoản. Access token đã cấp tiếp tục có hiệu lực đến hết hạn trong hai trường hợp này.

Mobile lưu cặp token và thời hạn trong SecureStore. Nếu một request đã xác thực nhận `401` từ lớp kiểm tra Bearer, client dùng chung một lần refresh cho các request đồng thời rồi gửi lại mỗi request một lần trong chính phiên đó. `ACCOUNT_INACTIVE` kết thúc phiên tương ứng, còn lỗi nghiệp vụ `WRONG_PASSWORD` giữ phiên. Khi ngoại tuyến và access token còn hạn, app khôi phục hồ sơ SQLite đã liên kết. Logout xóa phiên trên máy và thử thu hồi refresh token qua HTTP khi kết nối cho phép. Dữ liệu SQLite và lượt dùng thử vẫn được giữ. [Client HTTP](../../mobile/src/services/api/client.ts) · [Auth store](../../mobile/src/store/auth.store.ts)

Xóa GĐ1 dành cho tài khoản có `canDeleteWithPassword`. Tạo `deletionSecret` từ 32 byte ngẫu nhiên an toàn, mã hóa thành 64 ký tự hex chữ thường và lưu an toàn để đối soát khi mất phản hồi. `204` hoặc `deleted: true` xác nhận có thể dọn đúng hồ sơ và lịch trên máy. `deleted: false` có thể có nghĩa là yêu cầu vẫn đang xử lý. Mật khẩu sai trả `401 WRONG_PASSWORD` và giữ phiên. OAuth-only trả `409 PASSWORD_NOT_AVAILABLE`. Server loại bỏ thông tin nhận dạng cá nhân, thu hồi phiên và giữ bản ghi trạng thái `DELETED`.

`requestAccountDeletion(profile, password)` lưu secret theo yêu cầu trong registry trước khi gửi `DELETE`. Hàm trả `deleted` khi dọn xong hoặc `pending` khi kết quả HTTP chưa rõ. `reconcileAccountDeletions()` kiểm tra lại khi mở app, quay lại từ nền hoặc chọn kiểm tra trạng thái. Sau khi xác nhận, app dọn phiên, file hồ sơ, bản xuất trong cache và lịch của tài khoản đó. Một lỗi dọn cục bộ giữ biên nhận để thử lại. Các lượt Khách đã dùng vẫn được tính. [Hành động tài khoản](../../mobile/src/services/storage/account-actions.ts)

## SQLite cho dữ liệu trên máy

Múi giờ, ngôn ngữ, tiền tệ và tùy chọn nhắc thuộc hồ sơ SQLite đang mở. Khi xuất JSON, mobile ghép phần tài khoản từ HTTP với dữ liệu của chính hồ sơ đó. Giữ các khóa 64 bit dưới dạng chuỗi thập phân và loại mật khẩu, token ra khỏi bản xuất.

- `shareAccountExport(profile)` lấy phần tài khoản qua HTTP, kiểm tra chủ sở hữu và mở chức năng chia sẻ tệp `GiftMate.json` (`application/json`) của thiết bị. JSON có `{ user, settings, exportedAt, localData }`. `localData` chứa các mảng hàng theo tên bảng SQLite, ví dụ `recipients`, `gifts`, `expenses`, `app_settings_local`. Khóa `local_id`, `recipient_id`, `occurrence_id`, `gift_id` và các giá trị tiền `_x100` giữ dạng chuỗi, ví dụ `"9007199254740993"`. Bản xuất bỏ mã lịch hệ điều hành, trạng thái hoãn và thông tin phiên. [Cấu trúc JSON](../../mobile/src/services/storage/account-export.ts)
- Cách mở hồ sơ, migration, API người nhận, lịch, nhắc và quà trong [bàn giao lưu trữ cục bộ](./local-storage.md).
- Cách lưu ngân sách và đọc tổng thực chi, phần trăm và cờ cảnh báo trong [bàn giao ngân sách](./ngan-sach.md).

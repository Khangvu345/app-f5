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

## Bàn giao FE: tài khoản và dữ liệu trên máy

`GET /users/me/settings` chỉ trả tên hiển thị và gói từ server; đổi tên qua `PATCH /users/me`. Múi giờ, ngôn ngữ, tiền tệ và tùy chọn nhắc thuộc SQLite của hồ sơ đang mở. `GET /users/me/export` trả phần tài khoản (`user`, `settings`, `exportedAt`); FE cần ghép dữ liệu và cài đặt cục bộ của đúng hồ sơ để xuất JSON. ID và khóa ngoại 64 bit phải giữ nguyên dưới dạng chuỗi thập phân. Không đưa mật khẩu hoặc token vào bản xuất.

Xóa GĐ1 chỉ dành cho tài khoản có mật khẩu (`canDeleteWithPassword`). FE cần tạo `deletionSecret` ngẫu nhiên riêng cho yêu cầu xóa và lưu an toàn để đối soát nếu mất phản hồi. `POST /users/deletion-status` trả `deleted: true` khi xóa đã hoàn tất; `false` không chứng minh thất bại vì yêu cầu có thể vẫn đang xử lý. Server xóa mềm tài khoản, loại bỏ thông tin nhận dạng cá nhân và thu hồi phiên, giữ tombstone trạng thái DELETED. Chỉ dọn hồ sơ và lịch tương ứng sau xác nhận. Sai mật khẩu trả `WRONG_PASSWORD` và giữ phiên; OAuth-only trả `PASSWORD_NOT_AVAILABLE`. Logout chỉ kết thúc phiên và giữ dữ liệu cục bộ. Đổi mật khẩu thành công thu hồi toàn bộ refresh token của tài khoản; access token đã cấp còn hiệu lực đến hết hạn.

Ngân sách và cảnh báo thực chi: xem [Bàn giao ngân sách và cảnh báo thực chi](./ngan-sach.md) (Issue #16) để biết cách gọi `saveBudget` và `getBudgetSummary`, cách lấy hồ sơ hiện tại, đơn vị tiền `_x100` và cách hiển thị khi cần đăng nhập, chưa có ngân sách hoặc đã chạm ngưỡng.

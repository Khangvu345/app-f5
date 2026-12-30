# GiftMate GĐ2 · Quyền theo use case và hướng dẫn FE

[OpenAPI v2](../../backend/src/main/resources/openapi/GiftMate_API_Contract_v2.yaml) dùng tiền tố HTTP `/api/v1`. Từ #19, `GET /ai/quota` và 12 thao tác quản trị có controller và được đánh dấu `implemented`. #17 và #18 đã triển khai gửi yêu cầu gợi ý, đọc lịch sử, lấy thêm ứng viên và gửi phản hồi. Xem [phạm vi đã chạy trong GĐ1](README.md#phạm-vi-http-và-sqlite-trong-gđ1).

## Bản triển khai mobile-cloud

Theo [phân chia dữ liệu GĐ2](https://github.com/Khangvu345/app-f5/issues/9), app đọc và ghi người nhận, sự kiện, dịp, quà, chi tiêu, ngân sách và lịch nhắc bằng SQLite trên máy. Với `SPRING_PROFILES_ACTIVE=mobile-cloud`, backend tắt các API `/recipients`, `/gifts` và các đường dẫn con, kể cả chi tiêu. Các API tài khoản, hạn mức, danh mục và AI vẫn dùng PostgreSQL.

Flyway V13.1 chỉ chạy với profile này. Migration khóa và kiểm tra 13 bảng, 3 cột liên kết AI rồi mới bỏ các đối tượng dành cho điện thoại. Nếu còn bản ghi, liên kết cũ hoặc phụ thuộc ngoài dự kiến, giao dịch bị hủy. Khi đó cần kiểm tra dữ liệu với nhóm trước khi chạy lại. Migration không chuyển dữ liệu sang SQLite. Giữ profile này cho các lần triển khai tiếp theo trên cùng database. Các môi trường dùng CRUD cũ cần database riêng và không bật profile này.

## Quyền của người dùng

Khách chưa đăng nhập. FREE và PREMIUM là hai gói của tài khoản thường (`role=USER`). **ADMIN chỉ có UC-16, bất kể `planType`.** Đây là quy tắc thiết kế của v2, cần kiểm thử trên bản triển khai.

Sau khi đăng nhập hoặc làm mới phiên, FE đọc `AuthResponse.user.role` trước khi xét gói. Với ADMIN, đăng nhập, làm mới phiên và đăng xuất chỉ phục vụ việc vào, duy trì và thoát trang quản trị. Phiên quản trị dùng `POST /auth/login` hoặc `POST /auth/oauth/google`, `POST /auth/refresh` và `POST /auth/logout`. Không gọi `GET /users/me` hay `POST /auth/sync` cho ADMIN. Không mở màn hình giới thiệu, đăng ký, dùng thử hay menu cá nhân. Không mở hoặc gộp hồ sơ SQLite. ADMIN không dùng hồ sơ cá nhân, xuất JSON, xóa tài khoản, quản lý quà hay xin gợi ý AI. API nghiệp vụ người dùng phải trả `403` khi ADMIN gọi trực tiếp.

| Use case | Khách | FREE | PREMIUM | ADMIN |
| --- | --- | --- | --- | --- |
| UC-01 · Dùng thử và xác thực | Dùng thử, đăng ký, đăng nhập | Đăng nhập, duy trì phiên | Đăng nhập, duy trì phiên | Không |
| UC-02 · Sửa hồ sơ tài khoản, đăng xuất | Không | Có | Có | Không |
| UC-03 · Xuất JSON, xóa tài khoản | Không | Xuất, xóa có điều kiện | Xuất, xóa có điều kiện | Không |
| UC-04 · Quản lý người nhận | Tạo 2, xem, sửa, xóa | Có | Có | Không |
| UC-05 · Tìm và lọc người nhận | Có | Có | Có | Không |
| UC-06 · Sự kiện và lặp lại | Tạo 3 sự kiện | Có | Có | Không |
| UC-07 · Lịch tháng, sự kiện sắp tới | Có | Có | Có | Không |
| UC-08 · Đặt, bật và tắt nhắc | Đặt 3 mốc | Có | Có | Không |
| UC-09 · Đặt ngân sách | Không | Có | Có | Không |
| UC-10 · Tổng chi và cảnh báo | Không | Có | Có | Không |
| UC-11 · Ý tưởng quà thủ công | Lưu 5 ý tưởng | Có | Có | Không |
| UC-12 · Ghi mua, tặng, thực chi và lịch sử | Không | Có | Có | Không |
| UC-13 · Cảnh báo quà trùng | Không | Có | Có | Không |
| UC-14 · Gợi ý sản phẩm từ biểu mẫu | Không | 2 lượt/ngày, tối đa 3 món/lượt | Mặc định 10 lượt/ngày, tối đa 5 món/lượt | Không |
| UC-15 · Xem lại, yêu thích, lưu ý tưởng và phản hồi | Không | Có | Có | Không |
| UC-16 · Danh mục, nhật ký AI, thống kê, gói và hạn mức | Không | Không | Không | Có |

**Tài khoản và thiết bị.** Email dùng được trên cả hai nền tảng. Google cần bản native, Expo Go khóa Google. Cả hai màn xác thực đều ẩn Apple. Ứng dụng cũ gửi token Apple đến backend sẽ nhận `503 OAUTH_NOT_CONFIGURED`. Theo [#13](../../backend/ai-docs/issues/13.md), người dùng có `role=USER` và phiên hợp lệ được xuất JSON của chính mình ở cả hai gói. Chỉ mở xóa tài khoản email khi `canDeleteWithPassword=true` và yêu cầu xác nhận bằng mật khẩu hiện tại. Tài khoản chỉ dùng Google hoặc Apple chưa được hỗ trợ xóa.

Theo [#14](../../backend/ai-docs/issues/14.md) và [#16](../../backend/ai-docs/issues/16.md), Khách chỉ dùng ý tưởng thủ công trong phần quà và cần đăng nhập để ghi chi, kiểm tra trùng hoặc dùng ngân sách.

Bốn bộ đếm Khách độc lập, cộng dồn theo bản cài, dùng chung giữa các hồ sơ. Tạo thành công mới tính lượt. Các lần lặp dùng chung sự kiện gốc. Mốc nhắc tính khi hệ điều hành nhận lịch lần đầu. Xem, sửa, xóa, hẹn lại, đăng xuất và mở lại app giữ nguyên lượt. Hết một loại chỉ chặn tạo mới loại đó. Khi tài khoản thường đăng nhập, app gộp hồ sơ Khách trên máy một lần. UC-04 đến UC-13 dùng SQLite của hồ sơ đang mở, kể cả ngoại tuyến khi phiên còn hạn. CRUD cloud yêu cầu xác thực riêng.

## Ghép màn hình với API v2

Tra đường dẫn trong `paths`, xem `operationId`, `parameters`, `requestBody` và từng mã trong `responses`. Theo `$ref` tới schema hoặc ví dụ. Xem [ví dụ JSON GĐ2](gd2/examples/). Các URL mẫu chỉ dùng để ghép FE và BE, không dùng làm bằng chứng về liên kết mua hàng thật. Dùng [Prism và bộ sinh TypeScript](README.md) để thử trước khi có backend. Gửi Bearer access token cho các API dưới đây. Giữ ID dạng chuỗi thập phân.

### UC-14 · Biểu mẫu và hạn mức

Backend đã có adapter Gemini cho `POST /ai/suggestions`. Đặt tên phiên bản model và khóa ở backend. FE chỉ gửi tiêu chí. Xem [cách nạp danh mục và thử UC-14](gd2/uc14.md) để phân biệt kết quả từ mô hình, danh mục dự phòng và yêu cầu lỗi.

1. Đọc `GET /ai/quota` để hiện gói, số món tối đa và `requestsRemainingToday`. Backend tính theo tài khoản, làm mới lúc 00:00 theo `Asia/Ho_Chi_Minh`. Hết lượt vẫn đọc được số dư 0. Thiếu cấu hình trả `503 AI_QUOTA_NOT_CONFIGURED`, dừng trước khi gọi mô hình.
2. Gửi `POST /ai/suggestions` với `AiSuggestionRequest` và một UUID mới cho mỗi lần chủ động xin danh sách, ví dụ `Idempotency-Key: 7b308b98-6ad8-4671-b151-9fb136849aa8`. Lọc cả hai biên ngân sách và kiểm tra nơi mua hợp lệ, kể cả khi dùng phương án dự phòng. Backend giữ lượt khi nhận yêu cầu để tránh hai lần dùng lượt cuối. Chỉ tính một lượt khi `GENERATED` hoặc `PARTIAL` có sản phẩm hợp lệ. `EMPTY` hoặc lỗi nhả lượt.
3. Nếu mất phản hồi, gửi lại cùng khóa, cùng nội dung trong cùng tài khoản để nhận lại cùng `requestId`, kể cả khi đã hết lượt. Với `409 REQUEST_IN_PROGRESS`, chờ rồi thử lại cùng khóa. Với `409 IDEMPOTENCY_CONFLICT`, kiểm tra nội dung đã gửi. **Danh sách mới** dùng khóa mới và xét lượt mới. Khi gặp `429`, cập nhật hạn mức và dừng gửi.
4. Để thay món trùng, lấy `nextCursor` làm `cursor` cho `GET /ai/requests/{id}/candidates` theo `requestId`. Dừng khi hết con trỏ hoặc đủ `suggestionsPerRequest` thẻ. Cùng con trỏ trả cùng trang, không gọi lại mô hình hay tính thêm lượt. Con trỏ sai trả `400`.

### UC-15 · Lịch sử, lưu quà và phản hồi

- `GET /ai/requests` và `GET /ai/requests/{id}` trả lịch sử dịch vụ và kết quả ban đầu theo phiên bản sản phẩm lúc gợi ý. SQLite lưu riêng thẻ thực sự đã xem, yêu thích và ý tưởng `IDEA` theo hồ sơ, người nhận và dịp. Lưu ý tưởng chưa phát sinh thực chi. Bỏ qua `POST /ai/suggestions/{id}/save` vì lưu cloud nằm ngoài GĐ2.
- Cho phép hoàn tác ẩn trước khi gửi `POST /ai/suggestions/{id}/feedback` với **suggestionId**. Có thể gửi `{}` khi bỏ qua lý do. Lần đầu trả `201`, gửi lại cùng nội dung trả `200` với cùng ID, thay nội dung trả `409 FEEDBACK_CONFLICT`.
- Khi đổi tài khoản, bỏ kết quả đang tải của phiên trước. Truy cập yêu cầu hoặc gợi ý của người khác trả `404` như khi ID không tồn tại.

### UC-16 · Quản trị

Kiểm tra từng API bằng cả phiên thường và phiên Admin. Thiếu xác thực trả `401`. Tài khoản thường kể cả PREMIUM nhận `403`. Admin chỉ xem dữ liệu vận hành đã lọc, không được đọc hồ sơ người nhận hay lịch sử quà của bất kỳ tài khoản nào.

| Màn hình | API và hành vi |
| --- | --- |
| Thống kê và nhật ký | Từ `GET /admin/ai/stats` mở `GET /admin/ai/logs`, lọc theo thời gian, mã lỗi và sản phẩm. Xem `GET /admin/ai/logs/{id}` để đối chiếu mã yêu cầu. |
| Chi phí Gemini | `GET` và `PATCH /admin/ai/config` quản lý giá theo model. `GET /admin/ai/costs?month=2026-12` tách chi phí USD theo model và phiên bản giá. Xem [cấu hình đơn giá và tính chi phí](gd2/don-gia-ai.md). |
| Bộ lọc sản phẩm | `GET /admin/products` dùng `search` để tìm một phần tên hoặc danh mục, không phân biệt hoa thường, hoặc so mã chính xác. `123`, `#123` và cùng mã có khoảng trắng hai đầu đều so khớp ID `123`. Khi gửi dấu `#` trong URL, mã hóa thành `%23`. Tìm tên và danh mục giữ dấu `#` trong từ khóa. Tham số `category` lọc đúng tên, để trống chọn nhóm chưa phân loại, bỏ tham số để lấy tất cả. `categories` đếm theo trạng thái bán trên mọi trang, độc lập với từ khóa. |
| Danh mục RAG | `GET` và `POST /admin/products`. Dùng `GET`, `PATCH`, `DELETE` trên `/admin/products/{id}`. Gửi `expectedVersion` trong thân PATCH hoặc query DELETE. Khi gặp `409 VERSION_CONFLICT`, đọc lại trước khi sửa. Ngừng sản phẩm vẫn giữ lịch sử. |
| Hạn mức | `GET` và `PATCH /admin/plan-limits`. Giữ FREE ở 2 lượt và 3 món. PREMIUM cho chỉnh lượt/ngày và 1–10 món/lượt. Ngoài phạm vi trả `400`. |
| Gói tài khoản | `GET /admin/users` và `PATCH /admin/users/{id}/plan`. USER ở trạng thái `ACTIVE` hoặc `DISABLED` có thể đổi gói. USER đã xóa trả `409 USER_DELETED`. Chọn tài khoản đích ADMIN trả `400 VALIDATION_ERROR`. Gói và hạn mức mới áp dụng từ yêu cầu tiếp theo, giữ vai trò và số lượt đã dùng trong ngày. |

## Đối chiếu khi ghép

Theo [#20](https://github.com/Khangvu345/app-f5/issues/20), thử tranh lượt cuối, qua ngày mới, mất phản hồi, danh sách rỗng và đổi gói. Đối chiếu cùng mã yêu cầu giữa màn hình, lịch sử, số lượt và nhật ký. Kiểm tra bốn bộ đếm trên máy vẫn giữ nguyên. Dùng dữ liệu thử, che thông tin cá nhân và token.

## Ghép dịch vụ tính lượt với #17 và #18

1. Dùng ID tài khoản từ phiên đã xác thực. Lấy ứng viên qua `ProductCatalogService.findCandidates(min, max, limit)`. Giá tính bằng VND và bao gồm cả hai biên. Giữ `catalogVersion` của tập ứng viên và cặp `productId`, `version` của từng món.
2. Gọi `AiRequestAccounting.begin(userId, key, fingerprint, model, catalogVersion)` ở ngoài giao dịch dài. `key` là UUID của lần xin danh sách. `fingerprint` là SHA-256 chữ thường của nội dung đã chuẩn hóa. Chỉ gọi Gemini khi nhận `QUEUED` sau khi giao dịch kết thúc. Nếu nhận trạng thái cuối, đọc lại kết quả theo `requestId`. Khóa đang chạy trả 409. Sau 15 phút, lượt giữ chỗ hết hiệu lực và khi thử lại cùng khóa yêu cầu đó chuyển sang `FAILED`.
3. Ghi kết quả và gọi `finish(userId, requestId, status, validProducts, usage)` trong cùng giao dịch. Chỉ lưu món hợp lệ nếu kết quả xác nhận `quotaConsumed`. Truyền tổng token thực tế của yêu cầu, kể cả khi chuyển sang dự phòng. Dùng `new Usage(inputTokens, outputTokens, 0, fallbackUsed, errorCode)`. Tham số thứ ba giữ tương thích với mã cũ. Backend tính USD từ token và giá đã chốt. Khi lỗi, truyền `FAILED`, 0 món và mã lỗi. Không gửi prompt, hồ sơ, thông báo lỗi thô hoặc khóa vào nhật ký.
4. Dùng `GET /admin/ai/logs?requestId=…` để đối chiếu. Thống kê tính một dòng `AI_REQUEST` cho từng yêu cầu. Dòng `AI_FALLBACK` chỉ phục vụ tra cứu. Đặt biến môi trường `BUILD_SHA` khi chạy bản nghiệm thu. Mặc định là `local`.

Màn Khám phá dùng `useAiQuota` và `AiQuotaStatus` trong `features/ai-gifts`. Form #17 gọi `refresh()` sau khi nhận kết quả hoặc lỗi, kể cả 429. Lịch sử và phản hồi dùng phiên USER và giữ ID dưới dạng chuỗi thập phân trong JSON.

| Thao tác UC-15 | Hành vi |
| --- | --- |
| `GET /ai/requests?page=0&size=20` | Liệt kê yêu cầu của tài khoản, mới nhất trước. `size` từ 1 đến 100. |
| `GET /ai/requests/{id}` | Trả danh sách ban đầu, phiên bản sản phẩm, nguồn mua và hạn mức tại thời điểm trả kết quả. |
| `GET /ai/requests/{id}/candidates?cursor=…` | Dùng `nextCursor` từ cùng yêu cầu. Đọc thêm ứng viên giữ nguyên số lượt. Mobile ưu tiên món mới theo người nhận, sau đó mới dùng lại món hợp lệ. |
| `POST /ai/suggestions/{id}/feedback` | `{}` để bỏ qua lý do. Lần đầu trả 201, gửi lại cùng nội dung trả 200 và cùng ID. Nội dung khác trả 409 `FEEDBACK_CONFLICT`. |

Truy cập kết quả của tài khoản khác trả 404. Thiếu phiên trả 401, tài khoản ADMIN trả 403. Mobile lưu riêng các thẻ thực sự hiển thị, sản phẩm yêu thích và ý tưởng. Khi lưu từ lịch sử trên máy mới, người dùng chọn người nhận và dịp. Hủy lựa chọn giữ nguyên sổ quà. Bản chụp và liên kết tới gợi ý được lưu cùng ý tưởng, nên mở lại offline vẫn đọc được giá và nguồn mua.

## Migration PostgreSQL

Flyway dùng V1–V7 làm nền cho các migration GĐ2. V13.1–V13.3 nằm trong `db/mobile-cloud` và chỉ chạy khi bật profile này. V14 và V15 nằm trong `db/migration` dùng chung. SQLite trên điện thoại có dãy phiên bản riêng.

| Số | UC | Mục đích |
| --- | --- | --- |
| V8 | UC-14, UC-16 | Khởi tạo hai khóa AI trong `plan_limits` cho lượt/ngày và số món tối đa/lượt. FREE 2 × 3, PREMIUM 10 × 5. |
| V9 | UC-14, UC-16 | `catalog_products` trỏ đến phiên bản hiện hành trong `catalog_product_versions`. Giữ các giá cũ. Danh mục khởi tạo trống để #17 nạp dữ liệu đã xác minh. |
| V10 | UC-14, UC-15 | `ai_suggestions(product_id, product_version)` tham chiếu bản chụp đã dùng. Hỗ trợ `EMPTY` và vị trí 1–10. Phân trang ứng viên thay thế thuộc #17. |
| V11 | UC-14 | Giữ, trừ và nhả lượt. Chống xử lý trùng theo tài khoản và `Idempotency-Key`. |
| V12 | UC-16 | Lưu nhật ký vận hành và tạo chỉ mục lọc theo thời gian, mã lỗi và sản phẩm. |
| V13 | UC-15 | Lưu trang ứng viên, URL đã xác minh, hạn mức theo yêu cầu và chỉ mục lịch sử. Với yêu cầu cũ, tính lại số lượt từ các yêu cầu đã tiêu lượt tới thời điểm đó. Phản hồi dùng `UNIQUE(suggestion_id)` hiện có. |
| V13.1 | Dữ liệu thiết bị | Kiểm tra và gỡ các bảng cá nhân trống cùng liên kết cũ theo điều kiện ở đầu trang. |
| V13.2 | UC-14 | Thêm `gift_profile` dạng JSONB vào phiên bản sản phẩm để mô tả ngữ cảnh tặng quà. |
| V13.3 | UC-14 | Lưu vector E5 phục vụ tìm kiếm sản phẩm theo phiên bản. |
| V14 | UC-14, UC-16 | Lưu [phiên bản đơn giá](gd2/don-gia-ai.md) theo mô hình, tính bằng USD trên một triệu token đầu vào và đầu ra. Đổi giá giữ nguyên chi phí các lượt cũ. |
| V15 | UC-01 | Thêm `users.reset_version` và `password_resets` để lưu mã băm, giới hạn số lần gửi và thử mã khi [đặt lại mật khẩu](password-reset.md). |
| SQLite v5 | UC-15 | Lưu lịch sử thẻ đã xem, yêu thích và liên kết ý tưởng quà với gợi ý trên thiết bị. |

## Phần trình bày khi vấn đáp

- Lan Anh · [#17](https://github.com/Khangvu345/app-f5/issues/17) · UC-14, biểu mẫu, truy xuất danh mục RAG và gợi ý AI.
- Khánh · [#18](https://github.com/Khangvu345/app-f5/issues/18) · UC-15, lịch sử, lưu quà và phản hồi.
- Khang · [#19](../../backend/ai-docs/issues/19.md) · UC-01, UC-16 và cách tính hạn mức UC-14.

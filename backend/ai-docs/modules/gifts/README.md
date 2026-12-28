# Quà và chi (Gifts)

Module triển khai API cloud cho quà và các khoản chi tại `/api/v1/gifts`. Đọc cùng [hợp đồng OpenAPI](../../../src/main/resources/openapi/GiftMate_API_Contract_v1.yaml), [hướng dẫn API](../../../../docs/api/README.md), [quy ước backend](../../../CONVENTIONS.md) và [schema SQLite](../../../../docs/api/local-storage.md).

## Hiện trạng

- CRUD quà, lọc theo người nhận/dịp/trạng thái/nguồn, xóa mềm và trả ID 64 bit dạng chuỗi.
- Chuyển trạng thái được kiểm tra trong service theo đúng các bước ở SQLite v2; database trigger vẫn là lớp bảo vệ cuối. Chuyển sai trả `409 INVALID_GIFT_STATUS_TRANSITION`; chuyển sang `PURCHASED` yêu cầu `purchasedOn`.
- Cảnh báo trùng chỉ tìm quà `GIVEN` của đúng tài khoản và người nhận theo `name_normalized`; khi gửi danh mục, chỉ khớp danh mục tương ứng. Endpoint trả dữ liệu để client quyết định tiếp tục hay hủy.
- Khoản chi ghi nhận riêng trong `expenses`, không tự suy ra từ `estimated_amount`. `actualSpend` và tổng chi dùng `v_actual_expenses`, để tuân theo cờ loại trừ, trạng thái `RETURNED`/`CANCELLED` và xóa mềm.
- `POST /gifts/{id}/expenses` yêu cầu `Idempotency-Key`; cùng khóa/nội dung trả khoản đã lưu, khác nội dung trả `409 IDEMPOTENCY_KEY_REUSED`. Khóa được lưu trong migration `V5__add_expense_idempotency_key.sql`.
- Chi phí tự nhận `occurrence_id` của quà nếu request bỏ trống; nếu request chỉ định dịp, dịp đó phải thuộc tài khoản và nhất quán với dịp của quà.
- API quà trả tổng riêng theo mã tiền trong `actualSpendByCurrency`. Trường `actualSpend` giữ giá trị khi có đúng một loại tiền đủ điều kiện và trả `null` cho các trường hợp khác.
- V7 giữ phản hồi tạo ban đầu để lần gửi lại cùng khóa vẫn trả đúng khoản chi sau khi chỉnh sửa. Với khoản đã sửa trước V7, mốc đối chiếu là giá trị đang lưu khi nâng cấp.
- Tiền API cloud dùng `NUMERIC(18,2)`/JSON decimal; dữ liệu SQLite của ứng dụng lưu số nguyên `amount_x100`. Không chuyển ID hoặc tiền `x100` qua JavaScript `number` nếu có nguy cơ mất chính xác.

## Phân định với MVP cục bộ

Các API cloud không thay thế module SQLite trên thiết bị và không được gọi như một bước đồng bộ khi đăng nhập. Khách tạo tối đa 5 ý tưởng thủ công bằng `guardedCreate` của storage dùng chung; chỉ tạo mới tính lượt, sửa/xóa không tính thêm. Tài khoản Free đã đăng nhập dùng chức năng cơ bản mà không áp dụng hạn mức khách. Giá dự kiến không tạo khoản chi; client ghi một expense khi người dùng xác nhận chi thực tế.

## Sổ quà trên điện thoại

Tab **Sổ quà** mở dữ liệu của hồ sơ đang dùng. Có thể chọn người nhận có sẵn hoặc thêm nhanh người nhận. Các dịp hiện theo người nhận. Khi xác nhận mua, nhập ngày mua và có thể nhập số tiền thực trả. Ghi trạng thái mua, khoản chi và mã chống ghi lặp trong cùng một giao dịch. Khi cảnh báo quà trùng xuất hiện, chọn **Hủy** để giữ bản nháp hoặc **Tiếp tục** để lưu. [Mã xử lý SQLite](../../../../mobile/src/services/storage/gifts.ts)

## Dữ liệu đối soát cho #16

Trên database SQLite thử trống, chạy [schema v2](../../../src/main/resources/db/setup/03-local.sql), rồi chạy [dữ liệu mẫu](../../../src/main/resources/db/test-data/14-chi-phi-local.sql). Giá trị dưới đây là số nguyên nhân 100 trong view.

| Phạm vi | USD | VND |
| --- | ---: | ---: |
| Năm 2026 | 12500 | 25000000 |
| Năm 2027 | — | 3000000 |
| Dịp `9007199254740993` | 12500 | 28000000 |

`v_actual_expenses` có 3 dòng đủ điều kiện. `v_annual_spend` nhóm theo năm và mã tiền, `v_occurrence_spend` nhóm theo ID dịp và mã tiền. Fixture có cả quà trả, hủy, quà xóa mềm, chi xóa mềm và chi loại khỏi tổng để phát hiện đếm thừa.

## Kiểm tra

- Unit test `GiftServiceTest` kiểm tra chặn chuyển trạng thái sai, yêu cầu ngày mua, thao tác mua hợp lệ, đối sánh trùng theo người nhận và idempotency của expense.
- `cd backend && ./gradlew test openApiValidate` — thành công.
- `cd backend && ./gradlew generateMobileApi` — thành công; client sinh có tham số header `Idempotency-Key`.
- `cd mobile && npm run check` đạt 42/42 test. Các test chạy dịch vụ trên SQLite thật, thử đủ 49 cặp trạng thái, hạn mức, liên kết hồ sơ, gửi lại giao dịch mua, sửa/xóa khoản chi, cảnh báo trùng và dữ liệu đối soát cho #16.
- Expo đã xuất bundle Hermes cho Android. Chưa nghiệm thu thủ công trên điện thoại. Kiểm thử PostgreSQL cho phần cloud vẫn là bước chạy riêng.

## Quy tắc mobile sau nghiệm thu issue #14

Bộ sưu tập và Sổ quà áp dụng từng bước trạng thái trực tiếp. Một ý tưởng phải được chọn, mua rồi mới tặng. Ghi nhận một món đã tặng chưa lưu là thao tác tạo mới riêng, có dò trùng trước khi ghi. DuplicateGiftError yêu cầu form chờ xác nhận; operationId giữ nguyên khi thử lại. Hủy cảnh báo giữ nguyên dữ liệu.

Quà đã có khoản chi giữ nguyên dịp khi sửa thông tin. Kết quả tải dữ liệu cũ bị bỏ qua khi chuyển hồ sơ. Form ghi nhận được khởi tạo lại khi đổi hồ sơ hoặc giftId. [Checklist và bằng chứng hiện tại](../../issues/14.md#nghiệm-thu-tay-sau-khi-sửa)

Từ [#78](../../issues/78.md), form **Đã mua** và **Đã tặng** của Bộ sưu tập điền sẵn giá thực tế đã lưu, nếu chưa có thì giá dự kiến. Quà đã trả bằng ngoại tệ để trống. Giữ nguyên giá thực tế thì không ghi lại khoản chi. Số tiền trên form là tổng tiền quà VND. Khi quà có nhiều khoản, phần chênh lệch được ghi vào khoản đầu tiên. Nếu giá mới nhỏ hơn các khoản còn lại, app giữ nguyên dữ liệu và hướng dẫn sửa trong Sổ quà. Form mua của **Sổ quà** dùng cùng quy tắc, nhưng với quà trả bằng ngoại tệ thì điền đúng số tiền và loại tiền đã lưu.

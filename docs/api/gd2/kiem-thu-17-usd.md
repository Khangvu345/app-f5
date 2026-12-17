# Nghiệm thu #17 sau khi ghép thử #66 · Lan Anh · 17/12/2026

Theo [yêu cầu của Khang](https://github.com/Khangvu345/app-f5/issues/17#issuecomment-7811532219) và [phân công 12 ca](https://github.com/Khangvu345/app-f5/issues/20#issuecomment-7811028513).

## Bản chạy

- Bản ghép cục bộ `f5c49696da0a42559e0f49b7fa98e7e3eef9975b` gồm [#57 tại c428998](https://github.com/Khangvu345/app-f5/commit/c428998) và [#66 tại abd6ff6](https://github.com/Khangvu345/app-f5/commit/abd6ff6). Có thể đối chiếu nội dung bằng `git merge-tree --write-tree c428998 abd6ff6`, kết quả `2ba9dd1467811ca622cf3e61084a13d89eeac928`. Hai PR vẫn riêng biệt.
- Docker, Java 25, PostgreSQL 18 tạm, profile `mobile-cloud`, Flyway V13.1–V13.3 và V14, 1.000 sản phẩm và 1.000 vector E5. Dữ liệu hồ sơ giả lập. Log và mã yêu cầu thuộc DB thử. Đơn giá minh họa phiên bản 1 là 0,25 USD đầu vào và 1,50 USD đầu ra trên một triệu token. Đây là giá kiểm thử phép tính, không phải hóa đơn Google.
- Backend chạy `./gradlew --offline --max-workers=2 bootJar test` với PostgreSQL, 96/96 đạt, 0 bỏ qua. Mobile chạy `node node_modules/jest/bin/jest.js --runInBand --testTimeout=90000 'GiftIdeaForm|features/ai-gifts|features/admin'`, 30/30 bài đạt sau khi tăng thời gian chờ riêng trên dòng lệnh cho máy thử. Không đổi cấu hình CI. Kiểm thử mobile dùng Jest, không phải nghiệm thu giao diện trên điện thoại.

## Kết quả theo ca

| Ca | Trạng thái | Bằng chứng |
| --- | --- | --- |
| F01 | Đạt | `suggestions.test.ts` chặn thiếu hồ sơ, dịp, trần giá, trần không dương, sàn âm hoặc vượt trần trước khi gọi API. |
| F02 | Đạt | `suggestions.test.ts` mặc định sàn bằng 0, trần 500.000, bỏ tuổi khi thiếu năm sinh. `GiftSuggestionsPostgresTest` chấp nhận yêu cầu chỉ có dịp và trần giá. |
| D01 | Đạt | `GiftRetrievalTest` giữ 300.000 và 500.000, loại 299.999 và 500.001. |
| D02 | Đạt | `rejectsInvalidCatalogPricesAndRechecksTheBudgetAfterAnAdminEdit` từ chối thiếu giá, null, âm, số lẻ và chuỗi. |
| D03 | Bị chặn một phần | `SourceProductCard.test.tsx` và `returnsOnlyVerifiedSourcesAndGroundsEachReasonRegardlessOfTagOrder` kiểm tra địa chỉ riêng, URL riêng và mở đúng URL. [Danh mục](link-mua-1000.csv) dùng link bán lẻ. Cần nhóm cung cấp link affiliate được duyệt để kiểm tra đúng tiêu chí của #20. |
| D04 | Đạt | `GiftRetrievalTest` và `GiftSuggestionsPostgresTest` loại món thiếu nơi mua, URL không hợp lệ, chưa duyệt hoặc đổi tham số nếu không có địa chỉ. |
| D05 | Đạt | `GiftRetrievalTest` loại tên trống, cho phép thiếu mô tả. `SourceProductCard.test.tsx` hiển thị ảnh thay thế và thử lại khi đổi URL. |
| D06 | Đạt | Khi bật dự phòng, tăng giá 450.000 lên 550.000, yêu cầu mới ở trần 500.000 trả EMPTY và không trừ thêm lượt. |
| R01 | Đạt | `preservesCatalogVersionsFiltersBothEdgesAndReplaysWithoutChargingAgain` giữ mã và phiên bản cũ khi đổi danh mục. Kiểm tra thêm mã và phiên bản top 5 của cả ba lượt R06. |
| R02 | Đạt | `suggestions.test.ts` và `GiftRetrievalTest` kiểm tra thứ tự, thẻ trùng, xung đột với thẻ tránh và giá trị đơn đã xác nhận. |
| R03 | Đạt | `GiftRetrievalTest` loại ID, lý do và dữ kiện tự tạo. `check-r06.mjs` so khớp tên, phiên bản, giá, URL, ảnh, nhóm và lý do với nguồn. |

## Đơn giá và migration

`AiPricingPostgresTest` đổi giá trong lúc chờ, giữ giá cũ cho yêu cầu đang chạy, ghi cả nhật ký dự phòng và gửi lại cùng khóa. Hai lượt lần lượt là 0,0000005001 và 0,000021 USD, tổng 0,0000215001 USD. Khi có token, model chưa có giá cho chi phí NULL và model giá 0 cho chi phí 0. `GiftRetrievalTest` kiểm tra dự phòng chưa gọi Gemini có 0/0 token và dự phòng sau phản hồi sai giữ 31/10 token. `MobileCloudPostgresTest` chỉ dùng outOfOrder cho Flyway mô phỏng chuyển profile sau V14, giữ các kiểm tra dữ liệu cũ.

## Đối chiếu lần chạy đầu

Bản ghép `748606b` của `0412a28` và `abd6ff6` đạt 95/95 bài backend. M12 lần đầu có requestId 1, model `gemini-3.5-flash-lite`, danh mục 1000, 6.448/133 token, 0,0018115000 USD. R06 chưa đạt, chỉ có mã 581 chung ở ba lượt 1–3. Trong R05, lượt 7 gặp HTTP 503 MODEL_UNAVAILABLE, không có số token trả về. Sau khi sửa bước chọn ứng viên ở `c428998`, chạy bộ mới riêng, không trộn kết quả giữa hai bản.


## R06 và M12 · bản ghép f5c4969

Ba tài khoản Premium mới với lịch sử trống, cùng điều kiện sinh nhật, đọc sách, 300.000–500.000 VND, ba khóa mới. SQL xác nhận 3 user_id, 3 idempotency_key, 1 request_fingerprint và 1 phiên bản danh mục. Danh mục 1000 không đổi, 122 mã thỏa điều kiện cứng. Mô hình `gemini-3.5-flash-lite`, nhiệt độ 0, tắt dự phòng. `check-r06.mjs` kiểm tra các phản hồi độc lập và so sánh với JSON nguồn.

| requestId | Mã gợi ý | Top 5 theo thứ tự | Token vào / ra | USD thử | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| 8 | 194–198 | 581, 710, 729, 810, 895 | 3577 / 133 | 0.0010937500 | GENERATED |
| 9 | 214–218 | 581, 710, 729, 810, 895 | 3577 / 133 | 0.0010937500 | GENERATED |
| 10 | 234–238 | 581, 710, 729, 810, 895 | 3577 / 133 | 0.0010937500 | GENERATED |

**R06 đạt 5/5 mã chung** so với yêu cầu tối thiểu 4. Cả ba lượt đều có `fallback_used=false`. Lần kiểm tra này không bảo đảm mọi lần gọi mô hình sau này sẽ có thứ tự giống nhau.

**M12 đạt ở API Gemini thật.** Dùng requestId **8** cho Khang đối chiếu M20. Đầu vào 3577 × 0,25 và đầu ra 133 × 1,50, chia 1.000.000 cho kết quả 0,00109375 USD. Gửi lại cùng khóa trả nguyên phản hồi, chỉ ghi một AI_REQUEST. Đối chiếu log đã ẩn dữ liệu tại [bảng yêu cầu](ai-requests-17.csv). M20 và kiểm tra giao diện Admin do Khang thực hiện. Không truy vấn các mã thử này trên Railway.

Khi chạy R05, requestId 12 trả 503 MODEL_UNAVAILABLE, không nhận được token. Thử lại cùng tình huống với yêu cầu mới 13 thành công. Chưa xác định được nguyên nhân phía nhà cung cấp. Tổng ước tính của bản f5c4969 cho các lượt Gemini 8–21 là 0,01273125 USD theo đơn giá thử.

## R05 · Phiếu chấm độc lập

- **Gemini thật, chưa đủ mẫu.** [28 món](r05-gemini-28.csv) từ các yêu cầu 11 và 13–21. Hồ sơ 10, bạn 23 tuổi tốt nghiệp thích âm nhạc, đã tặng tai nghe, chỉ nhận được sản phẩm 412, trạng thái PARTIAL. Không gọi lại để chọn món khác hoặc bù dữ liệu từ dự phòng.
- **Dự phòng, đủ 30 món để chấm riêng.** Chạy lại toàn bộ 10 tình huống cùng bản ứng dụng khi tắt cấu hình Gemini. Các yêu cầu 22–31 có model catalog-only, AI_NOT_CONFIGURED, 0 token và 0 USD. Kiểm tra mã, thứ hạng, giá, địa chỉ URL, ảnh và phiên bản với danh mục. Phiếu này đo chất lượng truy xuất dự phòng. Không dùng để xác nhận đủ 30 món từ Gemini.


Nhờ nhóm chọn một người không tham gia xây dựng gợi ý chấm [30 món theo 10 tình huống](r05-lan-anh.csv). Chỉ lấy ba vị trí đầu tiên của từng hồ sơ Premium theo [#20](https://github.com/Khangvu345/app-f5/issues/20). Hồ sơ 10 dùng thẻ tránh tai nghe và ghi chú đã tặng tai nghe vì lịch sử nằm trên thiết bị. Chưa kiểm tra luồng đọc SQLite trong ca API này.

Ghi điểm và lý do cho từng dòng trước khi xem tỷ lệ chung. Mức 1 trái nhu cầu, 2 ít liên quan, 3 hợp dịp và có một căn cứ cá nhân, 4 khớp nhiều tiêu chí, 5 rất phù hợp và có lý do cụ thể. Gửi lại phiếu đã điền cho Khang ở #17. R05 còn chờ chấm đủ 30 món và ít nhất 24 món đạt từ 3 điểm. Sai nguồn hoặc giá phải báo riêng. Không đổi sản phẩm sau khi chấm.

# Nghiệm thu AI GĐ2 · Lan Anh · 16/12/2026

Bản ghép [2211bfc](https://github.com/Khangvu345/app-f5/commit/2211bfc57d41563b745e47c1d6ad8b829b9680bf) kết hợp #17 tại `e933514` với `nghiem-thu-gd2` tại `4d0b17d`. [PR #57](https://github.com/Khangvu345/app-f5/pull/57) giữ luồng xử lý kết quả của [#62](https://github.com/Khangvu345/app-f5/pull/62) và hạn mức của [#56](https://github.com/Khangvu345/app-f5/pull/56). [PR #63](https://github.com/Khangvu345/app-f5/pull/63) sửa tách tài khoản ở nhánh riêng.

## Kết quả theo [phân công #20](../../../backend/ai-docs/issues/20.md)

Các kết quả dưới đây ghi rõ tầng kiểm thử. Chỉ nhóm nghiệm thu mới có đủ dữ liệu để chốt toàn bộ 30 ca. Các bài API dùng máy chủ Spring thật, PostgreSQL tạm và xếp hạng dự phòng. Riêng R06 và phần API của G07 đã chạy thêm với Gemini thật. Các bài giao diện dùng phản hồi giả lập.

| Ca | Kết quả | Bằng chứng từ bản ghép |
| --- | --- | --- |
| F01 | Đạt tự động | Thiếu người, dịp hoặc trần, giá âm, trần 0, sàn lớn hơn trần đều bị chặn. Form không gọi API khi giá sai. Backend từ chối dữ liệu sai trước khi ghi lượt. |
| F02 | Đạt tự động | Trần 500.000, bỏ trống sàn cho ra 0. Không gửi tuổi nếu thiếu năm sinh. Có thể bỏ toàn bộ thẻ. |
| D01 | Đạt tự động | Khoảng 300.000–500.000 nhận cả hai biên, loại 299.999 và 500.001. |
| D02 | Đạt tự động | Từ chối giá thiếu, null, âm, số thập phân và chuỗi. Danh mục vẫn rỗng sau năm lần thử. |
| D03 | Đã đối chiếu [1.000 link mua trực tiếp](link-mua-1000.csv). Chờ thử trên điện thoại. | API phân biệt chỉ có địa chỉ và chỉ có URL được duyệt. Cả 1.000 trang khớp sản phẩm, 48 báo hết hàng. Lan Anh dùng link bán lẻ. Tiêu chí affiliate gốc của #20 chưa được kiểm tra. |
| D04 | Đạt tự động | Loại món thiếu cả hai cách mua, URL sai, URL giả và URL bị đổi tham số nếu không có địa chỉ hợp lệ. |
| D05 | Đạt tự động | Tên trống bị loại. Thiếu mô tả vẫn có kết quả. Ảnh thiếu hoặc lỗi dùng hình thay thế và thử lại khi thay URL. |
| D06 | Đạt tự động | Sau khi đổi giá 450.000 lên 550.000, yêu cầu mới ở trần 500.000 trả EMPTY, không tiêu thêm lượt. Gửi lại cùng khóa giữ kết quả gốc. |
| R01 | Đạt tự động | Mã và phiên bản nguồn giữ nguyên theo phiên bản danh mục. Mở lại yêu cầu cũ sau khi sửa giá vẫn đúng giá đã lưu. |
| R02 | Đạt tự động | Đảo thứ tự, thêm trùng, bỏ thẻ, ưu tiên tránh, dùng giá trị chính đã xác nhận. Thử cả thẻ Unicode dạng tổ hợp. |
| R03 | Đạt tự động | Đối chiếu tên, giá, nơi mua, ảnh và lý do với nguồn trong hai lượt. Mã lạ bị loại, món gần phù hợp không được gán sở thích sai. |
| R06 | Đạt | Ba lượt độc lập có 5/5 mã chung, cùng 122 nguồn sau lọc. |

Bằng chứng nằm trong [kiểm thử API](../../../backend/src/test/java/com/example/backend/GiftSuggestionsPostgresTest.java), [bộ lọc](../../../backend/src/test/java/com/example/backend/ai/GiftRetrievalTest.java), [form](../../../mobile/src/features/ai-gifts/components/ProductSearch.test.tsx), [tiêu chí](../../../mobile/src/features/ai-gifts/services/suggestions.test.ts) và [thẻ nguồn](../../../mobile/src/features/ai-gifts/components/SourceProductCard.test.tsx).

## Sáu mốc tích hợp

| Mốc | Đã kiểm tra | Còn thiếu |
| --- | --- | --- |
| G05 | [SQLite và lịch nhắc](../../../mobile/src/services/storage/local-storage.integration.test.ts) xử lý đổi ngày, hủy lịch và khôi phục lịch hoãn khi bị ngắt. | Cần nhận thông báo thật, ghi mã và giờ thực tế sau đổi ngày, tắt và xóa mốc trên bản ghép. |
| G06 | Ca G06 mới tạo người, sinh nhật, lịch nhắc và ý tưởng khi là Khách. Liên kết Free, chọn, mua hai lần cùng thao tác, tặng và mở lại. Lịch giữ nguyên mã, chi theo dịp và năm đều 450.000 đồng, mỗi loại dùng thử chỉ tăng một lần. | SQLite thật, bộ lập lịch giả lập. Cần quay lại luồng trên thiết bị mất mạng rồi đăng nhập, đối chiếu lưu lượng mạng. |
| G07 | Đạt phần API với Gemini thật, giao diện đã kiểm tra bằng giả lập. | Cần đối chiếu trên điện thoại và xác nhận đơn giá. |
| G11 | Bảng này, SHA, liên kết PR, cách chạy lại và phạm vi mô phỏng. | Cần kết quả cuối từ từng người trên cùng bản ghép. |
| G16 | Form chuyển lời nhắn riêng cho AI, bỏ tên, ID, ngày sinh và ghi chú hồ sơ. [Lần chạy Redmi trước](../../../backend/ai-docs/issues/17.md) kiểm cả log và Admin. | Đối chiếu lại log và Admin trên bản ghép với hai chuỗi giả khác nhau. |
| G17 | Bỏ thẻ vẫn giữ hồ sơ, hủy giữ form, bỏ kết quả đến muộn, retry giữ khóa, danh sách mới đổi khóa. [Kiểm thử #18](../../../mobile/src/services/storage/local-storage.integration.test.ts) kiểm tra lưu một lần và xác nhận mâu thuẫn. | Cần đối chiếu giao diện cuối trên thiết bị. |

## Gemini thật trên bản ghép 2211bfc

Ngày 16/12/2026, JAR chạy trong Docker với PostgreSQL 18 tạm. Google trả HTTP 404 cho gemini-2.5-flash với key thử, yêu cầu 1 thất bại và còn đủ 10 lượt. Chuyển sang gemini-3.5-flash-lite, nhiệt độ 0, tắt dự phòng. Không có bản ghi AI_FALLBACK.

Ba tài khoản Premium mới có cùng hồ sơ thử và lịch sử trống, mỗi tài khoản có 10 lượt. Danh mục 1000, Bạn bè, Sinh nhật, đọc sách, 300.000–500.000 đồng. Ba khóa khác nhau, cùng dấu vân tay yêu cầu. Cả ba tập sau lọc có cùng MD5 01161fd55b9d3c71e2875e4b2cc23421 khi ghép các cặp mã/phiên bản tăng theo mã, ngăn bằng dấu phẩy.

| requestId | suggestionId | Mã sản phẩm theo thứ tự | Số nguồn | Token vào / ra | Lượt còn |
| --- | --- | --- | --- | --- | --- |
| 2 | 1–5 | 4, 96, 234, 290, 345 | 122 | 2483 / 90 | 9 |
| 3 | 123–127 | 4, 96, 234, 290, 345 | 122 | 2483 / 90 | 9 |
| 4 | 245–249 | 4, 96, 234, 290, 345 | 122 | 2483 / 90 | 9 |
| 5 | 367–371 | 4, 96, 290, 345, 416 | 91 | 2406 / 130 | 8 |

Cả bốn lượt có trạng thái GENERATED. Công cụ check-r06.mjs xác nhận cả 15 gợi ý đầu khớp nguồn và có 5 mã chung, ngưỡng đạt là 4. Gửi lại khóa của yêu cầu 4 trả đúng mã và danh sách cũ, còn 9 lượt. Hạ trần xuống 450.000 đồng với khóa mới tạo yêu cầu 5. Backend ghi cost_cents bằng 0 do chưa cấu hình đơn giá. Chưa xác minh phí Google. Các mã chỉ thuộc DB tạm. Khi kiểm tra G07–G09 cùng nhóm cần tạo yêu cầu chung trên môi trường tích hợp.

## Bàn giao liên nhóm

| Phụ trách | Mốc và tài liệu | Trạng thái bằng chứng |
| --- | --- | --- |
| Lan Anh | 12 ca và 6 mốc ở trên | Đã phân biệt kết quả tự động với kiểm tra thật. |
| Khánh | 11 ca F03–04, H01–05, L01–04 và G03, G08, G18. [Bàn giao #18](../../../backend/ai-docs/issues/18.md) | Có test SQLite và API. Chờ lưu ngoại tuyến và phản hồi thật cùng requestId với G07. |
| Khang | 7 ca F05, R04–05, A01–04 và G01, G09–10, G12–15. [Bàn giao #19](../../../backend/ai-docs/issues/19.md) | Có kiểm tra quyền, giá và hạn mức. Cần đối chiếu Admin với G07 và 30 đánh giá độc lập cho R05. |
| Lan | G02, [PR #60](https://github.com/Khangvu345/app-f5/pull/60) | Chờ số lượt Khách, đăng nhập và mở lại trên bản ghép. |
| Thương | G04, [PR #61](https://github.com/Khangvu345/app-f5/pull/61) | Chờ xác nhận xuất, xóa đúng tài khoản và thực chi không đổi khi lưu ý tưởng. |

## Cách xác minh phần còn lại

1. Dùng [hướng dẫn UC-14](uc14.md) trên PostgreSQL thử mới. Nạp bộ mẫu đúng thứ tự, phiên bản 1000. Với G07 và R06, cấu hình `GEMINI_API_KEY`, `GEMINI_MODEL` và đơn giá của model ở môi trường backend, tắt `GIFT_AI_ALLOW_FALLBACK`. Không đưa khóa hay thông tin cá nhân vào bằng chứng.
2. Dùng tài khoản thử Premium với 5 món/lượt. Chọn Bạn bè, Sinh nhật, đọc sách, 300.000–500.000 đồng. Để trống các tiêu chí khác. Ghi SHA, phiên bản nguồn, model, nhiệt độ 0, hạn mức trước và sau. Với G07 sửa một tiêu chí để kiểm tra mã mới. Chuyển cùng requestId gốc cho Khánh và Khang đối chiếu.
3. Với R06, khôi phục cùng hồ sơ và lịch sử trước mỗi lượt. Dùng ba khóa mới, không dùng bộ nhớ đệm. Lưu ba phản hồi gốc của POST /ai/suggestions trước khi mobile sắp xếp lại. Kiểm tra log để xác nhận ba lượt model thật và cùng tập nguồn qua lọc. Từ gốc repo chạy `node docs/api/gd2/check-r06.mjs lan1.json lan2.json lan3.json`.
4. [Công cụ R06](check-r06.mjs) chỉ áp dụng cho bộ mẫu nguyên bản có ID 1–1000, phiên bản sản phẩm 1. Công cụ so từng món với nguồn, loại phản hồi có cảnh báo, phát hiện trùng ID và yêu cầu ít nhất bốn mã chung trong cả ba top 5. Đã thử bằng dữ liệu giả với bốn tình huống gồm đủ bốn mã, chỉ ba mã chung, sai giá và có cảnh báo. Không dùng dữ liệu giả để điền kết quả thực tế.
5. Chạy ca đổi giá sau R06 để tránh thay đổi phiên bản danh mục giữa ba lần. Thử lại khóa cũ và gửi mới với khóa khác. Giữ phản hồi cũ để so sánh. Không ghi token hay email thật vào báo cáo.

## Kiểm tra lại bản ghép `2211bfc`

- Backend dùng JDK 25, Gradle 9.7.0 và PostgreSQL 18 tạm cách ly mạng. Chạy `gradle --offline --no-daemon --max-workers=2 openApiValidate openApiGenerate generateMobileApi test bootJar` với hai biến kiểm thử PostgreSQL theo README. JUnit đạt 78/78 trong 17 bộ, không bỏ qua. Đã tạo JAR.
- Mobile dùng Node 24.14.0. Đối chiếu 275 tệp của bản sao LF với commit. TypeScript, ESLint và Prettier đạt. Chạy `node node_modules/jest/bin/jest.js --runInBand --silent` đạt 270/270 trong 47 bộ. Kiểm tra nhanh công cụ R06 bằng bốn tình huống giả lập đạt 4/4.
- 11/12 ca của Lan Anh đạt ở tầng tự động hoặc API sau khi bổ sung R06. D03 còn thiếu liên kết affiliate thật. G05–G07, G11, G16 và G17 được ghi riêng ở bảng phía trên.

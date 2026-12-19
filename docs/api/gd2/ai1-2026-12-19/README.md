# GiftMate · Lan Anh · Nghiệm thu 19/12/2026

[AI1 trên Sites](https://giftmate-ai-gd2-k345.cheerywombat8.chatgpt.site/#task-AI1) · [Issue 20](https://github.com/Khangvu345/app-f5/issues/20) · [Mã mobile 5321095](https://github.com/Khangvu345/app-f5/commit/5321095b57b69223b249863ce2bf5f93bc4ba331)

**Kết quả trên Redmi** · [APK và thông báo](#redmi) · [Hai lượt Gemini 29 và 30](#gemini) · [Hạn mức cuối](FinalQuota.png)

[PR #70](https://github.com/Khangvu345/app-f5/pull/70) đã gộp vào bản 5321095. [CI trên đầu PR 2f7a835](https://github.com/Khangvu345/app-f5/actions/runs/50404922474) đạt. Cấu hình build QA riêng được ghi ở cuối báo cáo.

## Đối chiếu Sites

LA1, LA2 xong. AI1 đang làm. 12/12 ca gán Lan Anh đã có bằng chứng đạt (F01–02, D01–06, R01–03, R06). Bảng nhóm ghi 29/30. R05 do Khang phụ trách, cần người độc lập chấm 30 món và ít nhất 24 món đạt từ 3/5. Không suy diễn điểm từ kết quả API.

## Đối chiếu API riêng, lượt 27 và 28

API giftmate-api-production.up.railway.app/api/v1, nhánh Resend dbb486a5efe7de06eae68641b3c8e75f91df08c0 làm mốc đối chiếu. Dữ liệu giả, tài khoản Free. [JSON đã lọc](live.json). Tiêu chí Bạn bè, Sinh nhật, đọc sách.

| Lần | Ngân sách VND | requestId | suggestionId | Còn lại |
|---|---|---|---|---|
| Gửi | 300.000–500.000 | 27 | 1081, 1082, 1083 | 1/2 |
| Gửi lại cùng khóa | 300.000–500.000 | 27 | 1081, 1082, 1083 | 1/2 |
| Đổi mức tối đa | 300.000–400.000 | 28 | 1101, 1102, 1103 | 0/2 |

G07 và phần retry của G17 đạt ở API. Cả hai trả GENERATED, catalogVersion 3000. Không thấy cảnh báo dự phòng. Sáu mục đều có lý do, đúng ngân sách và khớp tên, giá với dữ liệu nguồn đối chiếu. Cả hai lần cùng sản phẩm 581, 710, 729 vì giá 335.000, 320.000, 358.000 đều nằm trong hai khoảng. Lịch sử có đúng 28 và 27, chi tiết khớp ID. Đã dọn tài khoản tạm (HTTP 204) sau khi kiểm tra. API người dùng không trả tên model. Không dùng các ID đã dọn để thử lưu quà.

## Đối chiếu lại bằng chứng có sẵn

- [R06](r06.txt) chạy lại check-r06.mjs với ba phản hồi 18/12, danh mục 1000. Cùng 5 mã 581, 710, 810, 895, 531. Chưa chạy R06 Premium ba lần trên danh mục 3000.
- Báo cáo JUnit backend lưu từ lần kiểm tra trước, 121/121 đạt, không bỏ qua. Đây là lần đọc lại báo cáo.

## Mobile tự động, mã 5321095

Jest trên Windows ngày 19/12, 52/52 bộ, 289/289 bài đạt. [Danh sách rút gọn](mobile-tests.json) theo thứ tự Jest, chỉ số tính từ 0. Đây là kiểm thử logic, SQLite và API mô phỏng, không tính là thông báo thật.

| Mốc | Kết quả đã kiểm tra | Chỉ số |
|---|---|---|
| G05 | Đặt, hủy, khôi phục lịch và xử lý lỗi cấp quyền | 17, 120–141 |
| G06 | Tạo ngoại tuyến, giữ liên kết qua thay đổi ngày và nâng Khách lên Free, mua rồi tặng chỉ tính một khoản | 14–15 |
| G16 | Chỉ gửi trường được phép và lời nhắn AI, loại tên, ngày sinh, ID và ghi chú riêng | 143, 182 |
| G17 | Bỏ chip giữ hồ sơ, hủy giữ form, bỏ phản hồi muộn, gửi lại giữ khóa, thao tác mới đổi khóa | 144–147, 184 |

Mạng hệ thống trên Redmi giữ nguyên theo lựa chọn của Lan Anh. G06 mất mạng chỉ thử trong môi trường kiểm thử.


<a id='redmi'></a>

## APK độc lập trên Redmi 2201117TG, Android 13

Múi giờ Việt Nam. Mã mobile 5321095. Bản QA riêng com.giftmate.qa19, arm64-v8a, ký thử, kết nối Railway. Không ghi đè ứng dụng chính. Giữ tài khoản thử QA19 để đối chiếu hai lượt. Không đưa thông tin đăng nhập vào tệp bàn giao.

| Mốc | Kết luận | Bằng chứng |
|---|---|---|
| G05 | Đạt trên Redmi. Đổi ngày, tắt nhắc, xóa một mốc và kiểm tra không trùng | [Lịch hệ thống](alarms.txt), [trước](TwoRules.png), [sau](OneRule.png) |
| G06 | Đạt trên máy với mạng bật. Phần offline đạt trong bộ test | [Hồ sơ](Saved.png), [sự kiện](Event.png), [Free](Free.png), [ý tưởng](Collection.png), [đã chọn](Selected.png), [đã mua](Purchased.png), [đã tặng](Given.png), [tổng chi](PaidOnce.png) |
| G07 | Đạt trên máy với Gemini thật. Gửi hai khoảng ngân sách khác nhau tạo hai mã riêng | [Dịp](Occasion.png), [form](Form.png), [đổi mức](Change.png), [lịch sử API](device-history.json), [hết lượt](FinalQuota.png) |
| G16 | Không thấy ghi chú riêng ở chi tiết API hoặc bản ghi yêu cầu. Chưa kiểm tra trực tiếp màn Admin lần này | [Hồ sơ](Detail.png), [lời nhắn](Form.png), [hồ sơ sau khi gửi](AfterEdit.png) |
| G17 | Bỏ chip trên APK giữ sở thích cũ. Retry đạt qua API. Hủy và phản hồi muộn đạt trong Jest | [Bỏ chip](Chip.png), [sau khi gửi](AfterEdit.png), [bài test](mobile-tests.json) |
| G11 | Đã tổng hợp phần Lan Anh. Chưa chốt bàn giao chung 30/30 | Còn R05, đối chiếu Admin và phần lưu lặp offline, phản hồi của nhóm |

### G05 và G06

Ngày sinh thiếu năm bị chặn. Sau khi bổ sung năm, tạo được hồ sơ Bạn bè. Tạo sự kiện 20/12, đặt nhắc trước một ngày lúc 13:05. Đổi ngày 20 → 21 → 20/12 làm lịch Android đổi 7706562 → 77c6b4a → e90efb8, thời điểm dời đúng 86.400 giây rồi trở lại. Android ghi một lần notification_enqueue lúc 13:05:00.113 ngày 19/12/2026. Mã thông báo giftmate-giftmate-profile-1.db-1-1-1-2026-12-19T06:05:00.000Z. Tắt nhắc hết lịch chờ. Bật lại hai mốc, xóa mốc trước một ngày làm số lịch chờ giảm từ 5 xuống 3, giữ đúng ngày cho 2026–2028. Tắt lần cuối lúc kiểm tra 13:23:48, không còn lịch chờ.

Sau đăng nhập Free vẫn còn hồ sơ và sự kiện. Lưu một lần gợi ý 1112, bộ sưu tập có một ý tưởng. Giá ước tính 335.000 đồng. Nhập giá mua thực tế 330.000 đồng, [ngân sách](Budget.png) 500.000 đồng còn 170.000 đồng. Đánh dấu Đã tặng cùng giá, tổng chi vẫn 330.000 đồng (66%). Điểm cần rà soát trên giao diện là tab Đã mua vẫn hiện dòng mô tả giá ước tính dù thẻ đã ghi Thực tế.

<a id='gemini'></a>

### G07 và G16

Gemini thật, model gemini-3.5-flash-lite, danh mục 3000, gói Free tối đa 3 món. Quan hệ Bạn bè, Sinh nhật, Đọc sách. Trước khi gửi còn 2/2 lượt, sau hai lượt còn 0/2. Bảng dưới kết hợp chi tiết API với đối chiếu chỉ đọc ai_requests trên Railway.

| Giờ gửi | Khoảng VND | requestId | suggestionId đầu từ API | Token vào / ra |
|---|---|---|---|---|
| 13:11:08 | 300.000–500.000 | 29 | 1112, 1113, 1114 | 3874 / 81 |
| 13:12:12 | 300.000–400.000 | 30 | 1132, 1133, 1134 | 2266 / 81 |

[Ảnh lượt 1](First.png) hiển thị sách Khi thế giới chao nghiêng. Lượt 2 app ưu tiên món chưa xem, lấy thêm [ứng viên](candidates.json). Mã thực tế trên màn hình là [1134](Second.png), [1135](SecondEnd.png), [1136](Third.png), lần lượt 320.000, 358.000, 368.000 đồng. Số thứ tự hiển thị 3, 1, 2 do dùng vị trí từng trang. Cần rà lại cách đánh số.

Dùng QA_PRIVATE_19 trong hồ sơ và QA_AI_19 trong form AI. Cả hai bản ghi ai_requests không chứa chuỗi riêng. Hai cột budget_min và budget_max là NULL, additional_instruction không khớp lời nhắn. Chỉ xác nhận dữ liệu nhập từ màn hình và kết quả, chưa xác nhận lời nhắn đã tới model. Báo cáo JUnit cũ có exposesOnlyOperationalFieldsInAdminLogs và acceptsOnlySelectedCriteriaWithoutPersonalIdentifiers. Chưa kiểm tra trực tiếp toàn bộ log và giao diện Admin trên bản này.

### Sự cố build và phạm vi chạy lại

Windows vượt giới hạn đường dẫn C++, đã dùng -DCMAKE_OBJECT_PATH_MAX=245. APK đầu tiên tự thoát với lỗi Cannot find native module ExpoSQLite. Bản QA chạy được sau khi build với -Pexpo.sqlite.useSQLCipher=false để chọn biên dịch SQLite từ nguồn, tắt minify và shrink tài nguyên. Chưa tách riêng ảnh hưởng từng tùy chọn. Các điều chỉnh chỉ nằm trong thư mục QA, chưa sửa cấu hình phát hành của repo. [SHA-256 APK](apk.sha256). Không kết luận bản release mặc định đã hết lỗi.

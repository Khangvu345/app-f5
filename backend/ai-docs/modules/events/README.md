# Sự kiện và lịch

Module quản lý sự kiện, người nhận của từng dịp, lịch tháng và các dịp sắp tới trên SQLite của hồ sơ đang mở. Bắt đầu từ [code sự kiện trên mobile](../../../../mobile/src/features/events/) và [hồ sơ issue #12](../../issues/12.md).

## Hiện trạng

- `createEvent` gọi `guardedCreateEvent` để ghi sự kiện, ít nhất một người nhận gồm người nhận chính, và các lần diễn ra trong cùng giao dịch. Khách có 3 lượt tạo sự kiện thành công trên mỗi bản cài.
- Lịch tháng và danh sách dịp sắp tới đọc `event_occurrences`. `local_date` là ngày dương lịch theo dạng `YYYY-MM-DD`. Quy tắc lịch hỗ trợ dịp một lần hoặc lặp hằng năm, ngày âm và ngày dương, cùng chính sách `FEB28`, `MAR01` hoặc `SKIP` cho ngày 29/2.
- Khi truy vấn một khoảng ngày, tạo các lần diễn ra còn thiếu trong những năm dương lịch cần đọc, theo ngày bắt đầu và kết thúc của dịp. Mở lại cùng khoảng giữ nguyên bản ghi đã có và các lần đã bỏ qua.
- Khi dời ngày hoặc xóa dịp, module yêu cầu [module nhắc nhở](../notifications/README.md) đối soát các lịch trên thiết bị.
- Hôm nay lấy tổng VND theo năm kể cả khi lịch trống. Chi tiết sự kiện lấy tổng VND theo ID của lần diễn ra đang mở. Hai màn hình dùng trạng thái cảnh báo của dịch vụ ngân sách và mời Khách đăng nhập ở phần ngân sách. [Tích hợp ngân sách GĐ1](../../../../docs/api/ngan-sach.md#tích-hợp-gđ1)
- Từ [#78](../../issues/78.md), chế độ **Danh sách** của màn Lịch đọc riêng từ hôm nay đến hết năm sau, sắp gần đến xa, không theo tháng đang xem. Mỗi lần **Xem thêm** tải thêm một năm, tối đa 10 năm.
- Từ [#78](../../issues/78.md), tạo sự kiện không lặp phải từ hôm nay trở đi theo giờ Việt Nam. Ngày âm được quy đổi sang ngày dương trước khi so. `validateNewEventDraft` chạy ở biểu mẫu và trong `createEvent`, trước `guardedCreateEvent`, nên ngày bị chặn không trừ lượt Khách. Khi sửa, `validateEventUpdate` và `updateEvent` chặn dời dịp một lần về ngày đã qua. Giữ nguyên ngày cũ thì vẫn sửa được thông tin khác.

## Quyết định dùng cho các issue sau

- SQLite giữ ID dưới dạng số nguyên 64 bit. Biên TypeScript và JSON giữ nguyên ID dạng chuỗi thập phân. Khi người dùng chọn một lần diễn ra, truyền ID của lần đó cho quà, khoản chi và ngân sách.
- Khi dời ngày của lần diễn ra có quà hoặc ngân sách, giữ `occurrence_id` để khóa ngoại vẫn trỏ đúng. Gọi lại thao tác tạo với cùng mã trả lại ID sự kiện đã tạo. Việc sinh các lần lặp hoặc sửa ngày giữ nguyên số lượt đã dùng.
- Khi sửa quy tắc lặp, tính lại cả các năm tương lai đã có lần diễn ra để giữ đúng ID lúc dời ngày.
- Bàn giao cho #14, #15 và #16 qua [fixture sự kiện](../../../../mobile/src/services/storage/__fixtures__/event-12.ts), gồm `event_id`, `occurrence_id`, `local_date` và `timezone`. Đối chiếu schema trong [README SQLite](../../../src/main/resources/db/setup/README-local.md) và cách dùng chung trong [tài liệu lưu trữ cục bộ](../../../../docs/api/local-storage.md).

## Kiểm chứng

- [Test quy đổi lịch](../../../../mobile/src/features/events/utils/occurrences.test.ts) bao phủ lịch âm, lịch dương và năm không nhuận.
- [Test tích hợp SQLite](../../../../mobile/src/services/storage/local-storage.integration.test.ts) kiểm tra tạo sự kiện với hai người nhận, ID 64 bit, lượt khách và liên kết quà, ngân sách sau khi dời ngày. Kết quả thiết bị và ca còn chờ được ghi trong [issue #12](../../issues/12.md#tiếp-việc).

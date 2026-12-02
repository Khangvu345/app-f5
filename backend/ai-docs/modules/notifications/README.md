# Nhắc nhở trên thiết bị

Module đặt, đổi và hủy thông báo cục bộ bằng `expo-notifications` và SQLite. Bắt đầu từ [API nhắc nhở](../../../../mobile/src/features/notifications/api/reminders.api.ts), [bộ đặt lịch](../../../../mobile/src/features/notifications/api/notification.scheduler.ts) và [hồ sơ issue #15](../../issues/15.md).

## Hiện trạng

- `reminder_rules` lưu quy tắc theo cặp `(event_id, days_before)` và hỗ trợ các mốc 14, 7, 3, 1 và 0 ngày. `notification_schedules` lưu trạng thái và mã lịch hệ điều hành theo cặp `(occurrence_id, days_before)`. Thời điểm nhắc dựa trên ngày dương lịch và múi giờ từ [module sự kiện](../events/README.md).
- Khách có 3 lượt cho mỗi bản cài. Một quy tắc chỉ ghi lượt ở lần đầu hệ điều hành nhận lịch hợp lệ, kể cả khi quy tắc chạy qua nhiều lần diễn ra. Việc lưu cấu hình, đổi giờ hoặc bật lại quy tắc đã tính giữ nguyên lượt.
- Khi sửa ngày, tắt hoặc xóa mốc và xóa sự kiện, module dùng mã lịch đã lưu để hủy lịch cũ. Khi mở app hoặc quay lại từ nền, module thử phục hồi các thao tác đang chờ và đối soát lịch của hồ sơ hiện tại.
- Khi hoãn, SQLite lưu mã và giờ thay thế trước khi gọi hệ điều hành. Khi bị ngắt, đối soát tiếp tục với cùng mã để kết thúc thao tác và tránh tạo lịch dư. Lịch cũ được hủy trước khi đặt lịch thay thế. Nếu thiết bị từ chối rõ ràng, app thử phục hồi lịch cũ còn ở tương lai. [Hợp đồng nhắc nhở](../../../../docs/api/local-storage.md#nhắc-nhở-trên-thiết-bị-15)

## Quyết định dùng cho các issue sau

- Giữ mã thao tác ổn định để tra lịch đã có trước khi đặt lại. Lượt đang chờ giữ chỗ cho đến khi lịch được xác nhận hoặc hệ điều hành xác nhận lịch đã vắng mặt. Xem hợp đồng `ReminderScheduler` trong [tài liệu lưu trữ cục bộ](../../../../docs/api/local-storage.md).
- Expo Go Android dùng kênh thông báo mặc định vì bản chạy trên thiết bị đã gặp lỗi khi tạo kênh riêng. Bản Android cài riêng dùng kênh nhắc của ứng dụng.
- Khi tích hợp xóa tài khoản email với [issue #13](../../issues/13.md), dọn các lịch gắn với hồ sơ tương ứng sau khi server xác nhận xóa. Kiểm tra riêng luồng chuyển từ Khách sang Free trên thiết bị.

## Kiểm chứng

- [Test API nhắc nhở](../../../../mobile/src/features/notifications/api/reminders.api.test.ts), [test bộ đặt lịch](../../../../mobile/src/features/notifications/api/notification.scheduler.test.ts) và [test tích hợp SQLite](../../../../mobile/src/services/storage/local-storage.integration.test.ts) kiểm tra đặt lịch giả lập, xử lý lượt chờ và đổi giờ.
- Android với Expo Go đã lưu thành công và [bộ đếm Khách ghi nhận 1/3](../../../../docs/screenshots/gd1/luot-dung-thu.png). Ca nhận thông báo đến giờ, đổi hoặc hủy lịch trên thiết bị và các ca theo tài khoản còn theo dõi trong [issue #15](../../issues/15.md#tiếp-việc).

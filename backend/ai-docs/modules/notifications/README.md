# Nhắc nhở trên thiết bị

Module đặt, đổi và hủy thông báo cục bộ bằng `expo-notifications` và SQLite. Bắt đầu từ [API nhắc nhở](../../../../mobile/src/features/notifications/api/reminders.api.ts), [bộ đặt lịch](../../../../mobile/src/features/notifications/api/notification.scheduler.ts) và [hồ sơ issue #15](../../issues/15.md).

## Hiện trạng

- Với [cảnh báo ngân sách](../../issues/81.md), [lớp ghi chi](../../../../mobile/src/services/storage/budget-alerts.ts) đối chiếu kết quả ngân sách trước và sau khi lưu. Từng hồ sơ SQLite ghi trạng thái trong `app_settings_local` theo năm hoặc ID lần diễn ra và tiền tệ. Nếu chi tăng qua hai mốc một lần thì chỉ báo vượt cho ngân sách đó. Chi giảm sẽ cập nhật lại mức để lần tăng tiếp theo có thể báo.
- [Expo](../../../../mobile/src/features/notifications/api/budget-notification.ts) gửi ngay trên thiết bị khi đã có quyền và bật nhắc nhở chung. Android dùng kênh `budget-alerts` trên bản cài riêng. Chế độ riêng tư ẩn số tiền và kỳ. Nếu bị từ chối quyền hoặc hệ điều hành lỗi, khoản chi vẫn được lưu và ứng dụng không phát bù khi khởi động lại.

- `reminder_rules` lưu quy tắc theo cặp `(event_id, days_before)` và hỗ trợ các mốc 14, 7, 3, 1 và 0 ngày. `notification_schedules` lưu trạng thái và mã lịch hệ điều hành theo cặp `(occurrence_id, days_before)`. Thời điểm nhắc dựa trên ngày dương lịch và múi giờ từ [module sự kiện](../events/README.md).
- Khách có 3 lượt cho mỗi bản cài. Một quy tắc chỉ ghi lượt ở lần đầu hệ điều hành nhận lịch hợp lệ, kể cả khi quy tắc chạy qua nhiều lần diễn ra. Việc lưu cấu hình, đổi giờ hoặc bật lại quy tắc đã tính giữ nguyên lượt.
- Khi sửa ngày, tắt hoặc xóa mốc và xóa sự kiện, module dùng mã lịch đã lưu để hủy lịch cũ. Khi mở app hoặc quay lại từ nền, module thử phục hồi các thao tác đang chờ và đối soát lịch của hồ sơ hiện tại. Khi Android mở app, lịch tương lai còn hiệu lực được đăng ký lại bằng mã cũ ở các hồ sơ trên máy. Lịch đã xác nhận giữ nguyên thời điểm, kể cả khi đang hoãn, và không dùng thêm lượt Khách.
- Khi hoãn nhắc, SQLite v3 lưu `pending_snooze_id` và `pending_snooze_at` trước khi gọi hệ điều hành. Hủy lịch cũ trước khi đặt lịch hoãn. Nếu app bị ngắt, lần đối soát tiếp theo dùng lại mã lịch hoãn và giữ nguyên lượt Khách.
- Tùy chọn ẩn tên dịp trong thông báo mới lưu trong `app_settings_local` của từng hồ sơ. Hồ sơ đã lưu tùy chọn riêng tiếp tục dùng giá trị đó. Hồ sơ chưa lưu mặc định ẩn tên dịp, kể cả khi bản cài cũ từng dùng tùy chọn chung. Màn hình cài đặt nhắc đọc và ghi tùy chọn này. Module áp dụng giá trị của hồ sơ khi đặt lịch mới hoặc hoãn lịch.

## Quyết định dùng cho các issue sau

- Giữ mã thao tác ổn định để tra lịch đã có trước khi đặt lại. Lượt đang chờ giữ chỗ cho đến khi lịch được xác nhận hoặc hệ điều hành xác nhận lịch đã vắng mặt. Xem hợp đồng `ReminderScheduler` trong [tài liệu lưu trữ cục bộ](../../../../docs/api/local-storage.md).
- Expo Go Android dùng kênh thông báo mặc định vì bản chạy trên thiết bị đã gặp lỗi khi tạo kênh riêng. Bản Android cài riêng dùng kênh nhắc của ứng dụng.
- Sau khi server xác nhận xóa tài khoản email, mobile hủy các lịch của hồ sơ tương ứng trước khi xóa file SQLite. Luồng mở lại app có thể thử tiếp nếu việc hủy lịch bị gián đoạn. [Kiểm tra xóa trên thiết bị](../../issues/13.md#phạm-vi-hiện-tại-và-phần-fe-tiếp-nhận)

## Kiểm chứng

- [Test API nhắc nhở](../../../../mobile/src/features/notifications/api/reminders.api.test.ts), [test bộ đặt lịch](../../../../mobile/src/features/notifications/api/notification.scheduler.test.ts) và [test tích hợp SQLite](../../../../mobile/src/services/storage/local-storage.integration.test.ts) kiểm tra đặt lịch giả lập, xử lý lượt chờ và đổi giờ.
- Android với Expo Go đã lưu thành công và [bộ đếm Khách ghi nhận 1/3](../../../../docs/screenshots/gd1/luot-dung-thu.png). Ca nhận thông báo đến giờ, đổi hoặc hủy lịch trên thiết bị và các ca theo tài khoản còn theo dõi trong [issue #15](../../issues/15.md#tiếp-việc).

## Đồng bộ quyền riêng tư và quyền hệ điều hành · 20/12/2026

- Khi người dùng thay đổi chế độ riêng tư, module đồng bộ lại cả thông báo đã được lên lịch và thông báo tạo mới. Lịch cũ được hủy và đăng ký lại theo nội dung riêng tư hiện tại của hồ sơ. Việc đồng bộ không thay đổi các mốc `days_before`, ngày diễn ra hoặc thời điểm nhắc đã chọn.
- Trước khi đăng ký lại, module kiểm tra `scheduledAt`. Lịch đã hết hạn hoặc có thời điểm không hợp lệ được hủy, chuyển trạng thái SQLite sang `CANCELLED` và xóa mã thông báo hệ điều hành tương ứng. Không đăng ký lại lịch đã hết hạn.
- Khi đồng bộ nhiều lịch, lỗi ở một lịch không ngăn các lịch còn lại được xử lý. Các lỗi được tổng hợp và trả về cho bên gọi để không báo đồng bộ thành công khi vẫn còn lịch chưa xử lý.
- Nếu hệ điều hành từ chối quyền thông báo (`permission-denied`), API nhắc nhở báo lỗi cho bên gọi. Giao diện cần thông báo người dùng bật quyền thông báo trong cài đặt thiết bị; không hiển thị trạng thái thành công khi lịch chưa được đăng ký.
- Các hành vi trên được kiểm tra trong `reminders.api.test.ts`, gồm từ chối quyền, lịch hết hạn và tiếp tục đồng bộ các lịch khác khi một lịch gặp lỗi.

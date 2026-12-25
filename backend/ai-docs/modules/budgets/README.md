# Ngân sách và thống kê · UC-09–10

[Issue #16](../../issues/16.md) · [Quà và thực chi #14](../../issues/14.md) · [Hợp đồng dữ liệu ngân sách](../../../../docs/api/ngan-sach.md)

Người dùng Free và Premium theo dõi ngân sách theo năm hoặc theo từng lần diễn ra của sự kiện. Khách cần đăng nhập để xem ngân sách. Dữ liệu thuộc hồ sơ SQLite đang mở trên thiết bị.

## Từ khoản chi đến cảnh báo

1. [Ghi ngân sách](../../../../mobile/src/services/storage/budget-write.ts) bằng `saveBudget`. Truyền số tiền dạng chuỗi nguyên theo đơn vị nhân 100. Ví dụ 500.000 VND tương ứng `"50000000"`.
2. [Đọc tổng](../../../../mobile/src/services/storage/budget-read.ts) bằng `getBudgetSummary`. Đối chiếu đúng hồ sơ, kỳ, tiền tệ và ID lần diễn ra. Giá dự kiến của ý tưởng chưa phải khoản chi. Quà đã hủy, trả lại, xóa mềm và khoản chi bị loại trừ không góp vào tổng.
3. [Màn ngân sách](../../../../mobile/src/features/budget/) và [thống kê](../../../../mobile/src/features/statistics/) dùng `alert` để cảnh báo. Chỉ dùng `percent` để hiển thị vì giá trị này đã cắt bớt phần thập phân.

## Điểm cần kiểm tra

Với ngân sách dịp, `getBudgetSummary` ưu tiên bản ghi riêng của lần diễn ra theo đúng tiền tệ. Khi chưa có mức riêng cho VND, dùng `events.default_budget_x100` và ngưỡng mặc định 80%. Thiếu cả hai thì vẫn trả thực chi. [Mức cảnh báo](../../../../mobile/src/types/budget.ts) dựa trên `alert` và so sánh số nguyên để phân biệt bằng và vượt ngân sách. [Thông báo cục bộ](../notifications/README.md) dùng cùng kết quả với Chi tiết.

Với ngân sách 500.000 VND và ngưỡng mặc định 80%, chi 399.999 VND vẫn dưới ngưỡng. Đến 400.000 VND thì phải cảnh báo. Khi đổi tài khoản, bỏ kết quả đọc còn chờ của hồ sơ trước.

Xem [kiểm thử tích hợp SQLite](../../../../mobile/src/services/storage/budget.integration.test.ts) để đối chiếu dữ liệu theo kỳ và cách ly hồ sơ.

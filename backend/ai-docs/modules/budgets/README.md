# Ngân sách và thống kê · UC-09–10

[Issue #16](../../issues/16.md) · [Quà và thực chi #14](../../issues/14.md) · [Hợp đồng dữ liệu ngân sách](../../../../docs/api/ngan-sach.md)

Người dùng Free và Premium theo dõi ngân sách theo năm hoặc theo từng lần diễn ra của sự kiện. Khách cần đăng nhập để xem ngân sách. Dữ liệu thuộc hồ sơ SQLite đang mở trên thiết bị.

## Từ khoản chi đến cảnh báo

1. [Ghi ngân sách](../../../../mobile/src/services/storage/budget-write.ts) bằng `saveBudget`. Truyền số tiền dạng chuỗi nguyên theo đơn vị nhân 100. Ví dụ 500.000 VND tương ứng `"50000000"`.
2. [Đọc tổng](../../../../mobile/src/services/storage/budget-read.ts) bằng `getBudgetSummary`. Đối chiếu đúng hồ sơ, kỳ, tiền tệ và ID lần diễn ra. Giá dự kiến của ý tưởng chưa phải khoản chi. Quà đã hủy, trả lại, xóa mềm và khoản chi bị loại trừ không góp vào tổng.
3. [Màn ngân sách](../../../../mobile/src/features/budget/) và [thống kê](../../../../mobile/src/features/statistics/) dùng `alert` để cảnh báo. Chỉ dùng `percent` để hiển thị vì giá trị này đã cắt bớt phần thập phân.

## Ngân sách hiệu lực của một lần diễn ra

Từ [#79](../../issues/79.md), bản ghi riêng đang hiệu lực cho đồng tiền đang đọc cung cấp cả số tiền và ngưỡng. Nếu thiếu bản ghi riêng VND, `getBudgetSummary` dùng mặc định VND của sự kiện với ngưỡng 80%. Khi chưa có ngân sách hiệu lực, kết quả vẫn trả thực chi, còn số tiền ngân sách, ngưỡng, phần trăm và cảnh báo là `null`.

Chi tiết sự kiện và **Xem thống kê** của lần diễn ra đọc cùng kết quả theo `occurrenceId`. #81 dùng `alert` để xác định đã chạm ngưỡng và lấy số tiền, thực chi, ngưỡng từ cùng kết quả.

## Điểm cần kiểm tra

[Mức cảnh báo](../../../../mobile/src/types/budget.ts) dùng `alert` và so sánh số nguyên để phân biệt bằng và vượt ngân sách. [Thông báo cục bộ](../notifications/README.md) dùng cùng kết quả với Chi tiết và Thống kê.

Với ngân sách 500.000 VND và ngưỡng mặc định 80%, chi 399.999 VND vẫn dưới ngưỡng. Đến 400.000 VND thì phải cảnh báo. Khi đổi tài khoản, bỏ kết quả đọc còn chờ của hồ sơ trước.

Xem [kiểm thử tích hợp SQLite](../../../../mobile/src/services/storage/budget.integration.test.ts) để đối chiếu dữ liệu theo kỳ và cách ly hồ sơ.

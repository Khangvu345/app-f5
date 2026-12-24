# GiftMate · Tài liệu nghiệp vụ

Bắt đầu với [phạm vi dự án và 16 use case](PROJECT.md). Chọn module để tìm nơi xử lý nghiệp vụ, sau đó đọc issue tương ứng để xem quyết định và kết quả theo từng đợt.

## Tra cứu theo chức năng

| Module | Phạm vi | Issue |
| --- | --- | --- |
| [Xác thực](modules/auth/README.md) | UC-01 · Khách, đăng ký, đăng nhập và phiên | [#10](issues/10.md), [#19](issues/19.md) |
| [Tài khoản](modules/user/README.md) | UC-02–03 · Hồ sơ, xuất dữ liệu, xóa tài khoản | [#13](issues/13.md) |
| [Người nhận](modules/recipients/README.md) | UC-04–05 · Hồ sơ, tìm kiếm và lọc | [#11](issues/11.md) |
| [Sự kiện](modules/events/README.md) | UC-06–07 · Dịp tặng quà và lịch | [#12](issues/12.md) |
| [Nhắc lịch](modules/notifications/README.md) | UC-08 · Mốc nhắc và thông báo | [#15](issues/15.md) |
| [Ngân sách](modules/budgets/README.md) | UC-09–10 · Hạn mức chi tiêu, thống kê và cảnh báo | [#16](issues/16.md) |
| [Quà tặng](modules/gifts/README.md) | UC-11–13 · Ý tưởng, mua tặng, thực chi và cảnh báo trùng | [#14](issues/14.md) |
| [Gợi ý AI](modules/ai/README.md) | UC-14–15 · Tìm quà, lịch sử và phản hồi | [#17](issues/17.md), [#18](issues/18.md) |
| [Quản trị](modules/admin/README.md) | UC-16 · Danh mục, tài khoản, hạn mức và chi phí AI | [#19](issues/19.md) |

## Đối chiếu khi tích hợp

Với profile `mobile-cloud`, ứng dụng quản lý người nhận và quà trên SQLite. Các mô tả CRUD cloud trong tài liệu GĐ1 chỉ áp dụng cho backend cũ. Xem [phân chia dữ liệu GĐ2](../../docs/api/gd2.md) trước khi chọn API.

- [Nghiệm thu toàn hệ thống #20](issues/20.md) và [bằng chứng kiểm thử](../../docs/testing/README.md).
- [Mục lục tài liệu kỹ thuật](../../docs/README.md), [quy ước backend](../CONVENTIONS.md) và [mẫu issue](_templates/ISSUE.md).

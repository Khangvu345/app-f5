# Quản trị · UC-16

[Issue #19](../../issues/19.md) · [Giao diện Admin](../../../../mobile/src/features/admin/) · [Hợp đồng OpenAPI v2](../../../src/main/resources/openapi/GiftMate_API_Contract_v2.yaml)

Ứng dụng xét `role` trước `planType`. Chỉ tài khoản `ADMIN` vào khu vực quản trị. Nâng một người dùng lên Premium không cấp quyền quản trị. Các đường dẫn dưới đây tính từ `/api/v1/admin`.

## Chức năng và dữ liệu

| Màn hình | API | Quy tắc |
| --- | --- | --- |
| Sản phẩm | `/products`, `/products/{id}` | Tìm theo tên, mã hoặc danh mục. Mã `123` và `#123` so khớp cùng ID, tìm tên và danh mục giữ dấu `#`. Thay đổi giá bán vẫn giữ phiên bản sản phẩm gắn với gợi ý cũ. |
| Tài khoản | `/users`, `/users/{id}/plan` | Đổi Free/Premium cho USER ở trạng thái ACTIVE hoặc DISABLED. USER đã xóa trả `409 USER_DELETED`. |
| Hạn mức AI | `/plan-limits` | Cấu hình lượt mỗi ngày và số món tối đa mỗi lượt theo gói. |
| Cấu hình chi phí | `/ai/config` | Xem mô hình hiện hành và đặt riêng giá đầu vào, đầu ra theo USD trên một triệu token. Mô hình và khóa API do backend cấu hình. |
| Thống kê và nhật ký | `/ai/stats`, `/ai/logs`, `/ai/logs/{id}`, `/ai/costs` | Đối chiếu từng yêu cầu với tổng chi phí theo tháng. |

Từ [#79](../../issues/79.md), giao diện khóa đổi gói cho tài khoản đã xóa. Nếu API trả `USER_DELETED` do trạng thái thay đổi sau khi mở danh sách, giao diện báo lỗi và tải lại danh sách.

## Đối chiếu khi giá thay đổi

Mỗi lượt giữ phiên bản giá tại thời điểm gửi. Nhân token đầu vào và đầu ra với đơn giá tương ứng, cộng hai khoản rồi chia cho một triệu. Cộng chi phí các lượt trong tháng theo giờ Việt Nam trước khi làm tròn. Lượt có token nhưng thiếu đơn giá phải được phân biệt với lượt có giá bằng 0.

- [Danh mục sản phẩm](../../../src/main/java/com/example/backend/catalog/) và [vận hành AI](../../../src/main/java/com/example/backend/aiops/) lưu dữ liệu trên PostgreSQL.
- [Quy tắc đơn giá](../../../../docs/api/gd2/don-gia-ai.md) và [báo cáo kiểm thử USD](../../../../docs/testing/admin/kiem-thu-17-usd.md) hướng dẫn đối chiếu các lần đổi giá.

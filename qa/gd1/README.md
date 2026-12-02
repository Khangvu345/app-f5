# Kiểm thử tích hợp giai đoạn 1

Bộ 15 ca kiểm thử các luồng người nhận, sự kiện, lịch nhắc, quà, ngân sách và phiên mobile. Hai ca dùng HTTP tới Spring Boot và PostgreSQL. SQLite chạy thật trong Node, còn giao diện và bộ lập lịch thông báo chạy trong Jest.

1. Cài dependency từ lockfile bằng `npm ci` trong `mobile` với Node 24. Khởi động [backend](../../backend/README.md) với một cơ sở dữ liệu PostgreSQL riêng cho kiểm thử.
2. Sau khi Flyway khởi tạo cơ sở dữ liệu thử trống, chạy câu lệnh bên dưới bằng tài khoản sở hữu bảng. Ca liên module kiểm tra ID vượt giới hạn số nguyên an toàn của JavaScript.
3. Chạy các lệnh sau tại gốc repository. Ví dụ này dùng backend ở cổng 8080. Script Jest sao chép mobile sang thư mục tạm để chạy và in đường dẫn lưu log cùng kết quả JSON. Có thể đặt `GD1_OUTPUT_DIR` để chọn thư mục kết quả. Script Python kiểm riêng luồng xóa tài khoản trên hai tài khoản thử do chính nó tạo.

```sql
ALTER TABLE users ALTER COLUMN id RESTART WITH 9007199254740993;
```

```sh
GD1_API_BASE=http://127.0.0.1:8080/api/v1 bash qa/gd1/run-acceptance.sh .
GD1_HTTP_PORT=8080 python3 qa/gd1/account_http.py
```

Người nghiệm thu ghi commit, build, thiết bị, kết quả và bằng chứng vào [phiếu 23 tiêu chí](../../docs/qa/phieu-test-gd1-lan-2.csv). Các ca liên quan đến nhận thông báo khi app đã đóng, hoãn/hủy lịch, chia sẻ tệp JSON và mở lại app ngoại tuyến cần được thử trên thiết bị.

# Ghép đơn giá Gemini giữa #19 và #17

## Thiết lập

1. Dùng cùng bản backend và mobile có #19. Flyway tự áp dụng V14 trên cơ sở dữ liệu của profile đã chọn. Với `mobile-cloud`, dùng môi trường riêng theo README của #57. Không đổi profile trên cùng cơ sở dữ liệu.
2. Người vận hành đặt `GEMINI_MODEL` và `GEMINI_API_KEY` trong `.env` ở gốc. Docker Compose của #57 chuyển hai biến vào backend. Tạo lại container backend sau khi đổi. Nếu chỉ chạy #19 trước khi ghép #57, phải truyền hai biến vào môi trường backend. Không đưa khóa vào ứng dụng, nhật ký hoặc ảnh.
3. Admin vào **Hạn mức AI → Cấu hình chi phí**. Kiểm tra model đang hiển thị và nhập hai đơn giá USD trên một triệu token. Đây là giá do nhóm cấu hình để ước tính, không phải hóa đơn của Google.

## Giao tiếp với Admin

Các đường dẫn dưới đây có tiền tố `/api/v1`. Chỉ phiên Admin được truy cập.

- `GET /admin/ai/config` trả model và lịch sử giá của model đó, mới nhất trước. Không có `model` khi tên model chưa cấu hình hợp lệ. Thiếu `current` khi chưa có đơn giá.
- `PATCH /admin/ai/config` tạo phiên bản mới, ghi thời điểm hiệu lực và ID Admin. Tên model trong yêu cầu dùng để kiểm tra màn hình còn đúng cấu hình. Khi nhận 409, tải lại cấu hình trước khi tiếp tục. Giá hợp lệ từ 0 đến 999999,9999 với tối đa bốn chữ số thập phân.
- `GET /admin/ai/costs?month=2026-12` trả từng nhóm model và phiên bản giá. Có thể lọc thêm bằng `model`. Lấy tháng theo thời điểm tạo yêu cầu ở múi giờ Việt Nam. Chỉ cộng các bản ghi AI_REQUEST đã kết thúc, kể cả khi có nhật ký AI_FALLBACK đi kèm.
- `/admin/ai/stats` và `/admin/ai/costs` trả `totalCostUsd` và `unpricedRequests`. Nhật ký trả `costUsd` và `price` khi có. Cập nhật client cùng backend vì các trường tiền cũ đã thay đổi.

Ví dụ thân PATCH với số liệu minh họa. Thay model bằng giá trị nhận được từ GET.

```json
{
  "model": "gemini-test",
  "inputUsdPerMillion": 0.25,
  "outputUsdPerMillion": 1.5
}
```

## Phần Lan Anh ghép ở #17

- Giữ `beginWithCatalog` của #57. Khi giữ lượt mới, #19 chốt phiên bản giá theo model và thời điểm tạo yêu cầu. Luồng gọi Gemini không cần truy cập API Admin.
- Gọi `finish` với số token đầu vào và đầu ra thực tế. Truyền 0 cho đối số tiền cũ của `Usage`. Bỏ phép tính giá trong `GeminiGiftRanker` và hai biến `GEMINI_INPUT_CENTS_PER_MILLION`, `GEMINI_OUTPUT_CENTS_PER_MILLION` khỏi cấu hình, Compose, tệp mẫu và hướng dẫn UC-14 khi tích hợp.
- Không gọi Gemini thì truyền 0 token. Nếu Gemini đã tiêu token trước khi dùng dự phòng, giữ số token đã biết. Gửi lại cùng khóa phải đọc kết quả cũ. Không tính tiền một lần nữa cho nhật ký dự phòng.
- Mỗi lượt có giá được tính bằng tổng hai tích số token và đơn giá tương ứng, chia 1.000.000. Lưu tối đa 10 chữ số thập phân. Chỉ làm tròn tổng hiển thị sau khi cộng.
- Có token nhưng thiếu giá thì chi phí để trống. Giá 0 là miễn phí. V14 quy đổi khoản cũ dương từ cent sang USD, giữ trống khoản cũ bằng 0 do không phân biệt được thiếu giá và làm tròn. Không áp giá mới cho lịch sử.

## Ghép bài kiểm thử chuyển profile của #57

`MobileCloudPostgresTest.protectsExistingRecordsAndKeepsAiHistory` dựng DB mặc định mới nhất rồi nạp thêm thư mục mobile-cloud. Sau khi có V14, Flyway dừng ở bước kiểm tra thứ tự vì V13.1–V13.3 chưa chạy trên DB mặc định. Do đó ca này chưa đi đến bước kiểm tra bảng người nhận.

Trong #57, thêm `.outOfOrder(true)` **chỉ cho đối tượng Flyway cục bộ của ca kiểm thử này**, trước `.locations(...)`. Giữ toàn bộ kiểm tra dữ liệu, liên kết và lịch sử. Không bật tùy chọn này trong cấu hình ứng dụng, Compose hay DB chung. DB mới của profile mobile-cloud vẫn chạy tuần tự V13, V13.1–V13.3 rồi V14.

## Đối chiếu M20 và X08–X10

Thử hai lần đổi giá cùng tháng, gồm một lần trong khi đang chờ phản hồi. Đối chiếu mã yêu cầu, phiên bản giá và token với nhật ký. Kiểm tra tháng tiếp theo bắt đầu lúc 00:00 giờ Việt Nam, model mới chưa có giá và khi đổi lại model cũ. Không dùng khóa hoặc thông tin cá nhân làm bằng chứng.

```sql
SELECT date_trunc('month', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS thang,
       model, price_version_id, count(*) AS so_yeu_cau,
       coalesce(sum(cost_usd), 0) AS tong_usd,
       count(*) FILTER (WHERE cost_usd IS NULL) AS chua_co_gia
FROM public.ai_operation_logs
WHERE operation = 'AI_REQUEST' AND status <> 'QUEUED'
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;
```

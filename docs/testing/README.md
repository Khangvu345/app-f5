# Kiểm thử và bằng chứng

Xem [tiêu chí nghiệm thu](../../backend/ai-docs/issues/20.md) trước khi chạy. Các báo cáo dưới đây ghi nhận từng đợt thử. Khi đối chiếu, kiểm tra phiên bản ứng dụng, môi trường và bộ dữ liệu của đợt đó.

| Phạm vi | Báo cáo và dữ liệu |
| --- | --- |
| AI và nguồn mua | [Báo cáo nghiệm thu](ai/nghiem-thu-lan-anh.md) · [Đối chiếu liên kết bán lẻ](evidence/link-mua-1000.csv) |
| R05 · Chấm độ phù hợp | [Các bộ dữ liệu](ai/R05/) · [Kết quả Gemini ngày 18/12](ai/R05/r05-gemini-18-12.csv) |
| R06 · Độ ổn định | [Lượt chạy ngày 18/12](ai/R06/2026-12-18/) · [Chẩn đoán lỗi 503](ai/R06/503-2026-12-18/) · [Công cụ đối chiếu](ai/check-r06.mjs) |
| Quản trị và chi phí | [Kiểm thử USD](admin/kiem-thu-17-usd.md) · [Nhật ký yêu cầu](evidence/ai-requests-17.csv) |

Giữ các phản hồi lỗi riêng khi đối chiếu R06. Chỉ đưa ba phản hồi thành công cùng điều kiện vào công cụ. Xem [quy trình R06](ai/nghiem-thu-lan-anh.md) để kiểm tra thêm lịch sử, tập ứng viên và cấu hình mô hình.

# Gợi ý quà bằng AI · UC-14–15

[Tìm và xếp hạng #17](../../issues/17.md) · [Kết quả và phản hồi #18](../../issues/18.md) · [Hạn mức và giá #19](../../issues/19.md)

## Luồng tìm quà

Các đường dẫn HTTP bên dưới dùng tiền tố `/api/v1`.

1. [Mobile](../../../../mobile/src/features/ai-gifts/) đọc `GET /ai/quota` và gửi tiêu chí qua `POST /ai/suggestions`. Khi gửi lại cùng yêu cầu sau lỗi mạng, giữ nguyên `Idempotency-Key` để tránh tính lượt hai lần.
2. [Backend AI](../../../src/main/java/com/example/backend/ai/) lọc ứng viên theo ngân sách và nguồn mua. `GiftRetrieval` dùng vector E5 để tìm sản phẩm phù hợp. `GeminiGiftRanker` xếp hạng trong tập ứng viên. Đối chiếu [cấu hình RAG và chế độ dự phòng](../../../../docs/api/gd2/uc14.md) khi kiểm tra nguồn kết quả.
3. Backend ghi nhận trạng thái, lượt sử dụng và token. Khi kiểm tra chi phí, dùng phiên bản giá gắn với yêu cầu trong [nhật ký quản trị](../admin/README.md).

## Lịch sử và thao tác trên kết quả

| Thao tác | Nơi xử lý |
| --- | --- |
| Mở lại kết quả | `GET /ai/requests` và `GET /ai/requests/{id}` trả lịch sử theo phiên bản sản phẩm lúc gợi ý. |
| Xem thêm ứng viên | `GET /ai/requests/{id}/candidates` dùng ID yêu cầu. |
| Ghi thẻ đã xem, yêu thích hoặc lưu ý tưởng | SQLite theo hồ sơ. Lưu ý tưởng không phát sinh thực chi. GĐ2 không gọi API lưu quà trên cloud. |
| Phản hồi | `POST /ai/suggestions/{id}/feedback` dùng ID gợi ý. Gửi lại cùng nội dung trả về phản hồi cũ. Đổi nội dung trả `409 FEEDBACK_CONFLICT`. |

Khi đổi tài khoản, bỏ kết quả đang tải của phiên trước. Xem [bằng chứng R05 và R06](../../../../docs/testing/README.md) để đối chiếu độ phù hợp và độ ổn định.

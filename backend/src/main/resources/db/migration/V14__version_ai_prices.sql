-- Mỗi lần lưu tạo một phiên bản. Đổi giá không sửa chi phí của lượt cũ.
CREATE TABLE public.ai_price_versions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    model TEXT NOT NULL CHECK (model ~ '^[a-zA-Z0-9._-]{1,100}$'),
    input_usd_per_million NUMERIC(10,4) NOT NULL
        CHECK (input_usd_per_million BETWEEN 0 AND 999999.9999),
    output_usd_per_million NUMERIC(10,4) NOT NULL
        CHECK (output_usd_per_million BETWEEN 0 AND 999999.9999),
    effective_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    created_by BIGINT NOT NULL CHECK (created_by > 0)
);

CREATE INDEX ai_price_versions_lookup
    ON public.ai_price_versions (model, effective_at DESC, id DESC);

ALTER TABLE public.ai_requests
    ADD COLUMN price_version_id BIGINT REFERENCES public.ai_price_versions(id),
    ADD COLUMN cost_usd NUMERIC(20,10) CHECK (cost_usd >= 0);

ALTER TABLE public.ai_operation_logs
    ADD COLUMN price_version_id BIGINT REFERENCES public.ai_price_versions(id),
    ADD COLUMN cost_usd NUMERIC(20,10) CHECK (cost_usd >= 0);

-- Số 0 trước đây cũng có thể do thiếu cấu hình hoặc làm tròn từng lượt.
-- Chỉ quy đổi khoản đã ghi nhận dương, không gán bảng giá mới cho dữ liệu cũ.
UPDATE public.ai_requests SET cost_usd = cost_cents * 0.01
WHERE cost_cents > 0;

UPDATE public.ai_operation_logs SET cost_usd = cost_cents * 0.01
WHERE cost_cents > 0;

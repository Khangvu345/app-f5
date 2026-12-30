ALTER TABLE public.ai_requests
    ADD COLUMN idempotency_key UUID,
    ADD COLUMN request_fingerprint VARCHAR(64),
    ADD COLUMN quota_catalog_version VARCHAR(100),
    ADD COLUMN quota_date DATE,
    ADD COLUMN quota_plan_type VARCHAR(20),
    ADD COLUMN quota_requests_per_day INT,
    ADD COLUMN quota_suggestions_per_request INT,
    ADD COLUMN quota_reserved_until TIMESTAMPTZ,
    ADD COLUMN quota_consumed BOOLEAN NOT NULL DEFAULT false,
    ADD CONSTRAINT ai_requests_quota_reservation_check CHECK (
        idempotency_key IS NULL OR (
            request_fingerprint IS NOT NULL AND request_fingerprint ~ '^[0-9a-f]{64}$'
            AND quota_date IS NOT NULL
            AND quota_plan_type IS NOT NULL AND quota_plan_type IN ('FREE', 'PREMIUM')
            AND quota_requests_per_day IS NOT NULL AND quota_requests_per_day >= 1
            AND quota_suggestions_per_request IS NOT NULL AND quota_suggestions_per_request BETWEEN 1 AND 10
            AND quota_reserved_until IS NOT NULL
        )
    ),
    ADD CONSTRAINT ai_requests_quota_consumed_check CHECK (
        NOT quota_consumed OR (idempotency_key IS NOT NULL AND status IN ('GENERATED', 'PARTIAL'))
    );

CREATE UNIQUE INDEX ai_requests_user_idempotency_key_unique
    ON public.ai_requests (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX ai_requests_user_quota_date_index
    ON public.ai_requests (user_id, quota_date) WHERE quota_date IS NOT NULL;

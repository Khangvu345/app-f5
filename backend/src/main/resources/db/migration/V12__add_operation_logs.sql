-- Keep operational metadata only. Request and product IDs may outlive the records being audited.
CREATE TABLE public.ai_operation_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operation TEXT NOT NULL CHECK (operation IN (
        'AI_REQUEST', 'AI_FALLBACK', 'PRODUCT_READ', 'PRODUCT_CREATE', 'PRODUCT_UPDATE', 'PRODUCT_DELETE')),
    outcome TEXT NOT NULL CHECK (outcome IN ('PENDING', 'SUCCESS', 'FAILURE')),
    request_id BIGINT CHECK (request_id > 0),
    product_id BIGINT CHECK (product_id > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
    completed_at TIMESTAMPTZ,
    error_code TEXT CHECK (error_code ~ '^[A-Z][A-Z0-9_]*$'),
    status TEXT CHECK (status IN ('QUEUED', 'GENERATED', 'PARTIAL', 'EMPTY', 'FAILED')),
    fallback_used BOOLEAN,
    model TEXT CHECK (btrim(model) <> ''),
    token_input BIGINT CHECK (token_input >= 0),
    token_output BIGINT CHECK (token_output >= 0),
    cost_cents BIGINT CHECK (cost_cents >= 0),
    build_sha TEXT NOT NULL CHECK (btrim(build_sha) <> ''),
    catalog_version TEXT NOT NULL CHECK (btrim(catalog_version) <> ''),
    plan_type TEXT CHECK (plan_type IN ('FREE', 'PREMIUM')),
    requests_per_day INT CHECK (requests_per_day > 0),
    suggestions_per_request INT CHECK (suggestions_per_request BETWEEN 1 AND 10),
    CHECK (outcome <> 'FAILURE' OR error_code IS NOT NULL),
    CHECK (operation NOT IN ('AI_REQUEST', 'AI_FALLBACK') OR (
        request_id IS NOT NULL AND status IS NOT NULL AND fallback_used IS NOT NULL
        AND model IS NOT NULL AND token_input IS NOT NULL AND token_output IS NOT NULL
        AND cost_cents IS NOT NULL AND plan_type IS NOT NULL AND requests_per_day IS NOT NULL
        AND suggestions_per_request IS NOT NULL)),
    CHECK (operation <> 'AI_FALLBACK' OR fallback_used IS TRUE),
    CHECK (operation NOT IN ('PRODUCT_UPDATE', 'PRODUCT_DELETE') OR product_id IS NOT NULL),
    CHECK (operation <> 'PRODUCT_CREATE' OR outcome <> 'SUCCESS' OR product_id IS NOT NULL)
);

CREATE UNIQUE INDEX ai_operation_logs_canonical_request_idx
    ON public.ai_operation_logs (request_id) WHERE operation = 'AI_REQUEST';
CREATE INDEX ai_operation_logs_created_idx
    ON public.ai_operation_logs (created_at DESC, id DESC);
CREATE INDEX ai_operation_logs_error_created_idx
    ON public.ai_operation_logs (error_code, created_at DESC, id DESC) WHERE error_code IS NOT NULL;
CREATE INDEX ai_operation_logs_product_created_idx
    ON public.ai_operation_logs (product_id, created_at DESC, id DESC) WHERE product_id IS NOT NULL;
CREATE INDEX ai_operation_logs_request_created_idx
    ON public.ai_operation_logs (request_id, created_at DESC, id DESC) WHERE request_id IS NOT NULL;

ALTER TABLE public.ai_requests DROP CONSTRAINT IF EXISTS ai_requests_status_check;

ALTER TABLE public.ai_requests
    ADD CONSTRAINT ai_requests_status_check CHECK (status IN ('QUEUED', 'GENERATED', 'FAILED', 'PARTIAL', 'EMPTY'));

ALTER TABLE public.ai_suggestions
    DROP CONSTRAINT ai_suggestions_position_check,
    ADD CONSTRAINT ai_suggestions_position_check CHECK (position BETWEEN 1 AND 10),
    ADD COLUMN product_id BIGINT,
    ADD COLUMN product_version BIGINT,
    ADD CONSTRAINT ai_suggestions_snapshot_fk FOREIGN KEY (product_id, product_version)
        REFERENCES public.catalog_product_versions (product_id, version) MATCH FULL;

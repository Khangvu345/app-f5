ALTER TABLE public.ai_suggestions
    DROP CONSTRAINT ai_suggestions_request_id_position_key,
    ADD COLUMN result_page INTEGER NOT NULL DEFAULT 0 CHECK (result_page >= 0),
    ADD COLUMN source_checked BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN verified_url TEXT,
    ADD UNIQUE (request_id, result_page, position);

ALTER TABLE public.ai_requests
    ADD COLUMN used_at_result INTEGER,
    ADD COLUMN remaining_at_result INTEGER;

-- Restore the completed-use count as of each historical response.
WITH totals AS (
    SELECT r.id, count(p.id)::integer AS used
    FROM public.ai_requests r LEFT JOIN public.ai_requests p
      ON p.user_id=r.user_id AND p.quota_date=r.quota_date AND p.quota_consumed
      AND (p.completed_at,p.id) <= (coalesce(r.completed_at,r.created_at),r.id)
    WHERE r.idempotency_key IS NOT NULL GROUP BY r.id
)
UPDATE public.ai_requests r SET used_at_result=t.used,
    remaining_at_result=greatest(0,r.quota_requests_per_day-t.used)
FROM totals t WHERE r.id=t.id;
CREATE INDEX ai_request_history_idx ON public.ai_requests(user_id, created_at DESC, id DESC);

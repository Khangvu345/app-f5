ALTER TABLE public.plan_limits DROP CONSTRAINT plan_limits_limit_key_check;

ALTER TABLE public.plan_limits ADD CONSTRAINT plan_limits_limit_key_check
    CHECK (limit_key IN ('recipient_limit', 'ai_requests_per_day', 'ai_suggestions_per_request', 'active_gift_ideas'));

INSERT INTO public.plan_limits (plan_type, limit_key, limit_value, unit) VALUES
    ('FREE', 'ai_requests_per_day', 2, 'luot/ngay'),
    ('FREE', 'ai_suggestions_per_request', 3, 'mon/luot')
ON CONFLICT (plan_type, limit_key) DO UPDATE
    SET limit_value = EXCLUDED.limit_value, unit = EXCLUDED.unit, updated_at = now();

INSERT INTO public.plan_limits (plan_type, limit_key, limit_value, unit) VALUES
    ('PREMIUM', 'ai_requests_per_day', 10, 'luot/ngay'),
    ('PREMIUM', 'ai_suggestions_per_request', 5, 'mon/luot')
ON CONFLICT (plan_type, limit_key) DO NOTHING;

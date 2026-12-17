ALTER TABLE public.expenses
    ADD COLUMN idempotency_key VARCHAR(100);

CREATE UNIQUE INDEX expenses_user_idempotency_unique
    ON public.expenses (user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.expenses ADD COLUMN original_expense JSONB;

-- Preserve the original response when a keyed expense is first edited.
-- Existing keyed rows start with their values at the time of this migration.
CREATE FUNCTION public.preserve_original_expense() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.original_expense := jsonb_build_object(
        'amount', OLD.amount, 'occurred_at', OLD.occurred_at,
        'description', OLD.description, 'updated_at', OLD.updated_at,
        'is_counted_in_actual_spend', OLD.is_counted_in_actual_spend
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER preserve_original_expense BEFORE UPDATE ON public.expenses
FOR EACH ROW WHEN (OLD.idempotency_key IS NOT NULL AND OLD.original_expense IS NULL)
EXECUTE FUNCTION public.preserve_original_expense();

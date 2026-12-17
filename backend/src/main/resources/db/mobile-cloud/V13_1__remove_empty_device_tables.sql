-- Only selected by the mobile-cloud profile. Flyway runs the whole migration in one transaction.
-- Refuse to lose even a soft-deleted record, or to detach a historical AI result.
SET LOCAL lock_timeout = '8s';

LOCK TABLE public.ai_requests, public.ai_suggestions,
    public.notifications, public.notification_deliveries, public.user_devices,
    public.reminder_rules, public.expenses, public.budgets, public.gifts,
    public.occurrence_recipients, public.event_occurrences, public.event_recipients,
    public.events, public.recipient_preferences, public.recipients IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
    local_table text;
    occupied boolean;
BEGIN
    FOREACH local_table IN ARRAY ARRAY[
        'notifications', 'notification_deliveries', 'user_devices', 'reminder_rules',
        'expenses', 'budgets', 'gifts', 'occurrence_recipients', 'event_occurrences',
        'event_recipients', 'events', 'recipient_preferences', 'recipients'
    ] LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM public.%I)', local_table) INTO occupied;
        IF occupied THEN
            RAISE EXCEPTION 'Mobile-only table public.% contains data. Migration cancelled.', local_table;
        END IF;
    END LOOP;
    IF EXISTS (SELECT FROM public.ai_requests WHERE recipient_id IS NOT NULL OR occurrence_id IS NOT NULL)
        OR EXISTS (SELECT FROM public.ai_suggestions WHERE duplicate_gift_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Historical AI links exist. Migration cancelled.';
    END IF;
END $$;

-- Remove only the three unused references. Keep the suggestion -> catalog version FK.
ALTER TABLE public.ai_requests DROP COLUMN recipient_id, DROP COLUMN occurrence_id;
ALTER TABLE public.ai_suggestions DROP COLUMN duplicate_gift_id;

DROP VIEW public.v_annual_spend, public.v_occurrence_spend;
DROP VIEW public.v_actual_expenses;

-- No CASCADE: any additional dependency must abort the transaction.
DROP TABLE public.notification_deliveries, public.notifications, public.user_devices,
    public.reminder_rules, public.expenses, public.budgets, public.gifts,
    public.occurrence_recipients, public.event_occurrences, public.event_recipients,
    public.events, public.recipient_preferences, public.recipients;

DROP FUNCTION public.check_events_recipient(), public.check_event_occurrences_recipient(),
    public.check_gift_status(), public.preserve_original_expense();

DO $$
BEGIN
    RAISE NOTICE 'Mobile cloud migration checked 13 empty tables. Public tables remaining: %, validated foreign keys: %',
        (SELECT count(*) FROM pg_tables WHERE schemaname = 'public'),
        (SELECT count(*) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
          AND contype = 'f' AND convalidated);
END $$;

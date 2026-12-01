CREATE TABLE IF NOT EXISTS public.oauth_identities (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    provider VARCHAR(10) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    CONSTRAINT uq_oauth_provider_subject UNIQUE (provider, subject)
);

INSERT INTO public.oauth_identities (user_id, provider, subject)
SELECT id, auth_provider, provider_subject FROM public.users
WHERE auth_provider IN ('GOOGLE', 'APPLE') AND status <> 'DELETED'
ON CONFLICT (provider, subject) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.account_deletion_receipts (
    secret_hash VARCHAR(64) PRIMARY KEY
);

INSERT INTO public.user_settings (user_id, display_name)
SELECT id, COALESCE(NULLIF(btrim(full_name), ''), 'GiftMate') FROM public.users
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_provider_identity_check;
ALTER TABLE public.users ADD CONSTRAINT users_provider_identity_check CHECK (
    (status = 'DELETED' AND email IS NULL AND password_hash IS NULL AND provider_subject IS NULL)
    OR (auth_provider = 'EMAIL' AND email IS NOT NULL AND password_hash IS NOT NULL)
    OR (auth_provider IN ('GOOGLE', 'APPLE') AND provider_subject IS NOT NULL AND btrim(provider_subject) <> '')
);

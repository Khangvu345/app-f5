-- Versioned, optional gift context for the mobile catalog. No recipient data.
ALTER TABLE public.catalog_product_versions
    ADD COLUMN gift_profile jsonb CHECK (jsonb_typeof(gift_profile) = 'object');

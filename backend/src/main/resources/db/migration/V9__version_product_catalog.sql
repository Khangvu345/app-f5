CREATE TABLE public.product_catalog_state (
    singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
    version BIGINT NOT NULL CHECK (version >= 0)
);

INSERT INTO public.product_catalog_state (version) VALUES (0);

CREATE TABLE public.catalog_products (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    current_version BIGINT NOT NULL CHECK (current_version > 0)
);

CREATE TABLE public.catalog_product_versions (
    product_id BIGINT NOT NULL REFERENCES public.catalog_products (id),
    version BIGINT NOT NULL CHECK (version > 0),
    catalog_version BIGINT NOT NULL UNIQUE CHECK (catalog_version > 0),
    active BOOLEAN NOT NULL,
    title VARCHAR(200) NOT NULL CHECK (btrim(title) <> ''),
    price_vnd BIGINT NOT NULL CHECK (price_vnd > 0),
    purchase_url TEXT CHECK (purchase_url ~ '^https://[^/[:space:]?#]+'),
    store_address TEXT CHECK (btrim(store_address) <> ''),
    image_url TEXT CHECK (image_url ~ '^https://[^/[:space:]?#]+'),
    category TEXT CHECK (btrim(category) <> ''),
    description TEXT CHECK (btrim(description) <> ''),
    tags TEXT[],
    PRIMARY KEY (product_id, version),
    CHECK (purchase_url IS NOT NULL OR store_address IS NOT NULL)
);

ALTER TABLE public.catalog_products ADD CONSTRAINT catalog_products_current_version_fk
    FOREIGN KEY (id, current_version) REFERENCES public.catalog_product_versions (product_id, version)
    DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX catalog_product_versions_active_price_idx
    ON public.catalog_product_versions (price_vnd, product_id, version) WHERE active;

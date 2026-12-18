-- One current vector or pending job per product. The model uses the same signed
-- int8 representation as rag/e5.idx. NULL passage denotes a packaged E5 vector.
CREATE TABLE public.catalog_embeddings (
    product_id bigint PRIMARY KEY,
    version bigint NOT NULL,
    passage text,
    embedding bytea CHECK (octet_length(embedding) = 384),
    failures integer NOT NULL DEFAULT 0,
    due_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (product_id, version) REFERENCES public.catalog_product_versions(product_id, version) ON DELETE CASCADE,
    CHECK (passage IS NOT NULL OR embedding IS NOT NULL)
);

CREATE INDEX catalog_embeddings_pending_idx ON public.catalog_embeddings (due_at) WHERE embedding IS NULL;

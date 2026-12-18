BEGIN IMMEDIATE;
CREATE TABLE ai_result_context (
    request_id TEXT PRIMARY KEY,
    recipient_id INTEGER NOT NULL REFERENCES recipients(local_id),
    occasion TEXT NOT NULL,
    occurrence_id INTEGER REFERENCES event_occurrences(local_id),
    result_json TEXT NOT NULL CHECK(json_valid(result_json))
) STRICT;
CREATE TABLE ai_card_views (
    recipient_id INTEGER NOT NULL REFERENCES recipients(local_id),
    request_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    PRIMARY KEY(recipient_id,request_id,product_id)
) STRICT;
CREATE INDEX ai_views_by_product ON ai_card_views(recipient_id,product_id);
CREATE TABLE ai_hidden_suggestions (
    suggestion_id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL
) STRICT;
CREATE INDEX ai_hidden_by_request ON ai_hidden_suggestions(request_id);
CREATE TABLE ai_favourites (
    product_id TEXT PRIMARY KEY,
    product_json TEXT NOT NULL CHECK(json_valid(product_json))
) STRICT;
CREATE TABLE ai_profile_proposals (
    recipient_id INTEGER NOT NULL REFERENCES recipients(local_id),
    field TEXT NOT NULL CHECK(field IN ('name','birth','relationship')),
    value TEXT NOT NULL,
    PRIMARY KEY(recipient_id,field,value)
) STRICT;
ALTER TABLE gifts ADD COLUMN ai_occasion TEXT;
ALTER TABLE gifts ADD COLUMN ai_product_json TEXT CHECK(ai_product_json IS NULL OR json_valid(ai_product_json));
CREATE UNIQUE INDEX gifts_ai_destination ON gifts(suggestion_server_id,recipient_id,ai_occasion,coalesce(occurrence_id,0))
    WHERE deleted_at IS NULL AND ai_occasion IS NOT NULL;
PRAGMA user_version=5;
COMMIT;

-- PostgreSQL runs this once on an empty volume, connected to POSTGRES_DB.
\set ON_ERROR_STOP on
\getenv app_password APP_DB_PASSWORD
BEGIN;
CREATE ROLE giftmate_app LOGIN PASSWORD :'app_password';
ALTER DATABASE giftmate OWNER TO giftmate_app;
COMMIT;
\unset app_password

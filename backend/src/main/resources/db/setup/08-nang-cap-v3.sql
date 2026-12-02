-- Nâng schema SQLite v2 lên v3 trên một kết nối riêng, ngoài giao dịch của bên gọi.
-- legacy_alter_table giữ nguyên FK, view và trigger của những bảng khác khi đổi tên bảng cũ.
PRAGMA foreign_keys = OFF;
PRAGMA legacy_alter_table = ON;
BEGIN IMMEDIATE;
CREATE TEMP TABLE migration_check (ok INTEGER NOT NULL CHECK (ok = 1)) STRICT;
INSERT INTO migration_check SELECT user_version = 2 FROM pragma_user_version;
INSERT INTO migration_check SELECT foreign_keys = 0 FROM pragma_foreign_keys;
INSERT INTO migration_check SELECT NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check);

CREATE TEMP TABLE v2_recipient_sequence AS SELECT seq FROM sqlite_sequence WHERE name = 'recipients';
ALTER TABLE recipients RENAME TO recipients_v2;

CREATE TABLE recipients (
    local_id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (local_id > 0),
    server_id TEXT UNIQUE,
    server_version INTEGER CHECK (server_version >= 1),
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
    relationship TEXT CHECK (relationship IN ('FAMILY', 'FRIEND', 'PARTNER', 'COLLEAGUE', 'TEACHER', 'OTHER')),
    gender TEXT CHECK (gender IN ('FEMALE', 'MALE', 'OTHER')),
    relationship_detail TEXT CHECK (length(relationship_detail) <= 100),
    age_group TEXT CHECK (age_group IN ('CHILD', 'TEEN', 'ADULT', 'SENIOR', 'UNKNOWN')),
    birth_day INTEGER CHECK (birth_day BETWEEN 1 AND 31),
    birth_month INTEGER CHECK (birth_month BETWEEN 1 AND 12),
    birth_year INTEGER CHECK (birth_year BETWEEN 1 AND 9999),
    notes TEXT CHECK (length(notes) <= 500),
    is_favourite INTEGER NOT NULL DEFAULT 0 CHECK (is_favourite IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    deleted_at TEXT,
    local_rev INTEGER NOT NULL DEFAULT 1 CHECK (local_rev >= 1),
    acked_local_rev INTEGER NOT NULL DEFAULT 0 CHECK (acked_local_rev BETWEEN 0 AND local_rev),
    CHECK (server_id IS NULL OR (server_id NOT GLOB '*[^0-9]*' AND substr(server_id, 1, 1) BETWEEN '1' AND '9'
          AND (length(server_id) BETWEEN 1 AND 18 OR (length(server_id) = 19 AND server_id <= '9223372036854775807')))),
    CHECK (server_id IS NOT NULL OR (server_version IS NULL AND acked_local_rev = 0)),
    CHECK ((birth_day IS NULL) = (birth_month IS NULL)),
    CHECK (birth_day IS NULL OR date(printf('%04d-%02d-%02d', coalesce(birth_year, 2000), birth_month, birth_day), '+0 days')
        IS printf('%04d-%02d-%02d', coalesce(birth_year, 2000), birth_month, birth_day))
) STRICT;

INSERT INTO recipients (
    local_id, server_id, server_version, name, relationship, relationship_detail,
    age_group, birth_day, birth_month, birth_year, notes, is_favourite, created_at,
    updated_at, deleted_at, local_rev, acked_local_rev
)
SELECT local_id, server_id, server_version, name, relationship, relationship_detail,
    age_group, birth_day, birth_month, birth_year, notes, is_favourite, created_at,
    updated_at, deleted_at, local_rev, acked_local_rev
FROM recipients_v2;
DROP TABLE recipients_v2;
DELETE FROM sqlite_sequence WHERE name = 'recipients';
INSERT INTO sqlite_sequence(name, seq) SELECT 'recipients', seq FROM v2_recipient_sequence;
DROP TABLE temp.v2_recipient_sequence;

CREATE INDEX ix_recipients_name ON recipients(name COLLATE NOCASE) WHERE deleted_at IS NULL;
CREATE INDEX ix_recipients_relationship ON recipients(relationship) WHERE deleted_at IS NULL;

-- Một nghề nghiệp trên mỗi dòng, không có thứ tự ưu tiên.
CREATE TABLE recipient_occupations (
    local_id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (local_id > 0),
    recipient_id INTEGER NOT NULL REFERENCES recipients(local_id) ON DELETE CASCADE,
    value TEXT NOT NULL CHECK (length(trim(value)) BETWEEN 1 AND 200)
) STRICT;
CREATE UNIQUE INDEX ux_occupations_value ON recipient_occupations(recipient_id, lower(trim(value)));

CREATE TRIGGER recipients_content_changed AFTER UPDATE OF
    name, relationship, gender, relationship_detail, age_group, birth_day, birth_month,
    birth_year, notes, is_favourite, deleted_at ON recipients
BEGIN
    UPDATE recipients SET local_rev = local_rev + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE local_id = NEW.local_id;
END;

CREATE TRIGGER recipients_keep_complete_birth BEFORE UPDATE OF birth_day, birth_month, birth_year ON recipients
WHEN OLD.birth_day IS NOT NULL AND OLD.birth_month IS NOT NULL AND OLD.birth_year IS NOT NULL
  AND (NEW.birth_day IS NULL OR NEW.birth_month IS NULL OR NEW.birth_year IS NULL)
BEGIN
    SELECT RAISE(ABORT, 'A complete birth date must remain complete');
END;

CREATE TRIGGER recipients_keep_ids BEFORE UPDATE ON recipients
WHEN NEW.local_id IS NOT OLD.local_id
  OR (OLD.server_id IS NOT NULL AND NEW.server_id IS NOT OLD.server_id)
  OR (OLD.server_version IS NOT NULL AND (NEW.server_version IS NULL OR NEW.server_version < OLD.server_version))
  OR NEW.acked_local_rev < OLD.acked_local_rev
BEGIN
    SELECT RAISE(ABORT, 'Identity is immutable; acknowledged revisions are monotonic');
END;

CREATE TRIGGER recipients_bound_insert BEFORE INSERT ON recipients
WHEN NEW.server_id IS NOT NULL AND (SELECT server_user_id FROM local_profile WHERE slot = 1) IS NULL
BEGIN
    SELECT RAISE(ABORT, 'A remote mapping requires a bound account');
END;

CREATE TRIGGER recipients_bound_update BEFORE UPDATE OF server_id ON recipients
WHEN NEW.server_id IS NOT NULL AND (SELECT server_user_id FROM local_profile WHERE slot = 1) IS NULL
BEGIN
    SELECT RAISE(ABORT, 'A remote mapping requires a bound account');
END;

CREATE TRIGGER recipients_retain_identity BEFORE DELETE ON recipients
WHEN OLD.server_id IS NOT NULL OR EXISTS (
    SELECT 1 FROM sync_outbox WHERE entity_type = 'recipients' AND local_id = OLD.local_id
)
BEGIN
    SELECT RAISE(ABORT, 'Archive with deleted_at to retain the shared identity');
END;

CREATE TRIGGER recipients_keep_active_anchor BEFORE UPDATE OF deleted_at ON recipients
WHEN NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND (
    EXISTS (SELECT 1 FROM events WHERE anchor_recipient_id = OLD.local_id AND deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM event_occurrences WHERE anchor_recipient_id = OLD.local_id AND deleted_at IS NULL)
)
BEGIN
    SELECT RAISE(ABORT, 'Replace the anchor recipient or archive the related events and occurrences first');
END;

ALTER TABLE notification_schedules ADD COLUMN pending_snooze_id TEXT;
ALTER TABLE notification_schedules ADD COLUMN pending_snooze_at TEXT;

INSERT INTO migration_check SELECT NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check);
DROP TABLE temp.migration_check;
PRAGMA user_version = 3;
COMMIT;
PRAGMA legacy_alter_table = OFF;
PRAGMA foreign_keys = ON;

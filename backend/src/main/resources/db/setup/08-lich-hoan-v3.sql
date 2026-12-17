-- Lưu lịch hoãn trước khi gọi hệ điều hành để có thể đối soát sau gián đoạn.
BEGIN IMMEDIATE;
ALTER TABLE notification_schedules ADD COLUMN pending_snooze_id TEXT;
ALTER TABLE notification_schedules ADD COLUMN pending_snooze_at TEXT
    CHECK ((pending_snooze_id IS NULL) = (pending_snooze_at IS NULL));
PRAGMA user_version = 3;
COMMIT;

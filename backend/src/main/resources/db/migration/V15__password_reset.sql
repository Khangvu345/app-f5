-- JWT cũ tiếp tục hợp lệ cho tới khi chủ tài khoản đặt lại mật khẩu.
ALTER TABLE users ADD COLUMN reset_version bigint NOT NULL DEFAULT 0;

CREATE TABLE password_resets (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    code_hash varchar(100) NOT NULL,
    sent_at timestamptz NOT NULL,
    window_start timestamptz NOT NULL,
    sent_count int NOT NULL CHECK (sent_count BETWEEN 1 AND 5),
    attempts int NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5)
);

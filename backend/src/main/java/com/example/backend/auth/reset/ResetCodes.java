package com.example.backend.auth.reset;

import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class ResetCodes {
    private final JdbcTemplate db;

    ResetCodes(JdbcTemplate db) {
        this.db = db;
    }

    // Các thao tác đều thực hiện sau khi đã khóa dòng users tương ứng.
    boolean maySend(long userId) {
        return db.queryForObject("""
                SELECT NOT EXISTS (
                    SELECT 1 FROM password_resets
                    WHERE user_id = ? AND (
                        sent_at > now() - interval '1 minute'
                        OR (sent_count >= 5 AND window_start > now() - interval '1 hour')
                    )
                )
                """, Boolean.class, userId);
    }

    void save(long userId, String hash) {
        db.update("""
                INSERT INTO password_resets AS r
                    (user_id, code_hash, sent_at, window_start, sent_count)
                VALUES (?, ?, now(), now(), 1)
                ON CONFLICT (user_id) DO UPDATE SET
                    code_hash = excluded.code_hash, sent_at = now(), attempts = 0,
                    sent_count = CASE WHEN r.window_start <= now() - interval '1 hour'
                                      THEN 1 ELSE r.sent_count + 1 END,
                    window_start = CASE WHEN r.window_start <= now() - interval '1 hour'
                                        THEN now() ELSE r.window_start END
                """, userId, hash);
    }

    Optional<String> takeAttempt(long userId) {
        return db.query("""
                UPDATE password_resets SET attempts = attempts + 1
                WHERE user_id = ? AND attempts < 5
                    AND sent_at > clock_timestamp() - interval '10 minutes'
                RETURNING code_hash
                """, (rs, row) -> rs.getString(1), userId).stream().findFirst();
    }

    void invalidate(long userId) {
        // Giữ bộ đếm gửi thư kể cả khi đặt lại thành công.
        db.update("UPDATE password_resets SET attempts = 5, code_hash = '' WHERE user_id = ?",
                userId);
    }
}

package com.example.backend.ai;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class AiQuotaRepository {

    private static final String RESERVATION_SELECT = """
            SELECT id, status, request_fingerprint, quota_date, quota_plan_type, quota_requests_per_day,
                   quota_suggestions_per_request, quota_reserved_until, quota_consumed
            FROM public.ai_requests
            WHERE user_id = ? AND idempotency_key IS NOT NULL
            """;

    private final JdbcTemplate jdbc;

    AiQuotaRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Instant now() {
        return jdbc.queryForObject("SELECT clock_timestamp()", (rs, row) -> rs.getTimestamp(1).toInstant());
    }

    Optional<Account> account(long userId, boolean forUpdate) {
        String sql = """
                SELECT u.role, u.status, COALESCE(s.plan_type, 'FREE') AS plan_type
                FROM public.users u LEFT JOIN public.user_settings s ON s.user_id = u.id
                WHERE u.id = ?
                """ + (forUpdate ? "FOR NO KEY UPDATE OF u" : "");
        return jdbc.query(sql, (rs, row) -> new Account(rs.getString("role"), rs.getString("status"),
                rs.getString("plan_type")), userId).stream().findFirst();
    }

    Usage usage(long userId, LocalDate date, Instant now) {
        return jdbc.queryForObject("""
                SELECT count(*) FILTER (WHERE quota_consumed) AS used,
                       count(*) FILTER (WHERE status = 'QUEUED' AND quota_reserved_until > ?) AS reserved
                FROM public.ai_requests WHERE user_id = ? AND quota_date = ?
                """, (rs, row) -> new Usage(rs.getInt("used"), rs.getInt("reserved")), Timestamp.from(now), userId, date);
    }

    Optional<StoredReservation> findByKey(long userId, UUID key) {
        return jdbc.query(RESERVATION_SELECT + "AND idempotency_key = ?", AiQuotaRepository::reservation, userId, key)
                .stream().findFirst();
    }

    Optional<StoredReservation> findById(long userId, long requestId) {
        return jdbc.query(RESERVATION_SELECT + "AND id = ?", AiQuotaRepository::reservation, userId, requestId)
                .stream().findFirst();
    }

    long reserve(long userId, UUID key, String fingerprint, AiQuota quota, Instant now, Instant reservedUntil) {
        return jdbc.queryForObject("""
                INSERT INTO public.ai_requests (
                    user_id, idempotency_key, request_fingerprint, quota_date, quota_plan_type,
                    quota_requests_per_day, quota_suggestions_per_request, created_at, quota_reserved_until
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                RETURNING id
                """, Long.class, userId, key, fingerprint, quota.quotaDate(), quota.planType(),
                quota.requestsPerDay(), quota.suggestionsPerRequest(), Timestamp.from(now), Timestamp.from(reservedUntil));
    }

    void snapshot(long requestId, AiQuota quota) {
        jdbc.update("UPDATE ai_requests SET used_at_result=?, remaining_at_result=? WHERE id=?",
                quota.requestsUsedToday(), quota.requestsRemainingToday(), requestId);
    }

    AiQuota snapshot(long userId, long id) {
        return jdbc.queryForObject("""
                SELECT quota_plan_type, used_at_result, quota_requests_per_day, remaining_at_result,
                       quota_suggestions_per_request, quota_date FROM ai_requests WHERE user_id=? AND id=?
                """, (rs, row) -> new AiQuota(rs.getString(1), rs.getInt(2), rs.getInt(3), rs.getInt(4),
                rs.getInt(5), rs.getObject(6, LocalDate.class)), userId, id);
    }

    void settle(long requestId, AiQuotaService.RequestStatus status, boolean consumed, Instant now) {
        jdbc.update("""
                UPDATE public.ai_requests SET status = ?, quota_consumed = ?, completed_at = ? WHERE id = ?
                """, status.name(), consumed, Timestamp.from(now), requestId);
    }

    void startTracking(long id, String model, String catalogVersion) {
        jdbc.update("UPDATE ai_requests SET model_name = ?, quota_catalog_version = ? WHERE id = ?",
                model, catalogVersion, id);
    }

    boolean saveUsageOnce(long id, AiRequestAccounting.Usage usage) {
        return jdbc.update("""
                UPDATE ai_requests SET token_input = ?, token_output = ?, cost_cents = ?
                WHERE id = ? AND token_input IS NULL
                """, usage.inputTokens(), usage.outputTokens(), usage.costCents(), id) == 1;
    }

    record Metadata(String model, String catalogVersion, Instant createdAt, Instant completedAt) {}

    Metadata metadata(long id) {
        return jdbc.queryForObject("""
                SELECT model_name, quota_catalog_version, created_at, completed_at FROM ai_requests WHERE id = ?
                """, (rs, row) -> new Metadata(rs.getString(1), rs.getString(2), rs.getTimestamp(3).toInstant(),
                rs.getTimestamp(4) == null ? null : rs.getTimestamp(4).toInstant()), id);
    }

    private static StoredReservation reservation(ResultSet rs, int row) throws SQLException {
        return new StoredReservation(rs.getLong("id"), AiQuotaService.RequestStatus.valueOf(rs.getString("status")),
                rs.getString("request_fingerprint"), rs.getObject("quota_date", LocalDate.class),
                rs.getString("quota_plan_type"), rs.getInt("quota_requests_per_day"),
                rs.getInt("quota_suggestions_per_request"), rs.getTimestamp("quota_reserved_until").toInstant(),
                rs.getBoolean("quota_consumed"));
    }

    record Account(String role, String status, String plan) {}

    record Usage(int used, int reserved) {}

    record StoredReservation(long id, AiQuotaService.RequestStatus status, String fingerprint, LocalDate date,
                             String plan, int requestsPerDay, int suggestionsPerRequest, Instant reservedUntil,
                             boolean consumed) {}
}

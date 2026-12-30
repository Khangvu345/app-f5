package com.example.backend.aiops;

import static com.example.backend.aiops.AiOperationsDtos.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class AiOperationsRepository {

    private static final String INSERT_AI_LOG = """
            INSERT INTO public.ai_operation_logs (
                operation, outcome, request_id, created_at, completed_at, error_code, status,
                fallback_used, model, token_input, token_output, cost_cents, build_sha, catalog_version,
                plan_type, requests_per_day, suggestions_per_request
            ) VALUES (
                :operation, :outcome, :requestId, :createdAt, :completedAt, :errorCode, :status,
                :fallbackUsed, :model, :tokenInput, :tokenOutput, :costCents, :buildSha, :catalogVersion,
                :planType, :requestsPerDay, :suggestionsPerRequest
            )
            """;

    private static final String SELECT_LOG = """
            SELECT l.*, p.input_usd_per_million, p.output_usd_per_million,
                   p.effective_at, p.created_by
            FROM public.ai_operation_logs l
            LEFT JOIN public.ai_price_versions p ON p.id = l.price_version_id
            """;

    private final NamedParameterJdbcTemplate jdbc;

    AiOperationsRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    void writeAiLog(Operation operation, AiLogEvent event, String buildSha) {
        Outcome outcome = switch (event.status()) {
            case QUEUED -> Outcome.PENDING;
            case FAILED -> Outcome.FAILURE;
            default -> Outcome.SUCCESS;
        };
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("operation", operation.name()).addValue("outcome", outcome.name())
                .addValue("requestId", event.requestId()).addValue("status", event.status().name())
                .addValue("createdAt", timestamp(event.createdAt()), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("completedAt", timestamp(event.completedAt()), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("fallbackUsed", event.fallbackUsed()).addValue("errorCode", event.errorCode())
                .addValue("model", event.model()).addValue("tokenInput", event.tokenInput())
                .addValue("tokenOutput", event.tokenOutput()).addValue("costCents", event.costCents())
                .addValue("buildSha", buildSha).addValue("catalogVersion", event.catalogVersion())
                .addValue("planType", event.planType()).addValue("requestsPerDay", event.requestsPerDay())
                .addValue("suggestionsPerRequest", event.suggestionsPerRequest());
        if (operation == Operation.AI_FALLBACK) {
            jdbc.update(INSERT_AI_LOG, params);
            return;
        }
        jdbc.update(INSERT_AI_LOG + """
                ON CONFLICT (request_id) WHERE operation = 'AI_REQUEST' DO UPDATE SET
                    outcome = EXCLUDED.outcome, completed_at = EXCLUDED.completed_at,
                    error_code = EXCLUDED.error_code, status = EXCLUDED.status,
                    fallback_used = EXCLUDED.fallback_used, model = EXCLUDED.model,
                    token_input = EXCLUDED.token_input, token_output = EXCLUDED.token_output,
                    cost_cents = EXCLUDED.cost_cents, build_sha = EXCLUDED.build_sha,
                    catalog_version = EXCLUDED.catalog_version, plan_type = EXCLUDED.plan_type,
                    requests_per_day = EXCLUDED.requests_per_day,
                    suggestions_per_request = EXCLUDED.suggestions_per_request
                WHERE ai_operation_logs.status = 'QUEUED' AND EXCLUDED.status <> 'QUEUED'
                """, params);
    }

    void writeProductSuccess(Operation operation, Long productId, String catalogVersion, String buildSha) {
        jdbc.update("""
                INSERT INTO public.ai_operation_logs (
                    operation, outcome, product_id, completed_at, catalog_version, build_sha
                ) VALUES (
                    :operation, 'SUCCESS', :productId, statement_timestamp(), :catalogVersion, :buildSha
                )
                """, new MapSqlParameterSource().addValue("operation", operation.name())
                .addValue("productId", productId)
                .addValue("catalogVersion", catalogVersion).addValue("buildSha", buildSha));
    }

    void writeProductFailure(Operation operation, Long productId, String errorCode, String buildSha) {
        jdbc.update("""
                INSERT INTO public.ai_operation_logs (
                    operation, outcome, product_id, completed_at, error_code, catalog_version, build_sha
                )
                SELECT :operation, 'FAILURE', :productId, statement_timestamp(), :errorCode, version::text, :buildSha
                FROM public.product_catalog_state
                """, new MapSqlParameterSource().addValue("operation", operation.name())
                        .addValue("productId", productId).addValue("errorCode", errorCode)
                        .addValue("buildSha", buildSha));
    }

    List<AdminAiStats> stats(Instant from, Instant to, String model) {
        MapSqlParameterSource params = new MapSqlParameterSource();
        StringBuilder filters = new StringBuilder();
        append(filters, params, "created_at >=", "from", timestamp(from));
        append(filters, params, "created_at <", "to", timestamp(to));
        append(filters, params, "model =", "model", model);
        return jdbc.query("""
                SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS stat_date, model,
                    count(*) FILTER (WHERE status IN ('GENERATED', 'PARTIAL')) AS requests,
                    count(*) FILTER (WHERE status = 'QUEUED') AS queued,
                    count(*) FILTER (WHERE status = 'GENERATED') AS generated,
                    count(*) FILTER (WHERE status = 'PARTIAL') AS partial,
                    count(*) FILTER (WHERE status = 'EMPTY') AS empty,
                    count(*) FILTER (WHERE status = 'FAILED') AS failed,
                    sum(token_input) AS token_input, sum(token_output) AS token_output,
                    coalesce(sum(cost_usd), 0) AS total_usd,
                    count(*) FILTER (WHERE cost_usd IS NULL AND status <> 'QUEUED') AS unpriced
                FROM public.ai_operation_logs WHERE operation = 'AI_REQUEST'
                """ + filters + " GROUP BY stat_date, model ORDER BY stat_date DESC, model", params,
                (rs, row) -> new AdminAiStats(rs.getObject("stat_date", LocalDate.class), rs.getString("model"),
                        rs.getLong("requests"), rs.getLong("queued"), rs.getLong("generated"),
                        rs.getLong("partial"), rs.getLong("empty"), rs.getLong("failed"),
                        rs.getLong("token_input"), rs.getLong("token_output"),
                        rs.getBigDecimal("total_usd"), rs.getLong("unpriced")));
    }

    // Chỉ cộng bản ghi chính. Sự kiện dự phòng của cùng yêu cầu không tạo thêm chi phí.
    List<AdminAiCost> costs(Instant from, Instant to, String model) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("from", timestamp(from))
                .addValue("to", timestamp(to))
                .addValue("model", model, Types.VARCHAR);
        return jdbc.query("""
                SELECT l.model, l.price_version_id, p.input_usd_per_million,
                       p.output_usd_per_million, p.effective_at, p.created_by,
                       count(*) AS requests, coalesce(sum(l.cost_usd), 0) AS total_usd,
                       count(*) FILTER (WHERE l.cost_usd IS NULL) AS unpriced
                FROM public.ai_operation_logs l
                LEFT JOIN public.ai_price_versions p ON p.id = l.price_version_id
                WHERE l.operation = 'AI_REQUEST' AND l.status <> 'QUEUED'
                  AND l.created_at >= :from AND l.created_at < :to
                  AND (:model IS NULL OR l.model = :model)
                GROUP BY l.model, l.price_version_id, p.id
                ORDER BY l.model, p.effective_at DESC NULLS LAST, p.id DESC
                """, params, (rs, row) -> new AdminAiCost(
                rs.getString("model"), AiPricingService.price(rs), rs.getLong("requests"),
                rs.getBigDecimal("total_usd"), rs.getLong("unpriced")));
    }

    AdminAiLogPage logs(Instant from, Instant to, String model, String errorCode, AiStatus status,
                       Long productId, Long requestId, int page, int size) {
        MapSqlParameterSource params = new MapSqlParameterSource();
        StringBuilder filters = new StringBuilder(" WHERE true");
        append(filters, params, "created_at >=", "from", timestamp(from));
        append(filters, params, "created_at <", "to", timestamp(to));
        append(filters, params, "l.model =", "model", model);
        append(filters, params, "error_code =", "errorCode", errorCode);
        append(filters, params, "status =", "status", status == null ? null : status.name());
        append(filters, params, "product_id =", "productId", productId);
        append(filters, params, "request_id =", "requestId", requestId);
        long total = jdbc.queryForObject("SELECT count(*) FROM public.ai_operation_logs l" + filters,
                params, Long.class);
        params.addValue("size", size).addValue("offset", (long) page * size);
        List<AdminAiLog> items = jdbc.query(SELECT_LOG + filters
                + " ORDER BY l.created_at DESC, l.id DESC LIMIT :size OFFSET :offset", params,
                (rs, row) -> log(rs));
        return new AdminAiLogPage(items, page, size, total);
    }

    Optional<AdminAiLog> log(long id) {
        return jdbc.query(SELECT_LOG + " WHERE l.id = :id", Map.of("id", id),
                (rs, row) -> log(rs)).stream().findFirst();
    }

    private static void append(StringBuilder filters, MapSqlParameterSource params, String expression, String name,
                               Object value) {
        if (value != null) {
            filters.append(" AND ").append(expression).append(" :").append(name);
            params.addValue(name, value);
        }
    }

    private static AdminAiLog log(ResultSet rs) throws SQLException {
        var completedAt = rs.getObject("completed_at", OffsetDateTime.class);
        String status = rs.getString("status");
        return new AdminAiLog(rs.getString("id"), Operation.valueOf(rs.getString("operation")),
                Outcome.valueOf(rs.getString("outcome")), rs.getObject("fallback_used", Boolean.class),
                rs.getString("request_id"), rs.getString("product_id"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                completedAt == null ? null : completedAt.toInstant(), rs.getString("error_code"),
                status == null ? null : AiStatus.valueOf(status), rs.getString("model"),
                rs.getObject("token_input", Long.class), rs.getObject("token_output", Long.class),
                rs.getBigDecimal("cost_usd"), AiPricingService.price(rs),
                rs.getString("build_sha"), rs.getString("catalog_version"),
                rs.getString("plan_type"), rs.getObject("requests_per_day", Integer.class),
                rs.getObject("suggestions_per_request", Integer.class));
    }

    private static OffsetDateTime timestamp(Instant value) {
        return value == null ? null : value.atOffset(ZoneOffset.UTC);
    }
}

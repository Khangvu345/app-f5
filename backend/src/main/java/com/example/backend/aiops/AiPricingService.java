package com.example.backend.aiops;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;

import com.example.backend.aiops.AiOperationsDtos.AiLogEvent;
import com.example.backend.aiops.AiOperationsDtos.AiStatus;
import com.example.backend.common.ApiException;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiPricingService {
    private static final BigDecimal MAX_RATE = new BigDecimal("999999.9999");

    private final JdbcTemplate jdbc;
    private final String model;

    public AiPricingService(JdbcTemplate jdbc,
                            @Value("${app.gift-ai.model:}") String model) {
        this.jdbc = jdbc;
        this.model = model.matches("[a-zA-Z0-9._-]{1,100}") ? model : null;
    }

    public record Price(
            String id,
            String model,
            BigDecimal inputUsdPerMillion,
            BigDecimal outputUsdPerMillion,
            Instant effectiveAt,
            String createdBy) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Config(String model, Price current, List<Price> history) {}

    public Config config() {
        if (model == null) return new Config(null, null, List.of());

        List<Price> history = jdbc.query("""
                SELECT id AS price_version_id, model, input_usd_per_million,
                       output_usd_per_million, effective_at, created_by
                FROM public.ai_price_versions
                WHERE model = ? AND effective_at <= statement_timestamp()
                ORDER BY effective_at DESC, id DESC
                """, (rs, row) -> price(rs), model);
        Price current = history.isEmpty() ? null : history.getFirst();
        return new Config(model, current, history);
    }

    @Transactional
    public Config update(long adminId, String expectedModel,
                         BigDecimal inputUsdPerMillion,
                         BigDecimal outputUsdPerMillion) {
        if (model == null) {
            throw ApiException.conflict("AI_MODEL_NOT_CONFIGURED",
                    "Chưa cấu hình model Gemini hợp lệ trên máy chủ.");
        }
        if (!model.equals(expectedModel)) {
            throw ApiException.conflict("AI_MODEL_CHANGED",
                    "Model đã thay đổi. Hãy tải lại trước khi đặt giá.");
        }
        validate(inputUsdPerMillion);
        validate(outputUsdPerMillion);
        jdbc.update("""
                INSERT INTO public.ai_price_versions (
                    model, created_by, input_usd_per_million, output_usd_per_million
                ) VALUES (?, ?, ?, ?)
                """, model, adminId, inputUsdPerMillion, outputUsdPerMillion);
        return config();
    }

    private static void validate(BigDecimal rate) {
        if (rate == null || rate.signum() < 0 || rate.compareTo(MAX_RATE) > 0
                || rate.stripTrailingZeros().scale() > 4) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Đơn giá từ 0 đến 999999,9999 USD, tối đa 4 chữ số thập phân.");
        }
    }

    public static Price price(ResultSet rs) throws SQLException {
        String id = rs.getString("price_version_id");
        if (id == null) return null;
        return new Price(id, rs.getString("model"),
                rs.getBigDecimal("input_usd_per_million"),
                rs.getBigDecimal("output_usd_per_million"),
                rs.getTimestamp("effective_at").toInstant(),
                rs.getString("created_by"));
    }

    // Cùng giao dịch với việc giữ lượt hoặc chốt token của yêu cầu.
    void recordRequest(AiLogEvent event) {
        if (event.status() == AiStatus.QUEUED) {
            pinPrice(event.requestId());
        } else {
            saveCost(event.requestId());
        }
        copyToLogs(event.requestId());
    }

    private void pinPrice(long requestId) {
        jdbc.update("""
                UPDATE public.ai_requests r SET price_version_id = (
                    SELECT p.id FROM public.ai_price_versions p
                    WHERE p.model = r.model_name AND p.effective_at <= r.created_at
                    ORDER BY p.effective_at DESC, p.id DESC
                    LIMIT 1
                )
                WHERE r.id = ? AND r.status = 'QUEUED'
                  AND r.price_version_id IS NULL AND r.model_name <> 'catalog-only'
                """, requestId);
    }

    private void saveCost(long requestId) {
        // Thiếu giá và có token thì giữ NULL. Không dùng token thì không tốn phí.
        jdbc.update("""
                UPDATE public.ai_requests r SET cost_usd = CASE
                    WHEN r.token_input = 0 AND r.token_output = 0 THEN 0
                    ELSE (
                        SELECT (r.token_input * p.input_usd_per_million
                              + r.token_output * p.output_usd_per_million) * 0.000001
                        FROM public.ai_price_versions p
                        WHERE p.id = r.price_version_id
                    )
                END
                WHERE r.id = ? AND r.cost_usd IS NULL AND r.token_input IS NOT NULL
                """, requestId);
    }

    void copyToLogs(long requestId) {
        jdbc.update("""
                UPDATE public.ai_operation_logs l
                SET price_version_id = r.price_version_id, cost_usd = r.cost_usd
                FROM public.ai_requests r
                WHERE r.id = ? AND l.request_id = r.id
                  AND l.operation IN ('AI_REQUEST', 'AI_FALLBACK')
                """, requestId);
    }
}

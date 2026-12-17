package com.example.backend;

import static com.example.backend.ai.AiQuotaService.RequestStatus.EMPTY;
import static com.example.backend.ai.AiQuotaService.RequestStatus.PARTIAL;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.UUID;

import com.example.backend.ai.AiRequestAccounting;
import com.example.backend.ai.AiRequestAccounting.Usage;
import com.example.backend.aiops.AiOperationsService;
import com.example.backend.aiops.AiPricingService;
import com.example.backend.auth.AuthService;
import com.example.backend.auth.dto.RegisterRequest;
import com.example.backend.common.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class AiPricingPostgresTest extends PostgresTestSupport {
    private static final String HASH = "a".repeat(64);
    private static final String MODEL = "gemini-test";

    @Test
    void pinsPriceBeforeReplyAndCountsFallbackOnlyOnce() {
        withDatabase("fresh", app -> {
            var db = app.getBean(JdbcTemplate.class);
            var accounting = app.getBean(AiRequestAccounting.class);
            var logs = app.getBean(AiOperationsService.class);
            long user = register(app.getBean(AuthService.class));
            var pricing = new AiPricingService(db, MODEL);
            var first = pricing.update(42, MODEL, new BigDecimal("0.0001"),
                    new BigDecimal("0.25")).current();
            UUID key = UUID.randomUUID();
            long id = accounting.begin(user, key, HASH, MODEL, "1").requestId();

            // Đổi giá khi đang chờ kết quả. Lượt đã gửi giữ nguyên đơn giá cũ.
            var second = pricing.update(43, MODEL, BigDecimal.ONE, BigDecimal.TEN);
            assertThat(second.history()).containsExactly(second.current(), first);
            assertThat(first.createdBy()).isEqualTo("42");
            var usage = new Usage(1, 2, 0, true, "MODEL_TIMEOUT");
            accounting.finish(user, id, PARTIAL, 1, usage);
            accounting.begin(user, key, HASH, MODEL, "2");
            accounting.finish(user, id, PARTIAL, 1, usage);

            assertThat(cost(db, id)).isEqualByComparingTo("0.0000005001");
            var entries = logs.logs(null, null, MODEL, null, null, null, id, 0, 10);
            assertThat(entries.items()).hasSize(2).allSatisfy(row -> {
                assertThat(row.price()).isEqualTo(first);
                assertThat(row.costUsd()).isEqualByComparingTo("0.0000005001");
            });

            long next = begin(accounting, user, MODEL);
            accounting.finish(user, next, PARTIAL, 1, new Usage(1, 2, 0, false, null));
            assertThat(cost(db, next)).isEqualByComparingTo("0.000021");
            var month = YearMonth.from(entries.items().getFirst().createdAt()
                    .atZone(ZoneId.of("Asia/Ho_Chi_Minh")));
            var totals = logs.costs(month.toString(), MODEL);
            assertThat(totals).hasSize(2);
            assertThat(totals.stream().map(row -> row.totalCostUsd())
                    .reduce(BigDecimal.ZERO, BigDecimal::add))
                    .isEqualByComparingTo("0.0000215001");
        });
    }

    @Test
    void distinguishesMissingAndZeroPricesAcrossModels() {
        withDatabase("fresh", app -> {
            var db = app.getBean(JdbcTemplate.class);
            var accounting = app.getBean(AiRequestAccounting.class);
            long user = register(app.getBean(AuthService.class));
            var pricing = new AiPricingService(db, MODEL);
            assertThat(pricing.config().current()).isNull();
            long missing = begin(accounting, user, MODEL);
            pricing.update(42, MODEL, BigDecimal.ZERO, BigDecimal.ZERO);
            var usage = new Usage(100, 10, 0, false, null);
            accounting.finish(user, missing, EMPTY, 0, usage);
            assertThat(cost(db, missing)).isNull();

            long free = begin(accounting, user, MODEL);
            accounting.finish(user, free, EMPTY, 0, usage);
            assertThat(cost(db, free)).isZero();

            var other = new AiPricingService(db, "gemini-other");
            assertThat(other.config().history()).isEmpty();
            long unpriced = begin(accounting, user, "gemini-other");
            accounting.finish(user, unpriced, EMPTY, 0, usage);
            assertThat(cost(db, unpriced)).isNull();

            long local = begin(accounting, user, "catalog-only");
            accounting.finish(user, local, PARTIAL, 1,
                    new Usage(0, 0, 0, true, "AI_NOT_CONFIGURED"));
            assertThat(cost(db, local)).isZero();

            assertThatThrownBy(() -> other.update(42, MODEL, BigDecimal.ONE, BigDecimal.ONE))
                    .isInstanceOf(ApiException.class);
            for (String invalid : new String[]{"-1", "0.00001", "1000000"}) {
                assertThatThrownBy(() -> pricing.update(42, MODEL,
                        new BigDecimal(invalid), BigDecimal.ONE))
                        .isInstanceOf(ApiException.class);
            }
            assertThat(pricing.config().history()).hasSize(1);
        });
    }

    private long register(AuthService auth) {
        var request = new RegisterRequest("Demo", "test@example.invalid", "test-only");
        return Long.parseLong(auth.register(request).user().id());
    }

    private long begin(AiRequestAccounting accounting, long user, String model) {
        return accounting.begin(user, UUID.randomUUID(), HASH, model, "1").requestId();
    }

    private BigDecimal cost(JdbcTemplate db, long id) {
        return db.queryForObject("SELECT cost_usd FROM ai_requests WHERE id = ?",
                BigDecimal.class, id);
    }
}

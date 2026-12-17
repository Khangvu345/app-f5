package com.example.backend;

import static com.example.backend.ai.AiQuotaService.RequestStatus.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import com.example.backend.ai.AiRequestAccounting;
import com.example.backend.ai.AiRequestAccounting.Usage;
import com.example.backend.aiops.AiOperationsService;
import com.example.backend.auth.AuthService;
import com.example.backend.auth.dto.RegisterRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class AiRequestAccountingTest extends PostgresTestSupport {
    @Test
    void reconcilesRetriesFallbackAndEmptyResultsWithoutDoubleCounting() {
        withDatabase("fresh", app -> {
            var accounting = app.getBean(AiRequestAccounting.class);
            var logs = app.getBean(AiOperationsService.class);
            var db = app.getBean(JdbcTemplate.class);
            long user = Long.parseLong(app.getBean(AuthService.class).register(
                    new RegisterRequest("Demo", "test@example.invalid", "test-only")).user().id());
            UUID key = UUID.randomUUID();
            String hash = "a".repeat(64);
            long id = accounting.begin(user, key, hash, "gemini-test", "42").requestId();
            var usage = new Usage(32, 12, 4, true, "MODEL_TIMEOUT");
            var result = accounting.finish(user, id, PARTIAL, 2, usage);
            assertThat(result.quota().requestsRemainingToday()).isEqualTo(1);
            assertThat(accounting.begin(user, key, hash, "gemini-test", "43")).isEqualTo(result);
            assertThat(accounting.finish(user, id, PARTIAL, 2, usage)).isEqualTo(result);
            assertThat(db.queryForObject("""
                    SELECT count(*) FROM ai_requests WHERE id = ? AND quota_consumed AND cost_cents = 4
                        AND token_input = 32 AND token_output = 12 AND model_name = 'gemini-test'
                    """, Integer.class, id)).isOne();
            var entries = logs.logs(null, null, null, null, null, null, id, 0, 10);
            assertThat(entries.items()).hasSize(2).allSatisfy(log -> {
                assertThat(log.catalogVersion()).isEqualTo("42");
                assertThat(log.requestId()).isEqualTo(Long.toString(id));
            });
            var next = accounting.begin(user, UUID.randomUUID(), hash, "gemini-test", "43");
            var empty = accounting.finish(user, next.requestId(), GENERATED, 0, new Usage(8, 0, 1, false, null));
            assertThat(empty.status()).isEqualTo(EMPTY);
            assertThat(empty.quota().requestsRemainingToday()).isOne();
            var stats = logs.stats(null, null, "gemini-test");
            assertThat(stats.stream().mapToLong(row -> row.requests()).sum()).isOne();
            assertThat(stats.stream().mapToLong(row -> row.totalTokensIn()).sum()).isEqualTo(40);
            assertThat(stats.stream().mapToLong(row -> row.unpricedRequests()).sum()).isEqualTo(2);
            assertThat(stats).allSatisfy(row -> assertThat(row.totalCostUsd()).isZero());
        });
    }
}

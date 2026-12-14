package com.example.backend;

import static com.example.backend.ai.AiQuotaService.RequestStatus.EMPTY;
import static com.example.backend.ai.AiQuotaService.RequestStatus.FAILED;
import static com.example.backend.ai.AiQuotaService.RequestStatus.GENERATED;
import static com.example.backend.ai.AiQuotaService.RequestStatus.PARTIAL;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.PATCH;
import static org.springframework.http.HttpMethod.POST;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import com.example.backend.ai.AiQuotaService;
import com.example.backend.ai.AiQuotaService.Reservation;
import com.example.backend.auth.AuthService;
import com.example.backend.auth.dto.RegisterRequest;
import com.example.backend.common.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class AiQuotaPostgresTest extends PostgresTestSupport {

    private static final String QUOTA_PATH = "/ai/quota";
    private static final String ADMIN_PATH = "/admin/plan-limits";
    private static final String REQUEST_LIMIT = "ai_requests_per_day";
    private static final String PRODUCT_LIMIT = "ai_suggestions_per_request";
    private static final String FINGERPRINT = "a".repeat(64);

    @Test
    void enforcesRolesAndAppliesOnlyValidPlanLimitUpdates() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            var member = request(http, POST, "/auth/register", null, Map.of(
                    "displayName", "Member", "email", "member@example.invalid", "password", "quota-test"), 201);
            var admin = request(http, POST, "/auth/register", null, Map.of(
                    "displayName", "Admin", "email", "admin@example.invalid", "password", "quota-test"), 201);
            long memberId = Long.parseLong(member.at("/user/id").stringValue());
            long adminId = Long.parseLong(admin.at("/user/id").stringValue());
            jdbc.update("UPDATE public.users SET role = 'ADMIN' WHERE id = ?", adminId);
            String adminToken = admin.path("accessToken").stringValue();
            String memberToken = member.path("accessToken").stringValue();

            request(http, GET, QUOTA_PATH, null, null, 401);
            request(http, GET, QUOTA_PATH, adminToken, null, 403);
            request(http, GET, ADMIN_PATH, null, null, 401);
            request(http, PATCH, ADMIN_PATH, null, patch("PREMIUM", limit(PRODUCT_LIMIT, 10)), 401);
            request(http, GET, ADMIN_PATH, memberToken, null, 403);
            request(http, PATCH, ADMIN_PATH, memberToken, patch("PREMIUM", limit(PRODUCT_LIMIT, 10)), 403);

            var free = request(http, GET, QUOTA_PATH, memberToken, null, 200);
            assertThat(free.path("requestsPerDay").intValue()).isEqualTo(2);
            assertThat(free.path("suggestionsPerRequest").intValue()).isEqualTo(3);
            assertThat(free.path("quotaDate").stringValue())
                    .isEqualTo(LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).toString());
            request(http, PATCH, ADMIN_PATH, adminToken, patch("FREE", limit(PRODUCT_LIMIT, 4)), 400);

            jdbc.update("UPDATE public.user_settings SET plan_type = 'PREMIUM' WHERE user_id = ?", memberId);
            request(http, GET, ADMIN_PATH, memberToken, null, 403);
            request(http, PATCH, ADMIN_PATH, memberToken, patch("PREMIUM", limit(PRODUCT_LIMIT, 10)), 403);
            assertPlan(request(http, GET, QUOTA_PATH, memberToken, null, 200), 10, 5);
            var service = app.getBean(AiQuotaService.class);
            var original = service.reserve(memberId, UUID.randomUUID(), FINGERPRINT);

            var changed = request(http, PATCH, ADMIN_PATH, adminToken,
                    patch("PREMIUM", limit(REQUEST_LIMIT, 4), limit(PRODUCT_LIMIT, 10)), 200);
            assertThat(findLimit(changed, "PREMIUM", PRODUCT_LIMIT).intValue()).isEqualTo(10);
            var originalResult = service.settle(memberId, original.requestId(), GENERATED, 1);
            assertThat(originalResult.quota().suggestionsPerRequest()).isEqualTo(5);
            var current = request(http, GET, QUOTA_PATH, memberToken, null, 200);
            assertPlan(current, 4, 10);
            assertThat(current.path("requestsUsedToday").intValue()).isOne();
            assertThat(current.path("requestsRemainingToday").intValue()).isEqualTo(3);
            var next = service.reserve(memberId, UUID.randomUUID(), FINGERPRINT);
            assertThat(next.quota().suggestionsPerRequest()).isEqualTo(10);
            assertThatThrownBy(() -> service.settle(memberId, next.requestId(), GENERATED, 11))
                    .isInstanceOf(IllegalArgumentException.class);
            service.settle(memberId, next.requestId(), PARTIAL, 10);

            var invalid = request(http, PATCH, ADMIN_PATH, adminToken,
                    patch("PREMIUM", limit(REQUEST_LIMIT, 2), limit(PRODUCT_LIMIT, 11)), 400);
            assertThat(invalid.path("code").stringValue()).isEqualTo("VALIDATION_ERROR");
            request(http, PATCH, ADMIN_PATH, adminToken, patch("PREMIUM", limit(PRODUCT_LIMIT, 0)), 400);
            request(http, PATCH, ADMIN_PATH, adminToken, patch("PREMIUM", limit(PRODUCT_LIMIT, 3), limit(PRODUCT_LIMIT, 5)), 400);
            request(http, PATCH, ADMIN_PATH, adminToken, patch("PREMIUM", Map.of("limitKey", PRODUCT_LIMIT)), 400);
            assertPlan(request(http, GET, QUOTA_PATH, memberToken, null, 200), 4, 10);

            var unconfigured = request(http, PATCH, ADMIN_PATH, adminToken, patch("PREMIUM", limit(PRODUCT_LIMIT, null)), 200);
            assertThat(findLimit(unconfigured, "PREMIUM", PRODUCT_LIMIT).isNull()).isTrue();
            assertThat(request(http, GET, QUOTA_PATH, memberToken, null, 503).path("code").stringValue())
                    .isEqualTo("AI_QUOTA_NOT_CONFIGURED");
            assertApiError(() -> service.reserve(memberId, UUID.randomUUID(), FINGERPRINT),
                    HttpStatus.SERVICE_UNAVAILABLE, "AI_QUOTA_NOT_CONFIGURED");
            assertThat(jdbc.queryForObject("SELECT count(*) FROM public.ai_requests", Integer.class)).isEqualTo(2);

            request(http, PATCH, ADMIN_PATH, adminToken, patch("PREMIUM", limit(PRODUCT_LIMIT, 10)), 200);
            jdbc.update("DELETE FROM public.plan_limits WHERE plan_type = 'PREMIUM' AND limit_key = ?", REQUEST_LIMIT);
            assertThat(findLimit(request(http, GET, ADMIN_PATH, adminToken, null, 200), "PREMIUM", REQUEST_LIMIT)
                    .isNull()).isTrue();
            request(http, GET, QUOTA_PATH, memberToken, null, 503);
            request(http, PATCH, ADMIN_PATH, adminToken, patch("PREMIUM", limit(REQUEST_LIMIT, 10)), 200);
            assertPlan(request(http, GET, QUOTA_PATH, memberToken, null, 200), 10, 10);
        });
    }

    @Test
    void atomicallyReservesTheLastFreeRequestAndReplaysTheSameId() {
        withDatabase("fresh", app -> {
            var service = app.getBean(AiQuotaService.class);
            long userId = register(app, "one");
            long otherId = register(app, "other");
            var first = service.reserve(userId, UUID.randomUUID(), FINGERPRINT);
            var firstResult = service.settle(userId, first.requestId(), GENERATED, 3);
            assertThat(firstResult.quotaConsumed()).isTrue();
            assertThat(firstResult.quota().requestsRemainingToday()).isOne();

            var start = new CountDownLatch(1);
            List<Attempt> attempts;
            try (var pool = Executors.newFixedThreadPool(2)) {
                var left = pool.submit(attempt(service, userId, start));
                var right = pool.submit(attempt(service, userId, start));
                start.countDown();
                attempts = List.of(left.get(10, TimeUnit.SECONDS), right.get(10, TimeUnit.SECONDS));
            } catch (Exception ex) {
                throw new AssertionError("Could not complete competing quota calls", ex);
            }
            assertThat(attempts).filteredOn(attempt -> attempt.reservation() == null).hasSize(1);
            Attempt winning = attempts.stream().filter(attempt -> attempt.reservation() != null).findFirst().orElseThrow();
            long id = winning.reservation().requestId();
            assertThat(service.getQuota(userId).requestsRemainingToday()).isZero();
            assertThat(service.getQuota(userId).requestsUsedToday()).isOne();
            assertApiError(() -> service.reserve(userId, winning.key(), FINGERPRINT),
                    HttpStatus.CONFLICT, "REQUEST_IN_PROGRESS");
            assertApiError(() -> service.reserve(userId, winning.key(), "b".repeat(64)),
                    HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT");
            assertApiError(() -> service.settle(otherId, id, PARTIAL, 1), HttpStatus.NOT_FOUND, "NOT_FOUND");

            var transaction = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
            assertThatThrownBy(() -> transaction.executeWithoutResult(status -> {
                service.settle(userId, id, PARTIAL, 1);
                throw new IllegalStateException("simulate history write failure");
            })).isInstanceOf(IllegalStateException.class);
            assertThat(service.getQuota(userId).requestsUsedToday()).isOne();

            Reservation settled = service.settle(userId, id, PARTIAL, 1);
            assertThat(settled.quotaConsumed()).isTrue();
            assertThat(settled.quota().requestsUsedToday()).isEqualTo(2);
            assertThat(settled.quota().requestsRemainingToday()).isZero();
            assertThat(service.settle(userId, id, PARTIAL, 1)).isEqualTo(settled);
            assertThat(service.reserve(userId, winning.key(), FINGERPRINT)).isEqualTo(settled);
            assertApiError(() -> service.reserve(userId, UUID.randomUUID(), FINGERPRINT),
                    HttpStatus.TOO_MANY_REQUESTS, "AI_QUOTA_EXCEEDED");
            assertThat(service.reserve(otherId, winning.key(), FINGERPRINT).requestId()).isNotEqualTo(id);
        });
    }

    @Test
    void releasesEmptyFailedAndExpiredReservationsAndSeparatesVietnamDays() {
        withDatabase("fresh", app -> {
            var service = app.getBean(AiQuotaService.class);
            var jdbc = app.getBean(JdbcTemplate.class);
            long userId = register(app, "rollover");
            var emptyKey = UUID.randomUUID();
            var empty = service.reserve(userId, emptyKey, FINGERPRINT);
            var emptyResult = service.settle(userId, empty.requestId(), GENERATED, 0);
            assertThat(emptyResult.status()).isEqualTo(EMPTY);
            assertThat(emptyResult.quotaConsumed()).isFalse();
            assertThat(service.reserve(userId, emptyKey, FINGERPRINT)).isEqualTo(emptyResult);

            var failedKey = UUID.randomUUID();
            var failed = service.reserve(userId, failedKey, FINGERPRINT);
            var failedResult = service.settle(userId, failed.requestId(), FAILED, 0);
            assertThat(failedResult.quotaConsumed()).isFalse();
            assertThat(service.reserve(userId, failedKey, FINGERPRINT)).isEqualTo(failedResult);

            var expiredKey = UUID.randomUUID();
            var expired = service.reserve(userId, expiredKey, FINGERPRINT);
            jdbc.update("UPDATE public.ai_requests SET quota_reserved_until = now() - interval '1 second' WHERE id = ?",
                    expired.requestId());
            assertThat(service.getQuota(userId).requestsRemainingToday()).isEqualTo(2);
            assertThat(service.reserve(userId, expiredKey, FINGERPRINT).status()).isEqualTo(FAILED);

            var pastKey = UUID.randomUUID();
            var past = service.reserve(userId, pastKey, FINGERPRINT);
            jdbc.update("UPDATE public.ai_requests SET quota_date = quota_date - 1 WHERE id = ?", past.requestId());
            var pastResult = service.settle(userId, past.requestId(), GENERATED, 1);
            assertThat(pastResult.quota().quotaDate()).isEqualTo(past.quota().quotaDate().minusDays(1));
            assertThat(pastResult.quota().requestsUsedToday()).isOne();
            assertThat(service.getQuota(userId).requestsUsedToday()).isZero();
            assertThat(service.getQuota(userId).requestsRemainingToday()).isEqualTo(2);
            assertThat(service.reserve(userId, pastKey, FINGERPRINT).requestId()).isEqualTo(past.requestId());
        });
    }

    private static Callable<Attempt> attempt(AiQuotaService service, long userId, CountDownLatch start) {
        return () -> {
            UUID key = UUID.randomUUID();
            start.await();
            try {
                return new Attempt(key, service.reserve(userId, key, FINGERPRINT));
            } catch (ApiException ex) {
                assertThat(ex.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                assertThat(ex.getCode()).isEqualTo("AI_QUOTA_EXCEEDED");
                return new Attempt(key, null);
            }
        };
    }

    private static long register(ConfigurableApplicationContext app, String name) {
        var response = app.getBean(AuthService.class).register(
                new RegisterRequest(name, name + "@example.invalid", "quota-test"));
        return Long.parseLong(response.user().id());
    }

    private static void assertPlan(JsonNode quota, int requests, int suggestions) {
        assertThat(quota.path("planType").stringValue()).isEqualTo("PREMIUM");
        assertThat(quota.path("requestsPerDay").intValue()).isEqualTo(requests);
        assertThat(quota.path("suggestionsPerRequest").intValue()).isEqualTo(suggestions);
    }

    private static void assertApiError(Runnable action, HttpStatus status, String code) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, ex -> {
            assertThat(ex.getStatus()).isEqualTo(status);
            assertThat(ex.getCode()).isEqualTo(code);
        });
    }

    private static Map<String, Object> limit(String key, Integer value) {
        var limit = new HashMap<String, Object>();
        limit.put("limitKey", key);
        limit.put("limitValue", value);
        return limit;
    }

    @SafeVarargs
    private static Map<String, Object> patch(String plan, Map<String, ?>... limits) {
        return Map.of("planType", plan, "limits", List.of(limits));
    }

    private static JsonNode findLimit(JsonNode limits, String plan, String key) {
        for (JsonNode limit : limits) {
            if (plan.equals(limit.path("planType").stringValue()) && key.equals(limit.path("limitKey").stringValue())) {
                return limit.path("limitValue");
            }
        }
        throw new AssertionError("Missing plan limit " + plan + "/" + key);
    }

    private record Attempt(UUID key, Reservation reservation) {}
}

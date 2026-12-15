package com.example.backend;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;

import com.example.backend.ai.GiftAiProperties;
import com.example.backend.catalog.DemoCatalog;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpMethod.GET;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class GiftSuggestionsPostgresTest extends PostgresTestSupport {
    @TestConfiguration
    static class Demo {
        @Bean
        @Primary
        GiftAiProperties demoAi() {
            return new GiftAiProperties("", "", true, Set.of(), BigDecimal.ZERO, BigDecimal.ZERO, false);
        }
    }

    @Test
    void preservesCatalogVersionsFiltersBothEdgesAndReplaysWithoutChargingAgain() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            var token = register(http);
            var criteria = Map.of("occasion", "Sinh nhật", "budgetMin", 300000, "budgetMax", 500000,
                    "interests", new String[]{"Đọc sách"});
            var key = UUID.randomUUID().toString();
            send(http, token, key, Map.of("occasion", " ", "budgetMax", 1), 400);
            send(http, token, key, Map.of("occasion", "Tết", "budgetMax", 1, "notes", "private"), 400);
            send(http, token, key, Map.of("occasion", "Tết", "budgetMin", 2, "budgetMax", 1), 400);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM ai_requests", Integer.class)).isZero();
            String sql = seed();
            jdbc.execute(sql);
            jdbc.execute(sql);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM catalog_products", Integer.class)).isEqualTo(32);
            var empty = send(http, token, UUID.randomUUID().toString(), Map.of("occasion", "Tết", "budgetMax", 100), 200);
            assertThat(empty.path("status").asString()).isEqualTo("EMPTY");
            assertThat(empty.path("quota").path("requestsRemainingToday").asInt()).isEqualTo(2);

            var first = send(http, token, key, criteria, 200);
            var gifts = first.path("suggestions");
            assertThat(gifts.size()).isEqualTo(3);
            assertThat(gifts.path(0).path("priceVnd").asInt()).isEqualTo(300000);
            assertThat(gifts.path(1).path("priceVnd").asInt()).isEqualTo(500000);
            assertThat(first.path("quota").path("requestsRemainingToday").asInt()).isEqualTo(1);
            assertThat(first.path("catalogVersion").asString()).isEqualTo("32");
            for (var gift : gifts) {
                assertThat(gift.path("caution").asString()).contains("dự phòng");
                assertThat(gift.path("storeAddress").asString()).contains("FAHASA");
                assertThat(gift.path("productId").isString()).isTrue();
                assertThat(gift.path("suggestionId").isString()).isTrue();
                assertThat(gift.path("requestId")).isEqualTo(first.path("requestId"));
                assertThat(gift.path("productVersion").asInt()).isOne();
            }
            jdbc.update("UPDATE product_catalog_state SET version=33");
            jdbc.update("""
                    INSERT INTO catalog_product_versions(product_id,version,catalog_version,active,title,price_vnd,store_address)
                    VALUES (1,2,33,true,'Đèn mới',500001,'40 Nguyễn Huệ')
                    """);
            jdbc.update("UPDATE catalog_products SET current_version=2 WHERE id=1");
            var replay = send(http, token, key, criteria, 200);
            assertThat(replay).isEqualTo(first);
            send(http, token, key, Map.of("occasion", "Khác", "budgetMax", 500000), 409);
            var next = send(http, token, UUID.randomUUID().toString(), criteria, 200);
            assertThat(next.path("suggestions").path(0).path("productId").asString()).isEqualTo("2");
            assertThat(next.path("catalogVersion").asString()).isEqualTo("33");
            send(http, token, UUID.randomUUID().toString(), criteria, 429);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM ai_suggestions WHERE result_page=0", Integer.class)).isEqualTo(6);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM ai_requests WHERE quota_consumed", Integer.class)).isEqualTo(2);
        }, Demo.class);
    }

    @Test
    void historyKeepsOriginalResultsAndFeedbackIsOwnerScopedAndIdempotent() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            jdbc.execute(seed());
            jdbc.execute("ALTER TABLE ai_suggestions ALTER COLUMN id RESTART WITH 9007199254740993");
            var a = register(http);
            var b = request(http, POST, "/auth/register", null, Map.of("displayName", "B",
                    "email", "gift18b@example.invalid", "password", "test-gift-18"), 201).path("accessToken").asString();
            var criteria = Map.<String,Object>of("occasion", "Sinh nhật", "budgetMax", 500000);
            var initial = send(http, a, UUID.randomUUID().toString(), criteria, 200);
            var id = initial.path("requestId").asString();
            var detail = "/ai/requests/" + id;
            var cursor = initial.path("nextCursor").asString();
            var candidates = detail + "/candidates?cursor=" + cursor;
            var extra = request(http, GET, candidates, a, null, 200);
            assertThat(extra.path("items").size()).isPositive();
            assertThat(request(http, GET, candidates, a, null, 200)).isEqualTo(extra);
            request(http, GET, detail + "/candidates?cursor=invalid", a, null, 400);
            request(http, GET, candidates, b, null, 404);
            send(http, a, UUID.randomUUID().toString(), criteria, 200);
            assertThat(request(http, GET, detail, a, null, 200)).isEqualTo(initial);
            assertThat(request(http, GET, "/ai/requests?page=1&size=1", a, null, 200).path("items").path(0)).isEqualTo(initial);
            request(http, GET, "/ai/requests?size=101", a, null, 400);
            assertThat(request(http, GET, "/ai/requests", b, null, 200).path("total").asInt()).isZero();
            request(http, GET, detail, b, null, 404);
            request(http, GET, detail, null, null, 401);
            var feedback = "/ai/suggestions/9007199254740993/feedback";
            request(http, POST, feedback, b, Map.of(), 404);
            request(http, POST, feedback, a, Map.of("reason", "INVALID"), 400);
            var saved = request(http, POST, feedback, a, Map.of(), 201);
            assertThat(saved.path("suggestionId").asString()).isEqualTo("9007199254740993");
            assertThat(request(http, POST, feedback, a, Map.of(), 200)).isEqualTo(saved);
            assertThat(request(http, POST, feedback, a, Map.of("reason","OTHER"), 409).path("code").asString())
                    .isEqualTo("FEEDBACK_CONFLICT");
            var extraId = extra.path("items").path(0).path("suggestionId").asString();
            request(http, POST, "/ai/suggestions/" + extraId + "/feedback", a, Map.of("reason","ALREADY_GIVEN"), 201);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM suggestion_feedback", Integer.class)).isEqualTo(2);
            jdbc.update("UPDATE users SET role='ADMIN' WHERE email='gift18b@example.invalid'");
            request(http, GET, detail, b, null, 403);
            request(http, POST, feedback, b, Map.of(), 403);
        }, Demo.class);
    }

    @Test
    void disabledFallbackReturns503AndReleasesTheReservation() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            String token = register(http);
            jdbc.execute(seed());
            send(http, token, UUID.randomUUID().toString(), Map.of("occasion", "Tết", "budgetMax", 500000), 503);
            assertThat(jdbc.queryForObject("SELECT quota_consumed FROM ai_requests", Boolean.class)).isFalse();
            assertThat(jdbc.queryForObject("SELECT status FROM ai_requests", String.class)).isEqualTo("FAILED");
        });
    }

    @Test
    void tenReviewScenariosHaveAtLeastThreeGroundedCandidatesEach() {
        record Scenario(String occasion, String interest, int min, int max) {}
        var scenarios = java.util.List.of(
                new Scenario("Sinh nhật", "đọc sách", 300, 500),
                new Scenario("8/3", "chăm cây", 200, 400),
                new Scenario("Sinh nhật", "câu cá", 400, 800),
                new Scenario("Chia tay", "cà phê", 150, 300),
                new Scenario("Nhập học", "vẽ", 100, 250),
                new Scenario("Kỷ niệm", "nhiếp ảnh", 500, 900),
                new Scenario("20/11", "viết tay", 200, 400),
                new Scenario("Tân gia", "nấu ăn", 300, 700),
                new Scenario("Sinh nhật", "chạy bộ", 300, 600),
                new Scenario("Tốt nghiệp", "âm nhạc", 250, 500));
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            var token = register(http);
            jdbc.execute(seed());
            jdbc.update("UPDATE public.user_settings SET plan_type = 'PREMIUM'");
            for (Scenario example : scenarios) {
                var request = Map.of("occasion", example.occasion(), "interests", java.util.List.of(example.interest()),
                        "budgetMin", example.min() * 1000, "budgetMax", example.max() * 1000);
                var response = send(http, token, UUID.randomUUID().toString(), request, 200);
                var gifts = response.path("suggestions");
                assertThat(gifts.size()).isBetween(3, 5);
                var ids = new java.util.HashSet<String>();
                for (int i = 0; i < 3; i++) {
                    var gift = gifts.path(i);
                    assertThat(gift.path("priceVnd").asInt()).isBetween(example.min() * 1000, example.max() * 1000);
                    assertThat(gift.path("reason").asString()).contains(example.interest());
                    assertThat(gift.path("storeAddress").asString()).isNotBlank();
                    ids.add(gift.path("productId").asString());
                }
                assertThat(ids).hasSize(3);
            }
            assertThat(jdbc.queryForObject("SELECT count(*) FROM ai_operation_logs WHERE operation='AI_FALLBACK'",
                    Integer.class)).isEqualTo(10);
        }, Demo.class);
    }

    @TestConfiguration
    static class LargeDemo {
        @Bean
        @Primary
        GiftAiProperties catalogAi() {
            return new GiftAiProperties("", "", true, Set.of(), BigDecimal.ZERO, BigDecimal.ZERO, true);
        }
    }

    @Test
    void optionalThousandProductDemoIsIdempotentAndUsesPublishedLinks() {
        withDatabase("fresh", app -> {
            var jdbc = app.getBean(JdbcTemplate.class);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM catalog_products", Integer.class)).isEqualTo(1000);
            jdbc.update("UPDATE catalog_product_versions SET active=false WHERE product_id=1");
            app.getBean(DemoCatalog.class).run(null);
            assertThat(jdbc.queryForObject("SELECT version FROM product_catalog_state", Long.class)).isEqualTo(1000L);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM catalog_product_versions WHERE active",
                    Integer.class)).isEqualTo(999);
            assertThat(jdbc.queryForObject("""
                    SELECT count(DISTINCT purchase_url) FROM catalog_product_versions
                    WHERE image_url LIKE 'https://%' AND price_vnd > 0 AND cardinality(tags)>0
                    """, Integer.class)).isEqualTo(1000);
            var http = httpClient(app);
            var response = send(http, register(http), UUID.randomUUID().toString(),
                    Map.of("occasion", "Sinh nhật", "interests", java.util.List.of("đọc sách"),
                            "budgetMin", 300000, "budgetMax", 500000), 200);
            assertThat(response.path("suggestions").size()).isEqualTo(3);
            for (var product : response.path("suggestions")) {
                assertThat(product.path("priceVnd").asInt()).isBetween(300000, 500000);
                assertThat(product.path("reason").asString()).contains("đọc sách");
                assertThat(product.path("purchaseUrl").asString()).startsWith("https://");
                assertThat(product.path("imageUrl").asString()).startsWith("https://");
            }
        }, LargeDemo.class);
    }

    private String seed() {
        try {
            return new ClassPathResource("db/setup/demo-gift-catalog.sql").getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    private String register(RestTestClient http) {
        return request(http, POST, "/auth/register", null, Map.of("displayName", "Tester",
                "email", "gift17@example.invalid", "password", "test-gift-17"), 201).path("accessToken").asString();
    }

    private JsonNode send(RestTestClient http, String token, String key, Map<String, ?> body, int status) {
        return http.method(POST).uri("/ai/suggestions").headers(headers -> {
            headers.setBearerAuth(token);
            headers.set("Idempotency-Key", key);
        }).contentType(org.springframework.http.MediaType.APPLICATION_JSON).body(body)
                .exchange().expectStatus().isEqualTo(status).returnResult(JsonNode.class).getResponseBody();
    }
}

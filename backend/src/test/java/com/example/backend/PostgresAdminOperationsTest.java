package com.example.backend;

import static com.example.backend.aiops.AiOperationsDtos.AiStatus.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.DELETE;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.PATCH;
import static org.springframework.http.HttpMethod.POST;

import java.time.Instant;
import java.util.Map;

import com.example.backend.aiops.AiOperationsDtos.AiLogEvent;
import com.example.backend.aiops.AiOperationsDtos.AiStatus;
import com.example.backend.aiops.AiOperationsService;
import com.example.backend.aiops.AiPricingService;
import com.example.backend.catalog.ProductCatalogService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class PostgresAdminOperationsTest extends PostgresTestSupport {

    @TestConfiguration
    static class PricingConfig {
        @Bean
        @Primary
        AiPricingService samplePricing(JdbcTemplate db) {
            return new AiPricingService(db, "gemini-test");
        }
    }

    @Test
    void publishesPriceHistoryAndSeparatesVietnamMonths() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var db = app.getBean(JdbcTemplate.class);
            String access = administrator(http, db);
            String path = "/admin/ai/config";
            var config = request(http, GET, path, access, null, 200);
            assertThat(config.path("model").asString()).isEqualTo("gemini-test");
            assertThat(config.has("current")).isFalse();
            assertThat(config.has("apiKey")).isFalse();
            request(http, PATCH, path, access, Map.of("model", "other",
                    "inputUsdPerMillion", 1, "outputUsdPerMillion", 2), 409);
            request(http, PATCH, path, access, Map.of("model", "gemini-test",
                    "inputUsdPerMillion", -1, "outputUsdPerMillion", 2), 400);
            for (int rate : new int[]{0, 1}) {
                request(http, PATCH, path, access, Map.of("model", "gemini-test",
                        "inputUsdPerMillion", rate, "outputUsdPerMillion", 2), 200);
            }
            var updated = request(http, GET, path, access, null, 200);
            assertThat(updated.path("history").size()).isEqualTo(2);
            assertThat(updated.path("current")).isEqualTo(updated.at("/history/0"));
            assertThat(updated.at("/history/1/inputUsdPerMillion").asDouble()).isZero();

            var operations = app.getBean(AiOperationsService.class);
            Instant midnight = Instant.parse("2026-01-31T17:00:00Z");
            operations.recordRequest(event(11, GENERATED, midnight.minusSeconds(1), null, 1, 1, 0));
            operations.recordRequest(event(12, GENERATED, midnight, null, 1, 1, 0));
            operations.recordRequest(event(13, QUEUED, midnight, null, 0, 0, 0));
            String costs = "/admin/ai/costs?month=";
            request(http, GET, costs + "2026-13", access, null, 400);
            var feb = request(http, GET, costs + "2026-02&model=gemini-test", access, null, 200);
            assertThat(feb.size()).isOne();
            assertThat(feb.at("/0/requests").asLong()).isOne();
            assertThat(feb.at("/0/unpricedRequests").asLong()).isOne();
            assertThat(feb.get(0).has("price")).isFalse();
            var jan = request(http, GET, costs + "2026-01", access, null, 200);
            assertThat(jan.at("/0/requests").asLong()).isOne();
        }, PricingConfig.class);
    }

    @Test
    void searchesCurrentCategoriesAndDisplayedIdsBeforePagination() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            String access = administrator(http, jdbc);
            String path = "/admin/products";
            jdbc.execute("""
                    ALTER TABLE public.catalog_products ALTER id RESTART WITH 9007199254740993
                    """);
            var first = request(http, POST, path, access, Map.of(
                    "title", "Bình giữ nhiệt",
                    "category", "Nhà bếp",
                    "priceVnd", 120_000,
                    "storeAddress", "Hà Nội"), 201);
            String id = first.path("productId").asString();
            request(http, POST, path, access, Map.of(
                    "title", "Bộ dao #2027",
                    "category", "Nhà bếp",
                    "priceVnd", 200_000,
                    "storeAddress", "Hà Nội"), 201);
            request(http, POST, path, access, Map.of(
                    "title", "Bút mực",
                    "priceVnd", 30_000,
                    "storeAddress", "Hà Nội"), 201);

            var products = app.getBean(ProductCatalogService.class);
            assertThat(id).isEqualTo("9007199254740993");
            for (String search : new String[]{id, "#" + id, " #" + id + " "}) {
                assertThat(products.list(search, "Nhà bếp", true, 0, 1).items())
                        .singleElement()
                        .satisfies(item -> assertThat(item.productId()).isEqualTo(id));
            }
            assertThat(products.list("#" + id, "Nhà bếp", true, 1, 1).items()).isEmpty();
            assertThat(products.list("#" + id, "Nhà bếp", false, 0, 1).total()).isZero();
            assertThat(products.list("#" + id, "Thể thao", true, 0, 1).total()).isZero();
            assertThat(products.list("#9007199254741000", null, true, 0, 1).total()).isZero();
            assertThat(products.list("#2027", null, true, 0, 1).items())
                    .singleElement()
                    .satisfies(item -> assertThat(item.title()).isEqualTo("Bộ dao #2027"));
            var byDisplayedId = http.get()
                    .uri(uri -> uri.path(path).queryParam("search", "{search}").build("#" + id))
                    .headers(headers -> headers.setBearerAuth(access))
                    .exchange().expectStatus().isOk()
                    .returnResult(JsonNode.class).getResponseBody();
            assertThat(byDisplayedId.at("/items/0/productId").asString()).isEqualTo(id);

            var secondPage = products.list(" BẾP ", null, true, 1, 1);
            assertThat(secondPage.total()).isEqualTo(2);
            assertThat(products.list("GIỮ NHIỆT", null, true, 0, 10).total()).isOne();
            assertThat(secondPage.categories()).hasSize(2);
            assertThat(products.list(null, "Nhà bếp", true, 0, 10).total())
                    .isEqualTo(2);
            assertThat(products.list("dao", "Nhà bếp", true, 0, 10).total())
                    .isOne();
            assertThat(products.list(null, "bếp", true, 0, 10).total())
                    .isZero();
            assertThat(products.list(null, "", true, 0, 10).total()).isOne();
            var response = request(
                    http, GET, path + "?category=", access, null, 200);
            assertThat(response.path("total").asLong()).isOne();
            assertThat(response.path("categories").size()).isEqualTo(2);
            assertThat(secondPage.items())
                    .singleElement()
                    .satisfies(item ->
                            assertThat(item.productId()).isEqualTo(id));

            request(http, PATCH, path + "/" + id, access, Map.of(
                    "expectedVersion", 1,
                    "category", "Thể thao"), 200);
            assertThat(products.list("bếp", null, true, 0, 10).total()).isOne();
            assertThat(products.list("thể thao", null, true, 0, 10).total())
                    .isOne();
            assertThat(products.list("mực", null, true, 0, 10).total()).isOne();
            assertThat(products.list(id, null, true, 0, 10).total()).isOne();
            assertThat(products.list("bếp", null, false, 0, 10).total())
                    .isZero();
        });
    }

    @Test
    void editsTheCatalogWithoutChangingOldSnapshotsAndAuditsRejectedEdits() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            var products = app.getBean(ProductCatalogService.class);
            String access = administrator(http, jdbc);
            var create = Map.of("title", "Đèn đọc sách", "priceVnd", 450_000,
                    "purchaseUrl", "https://shop.example.invalid/reading-lamp", "tags", new String[] {"books"});

            var created = request(http, POST, "/admin/products", access, create, 201);
            String id = created.path("productId").asString();
            String path = "/admin/products/" + id;
            assertThat(created.path("version").asLong()).isOne();
            assertThat(created.path("tags").get(0).asString()).isEqualTo("books");
            var initial = products.findCandidates(300_000, 500_000, 10);
            assertThat(initial.items()).singleElement().satisfies(product -> {
                assertThat(product.productId()).isEqualTo(id);
                assertThat(product.priceVnd()).isEqualTo(450_000);
            });

            var updated = request(http, PATCH, path, access, Map.of("expectedVersion", 1, "priceVnd", 550_000), 200);
            assertThat(updated.path("version").asLong()).isEqualTo(2);
            assertThat(updated.path("catalogVersion").asString()).isNotEqualTo(initial.catalogVersion());
            assertThat(request(http, GET, path, access, null, 200)).isEqualTo(updated);
            var next = products.findCandidates(300_000, 500_000, 10);
            assertThat(next.items()).isEmpty();
            assertThat(next.catalogVersion()).isEqualTo(updated.path("catalogVersion").asString());
            assertThat(jdbc.queryForObject("""
                    SELECT price_vnd FROM public.catalog_product_versions WHERE product_id = ? AND version = 1
                    """, Long.class, Long.parseLong(id))).isEqualTo(450_000);
            assertThat(request(http, PATCH, path, access, Map.of("expectedVersion", 1, "priceVnd", 400_000), 409)
                    .path("code").asString()).isEqualTo("VERSION_CONFLICT");

            Instant from = Instant.now().minusSeconds(3);
            var invalid = Map.of("expectedVersion", 2, "purchaseUrl", "http://shop.example.invalid/invalid");
            assertThat(request(http, PATCH, path, access, invalid, 400).path("code").asString())
                    .isEqualTo("INVALID_PRODUCT_URL");
            assertThat(request(http, GET, path, access, null, 200)).isEqualTo(updated);
            String filters = "?from=" + from + "&to=" + Instant.now().plusSeconds(3)
                    + "&productId=" + id + "&errorCode=INVALID_PRODUCT_URL";
            var errors = request(http, GET, "/admin/ai/logs" + filters, access, null, 200);
            assertThat(errors.path("total").asLong()).isOne();
            var error = errors.path("items").get(0);
            assertThat(error.path("outcome").asString()).isEqualTo("FAILURE");
            assertThat(error.path("productId").asString()).isEqualTo(id);
            assertThat(error.path("catalogVersion").asString()).isEqualTo(next.catalogVersion());
            assertThat(error.propertyNames()).containsExactlyInAnyOrder("id", "operation", "outcome", "productId",
                    "createdAt", "completedAt", "errorCode", "buildSha", "catalogVersion");
            assertThat(request(http, GET, "/admin/ai/logs/" + error.path("id").asString(), access, null, 200))
                    .isEqualTo(error);
            assertThat(request(http, GET, "/admin/ai/logs" + filters.replace("productId=" + id, "productId=999"),
                    access, null, 200).path("total").asLong()).isZero();

            request(http, DELETE, path + "?expectedVersion=2", access, null, 204);
            assertThat(request(http, GET, path, access, null, 200).path("active").asBoolean()).isFalse();
            assertThat(request(http, GET, "/admin/products", access, null, 200).path("total").asLong()).isZero();
            assertThat(request(http, GET, "/admin/products?active=false", access, null, 200)
                    .path("total").asLong()).isOne();
            assertThat(products.findCandidates(300_000, 600_000, 10).items()).isEmpty();
        });
    }

    @Test
    void aggregatesOneCanonicalRowPerRequestUsingVietnamCalendarDays() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var operations = app.getBean(AiOperationsService.class);
            String access = administrator(http, app.getBean(JdbcTemplate.class));
            Instant previousDay = Instant.parse("2026-01-02T16:59:59Z");
            Instant newDay = previousDay.plusSeconds(1);
            long requestId = 9_007_199_254_740_993L;
            operations.recordRequest(event(requestId, QUEUED, previousDay, null, 0, 0, 0));
            operations.recordRequest(event(requestId, GENERATED, previousDay, null, 12, 8, 3));
            operations.recordRequest(event(requestId, QUEUED, previousDay, null, 0, 0, 0));
            operations.recordFallback(event(requestId + 1, PARTIAL, newDay, "MODEL_TIMEOUT", 4, 2, 1));
            operations.recordRequest(event(requestId + 1, PARTIAL, newDay, "MODEL_TIMEOUT", 15, 7, 5));
            operations.recordRequest(event(requestId + 2, FAILED, newDay, "MODEL_UNAVAILABLE", 9, 0, 2));
            operations.recordRequest(event(requestId + 3, EMPTY, newDay, null, 6, 1, 1));
            operations.recordRequest(event(requestId + 4, QUEUED, newDay, null, 0, 0, 0));

            var stats = request(http, GET, "/admin/ai/stats?from=2026-01-03&to=2026-01-03&model=gemini-test",
                    access, null, 200);
            assertThat(stats.size()).isOne();
            var day = stats.get(0);
            assertThat(day.path("statDate").asString()).isEqualTo("2026-01-03");
            assertThat(day.path("requests").asLong()).isOne();
            assertThat(day.path("queuedRequests").asLong()).isOne();
            assertThat(day.path("generatedRequests").asLong()).isZero();
            assertThat(day.path("partialRequests").asLong()).isOne();
            assertThat(day.path("emptyRequests").asLong()).isOne();
            assertThat(day.path("failedRequests").asLong()).isOne();
            assertThat(day.path("totalTokensIn").asLong()).isEqualTo(30);
            assertThat(day.path("totalTokensOut").asLong()).isEqualTo(8);
            assertThat(day.path("totalCostUsd").asLong()).isZero();
            assertThat(day.path("unpricedRequests").asLong()).isEqualTo(3);

            String log = "/admin/ai/logs?requestId=" + requestId + "&status=GENERATED&to=" + newDay;
            var matches = request(http, GET, log, access, null, 200);
            assertThat(matches.path("total").asLong()).isOne();
            assertThat(matches.path("items").get(0).path("requestId").asString()).isEqualTo(Long.toString(requestId));
            assertThat(request(http, GET, "/admin/ai/logs?from=" + newDay + "&requestId=" + requestId,
                    access, null, 200).path("total").asLong()).isZero();
        });
    }

    private String administrator(RestTestClient http, JdbcTemplate jdbc) {
        var credentials = Map.of("displayName", "Test Admin", "email", "admin@example.invalid", "password", "admin-test");
        var admin = request(http, POST, "/auth/register", null, credentials, 201);
        String access = admin.path("accessToken").asString();
        request(http, GET, "/admin/ai/logs", null, null, 401);
        request(http, GET, "/admin/products", access, null, 403);
        request(http, POST, "/admin/products", access, Map.of(), 403);
        jdbc.update("UPDATE public.users SET role = 'ADMIN' WHERE id = ?", Long.parseLong(admin.at("/user/id").asString()));
        return access;
    }

    private static AiLogEvent event(long id, AiStatus status, Instant at, String error, long in, long out, long cost) {
        return new AiLogEvent(id, status, status == PARTIAL, error, "gemini-test", in, out, cost, "1",
                "FREE", 2, 3, at, status == QUEUED ? null : at.plusSeconds(1));
    }
}

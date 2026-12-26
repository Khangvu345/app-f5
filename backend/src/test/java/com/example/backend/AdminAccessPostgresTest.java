package com.example.backend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import com.example.backend.aiops.AiOperationsDtos.AiLogEvent;
import com.example.backend.aiops.AiOperationsDtos.AiStatus;
import com.example.backend.aiops.AiOperationsService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class AdminAccessPostgresTest extends PostgresTestSupport {
    record Route(HttpMethod method, String path) {}

    @Test
    void checksLiveRoleOnEveryAdminActionAndOnlyUpdatesUserPlans() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var db = app.getBean(JdbcTemplate.class);
            var session = request(http, POST, "/auth/register", null, Map.of("displayName", "Demo",
                    "email", "demo@example.invalid", "password", "test-account"), 201);
            var id = session.path("user").path("id").asString();
            var access = session.path("accessToken").asString();
            var manager = request(http, POST, "/auth/register", null, Map.of("displayName", "Manager",
                    "email", "manager@example.invalid", "password", "test-account"), 201);
            var admin = manager.path("accessToken").asString();
            var adminId = Long.parseLong(manager.path("user").path("id").asString());
            db.update("update users set role = 'ADMIN' where id = ?", adminId);
            String planPath = "/admin/users/" + id + "/plan";
            var routes = List.of(new Route(GET, "/admin/users"), new Route(PATCH, planPath),
                    new Route(GET, "/admin/products"), new Route(POST, "/admin/products"),
                    new Route(GET, "/admin/products/1"), new Route(PATCH, "/admin/products/1"),
                    new Route(DELETE, "/admin/products/1"), new Route(GET, "/admin/ai/stats"),
                    new Route(GET, "/admin/ai/config"), new Route(PATCH, "/admin/ai/config"),
                    new Route(GET, "/admin/ai/costs?month=2026-01"),
                    new Route(GET, "/admin/ai/logs"), new Route(GET, "/admin/ai/logs/1"),
                    new Route(GET, "/admin/plan-limits"), new Route(PATCH, "/admin/plan-limits"));
            for (var route : routes) {
                request(http, route.method(), route.path(), null, null, 401);
            }
            for (String plan : List.of("PREMIUM", "FREE")) {
                db.update("update user_settings set plan_type = ? where user_id = ?", plan, adminId);
                var updated = request(http, PATCH, planPath, admin, Map.of("planType", plan), 200);
                assertThat(updated.path("role").asString()).isEqualTo("USER");
                assertThat(updated.path("planType").asString()).isEqualTo(plan);
                for (var route : routes) {
                    assertThat(request(http, route.method(), route.path(), access, null, 403)
                            .path("code").asString()).isEqualTo("FORBIDDEN");
                }
                for (var route : List.of(new Route(GET, "/users/me"), new Route(DELETE, "/users/me"),
                        new Route(GET, "/users/me/export"), new Route(GET, "/recipients"),
                        new Route(POST, "/gifts"), new Route(GET, "/ai/quota"),
                        new Route(POST, "/ai/suggestions"), new Route(POST, "/auth/sync"))) {
                    request(http, route.method(), route.path(), admin, null, 403);
                }
                var page = request(http, GET, "/admin/users?role=USER&status=ACTIVE&size=1&search=DEM&planType="
                        + plan, admin, null, 200);
                assertThat(page.path("total").asInt()).isEqualTo(1);
                assertThat(page.path("items").get(0).path("id").asString()).isEqualTo(id);
                assertThat(page.toString()).doesNotContain("password", "providerSubject");
                assertThat(request(http, GET, "/ai/quota", access, null, 200).path("planType").asString())
                        .isEqualTo(plan);
            }
            request(http, PATCH, "/admin/users/" + adminId + "/plan", admin, Map.of("planType", "FREE"), 400);
            request(http, PATCH, planPath, admin, Map.of("planType", "FREE", "role", "ADMIN"), 400);
            request(http, PATCH, planPath, admin, Map.of("planType", "GUEST"), 400);
            request(http, GET, "/admin/users?size=101", admin, null, 400);
            request(http, PATCH, "/admin/users/999/plan", admin, Map.of("planType", "FREE"), 404);

            db.update("update users set status = 'DISABLED' where id = ?", Long.parseLong(id));
            var disabled = request(http, PATCH, planPath, admin,
                    Map.of("planType", "PREMIUM"), 200);
            assertThat(disabled.path("status").asString()).isEqualTo("DISABLED");
            assertThat(disabled.path("planType").asString()).isEqualTo("PREMIUM");

            db.update("update users set role = 'USER' where id = ?", adminId);
            request(http, GET, "/admin/users", admin, null, 403);
            db.update("update users set status = 'DISABLED' where id = ?", adminId);
            request(http, GET, "/users/me", admin, null, 401);
        });
    }

    @Test
    void rejectsPlanChangeForUserDeletedAfterListing() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var db = app.getBean(JdbcTemplate.class);
            var user = request(http, POST, "/auth/register", null, Map.of(
                    "displayName", "Demo",
                    "email", "demo@example.invalid",
                    "password", "test-account"), 201);
            var manager = request(http, POST, "/auth/register", null, Map.of(
                    "displayName", "Manager",
                    "email", "manager@example.invalid",
                    "password", "test-account"), 201);
            long adminId = Long.parseLong(manager.at("/user/id").asString());
            db.update("update users set role = 'ADMIN' where id = ?", adminId);
            String admin = manager.path("accessToken").asString();
            var listed = request(http, GET, "/admin/users?role=USER", admin, null, 200);
            var target = listed.at("/items/0");
            assertThat(target.path("status").asString()).isEqualTo("ACTIVE");
            String planPath = "/admin/users/" + target.path("id").asString() + "/plan";

            Instant historyTime = Instant.parse("2026-11-01T00:00:00Z");
            app.getBean(AiOperationsService.class).recordRequest(new AiLogEvent(
                    1, AiStatus.GENERATED, false, null, "gemini-test", 1, 1, 0,
                    "0", "FREE", 2, 3, historyTime, historyTime.plusSeconds(1)));
            var history = request(http, GET, "/admin/ai/logs", admin, null, 200);
            assertThat(history.path("total").asLong()).isOne();

            String access = user.path("accessToken").asString();
            request(http, DELETE, "/users/me", access,
                    Map.of("password", "test-account", "deletionSecret", "a".repeat(64)), 204);

            var blocked = request(http, PATCH, planPath, admin,
                    Map.of("planType", "PREMIUM"), 409);
            assertThat(blocked.path("code").asString()).isEqualTo("USER_DELETED");
            var deleted = request(http, GET, "/admin/users?status=DELETED", admin, null, 200)
                    .at("/items/0");
            assertThat(deleted.path("id")).isEqualTo(target.path("id"));
            assertThat(deleted.path("planType")).isEqualTo(target.path("planType"));
            assertThat(request(http, GET, "/admin/ai/logs", admin, null, 200)).isEqualTo(history);
        });
    }
}

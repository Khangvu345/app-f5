package com.example.backend;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class PasswordResetPostgresTest extends PostgresTestSupport {
    private static final String EMAIL = "reset@example.invalid";

    @Test
    void honorsPasswordAndSessionChangesFromEc2() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var session = register(http);
            String oldAccess = session.path("accessToken").asString();
            String oldRefresh = session.path("refreshToken").asString();

            // Simulate the account change made by EC2 in the shared database.
            var db = app.getBean(JdbcTemplate.class);
            var encoder = app.getBean(org.springframework.security.crypto.password.PasswordEncoder.class);
            assertThat(db.update("update users set password_hash = ?, reset_version = reset_version + 1 where email = ?",
                    encoder.encode("new-pass"), EMAIL)).isOne();
            db.update("update refresh_tokens set revoked_at = now() where user_id = (select id from users where email = ?)", EMAIL);
            request(http, GET, "/users/me", oldAccess, null, 401);
            request(http, POST, "/auth/refresh", null, Map.of("refreshToken", oldRefresh), 401);
            request(http, POST, "/auth/login", null, login("old-pass"), 401);
            var current = request(http, POST, "/auth/login", null, login("new-pass"), 200);
            request(http, GET, "/users/me", current.path("accessToken").asString(), null, 200);
        });
    }

    private tools.jackson.databind.JsonNode register(RestTestClient http) {
        return request(http, POST, "/auth/register", null,
                Map.of("email", EMAIL, "displayName", "Demo", "password", "old-pass"), 201);
    }

    private Map<String, String> login(String password) {
        return Map.of("email", EMAIL, "password", password);
    }
}

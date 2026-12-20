package com.example.backend;

import java.util.Map;

import com.example.backend.auth.reset.PasswordResetMailer;
import com.example.backend.auth.reset.PasswordResetService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.mockito.ArgumentCaptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class PasswordResetPostgresTest extends PostgresTestSupport {
    private static final String EMAIL = "reset@example.invalid";
    private static final String FORGOT = "/auth/forgot-password";
    private static final String RESET = "/auth/reset-password";

    static class TestMail {
        @Bean
        @Primary
        PasswordResetMailer fakeMailer() {
            var mail = mock(PasswordResetMailer.class);
            when(mail.isConfigured()).thenReturn(true);
            return mail;
        }
    }

    @Test
    void resetsOnceAndRevokesBothKindsOfToken() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var mail = app.getBean(PasswordResetMailer.class);
            var session = register(http);
            String oldAccess = session.path("accessToken").asString();
            String oldRefresh = session.path("refreshToken").asString();

            request(http, POST, FORGOT, null, Map.of("email", "absent@example.invalid"), 202);
            String code = sendCode(http, mail);
            var db = app.getBean(JdbcTemplate.class);
            assertThat(db.queryForObject("select code_hash from password_resets", String.class))
                    .hasSize(64).isNotEqualTo(code);
            request(http, POST, RESET, null, reset(code, "short"), 400);
            request(http, POST, RESET, null, reset(code, "ế".repeat(25)), 400);
            request(http, POST, RESET, null, reset(code, "new-pass"), 204);
            request(http, POST, RESET, null, reset(code, "another-pass"), 400);
            request(http, GET, "/users/me", oldAccess, null, 401);
            request(http, POST, "/auth/refresh", null, Map.of("refreshToken", oldRefresh), 401);
            request(http, POST, "/auth/login", null, login("old-pass"), 401);
            var current = request(http, POST, "/auth/login", null, login("new-pass"), 200);
            request(http, GET, "/users/me", current.path("accessToken").asString(), null, 200);
        }, TestMail.class);
    }

    @Test
    void enforcesLimitsAndExpiryOnPostgres() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var mail = app.getBean(PasswordResetMailer.class);
            var db = app.getBean(JdbcTemplate.class);
            register(http);
            String code = sendCode(http, mail);
            String wrong = code.equals("00000000") ? "11111111" : "00000000";
            for (int i = 0; i < 5; i++) {
                request(http, POST, RESET, null, reset(wrong, "new-pass"), 400);
            }
            request(http, POST, RESET, null, reset(code, "new-pass"), 400);
            assertThat(db.queryForObject("select attempts from password_resets", Integer.class))
                    .isEqualTo(5);
            db.update("update password_resets set attempts = 0, sent_at = now() - interval '11 minutes'");
            request(http, POST, RESET, null, reset(code, "new-pass"), 400);
            request(http, POST, "/auth/login", null, login("old-pass"), 200);
        }, TestMail.class);
    }

    @Test
    void upgradesCloudWithoutChangingCredentialsAndThrottlesResends() {
        withProfiles("cloud-v14", new String[]{"mobile-cloud"}, app -> {
            var db = app.getBean(JdbcTemplate.class);
            String email = "existing@example.invalid";
            assertThat(db.queryForObject("""
                    SELECT password_hash FROM users WHERE email = ? AND reset_version = 0
                    """, String.class, email)).isEqualTo("existing-hash");
            var service = app.getBean(PasswordResetService.class);
            assertThat(service.issue(email).isPresent()).isTrue();
            assertThat(service.issue(email).isPresent()).isFalse();
            for (int i = 1; i < 5; i++) {
                db.update("update password_resets set sent_at = now() - interval '2 minutes'");
                assertThat(service.issue(email).isPresent()).isTrue();
            }
            db.update("update password_resets set sent_at = now() - interval '2 minutes'");
            assertThat(service.issue(email).isPresent()).isFalse();
            db.update("update password_resets set window_start = now() - interval '61 minutes'");
            assertThat(service.issue(email).isPresent()).isTrue();
            db.update("update users set status = 'DISABLED' where email = ?", email);
            db.update("update password_resets set sent_at = now() - interval '2 minutes'");
            assertThat(service.issue(email).isPresent()).isFalse();
            assertThat(service.issue("absent@example.invalid").isPresent()).isFalse();
        });
    }

    @Test
    void rejectsRequestsWhenResendIsMissing() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            request(http, POST, FORGOT, null, Map.of("email", "bad"), 400);
            request(http, POST, FORGOT, null, Map.of("email", EMAIL), 503);
        });
    }

    private tools.jackson.databind.JsonNode register(RestTestClient http) {
        return request(http, POST, "/auth/register", null,
                Map.of("email", EMAIL, "displayName", "Demo", "password", "old-pass"), 201);
    }

    private String sendCode(RestTestClient http, PasswordResetMailer mail) {
        request(http, POST, FORGOT, null, Map.of("email", "RESET@example.invalid"), 202);
        var code = ArgumentCaptor.forClass(String.class);
        verify(mail, timeout(5000)).send(eq(EMAIL), code.capture());
        assertThat(code.getValue()).matches("[0-9]{8}");
        return code.getValue();
    }

    private Map<String, String> reset(String code, String password) {
        return Map.of("email", EMAIL, "code", code, "newPassword", password);
    }

    private Map<String, String> login(String password) {
        return Map.of("email", EMAIL, "password", password);
    }
}

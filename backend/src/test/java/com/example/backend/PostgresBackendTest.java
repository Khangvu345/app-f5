package com.example.backend;

import static com.example.backend.gift.GiftDtos.*;
import static com.example.backend.recipient.RecipientDtos.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.http.HttpHeaders.WWW_AUTHENTICATE;
import static org.springframework.http.HttpMethod.DELETE;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

import com.example.backend.auth.AuthService;
import com.example.backend.auth.GoogleTestKeys;
import com.example.backend.auth.dto.RegisterRequest;
import com.example.backend.common.ApiException;
import com.example.backend.config.JwtProperties;
import com.example.backend.gift.GiftService;
import com.example.backend.recipient.RecipientService;
import com.example.backend.user.UserService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class PostgresBackendTest {
    private final String baseUrl = "jdbc:postgresql://127.0.0.1:" + System.getenv("GIFTMATE_TEST_POSTGRES_PORT") + "/";
    private final String password = System.getenv("GIFTMATE_TEST_POSTGRES_PASSWORD");

    @ParameterizedTest
    @ValueSource(strings = {"fresh", "migration", "auth-history"})
    void startsAndServesAccountAndGiftOperations(String history) {
        withDatabase(history, app -> {
            UserService users = app.getBean(UserService.class);
            if (!history.equals("fresh")) {
                assertThat(users.settings(1L).planType()).isEqualTo("PREMIUM");
                assertThat(app.getBean(JdbcTemplate.class).queryForObject("""
                        SELECT user_id FROM oauth_identities WHERE provider = 'APPLE' AND subject = 'existing'
                        """, Long.class)).isEqualTo(1L);
            }
            String userId = app.getBean(AuthService.class).register(
                    new RegisterRequest("Lan", "lan@example.invalid", "giftmate-test")).user().id();
            long id = Long.parseLong(userId);
            assertThat(users.update(id, "Lan Anh").displayName()).isEqualTo("Lan Anh");
            assertThat(users.settings(id).displayName()).isEqualTo("Lan Anh");
            checkGiftsAndExpenses(app, id);
            String secret = "a".repeat(64);
            users.delete(id, "giftmate-test", secret);
            assertThat(users.deletionCompleted(secret)).isTrue();
            assertThat(app.getBean(JdbcTemplate.class).queryForObject(
                    "SELECT display_name FROM user_settings WHERE user_id = ?", String.class, id))
                    .isEqualTo("Deleted account");
        });
    }

    @Test
    void rejectsMissingInvalidAndExpiredBearerTokensWithStructuredErrors() {
        withDatabase("fresh", app -> {
            RestTestClient http = httpClient(app);
            Instant now = Instant.now();
            JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
            JwtClaimsSet claims = JwtClaimsSet.builder()
                    .issuer(app.getBean(JwtProperties.class).issuer())
                    .subject("1")
                    .issuedAt(now.minusSeconds(3600))
                    .expiresAt(now.minusSeconds(120))
                    .build();
            String expired = app.getBean(JwtEncoder.class).encode(JwtEncoderParameters.from(header, claims))
                    .getTokenValue();

            String resourceMetadata = "resource_metadata=\".*/\\.well-known/oauth-protected-resource\"";
            String invalidChallenge = "Bearer error=\"invalid_token\".*, " + resourceMetadata;
            assertBearerRejection(http, null, "Bearer " + resourceMetadata);
            assertBearerRejection(http, "wrong format", invalidChallenge);
            assertBearerRejection(http, "not-a-jwt", invalidChallenge);
            assertBearerRejection(http, expired, invalidChallenge);
        });
    }

    private void assertBearerRejection(RestTestClient http, String bearer, String challenge) {
        var request = http.get().uri("/users/me");
        if (bearer != null) request.headers(headers -> headers.setBearerAuth(bearer));
        JsonNode error = request.exchange()
                .expectStatus().isUnauthorized()
                .expectHeader().valueMatches(WWW_AUTHENTICATE, challenge)
                .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .returnResult(JsonNode.class).getResponseBody();
        assertThat(error.path("code").asString()).isEqualTo("UNAUTHENTICATED");
        assertThat(error.path("message").asString()).isNotBlank();
        assertThat(error.path("details").isArray()).isTrue();
        assertThat(error.path("details").size()).isZero();
    }

    @Test
    void googleSignInReusesTheSameAccountAndSupportsRefreshAndLogout() {
        withDatabase("fresh", app -> {
            var http = httpClient(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            var keys = app.getBean(GoogleTestKeys.class);
            String route = "/auth/oauth/google";
            var config = request(http, GET, route + "/config", null, null, 200);
            assertThat(config.propertyNames()).containsExactly("webClientId");
            assertThat(config.path("webClientId").asString()).isEqualTo(GoogleTestKeys.CLIENT_ID);
            var token = Map.of("idToken", keys.idToken("subject-1"));
            assertThat(request(http, POST, "/auth/oauth/apple", null, token, 503).path("code").asString())
                    .isEqualTo("OAUTH_NOT_CONFIGURED");
            assertThat(request(http, POST, route, null, Map.of("idToken", "invalid"), 401).path("code").asString())
                    .isEqualTo("INVALID_ID_TOKEN");
            assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Long.class)).isZero();

            jdbc.execute("ALTER TABLE users ALTER COLUMN id RESTART WITH 9007199254740993");
            var signedIn = request(http, POST, route, null, token, 200);
            var user = signedIn.path("user");
            assertThat(user.path("id").stringValue()).isEqualTo("9007199254740993");
            assertThat(user.path("email").asString()).isEqualTo("lan@example.invalid");
            assertThat(user.path("planType").asString()).isEqualTo("FREE");
            assertThat(user.get("canDeleteWithPassword").booleanValue()).isFalse();
            String access = signedIn.get("accessToken").asString();
            assertThat(request(http, GET, "/users/me", access, null, 200)).isEqualTo(user);
            var deletion = Map.of("password", "not-available", "deletionSecret", "a".repeat(64));
            assertThat(request(http, DELETE, "/users/me", access, deletion, 409).path("code").asString())
                    .isEqualTo("PASSWORD_NOT_AVAILABLE");

            var original = Map.of("refreshToken", signedIn.get("refreshToken").asString());
            var refreshed = request(http, POST, "/auth/refresh", null, original, 200);
            assertThat(refreshed.path("user")).isEqualTo(user);
            request(http, POST, "/auth/refresh", null, original, 401);
            var rotated = Map.of("refreshToken", refreshed.get("refreshToken").asString());
            request(http, POST, "/auth/logout", refreshed.get("accessToken").asString(), rotated, 204);
            request(http, POST, "/auth/refresh", null, rotated, 401);

            var again = request(http, POST, route, null, Map.of("idToken", keys.idToken("subject-1")), 200);
            assertThat(again.path("user")).isEqualTo(user);
            var other = Map.of("idToken", keys.idToken("other-subject-same-email"));
            assertThat(request(http, POST, route, null, other, 409).path("code").asString())
                    .isEqualTo("EMAIL_ALREADY_USED");
            assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Long.class)).isOne();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM oauth_identities", Long.class)).isOne();
        }, GoogleTestKeys.class);
    }

    @Test
    void servesAccountLifecycleOverHttpWithExactIdsAndIsolatedDeletion() {
        withDatabase("fresh", app -> {
            app.getBean(JdbcTemplate.class).execute(
                    "ALTER TABLE users ALTER COLUMN id RESTART WITH 9007199254740993");
            RestTestClient http = httpClient(app);
            String alicePassword = "account-test";
            var credentials = Map.of("email", "alice@example.invalid", "password", alicePassword);
            JsonNode alice = request(http, POST, "/auth/register", null, Map.of(
                    "displayName", "Alice", "email", credentials.get("email"), "password", alicePassword), 201);
            JsonNode bob = request(http, POST, "/auth/register", null, Map.of(
                    "displayName", "Bob", "email", "bob@example.invalid", "password", "another-test"), 201);
            JsonNode aliceId = alice.at("/user/id");
            assertThat(aliceId.isString()).isTrue();
            assertThat(aliceId.asString()).isEqualTo("9007199254740993");
            assertThat(bob.at("/user/id").stringValue()).isEqualTo("9007199254740994");

            JsonNode export = request(http, GET, "/users/me/export?format=json",
                    alice.get("accessToken").asString(), null, 200);
            assertThat(export.propertyNames()).containsExactlyInAnyOrder("user", "settings", "exportedAt");
            assertThat(export.path("user").propertyNames()).containsExactlyInAnyOrder(
                    "id", "email", "displayName", "role", "status", "planType", "canDeleteWithPassword");
            assertThat(export.path("settings").propertyNames()).containsExactlyInAnyOrder("displayName", "planType");
            assertThat(export.at("/user/id")).isEqualTo(aliceId);
            String bobAccess = bob.get("accessToken").asString();
            JsonNode bobExport = request(http, GET, "/users/me/export?format=json", bobAccess, null, 200);
            assertThat(bobExport.at("/user/id")).isEqualTo(bob.at("/user/id"));
            assertThat(request(http, GET, "/users/me/settings", bobAccess, null, 200))
                    .isEqualTo(bobExport.path("settings"));

            var original = Map.of("refreshToken", alice.get("refreshToken").asString());
            JsonNode refreshed = request(http, POST, "/auth/refresh", null, original, 200);
            var rotated = Map.of("refreshToken", refreshed.get("refreshToken").asString());
            assertThat(rotated).isNotEqualTo(original);
            assertThat(refreshed.at("/user/id")).isEqualTo(aliceId);
            assertThat(request(http, POST, "/auth/refresh", null, original, 401).path("code").asString())
                    .isEqualTo("INVALID_REFRESH_TOKEN");
            request(http, POST, "/auth/logout", refreshed.get("accessToken").asString(), rotated, 204);
            assertThat(request(http, POST, "/auth/refresh", null, rotated, 401).path("code").asString())
                    .isEqualTo("INVALID_REFRESH_TOKEN");

            JsonNode signedIn = request(http, POST, "/auth/login", null, credentials, 200);
            String access = signedIn.get("accessToken").asString();
            String secret = "a".repeat(64);
            var receipt = Map.of("deletionSecret", secret);
            var bobReceipt = Map.of("deletionSecret", "b".repeat(64));
            var rejected = Map.of("password", "wrong-password", "deletionSecret", secret);
            assertThat(request(http, DELETE, "/users/me", access, rejected, 401).path("code").asString())
                    .isEqualTo("WRONG_PASSWORD");
            assertThat(request(http, GET, "/users/me", access, null, 200).path("id")).isEqualTo(aliceId);
            assertThat(request(http, POST, "/users/deletion-status", null, receipt, 200)
                    .get("deleted").booleanValue()).isFalse();
            var confirmed = Map.of("password", alicePassword, "deletionSecret", secret);
            request(http, DELETE, "/users/me", access, confirmed, 204);
            assertThat(request(http, POST, "/users/deletion-status", null, receipt, 200)
                    .get("deleted").booleanValue()).isTrue();
            assertThat(request(http, POST, "/users/deletion-status", null, bobReceipt, 200)
                    .get("deleted").booleanValue()).isFalse();
            assertThat(request(http, GET, "/users/me", access, null, 401).path("code").asString())
                    .isEqualTo("ACCOUNT_INACTIVE");
            var deletedSession = Map.of("refreshToken", signedIn.get("refreshToken").asString());
            assertThat(request(http, POST, "/auth/refresh", null, deletedSession, 401).path("code").asString())
                    .isEqualTo("INVALID_REFRESH_TOKEN");
            JsonNode other = request(http, GET, "/users/me", bobAccess, null, 200);
            assertThat(other.path("id")).isEqualTo(bob.at("/user/id"));
        });
    }

    private RestTestClient httpClient(ConfigurableApplicationContext app) {
        String port = app.getEnvironment().getRequiredProperty("local.server.port");
        return RestTestClient.bindToServer().baseUrl("http://127.0.0.1:" + port + "/api/v1").build();
    }

    private JsonNode request(RestTestClient client, HttpMethod method, String path, String bearer,
                             Map<String, String> body, int status) {
        var request = client.method(method).uri(path);
        if (bearer != null) request.headers(headers -> headers.setBearerAuth(bearer));
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).body(body);
        return request.exchange().expectStatus().isEqualTo(status).returnResult(JsonNode.class).getResponseBody();
    }

    private void withDatabase(String history, Consumer<ConfigurableApplicationContext> verify, Class<?>... testConfig) {
        String database = "giftmate_test_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate admin = jdbc("postgres");
        admin.execute("CREATE DATABASE " + database);
        try {
            if (!history.equals("fresh")) {
                seedExistingAccount(database, history);
            }
            try (var app = new SpringApplicationBuilder(BackendApplication.class).sources(testConfig).run(
                    "--app.oauth.google-client-id=" + GoogleTestKeys.CLIENT_ID,
                    "--server.port=0", "--spring.datasource.url=" + baseUrl + database,
                    "--spring.datasource.username=postgres", "--spring.datasource.password=" + password,
                    "--app.jwt.secret=giftmate-integration-test-signing-secret")) {
                verify.accept(app);
            }
        } finally {
            admin.execute("DROP DATABASE " + database + " WITH (FORCE)");
        }
    }

    private JdbcTemplate jdbc(String database) {
        return new JdbcTemplate(new DriverManagerDataSource(baseUrl + database, "postgres", password));
    }

    private void seedExistingAccount(String database, String history) {
        Flyway.configure().dataSource(baseUrl + database, "postgres", password)
                .locations("classpath:db/" + history).target("4").load().migrate();
        JdbcTemplate jdbc = jdbc(database);
        if (history.equals("auth-history")) {
            jdbc.update("INSERT INTO users (full_name, plan_type) VALUES ('Existing', 'PREMIUM')");
            jdbc.update("INSERT INTO oauth_identities (user_id, provider, subject) VALUES (1, 'APPLE', 'existing')");
        } else {
            jdbc.update("""
                    INSERT INTO users (full_name, auth_provider, provider_subject)
                    VALUES ('Existing', 'APPLE', 'existing')
                    """);
            jdbc.update("""
                    INSERT INTO user_settings (user_id, display_name, plan_type) VALUES (1, 'Existing', 'PREMIUM')
                    """);
        }
    }

    private void checkGiftsAndExpenses(ConfigurableApplicationContext app, long userId) {
        RecipientService recipients = app.getBean(RecipientService.class);
        String recipient = recipients.create(userId, new RecipientCreateRequest(
                "Mai", Relationship.FRIEND, null, null, null, null, null, null, false)).id();
        assertThat(recipients.list(userId, "Mai", Relationship.FRIEND, 0, 10).items()).hasSize(1);
        assertThat(recipients.listPreferences(userId, Long.parseLong(recipient), Polarity.LIKE, false, 0, 10)
                .items()).isEmpty();

        GiftService gifts = app.getBean(GiftService.class);
        long gift = Long.parseLong(gifts.create(userId, new GiftCreateRequest(
                "Hoa", recipient, null, null, "Hoa", null, null, null, null)).id());
        assertThat(gifts.get(userId, gift).actualSpendByCurrency()).isEmpty();
        assertThat(gifts.list(userId, recipient, null, GiftStatus.IDEA, GiftSource.MANUAL, 0, 10)
                .items()).hasSize(1);
        assertThat(gifts.checkDuplicate(userId, recipient, "Hoa", "Hoa").matches()).isEmpty();

        ExpenseCreateRequest request = new ExpenseCreateRequest(ExpenseType.GIFT, BigDecimal.TEN, null,
                LocalDate.of(2026, 1, 2), null, null, null);
        ExpenseResponse original = gifts.createExpense(userId, gift, "flowers", request);
        gifts.updateExpense(userId, gift, Long.parseLong(original.id()),
                new ExpenseUpdateRequest(BigDecimal.ONE, null, "Updated", null));
        assertThat(gifts.createExpense(userId, gift, "flowers", request)).isEqualTo(original);
        assertThat(gifts.get(userId, gift).actualSpend()).isEqualByComparingTo(BigDecimal.ONE);
        ExpenseCreateRequest dollars = new ExpenseCreateRequest(ExpenseType.SHIPPING, new BigDecimal("12.50"),
                "USD", request.occurredAt(), null, null, true);
        gifts.createExpense(userId, gift, "shipping", dollars);
        gifts.createExpense(userId, gift, "shipping-two", dollars);
        GiftResponse mixed = gifts.list(userId, recipient, null, null, null, 0, 10).items().getFirst();
        assertThat(mixed.actualSpend()).isNull();
        assertThat(mixed.actualSpendByCurrency().get("USD")).isEqualByComparingTo("25.00");
        assertThat(mixed.actualSpendByCurrency().get("VND")).isEqualByComparingTo("1.00");
        ExpenseCreateRequest changed = new ExpenseCreateRequest(ExpenseType.GIFT, BigDecimal.ONE, null,
                request.occurredAt(), "Updated", null, null);
        assertThatThrownBy(() -> gifts.createExpense(userId, gift, "flowers", changed))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getCode()).isEqualTo("IDEMPOTENCY_KEY_REUSED"));
    }
}

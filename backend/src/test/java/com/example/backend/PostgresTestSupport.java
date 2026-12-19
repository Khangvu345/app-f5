package com.example.backend;

import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

import com.example.backend.auth.GoogleTestKeys;
import org.flywaydb.core.Flyway;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;

public abstract class PostgresTestSupport {
    private final String baseUrl = "jdbc:postgresql://127.0.0.1:" + System.getenv("GIFTMATE_TEST_POSTGRES_PORT") + "/";
    private final String password = System.getenv("GIFTMATE_TEST_POSTGRES_PASSWORD");

    RestTestClient httpClient(ConfigurableApplicationContext app) {
        String port = app.getEnvironment().getRequiredProperty("local.server.port");
        return RestTestClient.bindToServer().baseUrl("http://127.0.0.1:" + port + "/api/v1").build();
    }

    JsonNode request(RestTestClient client, HttpMethod method, String path, String bearer,
                             Map<String, ?> body, int status) {
        var request = client.method(method).uri(path);
        if (bearer != null) request.headers(headers -> headers.setBearerAuth(bearer));
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).body(body);
        return request.exchange().expectStatus().isEqualTo(status).returnResult(JsonNode.class).getResponseBody();
    }

    void withDatabase(String history, Consumer<ConfigurableApplicationContext> verify, Class<?>... testConfig) {
        withProfiles(history, new String[0], verify, testConfig);
    }

    protected void withProfiles(String history, String[] profiles, Consumer<ConfigurableApplicationContext> verify,
                      Class<?>... testConfig) {
        String database = "giftmate_test_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate admin = jdbc("postgres");
        admin.execute("CREATE DATABASE " + database);
        try {
            if (history.equals("cloud-v14")) {
                Flyway.configure().dataSource(baseUrl + database, "postgres", password)
                        .locations("classpath:db/migration", "classpath:db/mobile-cloud")
                        .target("14").load().migrate();
                jdbc(database).update("""
                        INSERT INTO users (email, full_name, password_hash)
                        VALUES ('existing@example.invalid', 'Existing', 'existing-hash')
                        """);
            } else if (!history.equals("fresh")) {
                seedExistingAccount(database, history);
            }
            try (var app = new SpringApplicationBuilder(BackendApplication.class).sources(testConfig).profiles(profiles).run(
                    "--app.oauth.google-client-id=" + GoogleTestKeys.CLIENT_ID,
                    "--app.resend.api-key=", "--app.resend.from=",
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
}

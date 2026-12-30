package com.example.backend;

import java.util.Map;
import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class MobileCloudPostgresTest extends PostgresTestSupport {
    @Test
    void protectsExistingRecordsAndKeepsAiHistory() {
        withDatabase("fresh", app -> {
            var jdbc = app.getBean(JdbcTemplate.class);
            var migration = Flyway.configure().dataSource(app.getBean(DataSource.class))
                    .outOfOrder(true)
                    .locations("classpath:db/migration", "classpath:db/mobile-cloud").load();
            jdbc.update("""
                    INSERT INTO users (full_name, auth_provider, provider_subject)
                    VALUES ('Tester', 'APPLE', 'tester')
                    """);
            jdbc.update("INSERT INTO recipients (name,user_id) SELECT 'Test',id FROM users");
            jdbc.update("INSERT INTO ai_requests (user_id) SELECT id FROM users");
            jdbc.update("INSERT INTO ai_suggestions (request_id,position,title) SELECT id,1,'Book' FROM ai_requests");
            assertThatThrownBy(migration::migrate).hasStackTraceContaining("recipients contains data");
            assertThat(jdbc.queryForObject("SELECT name FROM recipients", String.class)).isEqualTo("Test");
            jdbc.update("DELETE FROM recipients");
            jdbc.execute("CREATE TABLE extra_dependency (id bigint REFERENCES recipients)");
            assertThatThrownBy(migration::migrate).hasStackTraceContaining("extra_dependency");
            jdbc.execute("SELECT recipient_id, occurrence_id FROM ai_requests");
            jdbc.execute("DROP TABLE extra_dependency");
            migration.migrate();
            assertThat(jdbc.queryForObject("SELECT title FROM ai_suggestions", String.class)).isEqualTo("Book");
            assertThat(jdbc.queryForObject("SELECT to_regclass('public.recipients') IS NULL", Boolean.class)).isTrue();
            assertThat(jdbc.queryForObject("""
                    SELECT convalidated FROM pg_constraint WHERE conname='ai_suggestions_snapshot_fk'
                    """, Boolean.class)).isTrue();
        });
    }

    @Test
    void cloudServesAuthAndQuotaWithoutDeviceCrud() {
        withProfiles("fresh", new String[]{"mobile-cloud"}, app -> {
            var http = httpClient(app);
            String token = request(http, HttpMethod.POST, "/auth/register", null, Map.of(
                    "displayName", "Tester", "email", "cloud@example.invalid", "password", "test-cloud-17"),
                    201).path("accessToken").asString();
            request(http, HttpMethod.GET, "/ai/quota", token, null, 200);
            for (String path : new String[]{"/recipients", "/gifts", "/gifts/1/expenses"}) {
                http.get().uri(path).headers(h -> h.setBearerAuth(token)).exchange().expectStatus().isNotFound();
            }
            assertThat(app.getBean(JdbcTemplate.class).queryForObject(
                    "SELECT to_regclass('public.gifts') IS NULL", Boolean.class)).isTrue();
        });
    }
}

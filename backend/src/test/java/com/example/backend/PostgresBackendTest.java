package com.example.backend;

import static com.example.backend.gift.GiftDtos.*;
import static com.example.backend.recipient.RecipientDtos.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import com.example.backend.auth.AuthService;
import com.example.backend.auth.dto.RegisterRequest;
import com.example.backend.common.ApiException;
import com.example.backend.gift.GiftService;
import com.example.backend.recipient.RecipientService;
import com.example.backend.user.UserService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class PostgresBackendTest {
    private final String baseUrl = "jdbc:postgresql://127.0.0.1:" + System.getenv("GIFTMATE_TEST_POSTGRES_PORT") + "/";
    private final String password = System.getenv("GIFTMATE_TEST_POSTGRES_PASSWORD");

    @ParameterizedTest
    @ValueSource(strings = {"fresh", "migration", "auth-history"})
    void startsAndServesAccountAndGiftOperations(String history) {
        String database = "giftmate_test_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate admin = jdbc("postgres");
        admin.execute("CREATE DATABASE " + database);
        try {
            if (!history.equals("fresh")) {
                seedExistingAccount(database, history);
            }
            try (var app = new SpringApplicationBuilder(BackendApplication.class).run(
                    "--server.port=0", "--spring.datasource.url=" + baseUrl + database,
                    "--spring.datasource.username=postgres", "--spring.datasource.password=" + password,
                    "--app.jwt.secret=giftmate-integration-test-signing-secret")) {
                UserService users = app.getBean(UserService.class);
                if (!history.equals("fresh")) {
                    assertThat(users.settings(1L).planType()).isEqualTo("PREMIUM");
                    assertThat(jdbc(database).queryForObject("""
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
                assertThat(jdbc(database).queryForObject(
                        "SELECT display_name FROM user_settings WHERE user_id = ?", String.class, id))
                        .isEqualTo("Deleted account");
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

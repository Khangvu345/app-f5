package com.example.backend.gift;

import static com.example.backend.gift.GiftDtos.*;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectReader;

@Repository
@Profile("!mobile-cloud")
public class GiftRepository {

    private static final String GIFT_SELECT = """
            SELECT g.id, g.recipient_id, g.occurrence_id, g.suggestion_id, g.name, g.category,
                   g.source, g.status, g.status_changed_at, g.canonical_key, g.product_url, g.image_url,
                   g.estimated_amount, g.purchased_on, g.given_on, g.follow_up_prompted_at,
                   g.follow_up_dismissed_at, g.note, g.reaction, s.spend_by_currency, g.version,
                   g.created_at, g.updated_at
            FROM public.gifts g
            LEFT JOIN (
                SELECT gift_id, jsonb_object_agg(currency, total) AS spend_by_currency
                FROM (
                    SELECT gift_id, currency, SUM(amount) AS total
                    FROM public.v_actual_expenses
                    WHERE user_id = :userId AND gift_id IS NOT NULL
                    GROUP BY gift_id, currency
                ) totals
                GROUP BY gift_id
            ) s ON s.gift_id = g.id
            """;

    private static final RowMapper<ExpenseResponse> EXPENSE_MAPPER = (rs, rowNum) -> expense(rs);
    private static final RowMapper<DuplicateMatchResponse> DUPLICATE_MAPPER = (rs, rowNum) ->
            new DuplicateMatchResponse(
                    Long.toString(rs.getLong("id")),
                    rs.getString("name"),
                    rs.getString("category"),
                    localDate(rs, "given_on"),
                    nullableId(rs, "occurrence_id"));

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectReader spendByCurrencyReader;

    public GiftRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.spendByCurrencyReader = json.readerFor(new TypeReference<Map<String, BigDecimal>>() {});
    }

    List<GiftResponse> findGifts(long userId, String filters, MapSqlParameterSource params, int page, int size) {
        params.addValue("limit", size).addValue("offset", (long) page * size);
        return jdbc.query(GIFT_SELECT + """
                WHERE g.user_id = :userId AND g.deleted_at IS NULL
                """ + filters + "\n" + """
                ORDER BY g.created_at DESC, g.id DESC
                LIMIT :limit OFFSET :offset
                """, params, this::gift);
    }

    long countGifts(String filters, MapSqlParameterSource params) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM public.gifts g
                WHERE g.user_id = :userId AND g.deleted_at IS NULL
                """ + filters, params, Long.class);
    }

    Optional<GiftResponse> findGift(long userId, long giftId, boolean forUpdate) {
        String sql = GIFT_SELECT + """
                WHERE g.user_id = :userId AND g.id = :giftId AND g.deleted_at IS NULL
                """ + (forUpdate ? "FOR UPDATE OF g" : "");
        return jdbc.query(sql, Map.of("userId", userId, "giftId", giftId), this::gift).stream().findFirst();
    }

    boolean recipientExists(long userId, long recipientId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM public.recipients
                    WHERE id = :recipientId AND user_id = :userId AND deleted_at IS NULL
                )
                """, Map.of("userId", userId, "recipientId", recipientId), Boolean.class));
    }

    boolean occurrenceExists(long userId, long occurrenceId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM public.event_occurrences eo
                    JOIN public.events e ON e.id = eo.event_id
                    WHERE eo.id = :occurrenceId AND e.user_id = :userId
                      AND eo.deleted_at IS NULL AND e.deleted_at IS NULL
                )
                """, Map.of("userId", userId, "occurrenceId", occurrenceId), Boolean.class));
    }

    boolean suggestionExists(long userId, long suggestionId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM public.ai_suggestions s
                    JOIN public.ai_requests r ON r.id = s.request_id
                    WHERE s.id = :suggestionId AND r.user_id = :userId
                )
                """, Map.of("userId", userId, "suggestionId", suggestionId), Boolean.class));
    }

    long insertGift(long userId, GiftCreateRequest request, long recipientId, Long occurrenceId, Long suggestionId) {
        return jdbc.queryForObject("""
                INSERT INTO public.gifts (
                    user_id, recipient_id, occurrence_id, suggestion_id, name, category,
                    estimated_amount, product_url, image_url, note, source, status
                ) VALUES (
                    :userId, :recipientId, :occurrenceId, :suggestionId, :name, :category,
                    :estimatedAmount, :productUrl, :imageUrl, :note, 'MANUAL', 'IDEA'
                )
                RETURNING id
                """, new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("recipientId", recipientId)
                .addValue("occurrenceId", occurrenceId)
                .addValue("suggestionId", suggestionId)
                .addValue("name", request.name().trim())
                .addValue("category", trimToNull(request.category()))
                .addValue("estimatedAmount", request.estimatedAmount())
                .addValue("productUrl", trimToNull(request.productUrl()))
                .addValue("imageUrl", trimToNull(request.imageUrl()))
                .addValue("note", request.note()), Long.class);
    }

    void updateGift(long userId, long giftId, GiftResponse gift) {
        jdbc.update("""
                UPDATE public.gifts
                SET name = :name, category = :category, estimated_amount = :estimatedAmount,
                    product_url = :productUrl, image_url = :imageUrl, note = :note,
                    purchased_on = :purchasedOn, given_on = :givenOn, reaction = :reaction,
                    version = version + 1
                WHERE id = :giftId AND user_id = :userId AND deleted_at IS NULL
                """, new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("giftId", giftId)
                .addValue("name", gift.name())
                .addValue("category", gift.category())
                .addValue("estimatedAmount", gift.estimatedAmount())
                .addValue("productUrl", gift.productUrl())
                .addValue("imageUrl", gift.imageUrl())
                .addValue("note", gift.note())
                .addValue("purchasedOn", gift.purchasedOn())
                .addValue("givenOn", gift.givenOn())
                .addValue("reaction", enumName(gift.reaction())));
    }

    void updateGiftStatus(long userId, long giftId, GiftStatusUpdateRequest request) {
        jdbc.update("""
                UPDATE public.gifts
                SET status = :status,
                    purchased_on = CASE WHEN :status = 'PURCHASED' THEN :purchasedOn ELSE purchased_on END,
                    given_on = CASE WHEN :status = 'GIVEN' THEN COALESCE(:givenOn, given_on) ELSE given_on END,
                    version = version + 1
                WHERE id = :giftId AND user_id = :userId AND deleted_at IS NULL
                """, new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("giftId", giftId)
                .addValue("status", request.toStatus().name())
                .addValue("purchasedOn", request.purchasedOn())
                .addValue("givenOn", request.givenOn()));
    }

    void softDeleteGift(long userId, long giftId) {
        jdbc.update("""
                UPDATE public.gifts SET deleted_at = now()
                WHERE id = :giftId AND user_id = :userId AND deleted_at IS NULL
                """, Map.of("userId", userId, "giftId", giftId));
    }

    List<DuplicateMatchResponse> findDuplicateGifts(
            long userId, long recipientId, String normalizedName, String category) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("recipientId", recipientId)
                .addValue("normalizedName", normalizedName)
                .addValue("category", category);
        String categoryFilter = category == null ? "" : " AND lower(btrim(g.category)) = lower(btrim(:category))";
        return jdbc.query("""
                SELECT g.id, g.name, g.category, g.given_on, g.occurrence_id
                FROM public.gifts g
                WHERE g.user_id = :userId AND g.recipient_id = :recipientId
                  AND g.deleted_at IS NULL AND g.status = 'GIVEN'
                  AND g.name_normalized = lower(btrim(:normalizedName))
                """ + categoryFilter + "\n" + """
                ORDER BY g.given_on DESC NULLS LAST, g.id DESC
                """, params, DUPLICATE_MAPPER);
    }

    List<ExpenseResponse> findExpenses(long userId, long giftId, int page, int size) {
        return jdbc.query("""
                SELECT e.id, e.gift_id, e.occurrence_id, e.expense_type, e.amount, e.currency,
                       e.occurred_at, e.description, e.is_counted_in_actual_spend, e.created_at, e.updated_at
                FROM public.expenses e
                JOIN public.gifts g ON g.id = e.gift_id
                WHERE e.user_id = :userId AND e.gift_id = :giftId
                  AND e.deleted_at IS NULL AND g.deleted_at IS NULL
                ORDER BY e.occurred_at DESC, e.id DESC
                LIMIT :limit OFFSET :offset
                """, Map.of("userId", userId, "giftId", giftId, "limit", size, "offset", (long) page * size),
                EXPENSE_MAPPER);
    }

    long countExpenses(long userId, long giftId) {
        return jdbc.queryForObject("""
                SELECT count(*)
                FROM public.expenses e
                JOIN public.gifts g ON g.id = e.gift_id
                WHERE e.user_id = :userId AND e.gift_id = :giftId
                  AND e.deleted_at IS NULL AND g.deleted_at IS NULL
                """, Map.of("userId", userId, "giftId", giftId), Long.class);
    }

    Optional<ExpenseResponse> findExpense(long userId, long giftId, long expenseId, boolean forUpdate) {
        return jdbc.query("""
                SELECT e.id, e.gift_id, e.occurrence_id, e.expense_type, e.amount, e.currency,
                       e.occurred_at, e.description, e.is_counted_in_actual_spend, e.created_at, e.updated_at
                FROM public.expenses e
                JOIN public.gifts g ON g.id = e.gift_id
                WHERE e.user_id = :userId AND e.gift_id = :giftId AND e.id = :expenseId
                  AND e.deleted_at IS NULL AND g.deleted_at IS NULL
                """ + (forUpdate ? "FOR UPDATE OF e" : ""),
                Map.of("userId", userId, "giftId", giftId, "expenseId", expenseId), EXPENSE_MAPPER)
                .stream().findFirst();
    }

    Optional<ExpenseIdempotencyRecord> findExpenseByIdempotencyKey(long userId, String key) {
        return jdbc.query("""
                SELECT original.*, e.deleted_at IS NOT NULL AS deleted
                FROM public.expenses e
                CROSS JOIN LATERAL jsonb_populate_record(e, COALESCE(e.original_expense, '{}'::jsonb)) original
                WHERE e.user_id = :userId AND e.idempotency_key = :key
                """, Map.of("userId", userId, "key", key), (rs, rowNum) ->
                new ExpenseIdempotencyRecord(expense(rs), rs.getBoolean("deleted")))
                .stream().findFirst();
    }

    Long insertExpense(
            long userId, long giftId, Long occurrenceId, String key, ExpenseCreateRequest request,
            String currency) {
        return jdbc.query("""
                INSERT INTO public.expenses (
                    user_id, gift_id, occurrence_id, expense_type, amount, currency, occurred_at,
                    description, is_counted_in_actual_spend, idempotency_key
                ) VALUES (
                    :userId, :giftId, :occurrenceId, :expenseType, :amount, :currency, :occurredAt,
                    :description, :isCounted, :key
                )
                ON CONFLICT (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
                RETURNING id
                """, new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("giftId", giftId)
                .addValue("occurrenceId", occurrenceId)
                .addValue("expenseType", request.expenseType().name())
                .addValue("amount", request.amount())
                .addValue("currency", currency)
                .addValue("occurredAt", request.occurredAt())
                .addValue("description", request.description())
                .addValue("isCounted", request.isCountedInActualSpend() == null
                        || request.isCountedInActualSpend())
                .addValue("key", key), (rs, rowNum) -> rs.getLong("id")).stream().findFirst().orElse(null);
    }

    void updateExpense(long userId, long giftId, long expenseId, ExpenseResponse expense) {
        jdbc.update("""
                UPDATE public.expenses
                SET amount = :amount, occurred_at = :occurredAt, description = :description,
                    is_counted_in_actual_spend = :isCounted
                WHERE id = :expenseId AND gift_id = :giftId AND user_id = :userId
                  AND deleted_at IS NULL
                """, new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("giftId", giftId)
                .addValue("expenseId", expenseId)
                .addValue("amount", expense.amount())
                .addValue("occurredAt", expense.occurredAt())
                .addValue("description", expense.description())
                .addValue("isCounted", expense.isCountedInActualSpend()));
    }

    void softDeleteExpense(long userId, long giftId, long expenseId) {
        jdbc.update("""
                UPDATE public.expenses SET deleted_at = now()
                WHERE id = :expenseId AND gift_id = :giftId AND user_id = :userId AND deleted_at IS NULL
                """, Map.of("userId", userId, "giftId", giftId, "expenseId", expenseId));
    }

    private GiftResponse gift(ResultSet rs, int rowNum) throws SQLException {
        String totals = rs.getString("spend_by_currency");
        return new GiftResponse(
                Long.toString(rs.getLong("id")),
                Long.toString(rs.getLong("recipient_id")),
                nullableId(rs, "occurrence_id"),
                nullableId(rs, "suggestion_id"),
                rs.getString("name"),
                rs.getString("category"),
                enumValue(GiftSource.class, rs.getString("source")),
                enumValue(GiftStatus.class, rs.getString("status")),
                instant(rs, "status_changed_at"),
                rs.getString("canonical_key"),
                rs.getString("product_url"),
                rs.getString("image_url"),
                rs.getBigDecimal("estimated_amount"),
                localDate(rs, "purchased_on"),
                localDate(rs, "given_on"),
                instant(rs, "follow_up_prompted_at"),
                instant(rs, "follow_up_dismissed_at"),
                rs.getString("note"),
                enumValue(Reaction.class, rs.getString("reaction")),
                totals == null ? Map.of() : spendByCurrencyReader.readValue(totals),
                rs.getInt("version"),
                instant(rs, "created_at"),
                instant(rs, "updated_at"));
    }

    private static ExpenseResponse expense(ResultSet rs) throws SQLException {
        return new ExpenseResponse(
                Long.toString(rs.getLong("id")),
                nullableId(rs, "gift_id"),
                nullableId(rs, "occurrence_id"),
                enumValue(ExpenseType.class, rs.getString("expense_type")),
                rs.getBigDecimal("amount"),
                rs.getString("currency").trim(),
                localDate(rs, "occurred_at"),
                rs.getString("description"),
                rs.getBoolean("is_counted_in_actual_spend"),
                instant(rs, "created_at"),
                instant(rs, "updated_at"));
    }

    private static String nullableId(ResultSet rs, String column) throws SQLException {
        long id = rs.getLong(column);
        return rs.wasNull() ? null : Long.toString(id);
    }

    private static LocalDate localDate(ResultSet rs, String column) throws SQLException {
        return rs.getObject(column, LocalDate.class);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var timestamp = rs.getTimestamp(column);
        return timestamp == null ? null : timestamp.toInstant();
    }

    private static String enumName(Enum<?> value) {
        return value == null ? null : value.name();
    }

    private static <T extends Enum<T>> T enumValue(Class<T> type, String value) {
        return value == null ? null : Enum.valueOf(type, value);
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    record ExpenseIdempotencyRecord(ExpenseResponse expense, boolean deleted) {}
}

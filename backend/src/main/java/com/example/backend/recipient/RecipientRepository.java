package com.example.backend.recipient;

import static com.example.backend.recipient.RecipientDtos.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!mobile-cloud")
public class RecipientRepository {

    private static final RowMapper<RecipientResponse> RECIPIENT_MAPPER = (rs, rowNum) -> recipient(rs);
    private static final RowMapper<PreferenceResponse> PREFERENCE_MAPPER = (rs, rowNum) -> preference(rs);

    private final NamedParameterJdbcTemplate jdbc;

    public RecipientRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    List<RecipientResponse> findRecipients(long userId, String search, Relationship relationship, int page, int size) {
        MapSqlParameterSource params = recipientFilters(userId, search, relationship);
        params.addValue("limit", size).addValue("offset", (long) page * size);
        return jdbc.query("""
                SELECT r.id, r.name, r.relationship, r.relationship_detail, r.age_group,
                       r.birth_day, r.birth_month, r.birth_year, r.notes, r.is_favourite,
                       r.version, r.created_at, r.updated_at
                FROM public.recipients r
                WHERE r.user_id = :userId AND r.deleted_at IS NULL
                """ + recipientFilterSql(search, relationship) + "\n" + """
                ORDER BY lower(r.name), r.id
                LIMIT :limit OFFSET :offset
                """, params, RECIPIENT_MAPPER);
    }

    long countRecipients(long userId, String search, Relationship relationship) {
        return jdbc.queryForObject("""
                SELECT count(*)
                FROM public.recipients r
                WHERE r.user_id = :userId AND r.deleted_at IS NULL
                """ + recipientFilterSql(search, relationship),
                recipientFilters(userId, search, relationship), Long.class);
    }

    Optional<RecipientResponse> findRecipient(long userId, long id) {
        return queryRecipient(userId, id, false);
    }

    Optional<RecipientResponse> findRecipientForUpdate(long userId, long id) {
        return queryRecipient(userId, id, true);
    }

    long insertRecipient(long userId, RecipientCreateRequest request, String name) {
        Long id = jdbc.queryForObject("""
                INSERT INTO public.recipients (
                    user_id, name, relationship, relationship_detail, age_group,
                    birth_day, birth_month, birth_year, notes, is_favourite
                ) VALUES (
                    :userId, :name, :relationship, :relationshipDetail, :ageGroup,
                    :birthDay, :birthMonth, :birthYear, :notes, :isFavourite
                )
                RETURNING id
                """, recipientValues(userId, name, request.relationship(), request.relationshipDetail(),
                request.ageGroup(), request.birthDay(), request.birthMonth(), request.birthYear(), request.notes(),
                Boolean.TRUE.equals(request.isFavourite())), Long.class);
        return id;
    }

    void updateRecipient(long userId, long id, RecipientResponse recipient) {
        jdbc.update("""
                UPDATE public.recipients
                SET name = :name, relationship = :relationship,
                    relationship_detail = :relationshipDetail, age_group = :ageGroup,
                    birth_day = :birthDay, birth_month = :birthMonth, birth_year = :birthYear,
                    notes = :notes, is_favourite = :isFavourite, version = version + 1
                WHERE id = :id AND user_id = :userId AND deleted_at IS NULL
                """, new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("userId", userId)
                .addValue("name", recipient.name())
                .addValue("relationship", enumName(recipient.relationship()))
                .addValue("relationshipDetail", recipient.relationshipDetail())
                .addValue("ageGroup", enumName(recipient.ageGroup()))
                .addValue("birthDay", recipient.birthDay())
                .addValue("birthMonth", recipient.birthMonth())
                .addValue("birthYear", recipient.birthYear())
                .addValue("notes", recipient.notes())
                .addValue("isFavourite", recipient.isFavourite()));
    }

    void softDeleteRecipient(long userId, long id) {
        jdbc.update("""
                UPDATE public.recipients SET deleted_at = now()
                WHERE id = :id AND user_id = :userId AND deleted_at IS NULL
                """, Map.of("id", id, "userId", userId));
    }

    List<PreferenceResponse> findPreferences(
            long userId, long recipientId, Polarity polarity, boolean includeInactive, int page, int size) {
        MapSqlParameterSource params = preferenceFilters(userId, recipientId, polarity);
        params.addValue("limit", size).addValue("offset", (long) page * size);
        return jdbc.query("""
                SELECT p.id, p.recipient_id, p.category, p.value, p.polarity, p.source,
                       p.confirmed_at, p.is_active, p.created_at, p.updated_at
                FROM public.recipient_preferences p
                JOIN public.recipients r ON r.id = p.recipient_id
                WHERE r.user_id = :userId AND r.id = :recipientId AND r.deleted_at IS NULL
                  AND p.deleted_at IS NULL
                """ + preferenceFilterSql(polarity, includeInactive) + "\n" + """
                ORDER BY p.created_at, p.id
                LIMIT :limit OFFSET :offset
                """, params, PREFERENCE_MAPPER);
    }

    long countPreferences(long userId, long recipientId, Polarity polarity, boolean includeInactive) {
        return jdbc.queryForObject("""
                SELECT count(*)
                FROM public.recipient_preferences p
                JOIN public.recipients r ON r.id = p.recipient_id
                WHERE r.user_id = :userId AND r.id = :recipientId AND r.deleted_at IS NULL
                  AND p.deleted_at IS NULL
                """ + preferenceFilterSql(polarity, includeInactive),
                preferenceFilters(userId, recipientId, polarity), Long.class);
    }

    Optional<PreferenceResponse> findPreference(long userId, long recipientId, long preferenceId, boolean forUpdate) {
        return jdbc.query("""
                SELECT p.id, p.recipient_id, p.category, p.value, p.polarity, p.source,
                       p.confirmed_at, p.is_active, p.created_at, p.updated_at
                FROM public.recipient_preferences p
                JOIN public.recipients r ON r.id = p.recipient_id
                WHERE r.user_id = :userId AND r.id = :recipientId AND r.deleted_at IS NULL
                  AND p.id = :preferenceId AND p.deleted_at IS NULL
                """ + (forUpdate ? " FOR UPDATE OF p" : ""),
                Map.of("userId", userId, "recipientId", recipientId, "preferenceId", preferenceId),
                PREFERENCE_MAPPER).stream().findFirst();
    }

    long insertPreference(long recipientId, PreferenceCreateRequest request) {
        return jdbc.queryForObject("""
                INSERT INTO public.recipient_preferences (recipient_id, category, value, polarity, source)
                VALUES (:recipientId, :category, :value, :polarity, :source)
                RETURNING id
                """, new MapSqlParameterSource()
                .addValue("recipientId", recipientId)
                .addValue("category", request.category().trim())
                .addValue("value", request.value().trim())
                .addValue("polarity", request.polarity().name())
                .addValue("source", request.source() == null ? PreferenceSource.USER.name() : request.source().name()),
                Long.class);
    }

    void updatePreference(long preferenceId, PreferenceResponse preference) {
        jdbc.update("""
                UPDATE public.recipient_preferences
                SET value = :value, polarity = :polarity, is_active = :isActive,
                    confirmed_at = :confirmedAt
                WHERE id = :id AND deleted_at IS NULL
                """, new MapSqlParameterSource()
                .addValue("id", preferenceId)
                .addValue("value", preference.value())
                .addValue("polarity", preference.polarity().name())
                .addValue("isActive", preference.isActive())
                .addValue("confirmedAt", preference.confirmedAt() == null ? null
                        : OffsetDateTime.ofInstant(preference.confirmedAt(), ZoneOffset.UTC),
                        Types.TIMESTAMP_WITH_TIMEZONE));
    }

    void softDeletePreference(long userId, long recipientId, long preferenceId) {
        jdbc.update("""
                UPDATE public.recipient_preferences p SET deleted_at = now()
                FROM public.recipients r
                WHERE p.recipient_id = r.id AND r.user_id = :userId AND r.id = :recipientId
                  AND r.deleted_at IS NULL AND p.id = :preferenceId AND p.deleted_at IS NULL
                """, Map.of("userId", userId, "recipientId", recipientId, "preferenceId", preferenceId));
    }

    private Optional<RecipientResponse> queryRecipient(long userId, long id, boolean forUpdate) {
        return jdbc.query("""
                SELECT r.id, r.name, r.relationship, r.relationship_detail, r.age_group,
                       r.birth_day, r.birth_month, r.birth_year, r.notes, r.is_favourite,
                       r.version, r.created_at, r.updated_at
                FROM public.recipients r
                WHERE r.user_id = :userId AND r.id = :id AND r.deleted_at IS NULL
                """ + (forUpdate ? " FOR UPDATE" : ""),
                Map.of("userId", userId, "id", id), RECIPIENT_MAPPER).stream().findFirst();
    }

    private static MapSqlParameterSource recipientFilters(long userId, String search, Relationship relationship) {
        String normalized = search == null || search.isBlank() ? null : search.trim();
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("userId", userId);
        if (normalized != null) {
            params.addValue("search", normalized);
        }
        if (relationship != null) {
            params.addValue("relationship", relationship.name());
        }
        return params;
    }

    private static MapSqlParameterSource preferenceFilters(long userId, long recipientId, Polarity polarity) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("recipientId", recipientId);
        if (polarity != null) {
            params.addValue("polarity", polarity.name());
        }
        return params;
    }

    private static String recipientFilterSql(String search, Relationship relationship) {
        StringBuilder sql = new StringBuilder();
        if (search != null && !search.isBlank()) {
            sql.append(" AND position(lower(:search) in lower(r.name)) > 0");
        }
        if (relationship != null) {
            sql.append(" AND r.relationship = :relationship");
        }
        return sql.toString();
    }

    private static String preferenceFilterSql(Polarity polarity, boolean includeInactive) {
        StringBuilder sql = new StringBuilder();
        if (polarity != null) {
            sql.append(" AND p.polarity = :polarity");
        }
        if (!includeInactive) {
            sql.append(" AND p.is_active");
        }
        return sql.toString();
    }

    private static MapSqlParameterSource recipientValues(
            long userId, String name, Relationship relationship, String relationshipDetail, AgeGroup ageGroup,
            Integer birthDay, Integer birthMonth, Integer birthYear, String notes, boolean isFavourite) {
        return new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("name", name)
                .addValue("relationship", enumName(relationship))
                .addValue("relationshipDetail", relationshipDetail)
                .addValue("ageGroup", enumName(ageGroup))
                .addValue("birthDay", birthDay)
                .addValue("birthMonth", birthMonth)
                .addValue("birthYear", birthYear)
                .addValue("notes", notes)
                .addValue("isFavourite", isFavourite);
    }

    private static RecipientResponse recipient(ResultSet rs) throws SQLException {
        return new RecipientResponse(
                Long.toString(rs.getLong("id")),
                rs.getString("name"),
                enumValue(Relationship.class, rs.getString("relationship")),
                rs.getString("relationship_detail"),
                enumValue(AgeGroup.class, rs.getString("age_group")),
                nullableInteger(rs, "birth_day"),
                nullableInteger(rs, "birth_month"),
                nullableInteger(rs, "birth_year"),
                rs.getString("notes"),
                rs.getBoolean("is_favourite"),
                rs.getInt("version"),
                instant(rs, "created_at"),
                instant(rs, "updated_at"));
    }

    private static PreferenceResponse preference(ResultSet rs) throws SQLException {
        return new PreferenceResponse(
                Long.toString(rs.getLong("id")),
                Long.toString(rs.getLong("recipient_id")),
                rs.getString("category"),
                rs.getString("value"),
                enumValue(Polarity.class, rs.getString("polarity")),
                enumValue(PreferenceSource.class, rs.getString("source")),
                instant(rs, "confirmed_at"),
                rs.getBoolean("is_active"),
                instant(rs, "created_at"),
                instant(rs, "updated_at"));
    }

    private static Integer nullableInteger(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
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
}

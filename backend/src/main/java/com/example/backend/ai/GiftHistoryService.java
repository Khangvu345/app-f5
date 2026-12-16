package com.example.backend.ai;

import com.example.backend.common.ApiException;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
class GiftHistoryService {
    private final JdbcTemplate jdbc;
    private final AiQuotaRepository requests;
    private final GiftSuggestionRepository products;
    private final GiftAiProperties settings;

    GiftHistoryService(JdbcTemplate jdbc, AiQuotaRepository requests, GiftSuggestionRepository products,
                       GiftAiProperties settings) {
        this.jdbc = jdbc;
        this.requests = requests;
        this.products = products;
        this.settings = settings;
    }

    record Page(List<GiftSuggestionService.Result> items, int page, int size, long total) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Candidates(String requestId, String catalogVersion, List<GiftSuggestionRepository.Suggestion> items,
                      String nextCursor) {}
    record Feedback(String id, String suggestionId, String reason, String detail, Instant createdAt) {}
    record Submission(Feedback feedback, boolean created) {}

    static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Tham số không hợp lệ.");
    }

    private ApiException missing() {
        return ApiException.notFound("NOT_FOUND", "Không tìm thấy kết quả gợi ý.");
    }

    Page list(long user, int page, int size) {
        if (page < 0 || size < 1 || size > 100) throw invalid();
        String source = " FROM ai_requests WHERE user_id=? AND idempotency_key IS NOT NULL";
        long total = jdbc.queryForObject("SELECT count(*)" + source, Long.class, user);
        var ids = jdbc.queryForList("SELECT id" + source + " ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",
                Long.class, user, size, (long) page * size);
        return new Page(ids.stream().map(id -> detail(user, id)).toList(), page, size, total);
    }

    GiftSuggestionService.Result detail(long user, long id) {
        var reservation = requests.findById(user, id).orElseThrow(this::missing);
        var info = requests.metadata(id);
        return new GiftSuggestionService.Result(Long.toString(id), reservation.status().name(), info.catalogVersion(),
                products.read(user, id, 0, settings), requests.snapshot(user, id), info.createdAt(), info.completedAt(),
                products.nextCursor(id, 0));
    }

    Candidates candidates(long user, long id, String cursor) {
        requests.findById(user, id).orElseThrow(this::missing);
        int separator = cursor.indexOf('.');
        if (separator < 1 || !cursor.substring(0, separator).equals(Long.toString(id))) throw invalid();
        int page;
        try {
            page = Integer.parseInt(cursor.substring(separator + 1));
        } catch (NumberFormatException invalidPage) {
            throw invalid();
        }
        if (page < 1 || !cursor.equals(id + "." + page)) throw invalid();
        var items = products.read(user, id, page, settings);
        if (items.isEmpty()) throw invalid();
        return new Candidates(Long.toString(id), requests.metadata(id).catalogVersion(), items, products.nextCursor(id, page));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Submission submit(long user, long id, String reason, String detail) {
        // Serialize two submissions to the same suggestion, including the first insert.
        var owned = jdbc.queryForList("""
                SELECT s.id FROM ai_suggestions s JOIN ai_requests r ON r.id=s.request_id
                WHERE s.id=? AND r.user_id=? FOR UPDATE OF s
                """, Long.class, id, user);
        if (owned.isEmpty()) throw missing();
        boolean created = jdbc.update("""
                INSERT INTO suggestion_feedback(suggestion_id, reason, detail) VALUES(?,?,?)
                ON CONFLICT(suggestion_id) DO NOTHING
                """, id, reason, detail) == 1;
        var feedback = jdbc.queryForObject("""
                SELECT id, suggestion_id, reason, detail, created_at FROM suggestion_feedback WHERE suggestion_id=?
                """, (rs, row) -> new Feedback(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getString(4), rs.getTimestamp(5).toInstant()), id);
        if (!Objects.equals(feedback.reason(), reason) || !Objects.equals(feedback.detail(), detail)) {
            throw ApiException.conflict("FEEDBACK_CONFLICT", "Gợi ý đã có phản hồi khác.");
        }
        return new Submission(feedback, created);
    }
}

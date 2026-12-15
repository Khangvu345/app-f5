package com.example.backend.ai;

import com.example.backend.ai.GiftRanker.Pick;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;

@Repository
class GiftSuggestionRepository {
    private final JdbcTemplate jdbc;

    GiftSuggestionRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Suggestion(String suggestionId, String requestId, String productId, long productVersion, int position,
                      String title, long priceVnd, String reason, String caution, String purchaseUrl, String storeAddress,
                      String imageUrl, String category) {}

    void save(long requestId, GiftRanker.Ranking ranked, List<GiftRetrieval.Candidate> candidates) {
        String caution = ranked.usage().fallbackUsed()
                ? "Kết quả dự phòng từ danh mục, chưa được Gemini xếp hạng." : null;
        var rows = new ArrayList<Object[]>();
        var picked = new HashSet<String>();
        for (Pick choice : ranked.picks()) {
            var p = choice.product();
            picked.add(p.productId());
            rows.add(row(requestId, p, 0, rows.size() + 1, choice.reason(), caution));
        }
        int extra = 0;
        for (var p : candidates) {
            if (picked.contains(p.productId())) continue;
            rows.add(row(requestId, p, 1 + extra / 10, 1 + extra % 10,
                    "Sản phẩm trong ngân sách, có nơi mua trong danh mục.", null));
            extra++;
        }
        jdbc.batchUpdate("""
                INSERT INTO public.ai_suggestions
                    (request_id, product_id, product_version, result_page, position, title, reason,
                     estimated_price_min, estimated_price_max, caution, verified_url, source_checked)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, true)
                """, rows);
    }

    private Object[] row(long requestId, GiftRetrieval.Candidate p, int page, int position, String reason, String caution) {
        return new Object[]{requestId, Long.parseLong(p.productId()), p.productVersion(), page, position,
                p.title(), reason, p.priceVnd(), p.priceVnd(), caution, p.purchaseUrl()};
    }

    String nextCursor(long requestId, int page) {
        boolean exists = Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM ai_suggestions WHERE request_id=? AND result_page=?)",
                Boolean.class, requestId, page + 1));
        return exists ? requestId + "." + (page + 1) : null;
    }

    List<Suggestion> read(long userId, long requestId, int page, GiftAiProperties settings) {
        return jdbc.query("""
                SELECT s.id, s.request_id, s.product_id, s.product_version, s.position, s.title, v.price_vnd,
                       s.source_checked, s.verified_url, s.reason, s.caution, v.purchase_url, v.store_address, v.image_url, v.category
                FROM public.ai_suggestions s
                JOIN public.ai_requests r ON s.request_id = r.id
                JOIN public.catalog_product_versions v ON (s.product_id, s.product_version) = (v.product_id, v.version)
                WHERE r.user_id = ? AND r.id = ? AND s.result_page = ?
                ORDER BY s.position
                """, (rs, index) -> {
            String link = GiftRetrieval.https(rs.getString("purchase_url"));
            return new Suggestion(rs.getString("id"), rs.getString("request_id"), rs.getString("product_id"),
                    rs.getLong("product_version"), rs.getInt("position"), rs.getString("title"),
                    rs.getLong("price_vnd"), rs.getString("reason"), rs.getString("caution"),
                    rs.getBoolean("source_checked") ? rs.getString("verified_url") : settings.verified(link) ? link : null, rs.getString("store_address"),
                    GiftRetrieval.https(rs.getString("image_url")), rs.getString("category"));
        }, userId, requestId, page);
    }
}

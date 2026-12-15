package com.example.backend.ai;

import com.example.backend.ai.GiftRanker.Pick;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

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

    void save(long requestId, GiftRanker.Ranking ranked) {
        String caution = ranked.usage().fallbackUsed()
                ? "Kết quả dự phòng từ danh mục, chưa được Gemini xếp hạng." : null;
        int position = 0;
        for (Pick choice : ranked.picks()) {
            var product = choice.product();
            jdbc.update("""
                    INSERT INTO public.ai_suggestions
                        (request_id, product_id, product_version, position, title, reason,
                         estimated_price_min, estimated_price_max, caution)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, requestId, Long.parseLong(product.productId()), product.productVersion(), ++position,
                    product.title(), choice.reason(), product.priceVnd(), product.priceVnd(), caution);
        }
    }

    List<Suggestion> read(long userId, long requestId, GiftAiProperties settings) {
        return jdbc.query("""
                SELECT s.id, s.request_id, s.product_id, s.product_version, s.position, s.title, v.price_vnd,
                       s.reason, s.caution, v.purchase_url, v.store_address, v.image_url, v.category
                FROM public.ai_suggestions s
                JOIN public.ai_requests r ON s.request_id = r.id
                JOIN public.catalog_product_versions v ON (s.product_id, s.product_version) = (v.product_id, v.version)
                WHERE r.user_id = ? AND r.id = ?
                ORDER BY s.position
                """, (rs, index) -> {
            String link = GiftRetrieval.https(rs.getString("purchase_url"));
            return new Suggestion(rs.getString("id"), rs.getString("request_id"), rs.getString("product_id"),
                    rs.getLong("product_version"), rs.getInt("position"), rs.getString("title"),
                    rs.getLong("price_vnd"), rs.getString("reason"), rs.getString("caution"),
                    settings.verified(link) ? link : null, rs.getString("store_address"),
                    GiftRetrieval.https(rs.getString("image_url")), rs.getString("category"));
        }, userId, requestId);
    }
}

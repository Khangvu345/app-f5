package com.example.backend.ai;

import com.example.backend.catalog.DemoCatalog;
import com.example.backend.catalog.DemoCatalog.GiftProfile;
import com.example.backend.catalog.ProductCatalogDtos.AdminProduct;
import com.example.backend.catalog.ProductCatalogDtos.CatalogSnapshot;
import com.example.backend.catalog.ProductCatalogService;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

@Service
class GiftRetrieval {
    private final ProductCatalogService catalog;
    private final GiftAiProperties settings;
    private final Optional<CatalogEmbeddings> embeddings;

    GiftRetrieval(ProductCatalogService catalog, GiftAiProperties settings, Optional<CatalogEmbeddings> embeddings) {
        this.embeddings = embeddings;
        this.catalog = catalog;
        this.settings = settings;
    }

    record Candidate(String productId, long productVersion, String title, long priceVnd, String category,
                     String description, Set<String> tags, String purchaseUrl, String storeAddress, String imageUrl,
                     List<String> matches, GiftProfile profile) {
        // The merchant collection sometimes groups unrelated goods (e.g. ceramics under art books).
        // Keep source tags for the vector key while using corrected features for retrieval and Gemini.
        Set<String> searchTags() {
            if (profile == null) return tags;
            var result = new TreeSet<>(tags);
            switch (profile.kind()) {
                case "Gốm trang trí", "Lịch để bàn", "Đồ dùng học đường", "Bình nước", "Bộ bút màu" -> result.clear();
                default -> { }
            }
            profile.interests().forEach(value -> result.add(GiftCriteria.normalize(value)));
            result.add(GiftCriteria.normalize(profile.kind()));
            return result;
        }

        Candidate withMatches(List<String> evidence) {
            return new Candidate(productId, productVersion, title, priceVnd, category, description, tags,
                    purchaseUrl, storeAddress, imageUrl, evidence, profile);
        }

        String reason(String evidence) {
            String match = matches.contains(evidence) ? evidence : matches.isEmpty() ? null : matches.getFirst();
            if (profile != null) {
                String purpose = profile.purpose().getFirst();
                return match == null ? "Gợi ý dùng để " + purpose + ", trong ngân sách đã chọn."
                        : "Khớp tiêu chí “" + match + "”. Có thể " + purpose + ".";
            }
            if (category == null || category.isBlank()) {
                return match == null ? "Trong ngân sách đã chọn và có nơi mua trong danh mục."
                        : "Phù hợp với tiêu chí “" + match + "” và nằm trong ngân sách đã chọn.";
            }
            String group = "Nhóm " + category;
            return match == null ? group + " nằm trong ngân sách và có nơi mua trong danh mục."
                    : group + " phù hợp với tiêu chí “" + match + "” và nằm trong ngân sách.";
        }
    }

    CatalogSnapshot load(GiftCriteria criteria) {
        return catalog.findCandidates(criteria.budgetMin(), criteria.budgetMax(), Integer.MAX_VALUE);
    }

    List<Candidate> rank(GiftCriteria criteria, CatalogSnapshot snapshot) {
        var eligible = snapshot.items().stream().map(product -> eligible(product, criteria))
                .filter(java.util.Objects::nonNull).toList();
        var vectors = embeddings.map(CatalogEmbeddings::vectors).orElseGet(Map::of);
        return new GiftSearch(criteria).rank(eligible, vectors);
    }

    Candidate eligible(AdminProduct item, GiftCriteria criteria) {
        if (!item.active() || item.title() == null || item.title().isBlank() || item.priceVnd() <= 0
                || item.priceVnd() < criteria.budgetMin() || item.priceVnd() > criteria.budgetMax()) return null;
        String link = https(item.purchaseUrl());
        // Kiểm chứng chính xác từng URL bên ngoài luồng người dùng. Không truy cập URL do người dùng nhập.
        if (!settings.verified(link)) link = null;
        String address = item.storeAddress();
        if (address != null && address.isBlank()) address = null;
        if (address == null && link == null) return null;

        var tags = new TreeSet<String>();
        if (item.tags() != null) item.tags().forEach(tag -> tags.add(GiftCriteria.normalize(tag)));
        if (item.category() != null) tags.add(GiftCriteria.normalize(item.category()));
        String title = GiftCriteria.normalize(item.title());
        if (criteria.avoid().stream().anyMatch(term -> tags.contains(term) || title.contains(term))) return null;
        var chosen = new TreeSet<>(criteria.interests());
        chosen.addAll(criteria.occupations());
        chosen.retainAll(tags);
        return new Candidate(item.productId(), item.version(), item.title(), item.priceVnd(), item.category(),
                item.description(), tags, link, address, https(item.imageUrl()), List.copyOf(chosen),
                settings.demoCatalog() ? DemoCatalog.profile(item) : null);
    }

    static String https(String raw) {
        if (raw == null) return null;
        try {
            var uri = URI.create(raw);
            return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null
                    && uri.getPort() != 0 && uri.getPort() <= 65535 ? raw : null;
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }
}

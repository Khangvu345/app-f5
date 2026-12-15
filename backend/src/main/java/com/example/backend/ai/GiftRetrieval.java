package com.example.backend.ai;

import com.example.backend.catalog.ProductCatalogDtos.AdminProduct;
import com.example.backend.catalog.ProductCatalogService;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

@Service
class GiftRetrieval {
    private final ProductCatalogService catalog;
    private final GiftAiProperties settings;

    GiftRetrieval(ProductCatalogService catalog, GiftAiProperties settings) {
        this.catalog = catalog;
        this.settings = settings;
    }

    record Candidate(String productId, long productVersion, String title, long priceVnd, String category,
                     String description, Set<String> tags, String purchaseUrl, String storeAddress, String imageUrl,
                     List<String> matches) {}

    record Selection(String version, List<Candidate> products) {}

    Selection search(GiftCriteria criteria) {
        // Danh mục mẫu nhỏ. Lọc nguồn và xếp hạng theo thẻ trước khi giới hạn đầu vào mô hình.
        var snapshot = catalog.findCandidates(criteria.budgetMin(), criteria.budgetMax(), Integer.MAX_VALUE);
        var ranked = snapshot.items().stream().map(product -> eligible(product, criteria))
                .filter(java.util.Objects::nonNull)
                .sorted(Comparator.comparingInt((Candidate item) -> item.matches().size()).reversed()
                        .thenComparingLong(item -> Long.parseLong(item.productId())))
                .limit(40).toList();
        return new Selection(snapshot.catalogVersion(), ranked);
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
                item.description(), tags, link, address, https(item.imageUrl()), List.copyOf(chosen));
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

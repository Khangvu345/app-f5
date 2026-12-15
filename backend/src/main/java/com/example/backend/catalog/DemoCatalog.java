package com.example.backend.catalog;

import com.example.backend.ai.GiftAiProperties;
import com.example.backend.catalog.ProductCatalogDtos.ProductFields;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Chỉ nạp khi bật chế độ dữ liệu mẫu. Không truy cập mạng khi chạy ứng dụng. */
@Component
public class DemoCatalog implements ApplicationRunner {
    private record Row(String title, long priceVnd, String category, List<String> tags,
                       String purchaseUrl, String imageUrl, String sourcePage) {}

    private final ProductCatalogRepository products;
    private final JdbcTemplate jdbc;
    private final GiftAiProperties settings;

    DemoCatalog(ProductCatalogRepository products, JdbcTemplate jdbc, GiftAiProperties settings) {
        this.products = products;
        this.jdbc = jdbc;
        this.settings = settings;
    }

    private static class Snapshot {
        static final List<Row> ROWS = read();
        static final Set<String> LINKS = Set.copyOf(ROWS.stream().map(Row::purchaseUrl).toList());

        private static List<Row> read() {
            var resource = new ClassPathResource("db/setup/gift-catalog-1000.json");
            try (var stream = resource.getInputStream()) {
                var rows = List.of(JsonMapper.builder().build().readValue(stream, Row[].class));
                var links = new HashSet<String>();
                for (Row row : rows) {
                    var url = URI.create(row.purchaseUrl());
                    if (!"https".equals(url.getScheme()) || url.getHost() == null || url.getUserInfo() != null
                            || !url.getHost().equals(URI.create(row.sourcePage()).getHost())
                            || !links.add(row.purchaseUrl()) || row.priceVnd() <= 0 || row.title().isBlank()
                            || row.tags().isEmpty()) {
                        throw new IllegalStateException("Dữ liệu danh mục mẫu không hợp lệ.");
                    }
                }
                return rows;
            } catch (IOException error) {
                throw new UncheckedIOException(error);
            }
        }
    }

    public static boolean hasLink(String url) {
        return Snapshot.LINKS.contains(url);
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!settings.demoCatalog()) return;
        // Cùng khóa với lượt sửa danh mục. Tìm cả phiên bản cũ để tránh tạo lại món Admin đã ẩn hoặc sửa.
        jdbc.queryForObject("SELECT version FROM product_catalog_state WHERE singleton FOR UPDATE", Long.class);
        var known = new HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT purchase_url FROM catalog_product_versions WHERE purchase_url IS NOT NULL", String.class));
        for (Row row : Snapshot.ROWS) {
            if (!known.add(row.purchaseUrl())) continue;
            var fields = new ProductFields(row.title(), row.priceVnd(), row.purchaseUrl(), null,
                    row.imageUrl(), row.category(), null, row.tags());
            products.insertVersion(products.createProduct(), 1, true, products.nextVersion(), fields);
        }
    }
}

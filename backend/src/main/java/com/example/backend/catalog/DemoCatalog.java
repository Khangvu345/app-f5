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
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** Chỉ nạp khi bật chế độ dữ liệu mẫu. Không truy cập mạng khi chạy ứng dụng. */
@Component
public class DemoCatalog implements ApplicationRunner {
    /** Editorial gift suggestions, not manufacturer specifications or restrictions. */
    public record GiftProfile(String kind, String description, List<String> interests, List<String> occupations,
                              List<String> ageGroups, List<String> gender, List<String> relationships,
                              List<String> occasions, List<String> personality, List<String> style,
                              List<String> purpose, List<String> avoid, List<String> storeFacts) {
        public GiftProfile {
            storeFacts = storeFacts == null ? List.of() : List.copyOf(storeFacts);
        }
    }

    private record Row(String title, long priceVnd, String category, List<String> tags,
                       String purchaseUrl, String imageUrl, String sourcePage, GiftProfile giftProfile) {}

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
        static final Map<String, Row> BY_URL = ROWS.stream().collect(
                Collectors.toUnmodifiableMap(Row::purchaseUrl, row -> row));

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
                            || row.tags().isEmpty() || row.giftProfile() == null || row.giftProfile().description().isBlank()) {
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
        return Snapshot.BY_URL.containsKey(url);
    }

    public static GiftProfile profile(ProductCatalogDtos.AdminProduct item) {
        if (item.purchaseUrl() == null) return null;
        var row = Snapshot.BY_URL.get(item.purchaseUrl());
        if (row == null || !row.title().equals(item.title()) || !Objects.equals(row.category(), item.category())
                || !row.tags().equals(item.tags()) || !row.giftProfile().description().equals(item.description())) {
            return null;
        }
        return row.giftProfile();
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!settings.demoCatalog()) return;
        // Cùng khóa với lượt sửa danh mục. Tìm cả phiên bản cũ để tránh tạo lại món Admin đã ẩn hoặc sửa.
        jdbc.queryForObject("SELECT version FROM product_catalog_state WHERE singleton FOR UPDATE", Long.class);
        var known = new HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT purchase_url FROM catalog_product_versions WHERE purchase_url IS NOT NULL", String.class));
        // Only upgrade an untouched first version. Admin edits and historical rows remain immutable.
        boolean cloud = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
                    AND table_name='catalog_product_versions' AND column_name='gift_profile')
                """, Boolean.class));
        String data = JsonMapper.builder().build().writeValueAsString(Snapshot.ROWS);
        int upgraded = jdbc.update("""
                WITH source AS (
                    SELECT x, x->'giftProfile' AS profile FROM jsonb_array_elements(CAST(? AS jsonb)) AS x
                ), originals AS (
                    SELECT v.*, s.profile, row_number() OVER (ORDER BY v.product_id) AS step
                    FROM catalog_products p JOIN catalog_product_versions v
                      ON (p.id,p.current_version)=(v.product_id,v.version)
                    JOIN source s ON v.purchase_url=s.x->>'purchaseUrl'
                    WHERE v.version=1 AND v.active AND v.description IS NULL AND v.store_address IS NULL
                      AND v.title=s.x->>'title' AND v.price_vnd=(s.x->>'priceVnd')::bigint
                      AND v.category=s.x->>'category' AND v.image_url IS NOT DISTINCT FROM (s.x->>'imageUrl')
                      AND to_jsonb(v.tags)=s.x->'tags'
                ), added AS (
                    INSERT INTO catalog_product_versions(product_id,version,catalog_version,active,title,price_vnd,
                        purchase_url,store_address,image_url,category,description,tags)
                    SELECT product_id,2,(SELECT version FROM product_catalog_state WHERE singleton)+step,
                           active,title,price_vnd,purchase_url,store_address,image_url,category,
                           profile->>'description',tags
                    FROM originals RETURNING product_id,version
                )
                UPDATE catalog_products p SET current_version=a.version FROM added a WHERE p.id=a.product_id
                """, data);
        if (upgraded > 0) {
            jdbc.update("UPDATE product_catalog_state SET version=version+? WHERE singleton", upgraded);
        }
        for (Row row : Snapshot.ROWS) {
            if (!known.add(row.purchaseUrl())) continue;
            var fields = new ProductFields(row.title(), row.priceVnd(), row.purchaseUrl(), null,
                    row.imageUrl(), row.category(), row.giftProfile().description(), row.tags());
            products.insertVersion(products.createProduct(), 1, true, products.nextVersion(), fields);
        }
        if (cloud) {
            int stored = jdbc.update("""
                    UPDATE catalog_product_versions v SET gift_profile=x->'giftProfile'
                    FROM jsonb_array_elements(CAST(? AS jsonb)) AS x, catalog_products p
                    WHERE (p.id,p.current_version)=(v.product_id,v.version)
                      AND v.gift_profile IS NULL AND v.version IN (1,2) AND v.active
                      AND v.purchase_url=x->>'purchaseUrl' AND v.title=x->>'title'
                      AND v.category=x->>'category' AND to_jsonb(v.tags)=x->'tags'
                      AND v.description=x->'giftProfile'->>'description'
                    """, data);
            // Preserve the profile used by past suggestions. Only refresh matching seeded versions.
            int refreshed = jdbc.update("""
                    WITH source AS (
                        SELECT x, x->'giftProfile' AS profile FROM jsonb_array_elements(CAST(? AS jsonb)) AS x
                    ), matched AS (
                        SELECT v.*, s.profile, row_number() OVER (ORDER BY v.product_id) AS step
                        FROM catalog_products p JOIN catalog_product_versions v
                          ON (p.id,p.current_version)=(v.product_id,v.version)
                        JOIN source s ON v.purchase_url=s.x->>'purchaseUrl'
                        WHERE v.version IN (1,2) AND v.active AND v.store_address IS NULL
                          AND v.title=s.x->>'title' AND v.price_vnd=(s.x->>'priceVnd')::bigint
                          AND v.category=s.x->>'category' AND v.image_url IS NOT DISTINCT FROM (s.x->>'imageUrl')
                          AND to_jsonb(v.tags)=s.x->'tags' AND v.description=s.profile->>'description'
                          AND v.gift_profile=(s.profile - 'storeFacts')
                          AND jsonb_array_length(s.profile->'storeFacts')>0
                    ), added AS (
                        INSERT INTO catalog_product_versions(product_id,version,catalog_version,active,title,price_vnd,
                            purchase_url,store_address,image_url,category,description,tags,gift_profile)
                        SELECT product_id,version+1,(SELECT version FROM product_catalog_state WHERE singleton)+step,
                               active,title,price_vnd,purchase_url,store_address,image_url,category,description,tags,profile
                        FROM matched RETURNING product_id,version
                    )
                    UPDATE catalog_products p SET current_version=a.version FROM added a WHERE p.id=a.product_id
                    """, data);
            if (refreshed > 0) {
                jdbc.update("UPDATE product_catalog_state SET version=version+? WHERE singleton", refreshed);
                org.slf4j.LoggerFactory.getLogger(DemoCatalog.class).info("Store facts added to {} products", refreshed);
            }
            org.slf4j.LoggerFactory.getLogger(DemoCatalog.class)
                    .info("Gift catalog enrichment: {} upgraded versions, {} profiles stored", upgraded, stored);
        }
    }
}

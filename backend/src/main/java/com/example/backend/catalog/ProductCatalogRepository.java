package com.example.backend.catalog;

import static com.example.backend.catalog.ProductCatalogDtos.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;

@Repository
class ProductCatalogRepository {

    private static final Pattern DISPLAY_ID = Pattern.compile("#[0-9]+");
    private static final String CURRENT_PRODUCTS = """
            FROM public.catalog_products p JOIN public.catalog_product_versions v
                ON (p.id, p.current_version) = (v.product_id, v.version)
            """;

    private final NamedParameterJdbcTemplate jdbc;

    ProductCatalogRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    String currentVersion() {
        return jdbc.queryForObject("SELECT version::text FROM public.product_catalog_state", Map.of(), String.class);
    }

    long nextVersion() {
        return jdbc.queryForObject("""
                UPDATE public.product_catalog_state SET version = version + 1 RETURNING version
                """, Map.of(), Long.class);
    }

    long createProduct() {
        return jdbc.queryForObject("INSERT INTO public.catalog_products (current_version) VALUES (1) RETURNING id",
                Map.of(), Long.class);
    }

    void setCurrentVersion(long id, long version) {
        jdbc.update("UPDATE public.catalog_products SET current_version = :version WHERE id = :id",
                Map.of("id", id, "version", version));
    }

    AdminProduct insertVersion(long id, long version, boolean active, long catalogVersion, ProductFields fields) {
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("id", id).addValue("version", version)
                .addValue("catalogVersion", catalogVersion).addValue("active", active).addValue("title", fields.title())
                .addValue("priceVnd", fields.priceVnd()).addValue("purchaseUrl", fields.purchaseUrl())
                .addValue("storeAddress", fields.storeAddress()).addValue("imageUrl", fields.imageUrl())
                .addValue("category", fields.category()).addValue("description", fields.description())
                .addValue("tags", fields.tags() == null ? null : new SqlArrayValue("text", fields.tags().toArray()),
                        Types.ARRAY);
        return jdbc.queryForObject("""
                INSERT INTO public.catalog_product_versions (
                    product_id, version, catalog_version, active, title, price_vnd, purchase_url,
                    store_address, image_url, category, description, tags
                ) VALUES (
                    :id, :version, :catalogVersion, :active, :title, :priceVnd, :purchaseUrl,
                    :storeAddress, :imageUrl, :category, :description, :tags
                ) RETURNING *
                """, params, (rs, row) -> product(rs));
    }

    Optional<AdminProduct> get(long id, boolean lock) {
        if (lock && jdbc.queryForList("SELECT id FROM public.catalog_products WHERE id = :id FOR UPDATE",
                Map.of("id", id), Long.class).isEmpty()) {
            return Optional.empty();
        }
        return jdbc.query("SELECT v.* " + CURRENT_PRODUCTS + " WHERE p.id = :id",
                Map.of("id", id), (rs, row) -> product(rs)).stream().findFirst();
    }

    // Đếm theo trạng thái bán trên toàn bộ danh mục.
    private List<CategoryCount> categories(boolean active) {
        String sql = """
                SELECT coalesce(v.category, '') AS name, count(*) AS total
                """ + CURRENT_PRODUCTS + """
                WHERE v.active = :active
                GROUP BY 1
                ORDER BY 1
                """;
        return jdbc.query(
                sql,
                Map.of("active", active),
                (rs, row) -> new CategoryCount(
                        rs.getString("name"), rs.getLong("total")));
    }

    AdminProductPage list(
            String search,
            String category,
            boolean active,
            int page,
            int size) {
        String filters = " WHERE v.active = :active";
        MapSqlParameterSource params = new MapSqlParameterSource("active", active);
        if (category != null) {
            filters += " AND coalesce(v.category, '') = :category";
            params.addValue("category", category.strip());
        }
        if (search != null && !search.isBlank()) {
            String keyword = search.strip();
            // Chỉ bỏ dấu # khi so khớp mã. Tìm tên và danh mục vẫn dùng nguyên từ khóa.
            String searchId = DISPLAY_ID.matcher(keyword).matches()
                    ? keyword.substring(1) : keyword;
            // Locale C không chuyển chữ hoa tiếng Việt về chữ thường.
            filters += """
                     AND (strpos(lower(v.title COLLATE pg_catalog.pg_unicode_fast),
                                 lower(:search COLLATE pg_catalog.pg_unicode_fast)) > 0
                       OR strpos(lower(v.category COLLATE pg_catalog.pg_unicode_fast),
                                 lower(:search COLLATE pg_catalog.pg_unicode_fast)) > 0
                       OR p.id::text = :searchId)
                    """;
            params.addValue("search", keyword).addValue("searchId", searchId);
        }
        String from = CURRENT_PRODUCTS + filters;
        long total = jdbc.queryForObject(
                "SELECT count(*) " + from, params, Long.class);
        params.addValue("size", size).addValue("offset", (long) page * size);
        List<AdminProduct> items = jdbc.query(
                "SELECT v.* " + from
                        + " ORDER BY p.id DESC LIMIT :size OFFSET :offset",
                params,
                (rs, row) -> product(rs));
        return new AdminProductPage(
                items, page, size, total, categories(active));
    }

    CatalogSnapshot findCandidates(long minPriceVnd, long maxPriceVnd, int limit) {
        return jdbc.query("""
                SELECT s.version::text AS snapshot_version, candidate.*
                FROM public.product_catalog_state s
                LEFT JOIN LATERAL (
                    SELECT v.*
                """ + CURRENT_PRODUCTS + """
                    WHERE v.active AND v.price_vnd BETWEEN :minPriceVnd AND :maxPriceVnd
                    ORDER BY v.price_vnd, p.id LIMIT :limit
                ) candidate ON true
                ORDER BY candidate.price_vnd, candidate.product_id
                """, Map.of("minPriceVnd", minPriceVnd, "maxPriceVnd", maxPriceVnd, "limit", limit), rs -> {
            rs.next();
            String version = rs.getString("snapshot_version");
            List<AdminProduct> products = new ArrayList<>();
            do {
                if (rs.getString("product_id") != null) {
                    products.add(product(rs));
                }
            } while (rs.next());
            return new CatalogSnapshot(version, List.copyOf(products));
        });
    }

    private static AdminProduct product(ResultSet rs) throws SQLException {
        var tags = rs.getArray("tags");
        return new AdminProduct(rs.getString("product_id"), rs.getLong("version"), rs.getBoolean("active"),
                rs.getString("catalog_version"), rs.getString("title"), rs.getLong("price_vnd"),
                rs.getString("purchase_url"), rs.getString("store_address"), rs.getString("image_url"),
                rs.getString("category"), rs.getString("description"),
                tags == null ? null : List.copyOf(Arrays.asList((String[]) tags.getArray())));
    }
}

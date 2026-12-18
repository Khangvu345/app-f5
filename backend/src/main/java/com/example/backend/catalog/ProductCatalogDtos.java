package com.example.backend.catalog;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

public final class ProductCatalogDtos {

    private ProductCatalogDtos() {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AdminProduct(
            String productId, long version, boolean active, String catalogVersion, String title, long priceVnd,
            String purchaseUrl, String storeAddress, String imageUrl, String category, String description,
            List<String> tags) {}

    public record CategoryCount(String name, long count) {}

    public record AdminProductPage(
            List<AdminProduct> items,
            int page,
            int size,
            long total,
            List<CategoryCount> categories) {}

    public record CatalogSnapshot(String catalogVersion, List<AdminProduct> items) {}

    record ProductFields(String title, long priceVnd, String purchaseUrl, String storeAddress, String imageUrl,
                         String category, String description, List<String> tags) {}
}

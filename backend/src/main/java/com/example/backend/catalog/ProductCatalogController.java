package com.example.backend.catalog;

import static com.example.backend.catalog.ProductCatalogDtos.*;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1/admin/products")
public class ProductCatalogController {

    private final ProductCatalogService products;

    public ProductCatalogController(ProductCatalogService products) {
        this.products = products;
    }

    @GetMapping
    public AdminProductPage list(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(defaultValue = "true") boolean active,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return products.list(search, category, active, page, size);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AdminProduct create(@RequestBody JsonNode request) {
        return products.create(request);
    }

    @GetMapping("/{id}")
    public AdminProduct get(@PathVariable long id) {
        return products.get(id);
    }

    @PatchMapping("/{id}")
    public AdminProduct update(@PathVariable long id, @RequestBody JsonNode request) {
        return products.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable long id, @RequestParam long expectedVersion) {
        products.deactivate(id, expectedVersion);
    }
}

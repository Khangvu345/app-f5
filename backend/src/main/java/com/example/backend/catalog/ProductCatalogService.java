package com.example.backend.catalog;

import static com.example.backend.catalog.ProductCatalogDtos.*;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Supplier;

import com.example.backend.aiops.AiOperationsDtos.Operation;
import com.example.backend.aiops.AiOperationsService;
import com.example.backend.common.ApiException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

@Service
public class ProductCatalogService {

    private static final Set<String> PRODUCT_FIELDS = Set.of("title", "priceVnd", "purchaseUrl", "storeAddress",
            "imageUrl", "category", "description", "tags");

    private final ApplicationEventPublisher events;
    private final ProductCatalogRepository products;
    private final AiOperationsService operations;
    private final TransactionTemplate transaction;
    private final TransactionTemplate catalogRead;

    ProductCatalogService(ProductCatalogRepository products, AiOperationsService operations,
                          PlatformTransactionManager manager, ApplicationEventPublisher events) {
        this.events = events;
        this.products = products;
        this.operations = operations;
        this.transaction = new TransactionTemplate(manager);
        this.catalogRead = new TransactionTemplate(manager);
        this.catalogRead.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    }

    public AdminProductPage list(
            String search,
            String category,
            boolean active,
            int page,
            int size) {
        return audited(Operation.PRODUCT_READ, null, () -> {
            if (page < 0 || size < 1 || size > 100) {
                throw invalid("Trang hoặc kích thước trang không hợp lệ.");
            }
            AdminProductPage result = products.list(
                    search, category, active, page, size);
            operations.recordProductSuccess(
                    Operation.PRODUCT_READ, null, products.currentVersion());
            return result;
        });
    }

    public AdminProduct get(long id) {
        requireId(id);
        return audited(Operation.PRODUCT_READ, id, () -> {
            AdminProduct result = requireProduct(id, false);
            operations.recordProductSuccess(Operation.PRODUCT_READ, id, products.currentVersion());
            return result;
        });
    }

    public AdminProduct create(JsonNode request) {
        return audited(Operation.PRODUCT_CREATE, null, () -> {
            validateShape(request, false);
            ProductFields fields = readFields(request, new ProductFields(null, 0, null, null, null, null, null, null));
            long id = products.createProduct();
            AdminProduct created = products.insertVersion(id, 1, true, products.nextVersion(), fields);
            events.publishEvent(created);
            operations.recordProductSuccess(Operation.PRODUCT_CREATE, id, created.catalogVersion());
            return created;
        });
    }

    public AdminProduct update(long id, JsonNode request) {
        requireId(id);
        return audited(Operation.PRODUCT_UPDATE, id, () -> {
            validateShape(request, true);
            long version = positiveInteger(request.get("expectedVersion"), "expectedVersion");
            AdminProduct current = requireProduct(id, true);
            requireVersion(current, version);
            AdminProduct updated = writeVersion(id, current, current.active(), readFields(request, fieldsOf(current)));
            operations.recordProductSuccess(Operation.PRODUCT_UPDATE, id, updated.catalogVersion());
            return updated;
        });
    }

    public void deactivate(long id, long expectedVersion) {
        requireId(id);
        audited(Operation.PRODUCT_DELETE, id, () -> {
            if (expectedVersion < 1) {
                throw invalid("Phiên bản sản phẩm không hợp lệ.");
            }
            AdminProduct current = requireProduct(id, true);
            requireVersion(current, expectedVersion);
            String catalogVersion = products.currentVersion();
            if (current.active()) {
                catalogVersion = writeVersion(id, current, false, fieldsOf(current)).catalogVersion();
            }
            operations.recordProductSuccess(Operation.PRODUCT_DELETE, id, catalogVersion);
            return null;
        });
    }

    public String currentVersion() {
        return products.currentVersion();
    }

    /** Đọc sản phẩm đang bán trong ngân sách và phiên bản danh mục tại cùng một thời điểm. */
    public CatalogSnapshot findCandidates(long minPriceVnd, long maxPriceVnd, int limit) {
        if (minPriceVnd < 0 || maxPriceVnd < minPriceVnd || limit < 1) {
            throw invalid("Ngân sách hoặc giới hạn tìm sản phẩm không hợp lệ.");
        }
        return products.findCandidates(minPriceVnd, maxPriceVnd, limit);
    }

    private <T> T audited(Operation operation, Long id, Supplier<T> work) {
        try {
            TransactionTemplate template = operation == Operation.PRODUCT_READ ? catalogRead : transaction;
            return template.execute(status -> work.get());
        } catch (ApiException error) {
            operations.recordProductFailure(operation, id, error.getCode());
            throw error;
        } catch (DataAccessException error) {
            operations.recordProductFailure(operation, id, "PRODUCT_STORAGE_ERROR");
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "PRODUCT_STORAGE_ERROR",
                    "Không thể xử lý danh mục sản phẩm.");
        }
    }

    private AdminProduct writeVersion(long id, AdminProduct current, boolean active, ProductFields fields) {
        long version = current.version() + 1;
        AdminProduct updated = products.insertVersion(id, version, active, products.nextVersion(), fields);
        products.setCurrentVersion(id, version);
        events.publishEvent(updated);
        return updated;
    }

    private AdminProduct requireProduct(long id, boolean lock) {
        return products.get(id, lock).orElseThrow(() -> ApiException.notFound("PRODUCT_NOT_FOUND",
                "Không tìm thấy sản phẩm."));
    }

    private static void requireId(long id) {
        if (id < 1) {
            throw invalid("Mã sản phẩm không hợp lệ.");
        }
    }

    private static void requireVersion(AdminProduct product, long version) {
        if (product.version() != version) {
            throw ApiException.conflict("VERSION_CONFLICT", "Sản phẩm đã thay đổi. Vui lòng tải lại trước khi sửa.");
        }
    }

    private static void validateShape(JsonNode request, boolean patch) {
        if (request == null || !request.isObject() || (patch && request.size() < 2)) {
            throw invalid("Dữ liệu sản phẩm không hợp lệ.");
        }
        for (String field : request.propertyNames()) {
            if (!PRODUCT_FIELDS.contains(field) && !(patch && field.equals("expectedVersion"))) {
                throw invalid("Trường dữ liệu sản phẩm không được hỗ trợ.");
            }
        }
    }

    private static ProductFields fieldsOf(AdminProduct product) {
        return new ProductFields(product.title(), product.priceVnd(), product.purchaseUrl(), product.storeAddress(),
                product.imageUrl(), product.category(), product.description(), product.tags());
    }

    private static ProductFields readFields(JsonNode request, ProductFields prior) {
        String title = text(request, "title", prior.title());
        long price = request.has("priceVnd") ? positiveInteger(request.get("priceVnd"), "priceVnd") : prior.priceVnd();
        if (title == null || title.codePointCount(0, title.length()) > 200 || price == 0) {
            throw invalid("Cần tên sản phẩm tối đa 200 ký tự và giá VND lớn hơn 0.");
        }
        String purchaseUrl = url(request, "purchaseUrl", prior.purchaseUrl());
        String storeAddress = text(request, "storeAddress", prior.storeAddress());
        if (purchaseUrl == null && storeAddress == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PRODUCT_SOURCE_REQUIRED", "Cần liên kết hoặc địa chỉ mua.");
        }
        return new ProductFields(title, price, purchaseUrl, storeAddress, url(request, "imageUrl", prior.imageUrl()),
                text(request, "category", prior.category()), text(request, "description", prior.description()),
                request.has("tags") ? tags(request.get("tags")) : prior.tags());
    }

    private static long positiveInteger(JsonNode node, String field) {
        if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 1) {
            throw invalid("Giá trị " + field + " phải là số nguyên lớn hơn 0.");
        }
        return node.asLong();
    }

    private static String text(JsonNode request, String field, String previous) {
        return request.has(field) ? nonBlank(request.get(field), field) : previous;
    }

    private static String nonBlank(JsonNode value, String field) {
        if (!value.isString() || value.asString().isBlank() || value.asString().indexOf('\0') >= 0) {
            throw invalid("Giá trị " + field + " không hợp lệ.");
        }
        return value.asString().strip();
    }

    private static String url(JsonNode request, String field, String previous) {
        if (!request.has(field)) {
            return previous;
        }
        String value = nonBlank(request.get(field), field);
        try {
            URI uri = URI.create(value);
            if ("https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null
                    && (uri.getPort() == -1 || (uri.getPort() > 0 && uri.getPort() <= 65535))) {
                return value;
            }
        } catch (IllegalArgumentException ignored) {
            // Chỉ báo tên trường và mã lỗi đã chuẩn hóa.
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PRODUCT_URL", "Cần URL HTTPS hợp lệ cho " + field + ".");
    }

    private static List<String> tags(JsonNode value) {
        if (!value.isArray()) {
            throw invalid("Danh sách thẻ không hợp lệ.");
        }
        List<String> result = new ArrayList<>();
        for (JsonNode tag : value) {
            result.add(nonBlank(tag, "tags"));
        }
        return List.copyOf(result);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }
}

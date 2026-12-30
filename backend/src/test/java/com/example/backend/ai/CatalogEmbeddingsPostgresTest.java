package com.example.backend.ai;

import com.example.backend.PostgresTestSupport;
import com.example.backend.catalog.ProductCatalogService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@EnabledIfEnvironmentVariable(named = "GIFTMATE_TEST_POSTGRES_PORT", matches = "[0-9]+")
class CatalogEmbeddingsPostgresTest extends PostgresTestSupport {
    static class Stub extends ProductEncoder {
        int calls;
        Runnable duringEncoding = () -> {};
        String last;

        Stub() { super(""); } // The test controls when a batch is processed.

        @Override
        byte[] encode(List<String> passages) throws IOException {
            last = passages.getFirst();
            if (++calls == 1) throw new IOException("Temporary failure");
            duringEncoding.run();
            var result = new byte[384];
            result[calls] = 42;
            return result;
        }
    }

    @TestConfiguration
    static class TestEncoder {
        @Bean @Primary
        Stub stub() { return new Stub(); }
    }

    @Test
    void retriesEditsRejectsStaleResultsAndReusesPriceOnlyVectors() {
        withProfiles("fresh", new String[]{"mobile-cloud"}, app -> {
            var admin = app.getBean(ProductCatalogService.class);
            var index = app.getBean(CatalogEmbeddings.class);
            var jdbc = app.getBean(JdbcTemplate.class);
            var stub = app.getBean(Stub.class);
            var json = JsonMapper.builder().build();
            var product = admin.create(json.valueToTree(Map.of("title", "Bóng đá", "priceVnd", 350000,
                    "category", "Thể thao", "tags", List.of("Sân cỏ"), "storeAddress", "Cửa hàng thử")));
            long id = Long.parseLong(product.productId());
            assertThat(index.processBatch()).isTrue();
            assertThat(stub.last).contains("bóng đá", "thể thao", "sân cỏ");
            assertThat(index.vectors()).isEmpty();
            assertThat(index.processBatch()).isFalse();
            assertThat(jdbc.queryForObject("SELECT failures FROM catalog_embeddings", Integer.class)).isOne();
            jdbc.update("UPDATE catalog_embeddings SET due_at=now()");
            assertThat(index.processBatch()).isTrue();
            assertThat(index.vectors().get(id + ":1")[2]).isEqualTo(1f);

            admin.update(id, json.valueToTree(Map.of("expectedVersion", 1, "priceVnd", 390000,
                    "imageUrl", "https://example.org/ball.png")));
            assertThat(index.processBatch()).isFalse();
            assertThat(index.vectors().get(id + ":2")[2]).isEqualTo(1f);

            admin.update(id, json.valueToTree(Map.of("expectedVersion", 2, "description", "Sân trong nhà")));
            assertThat(index.vectors()).isEmpty();
            stub.duringEncoding = () -> admin.update(id, json.valueToTree(Map.of("expectedVersion", 3,
                    "title", "Bóng futsal", "tags", List.of("Futsal"))));
            assertThat(index.processBatch()).isTrue();
            assertThat(stub.last).contains("sân trong nhà");
            assertThat(index.vectors()).isEmpty();
            stub.duringEncoding = () -> {};
            assertThat(index.processBatch()).isTrue();
            assertThat(stub.last).contains("bóng futsal", "futsal");
            assertThat(index.vectors().get(id + ":4")[4]).isEqualTo(1f);
            jdbc.update("DELETE FROM catalog_embeddings");
            index.restore();
            assertThat(index.processBatch()).isTrue();
            assertThat(index.vectors()).containsOnlyKeys(id + ":4");
            admin.deactivate(id, 4);
            assertThat(index.vectors()).isEmpty();
            assertThat(index.processBatch()).isFalse();
        }, TestEncoder.class);
    }
}

package com.example.backend.ai;

import com.example.backend.ai.GiftRetrieval.Candidate;
import com.example.backend.catalog.DemoCatalog.GiftProfile;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;

class GiftSearchTest {
    @Test
    void clothingRequestOverridesBookPreferencesEvenWhenOnlyAFewItemsFit() throws IOException {
        var products = catalog();
        var criteria = new GiftCriteria("Sinh nhật", 0, 500000, 25, "Bạn bè",
                List.of("đọc sách"), List.of(), List.of(), "Mình muốn tìm quần áo");
        var eligible = products.stream().filter(p -> p.priceVnd() <= criteria.budgetMax()).toList();
        var search = new GiftSearch(criteria);
        var ranked = search.rank(eligible);
        assertThat(ranked).isNotEmpty().allSatisfy(item -> {
            assertThat(item.profile().kind()).isIn("Áo thể thao", "Quần thể thao", "Đồ bơi");
            assertThat(item.matches()).contains("quần áo");
        });
        assertThat(GiftSearch.forRanking(ranked, 10, criteria.occasion())).containsExactlyInAnyOrderElementsOf(ranked);
        assertThat(search.rank(eligible.stream().filter(item -> item.priceVnd() < 250000).toList())).isEmpty();
        assertThat(new GiftSearch(query("quan ao", List.of())).rank(eligible)).containsExactlyInAnyOrderElementsOf(ranked);
    }

    @Test
    void clothingExclusionsAndBooksAboutClothingDoNotTriggerClothingSearch() throws IOException {
        var products = catalog();
        var clothes = new GiftSearch(query("quần áo", List.of())).rank(products);
        assertThat(clothes).isNotEmpty();
        assertThat(new GiftSearch(query("thể thao", List.of("quần áo"))).rank(clothes)).isEmpty();
        for (String note : List.of("Không muốn mua quần áo", "Sách về quần áo")) {
            var criteria = new GiftCriteria("Sinh nhật", 0, 2000000, 25, "Bạn bè",
                    List.of("đọc sách"), List.of(), List.of(), note);
            var results = new GiftSearch(criteria).rank(products);
            assertThat(results).anyMatch(item -> item.category().equals("Sách"));
            if (note.startsWith("Không")) assertThat(new GiftSearch(criteria).rank(clothes)).isEmpty();
        }
    }

    private static GiftCriteria query(String interest, List<String> avoid) {
        return new GiftCriteria("Sinh nhật", 700000, 1000000, 25, "Bạn bè",
                List.of(interest), List.of(), avoid, null);
    }

    private static List<Candidate> catalog() throws IOException {
        var products = new ArrayList<Candidate>();
        try (var in = new ClassPathResource("db/setup/gift-catalog-1000.json").getInputStream()) {
            var mapper = JsonMapper.builder().build();
            var rows = mapper.readTree(in);
            for (var row : rows) {
                var tags = new TreeSet<String>();
                String category = row.path("category").asString();
                tags.add(GiftCriteria.normalize(category));
                row.path("tags").forEach(tag -> tags.add(GiftCriteria.normalize(tag.asString())));
                products.add(new Candidate(String.valueOf(products.size() + 1), 1, row.path("title").asString(),
                        row.path("priceVnd").asLong(), category, null, tags,
                        row.path("purchaseUrl").asString(), null, null, List.of(),
                        mapper.treeToValue(row.path("giftProfile"), GiftProfile.class)));
            }
        }
        return products;
    }

    @Test
    void sendsOnlySupportedChoicesWhenEnoughMatchAndKeepsBroadSearchOtherwise() throws IOException {
        var eligible = catalog().stream().filter(p -> p.priceVnd() >= 300000 && p.priceVnd() <= 500000).toList();
        var ranked = new GiftSearch(query("đọc sách", List.of())).rank(eligible);
        var direct = ranked.stream().filter(p -> !p.matches().isEmpty()).toList();
        assertThat(direct).hasSizeGreaterThanOrEqualTo(5);
        assertThat(GiftSearch.forRanking(ranked, 5, "Sinh nhật")).containsExactlyElementsOf(direct.stream().limit(40).toList());
        var sparse = List.of(direct.getFirst(), ranked.stream().filter(p -> p.matches().isEmpty()).findFirst().orElseThrow());
        assertThat(GiftSearch.forRanking(sparse, 2, "Sinh nhật")).containsExactlyElementsOf(sparse);
    }

    @Test
    void offersGraduationAlternativesWithoutInventingMusicEvidenceOrRepeatingHeadphones() throws IOException {
        var criteria = new GiftCriteria("Tốt nghiệp", 250000, 500000, 23, "Bạn bè",
                List.of("âm nhạc"), List.of(), List.of("tai nghe"), "Đã tặng tai nghe, tránh lặp lại.");
        var eligible = catalog().stream().filter(p -> p.priceVnd() >= criteria.budgetMin()
                && p.priceVnd() <= criteria.budgetMax()).toList();
        var ranked = new GiftSearch(criteria).rank(eligible);
        var direct = ranked.stream().filter(p -> !p.matches().isEmpty()).toList();
        assertThat(direct.size()).isBetween(5, 39);
        var options = GiftSearch.forRanking(ranked, 5, criteria.occasion());
        assertThat(options).startsWith(direct.toArray(Candidate[]::new)).doesNotHaveDuplicates()
                .hasSizeLessThanOrEqualTo(40).noneMatch(p -> GiftSearch.fold(p.title()).contains("tai nghe"));
        assertThat(options.subList(direct.size(), options.size())).hasSizeGreaterThanOrEqualTo(2)
                .allMatch(p -> p.matches().isEmpty() && p.profile().occasions().contains("tốt nghiệp")
                        && !p.reason("âm nhạc").contains("Khớp tiêu chí"));
    }

    @Test
    void doesNotDiluteRelevantResultsWhenThePhoneRequestsMore() throws IOException {
        var products = new GiftSearch(query("đá bóng", List.of())).rank(catalog());
        var picks = products.stream().limit(2).map(p -> new GiftRanker.Pick(p, p.reason(""))).toList();
        var result = new GiftRanker.Ranking(picks, new AiRequestAccounting.Usage(1, 1, 0, false, null));
        assertThat(GiftSearch.replacements(products, result, 3)).isEmpty();
        assertThat(GiftSearch.replacements(products, result, 2)).isNotEmpty()
                .allMatch(p -> !p.matches().isEmpty());
    }

    @Test
    void retrievesStoreSpecificationsAndHonorsExclusions() throws IOException {
        var blender = catalog().get(6);
        assertThat(blender.profile().storeFacts()).contains("Công suất: 700W");
        var hits = new GiftSearch(query("700W", List.of())).rank(List.of(blender));
        assertThat(hits.getFirst().matches()).contains("700W");
        assertThat(new GiftSearch(query("sinh tố", List.of("700W"))).rank(List.of(blender))).isEmpty();
    }

    @Test
    void checksEveryEmbeddingAndIgnoresStaleOnes() throws IOException {
        var rows = catalog();
        assertThat(rows).hasSize(1000);
        for (var p : rows) {
            assertThat(p.profile().description()).contains(p.title());
            assertThat(p.profile().purpose()).isNotEmpty();
            assertThat(p.profile().interests()).isNotEmpty();
            var v = GiftVectorIndex.product(GiftCriteria.normalize(p.title()), p.tags());
            assertThat(v).as(p.title()).isNotNull();
            assertThat(GiftVectorIndex.dot(v, v)).isBetween(0.999, 1.001);
        }
        assertThat(GiftVectorIndex.product("tên mới", rows.getFirst().tags())).isNull();
    }

    @Test
    void usesDetailedProfileInsteadOfMistakingCeramicsForBooks() throws IOException {
        var pottery = catalog().stream().filter(p -> p.title().contains("3D Ceramic")).findFirst().orElseThrow();
        assertThat(pottery.searchTags()).contains("gốm sứ").doesNotContain("đọc sách");
        var ranked = new GiftSearch(query("đọc sách", List.of())).rank(List.of(pottery));
        assertThat(ranked.getFirst().matches()).isEmpty();
    }

    @Test
    void semanticSignalFindsRunningProductsWithoutMatchedTags() throws IOException {
        var query = GiftVectorIndex.phrase("chạy marathon");
        var shoes = catalog().stream().filter(p -> p.tags().contains("chạy bộ")).findFirst().orElseThrow();
        var vec = GiftVectorIndex.product(GiftCriteria.normalize(shoes.title()), shoes.tags());
        assertThat(GiftVectorIndex.dot(query, vec))
                .isGreaterThan(GiftVectorIndex.dot(GiftVectorIndex.phrase("nấu ăn"), vec));
    }

    @Test
    void handlesParaphrasesBeforeTheModelAndFiltersAvoidedSynonyms() throws IOException {
        var eligible = catalog().stream().filter(p -> p.priceVnd() >= 700000 && p.priceVnd() <= 1000000).toList();
        var samples = Map.of("thích đá bóng", "bóng đá", "nghe nhạc", "âm nhạc", "mọt sách", "đọc sách",
                "chụp hình", "chụp ảnh", "da bong", "bóng đá", "football", "bóng đá");
        for (var example : samples.entrySet()) {
            var search = new GiftSearch(query(example.getKey(), List.of()));
            var hits = search.rank(eligible);
            var top = GiftSearch.shortlist(hits, 40);
            assertThat(top).hasSize(40).doesNotHaveDuplicates();
            assertThat(top.getFirst().tags()).as(example.getKey()).contains(example.getValue());
            assertThat(top.getFirst().reason("")).contains(example.getKey());
            assertThat(search.rank(eligible)).isEqualTo(hits);
        }
        var listening = new GiftSearch(query("nghe nhạc", List.of())).rank(eligible);
        assertThat(listening).noneMatch(p -> GiftSearch.fold(p.title()).contains("day dan"));
        assertThat(listening.subList(0, 2)).allMatch(p -> GiftSearch.fold(p.title()).contains("tai nghe"));
        var safe = new GiftSearch(query("bóng đá", List.of("đá bóng"))).rank(eligible);
        assertThat(safe).isNotEmpty().noneMatch(p -> p.tags().contains("bóng đá"));
    }
}

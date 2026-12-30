package com.example.backend.ai;

import com.example.backend.catalog.ProductCatalogDtos.AdminProduct;
import com.example.backend.common.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GiftRetrievalTest {
    private static final String URL = "https://shop.test/item";
    private final ObjectMapper json = new ObjectMapper();
    private final GiftAiProperties settings = new GiftAiProperties("", "", true, Set.of(URL), false);
    private final GiftRetrieval retrieval = new GiftRetrieval(null, settings, java.util.Optional.empty());
    private final GiftCriteria criteria = parse("""
            {"occasion":"Sinh nhật", "budgetMin":300000, "budgetMax":500000,
             "interests":["Đọc sách","Cà phê","Trà"], "avoid":["trà"]}
            """);

    private GiftCriteria parse(String raw) {
        return GiftCriteria.parse(json.readTree(raw));
    }

    private AdminProduct product(String title, long price, String url, String address) {
        return new AdminProduct("9007199254740993", 7, true, "9", title, price,
                url, address, "broken", null, null, List.of("đọc sách"));
    }

    @Test
    void filtersBothEdgesSourcesAndOptionalFields() {
        for (long amount : new long[]{299999, 500001, 0, -1}) {
            assertThat(retrieval.eligible(product("Đèn", amount, URL, null), criteria)).isNull();
        }
        assertThat(retrieval.eligible(product("Đèn", 300000, URL, null), criteria).purchaseUrl()).isEqualTo(URL);
        var item = retrieval.eligible(product("Đèn", 500000, "https://example.com/fake", "40 Nguyễn Huệ"), criteria);
        assertThat(item.purchaseUrl()).isNull();
        assertThat(item.imageUrl()).isNull();
        assertThat(item.description()).isNull();
        assertThat(item.productVersion()).isEqualTo(7);
        assertThat(item.productId()).isEqualTo("9007199254740993");
        assertThat(retrieval.eligible(product(" ", 300000, URL, null), criteria)).isNull();
        assertThat(retrieval.eligible(product("Trà xanh", 300000, URL, null), criteria)).isNull();
        for (String invalid : new String[]{"broken", "http://shop.test/item", "https://example.com/fake", ""}) {
            assertThat(retrieval.eligible(product("Đèn", 300000, invalid, " "), criteria)).isNull();
        }
    }

    @Test
    void normalizesSelectionsBeforeComputingTheKey() {
        assertThat(parse("""
                {"occasion":"Sinh nhật", "budgetMin":300000, "budgetMax":500000,
                 "interests":["cà phê","đọc sách","Đọc sách"], "avoid":[" Trà "]}
                """)).isEqualTo(criteria);
        for (String invalid : new String[]{"-1", "0", "null", "true", "1.5", "\"400000\""}) {
            assertThatThrownBy(() -> parse("{\"occasion\":\"Tết\",\"budgetMax\":" + invalid + "}"))
                    .isInstanceOf(ApiException.class);
        }
    }

    @Test
    void canonicalizesTagsAndIgnoresConflictingPreferencesBeforeRanking() {
        var request = parse("""
                {"occasion":"Sinh nhật","budgetMax":500000,
                 "interests":[" Đọc  sách ","ĐỌC SÁCH","Cà phê","Vẽ"],
                 "occupations":["Pha chế","Biên dịch","Giáo   viên","biên dịch"],
                 "avoid":[" CÀ PHÊ ","pha  chế","cà phê"]}
                """);
        assertThat(request.interests()).containsExactlyInAnyOrder("đọc sách", "vẽ");
        assertThat(request.occupations()).containsExactlyInAnyOrder("biên dịch", "giáo viên");
        assertThat(request.avoid()).containsExactlyInAnyOrder("cà phê", "pha chế");
        assertThat(retrieval.eligible(product("Bộ pha   chế", 300000, URL, null), request)).isNull();
        assertThat(retrieval.eligible(product(null, 300000, URL, null), request)).isNull();
        var candidate = retrieval.eligible(new AdminProduct("4", 1, true, "9", "Sổ", 400000,
                URL, null, null, null, null, List.of("Vẽ", "vẽ", "đọc sách", "biên dịch", "Giáo viên")), request);
        assertThat(candidate.matches()).containsExactlyInAnyOrder("vẽ", "đọc sách", "biên dịch", "giáo viên");
    }

    @ParameterizedTest
    @ValueSource(ints = {3, 5, 7})
    void asksGeminiForTheFullPlanLimitOnlyWhenEnoughGiftsFit(int limit) {
        var ranker = new GeminiGiftRanker(settings, json);
        var payload = json.readTree(ranker.payload(criteria, List.of(), limit));
        String prompt = payload.path("contents").path(0).path("parts").path(0).path("text").asString();
        assertThat(prompt)
                .contains("Nếu có ít nhất %d món phù hợp, trả đúng %d món".formatted(limit, limit))
                .contains("Nếu có ít hơn %d món phù hợp, trả tất cả các món phù hợp".formatted(limit));
    }

    @Test
    void ignoresInventedProductsAndExplanationsAndDeduplicatesBeforeDisplaying() {
        var ranker = new GeminiGiftRanker(settings, json);
        var source = retrieval.eligible(product("Đèn", 420000, URL, null), criteria);
        String raw = """
                [{"id":"999"},{"id":"9007199254740993","priceVnd":1,"evidence":"made up",
                  "title":"Tên giả","purchaseUrl":"https://wrong.test","storeAddress":"Sai","reason":"Sai"},
                 {"id":"9007199254740993"}]
                """;
        var response = json.valueToTree(Map.of("candidates", List.of(Map.of("content",
                Map.of("parts", List.of(Map.of("text", raw))))), "usageMetadata",
                Map.of("promptTokenCount", 25, "totalTokenCount", 41)));
        var result = ranker.decode(response, List.of(source), 3);
        assertThat(result.picks()).hasSize(1);
        assertThat(result.picks().getFirst().product()).isEqualTo(source);
        assertThat(result.picks().getFirst().reason()).contains("đọc sách").doesNotContain("made up");
        assertThat(result.usage().inputTokens()).isEqualTo(25);
        assertThat(result.usage().outputTokens()).isEqualTo(16);
        assertThat(result.usage().fallbackUsed()).isFalse();
        assertThat(ranker.payload(criteria, List.of(source), 3)).doesNotContain(URL);
        var fallback = ranker.decode(json.readTree("{}"), List.of(source), 3);
        assertThat(fallback.usage().fallbackUsed()).isTrue();
        assertThat(fallback.picks().getFirst().product()).isEqualTo(source);
    }

    @Test
    void preservesKnownTokensOnFallbackWithoutComputingMoneyInTheRanker() {
        var ranker = new GeminiGiftRanker(settings, json);
        var candidates = List.of(retrieval.eligible(product("Đèn", 420000, URL, null), criteria));
        var invalid = json.readTree("""
                {"usageMetadata":{"promptTokenCount":31,"candidatesTokenCount":4,"thoughtsTokenCount":6}}
                """);
        assertThat(ranker.decode(invalid, candidates, 3).usage())
                .isEqualTo(new AiRequestAccounting.Usage(31, 10, 0, true, "INVALID_MODEL_OUTPUT"));
        assertThat(ranker.rank(criteria, candidates, 3).usage())
                .isEqualTo(new AiRequestAccounting.Usage(0, 0, 0, true, "AI_NOT_CONFIGURED"));
    }
}

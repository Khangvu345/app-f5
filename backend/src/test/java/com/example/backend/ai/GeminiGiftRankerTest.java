package com.example.backend.ai;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class GeminiGiftRankerTest {
    private final HttpClient http = mock(HttpClient.class);
    private final ObjectMapper json = new ObjectMapper();
    private final GiftCriteria criteria = GiftCriteria.parse(json.readTree("""
            {"occasion":"Sinh nhật","budgetMax":500000,"interests":["đọc sách"]}
            """));
    private final List<GiftRetrieval.Candidate> gifts = List.of(new GiftRetrieval.Candidate(
            "581", 1, "Sách", 335000, "Sách", null, Set.of("đọc sách"),
            "https://shop.test/book", null, null, List.of("đọc sách"), null));

    private GeminiGiftRanker ranker(boolean fallback) {
        return new GeminiGiftRanker(new GiftAiProperties("test", "test-model", fallback, Set.of(), false),
                json, http);
    }

    @SuppressWarnings("unchecked")
    private HttpResponse<String> response(int status, String body, String retryAfter) {
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(body);
        Map<String, List<String>> headers = retryAfter == null ? Map.of() : Map.of("Retry-After", List.of(retryAfter));
        when(response.headers()).thenReturn(HttpHeaders.of(headers, (k, v) -> true));
        return response;
    }

    @Test
    void completedEmptySelectionReleasesQuotaWithoutReplacingRejectedProducts() {
        var response = json.readTree("""
                {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"[]"}]}}],
                 "usageMetadata":{"promptTokenCount":25,"totalTokenCount":27}}
                """);
        for (boolean fallback : List.of(false, true)) {
            var ranked = ranker(fallback).decode(response, gifts, 3);
            assertThat(ranked.picks()).isEmpty();
            assertThat(ranked.usage()).isEqualTo(new AiRequestAccounting.Usage(25, 2, 0, false, null));
            assertThat(GiftSuggestionService.outcome(ranked, 3)).isEqualTo(AiQuotaService.RequestStatus.EMPTY);
        }
    }

    @Test
    void interruptedOrUnrecognizedSelectionStillFailsWithoutFallback() {
        var truncated = json.readTree("""
                {"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":"[]"}]}}]}
                """);
        var unknown = json.readTree("""
                {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"[{}]"}]}}]}
                """);
        for (var response : List.of(truncated, unknown)) {
            var ranked = ranker(false).decode(response, gifts, 3);
            assertThat(ranked.usage().errorCode()).isEqualTo("INVALID_MODEL_OUTPUT");
            assertThat(GiftSuggestionService.outcome(ranked, 3)).isEqualTo(AiQuotaService.RequestStatus.FAILED);
        }
    }

    @Test
    void recoversWithinTheOriginalDeadlineAndUsesOnlyTheSuccessfulResponse() throws Exception {
        var unavailable = response(503, """
                {"error":{"status":"UNAVAILABLE","message":"Model is overloaded"}}
                """, "1");
        var success = response(200, """
                {"candidates":[{"content":{"parts":[{"text":"[{\\"id\\":\\"581\\"}]" }]}}],
                 "usageMetadata":{"promptTokenCount":25,"totalTokenCount":41}}
                """, null);
        when(http.<String>send(any(), any())).thenReturn(unavailable).thenReturn(success);
        var ranking = ranker(false).rank(criteria, gifts, 5);
        assertThat(ranking.picks()).extracting(p -> p.product().productId()).containsExactly("581");
        assertThat(ranking.usage()).isEqualTo(new AiRequestAccounting.Usage(25, 16, 0, false, null));
        var requests = org.mockito.ArgumentCaptor.forClass(HttpRequest.class);
        verify(http, times(2)).send(requests.capture(), any());
        var first = requests.getAllValues().getFirst();
        var last = requests.getValue();
        assertThat(last.bodyPublisher()).isEqualTo(first.bodyPublisher());
        assertThat(first.timeout().orElseThrow()).isLessThanOrEqualTo(Duration.ofSeconds(18));
        assertThat(last.timeout().orElseThrow()).isLessThan(first.timeout().orElseThrow().minusMillis(900));
    }

    @Test
    void stopsAfterThreeAttemptsWithoutInventingResults() throws Exception {
        var failure = response(503, "temporarily unavailable", null);
        when(http.<String>send(any(), any())).thenReturn(failure);
        var ranking = ranker(false).rank(criteria, gifts, 5);
        verify(http, times(3)).send(any(), any());
        assertThat(ranking.picks()).isEmpty();
        assertThat(ranking.usage()).isEqualTo(new AiRequestAccounting.Usage(0, 0, 0, false, "GEMINI_HTTP_503"));
    }

    @ParameterizedTest
    @ValueSource(ints = {400, 401, 403, 429})
    void doesNotRetryClientErrorsOrUnspecifiedQuotaDelays(int status) throws Exception {
        var failure = response(status, "{}", null);
        when(http.<String>send(any(), any())).thenReturn(failure);
        assertThat(ranker(false).rank(criteria, gifts, 5).usage().errorCode()).isEqualTo("GEMINI_HTTP_" + status);
        verify(http).send(any(), any());
    }

    @Test
    void respectsLongRetryAfterAndExistingFallbackSetting() throws Exception {
        var failure = response(503, "{}", "60");
        when(http.<String>send(any(), any())).thenReturn(failure);
        var ranking = ranker(true).rank(criteria, gifts, 5);
        verify(http).send(any(), any());
        assertThat(ranking.picks()).hasSize(1);
        assertThat(ranking.usage()).isEqualTo(new AiRequestAccounting.Usage(0, 0, 0, true, "GEMINI_HTTP_503"));
    }

    @Test
    void distinguishesTransportAndJsonErrorsWithoutReplayingAnAmbiguousPost() throws Exception {
        var malformed = response(200, "not-json", null);
        when(http.<String>send(any(), any())).thenThrow(new HttpTimeoutException("timeout"))
                .thenThrow(new IOException()).thenReturn(malformed);
        var ranker = ranker(false);
        assertThat(ranker.rank(criteria, gifts, 5).usage().errorCode()).isEqualTo("GEMINI_TIMEOUT");
        assertThat(ranker.rank(criteria, gifts, 5).usage().errorCode()).isEqualTo("GEMINI_IO_ERROR");
        assertThat(ranker.rank(criteria, gifts, 5).usage().errorCode()).isEqualTo("INVALID_MODEL_OUTPUT");
        verify(http, times(3)).send(any(), any());
    }
}

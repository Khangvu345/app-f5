package com.example.backend.ai;

import com.example.backend.ai.AiQuotaService.Reservation;
import com.example.backend.aiops.AiOperationsService;
import com.example.backend.common.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.example.backend.ai.AiQuotaService.RequestStatus.GENERATED;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class GiftSuggestionServiceTest {
    private final AiQuotaService quota = mock(AiQuotaService.class);
    private final AiQuotaRepository requests = mock(AiQuotaRepository.class);
    private final GiftSuggestionRepository suggestions = mock(GiftSuggestionRepository.class);
    private final GiftRetrieval retrieval = mock(GiftRetrieval.class);
    private final GiftRanker ranker = mock(GiftRanker.class);
    private final ObjectMapper json = new ObjectMapper();
    private final GiftSuggestionService service = new GiftSuggestionService(
            new AiRequestAccounting(quota, requests, mock(AiOperationsService.class)),
            requests, suggestions, retrieval, ranker, mock(TransactionTemplate.class), json,
            mock(GiftAiProperties.class));
    private final UUID key = UUID.randomUUID();
    private final GiftCriteria criteria = new GiftCriteria("Sinh nhật", 0, 500000, null, null,
            List.of(), List.of(), List.of(), null);

    @Test
    void rejectsExhaustedQuotaBeforeCatalogOrRanking() {
        when(quota.reserve(1, key, criteria.fingerprint(json))).thenThrow(
                new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AI_QUOTA_EXCEEDED", "Hết lượt"));
        assertThatThrownBy(() -> service.suggest(1, key, criteria))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        verifyNoInteractions(retrieval, suggestions);
        verify(ranker, never()).rank(any(), anyList(), anyInt());
    }

    @Test
    void replaysStoredResultWithoutLoadingCatalogOrRankingAgain() {
        when(quota.reserve(1, key, criteria.fingerprint(json)))
                .thenReturn(new Reservation(42, GENERATED, null, true));
        when(requests.metadata(42)).thenReturn(
                new AiQuotaRepository.Metadata("original", "32", Instant.EPOCH, Instant.EPOCH));
        var result = service.suggest(1, key, criteria);
        assertThat(result.requestId()).isEqualTo("42");
        assertThat(result.catalogVersion()).isEqualTo("32");
        verify(suggestions).read(eq(1L), eq(42L), eq(0), any());
        verifyNoInteractions(retrieval);
        verify(ranker, never()).rank(any(), anyList(), anyInt());
    }
}

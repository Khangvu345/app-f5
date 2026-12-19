package com.example.backend.ai;

import com.example.backend.ai.AiQuotaService.Reservation;
import com.example.backend.ai.AiRequestAccounting.Usage;
import com.example.backend.ai.GiftRanker.Ranking;
import com.example.backend.ai.GiftSuggestionRepository.Suggestion;
import com.example.backend.common.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.example.backend.ai.AiQuotaService.RequestStatus.*;

@Service
class GiftSuggestionService {
    private static final Logger LOG = LoggerFactory.getLogger(GiftSuggestionService.class);

    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    record Result(String requestId, String status, String catalogVersion, List<Suggestion> suggestions,
                  AiQuota quota, Instant createdAt, Instant completedAt, String nextCursor) {}

    private final AiRequestAccounting accounting;
    private final AiQuotaRepository requests;
    private final GiftSuggestionRepository suggestions;
    private final GiftRetrieval retrieval;
    private final GiftRanker ranker;
    private final TransactionTemplate tx;
    private final ObjectMapper mapper;
    private final GiftAiProperties settings;

    GiftSuggestionService(AiRequestAccounting accounting, AiQuotaRepository requests,
                          GiftSuggestionRepository suggestions, GiftRetrieval retrieval,
                          GiftRanker ranker, TransactionTemplate tx, ObjectMapper mapper, GiftAiProperties settings) {
        this.accounting = accounting;
        this.requests = requests;
        this.suggestions = suggestions;
        this.retrieval = retrieval;
        this.ranker = ranker;
        this.tx = tx;
        this.mapper = mapper;
        this.settings = settings;
    }

    Result suggest(long userId, UUID key, GiftCriteria criteria) {
        String hash = criteria.fingerprint(mapper);
        var start = accounting.beginWithCatalog(userId, key, hash, ranker.model(), () -> retrieval.load(criteria));
        var held = start.reservation();
        if (held.status() != QUEUED) return read(userId, held);

        int limit = held.quota().suggestionsPerRequest();
        List<GiftRetrieval.Candidate> products;
        Ranking ranked;
        try (var ignored = MDC.putCloseable("giftRequestId", Long.toString(held.requestId()))) {
            products = retrieval.rank(criteria, start.snapshot());
            ranked = products.isEmpty()
                    ? new Ranking(List.of(), new Usage(0, 0, 0, false, null))
                    : ranker.rank(criteria, GiftSearch.forRanking(products, limit, criteria.occasion()), limit);
        } catch (RuntimeException failure) {
            LOG.warn("Gift requestId={} error=MODEL_ERROR type={}", held.requestId(), failure.getClass().getSimpleName());
            accounting.finish(userId, held.requestId(), FAILED, 0, new Usage(0, 0, 0, false, "MODEL_ERROR"));
            throw unavailable();
        }
        int count = ranked.picks().size();
        var status = outcome(ranked, limit);
        if (status == FAILED) {
            LOG.warn("Gift requestId={} error={}", held.requestId(), ranked.usage().errorCode());
        }
        Reservation result;
        try {
            result = tx.execute(transaction -> {
                var settled = accounting.finish(userId, held.requestId(), status, count, ranked.usage());
                if (settled.quotaConsumed()) {
                    suggestions.save(held.requestId(), ranked,
                            GiftSearch.replacements(products, ranked, limit));
                }
                return settled;
            });
        } catch (RuntimeException failure) {
            var usage = ranked.usage();
            LOG.warn("Gift requestId={} error=SAVE_FAILED type={}", held.requestId(), failure.getClass().getSimpleName());
            accounting.finish(userId, held.requestId(), FAILED, 0, new Usage(usage.inputTokens(), usage.outputTokens(),
                    usage.costCents(), usage.fallbackUsed(), "SAVE_FAILED"));
            throw unavailable();
        }
        return read(userId, result);
    }

    static AiQuotaService.RequestStatus outcome(Ranking ranked, int limit) {
        if (ranked.picks().isEmpty()) return ranked.usage().errorCode() == null ? EMPTY : FAILED;
        return ranked.picks().size() < limit ? PARTIAL : GENERATED;
    }

    private Result read(long userId, Reservation result) {
        if (result.status() == FAILED) throw unavailable();
        var info = requests.metadata(result.requestId());
        return new Result(Long.toString(result.requestId()), result.status().name(), info.catalogVersion(),
                suggestions.read(userId, result.requestId(), 0, settings), requests.snapshot(userId, result.requestId()),
                info.createdAt(), info.completedAt(), suggestions.nextCursor(result.requestId(), 0));
    }

    private ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_UNAVAILABLE",
                "Chưa thể tạo gợi ý. Lượt này chưa bị trừ. Vui lòng gửi yêu cầu mới sau.");
    }
}

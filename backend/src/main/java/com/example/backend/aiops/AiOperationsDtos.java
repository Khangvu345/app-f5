package com.example.backend.aiops;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class AiOperationsDtos {

    private AiOperationsDtos() {}

    public enum AiStatus { QUEUED, GENERATED, PARTIAL, EMPTY, FAILED }

    public enum Operation { AI_REQUEST, AI_FALLBACK, PRODUCT_READ, PRODUCT_CREATE, PRODUCT_UPDATE, PRODUCT_DELETE }

    public enum Outcome { SUCCESS, FAILURE, PENDING }

    public record AiLogEvent(
            long requestId, AiStatus status, boolean fallbackUsed, String errorCode, String model,
            long tokenInput, long tokenOutput, long costCents, String catalogVersion, String planType,
            int requestsPerDay, int suggestionsPerRequest, Instant createdAt, Instant completedAt) {}

    public record AdminAiStats(
            LocalDate statDate, String model, long requests, long queuedRequests, long generatedRequests,
            long partialRequests, long emptyRequests, long failedRequests, long totalTokensIn,
            long totalTokensOut, BigDecimal totalCostUsd, long unpricedRequests) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AdminAiCost(
            String model, AiPricingService.Price price, long requests,
            BigDecimal totalCostUsd, long unpricedRequests) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AdminAiLog(
            String id, Operation operation, Outcome outcome, Boolean fallbackUsed, String requestId,
            String productId, Instant createdAt, Instant completedAt, String errorCode, AiStatus status,
            String model, Long tokenInput, Long tokenOutput,
            BigDecimal costUsd, AiPricingService.Price price, String buildSha,
            String catalogVersion, String planType, Integer requestsPerDay, Integer suggestionsPerRequest) {}

    public record AdminAiLogPage(List<AdminAiLog> items, int page, int size, long total) {}
}

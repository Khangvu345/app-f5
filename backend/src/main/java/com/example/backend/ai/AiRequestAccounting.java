package com.example.backend.ai;

import java.util.UUID;

import com.example.backend.ai.AiQuotaService.RequestStatus;
import com.example.backend.ai.AiQuotaService.Reservation;
import com.example.backend.aiops.AiOperationsDtos.AiLogEvent;
import com.example.backend.aiops.AiOperationsDtos.AiStatus;
import com.example.backend.aiops.AiOperationsService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Shared transaction boundary for #17. Never keep the database transaction open during inference. */
@Service
public class AiRequestAccounting {
    private final AiQuotaService quota;
    private final AiQuotaRepository requests;
    private final AiOperationsService logs;

    AiRequestAccounting(AiQuotaService quota, AiQuotaRepository requests, AiOperationsService logs) {
        this.quota = quota;
        this.requests = requests;
        this.logs = logs;
    }

    public record Usage(int inputTokens, int outputTokens, int costCents, boolean fallbackUsed, String errorCode) {
        public Usage {
            if (inputTokens < 0 || outputTokens < 0 || costCents < 0
                    || (errorCode != null && !errorCode.matches("[A-Z][A-Z0-9_]{0,63}"))) {
                throw new IllegalArgumentException("Invalid AI usage metadata");
            }
        }
    }

    @Transactional
    public Reservation begin(long userId, UUID key, String fingerprint, String model, String catalogVersion) {
        Reservation result = quota.reserve(userId, key, fingerprint);
        if (result.status() == RequestStatus.QUEUED) {
            if (model == null || !model.matches("[a-zA-Z0-9._:/-]{1,100}")
                    || catalogVersion == null || !catalogVersion.matches("[a-zA-Z0-9._-]{1,100}")) {
                throw new IllegalArgumentException("Invalid AI source metadata");
            }
            requests.startTracking(result.requestId(), model, catalogVersion);
            record(result, new Usage(0, 0, 0, false, null));
        } else if (result.status() == RequestStatus.FAILED) {
            // A retry may have just closed an abandoned reservation. Never rewrite a terminal log.
            record(result, new Usage(0, 0, 0, false, "RESERVATION_EXPIRED"));
        }
        return result;
    }

    /** Persist validated suggestions in the caller's transaction. Include fallback costs in usage exactly once. */
    @Transactional
    public Reservation finish(long userId, long requestId, RequestStatus status, int validProducts, Usage usage) {
        if (status == RequestStatus.FAILED && usage.errorCode() == null) {
            throw new IllegalArgumentException("Missing AI failure code");
        }
        Reservation result = quota.settle(userId, requestId, status, validProducts);
        if (requests.saveUsageOnce(requestId, usage)) {
            record(result, usage);
        }
        return result;
    }

    private void record(Reservation result, Usage usage) {
        var metadata = requests.metadata(result.requestId());
        var limits = result.quota();
        String error = usage.errorCode();
        if (result.status() == RequestStatus.FAILED && error == null) {
            error = "RESERVATION_EXPIRED";
        }
        var event = new AiLogEvent(result.requestId(), AiStatus.valueOf(result.status().name()), usage.fallbackUsed(),
                error, metadata.model(), usage.inputTokens(), usage.outputTokens(), usage.costCents(),
                metadata.catalogVersion(), limits.planType(), limits.requestsPerDay(), limits.suggestionsPerRequest(),
                metadata.createdAt(), metadata.completedAt());
        logs.recordRequest(event);
        if (usage.fallbackUsed()) logs.recordFallback(event);
    }
}

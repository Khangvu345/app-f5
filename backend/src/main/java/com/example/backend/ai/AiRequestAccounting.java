package com.example.backend.ai;

import java.util.UUID;
import java.util.function.Supplier;

import com.example.backend.ai.AiQuotaService.RequestStatus;
import com.example.backend.ai.AiQuotaService.Reservation;
import com.example.backend.aiops.AiOperationsDtos.AiLogEvent;
import com.example.backend.aiops.AiOperationsDtos.AiStatus;
import com.example.backend.aiops.AiOperationsService;
import com.example.backend.catalog.ProductCatalogDtos.CatalogSnapshot;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Dịch vụ tính lượt dùng chung với #17. Kết thúc giao dịch trước khi gọi mô hình. */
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
        return track(quota.reserve(userId, key, fingerprint), model, catalogVersion);
    }

    record Start(Reservation reservation, CatalogSnapshot snapshot) {}

    /** Only a new reservation reads the catalog. A failed read rolls back the hold. */
    @Transactional
    public Start beginWithCatalog(long userId, UUID key, String fingerprint, String model,
                                  Supplier<CatalogSnapshot> load) {
        Reservation held = quota.reserve(userId, key, fingerprint);
        CatalogSnapshot snapshot = held.status() == RequestStatus.QUEUED ? load.get() : null;
        track(held, model, snapshot == null ? null : snapshot.catalogVersion());
        return new Start(held, snapshot);
    }

    private Reservation track(Reservation result, String model, String catalogVersion) {
        if (result.status() == RequestStatus.QUEUED) {
            if (model == null || !model.matches("[a-zA-Z0-9._:/-]{1,100}")
                    || catalogVersion == null || !catalogVersion.matches("[a-zA-Z0-9._-]{1,100}")) {
                throw new IllegalArgumentException("Invalid AI source metadata");
            }
            requests.startTracking(result.requestId(), model, catalogVersion);
            record(result, new Usage(0, 0, 0, false, null));
        } else if (result.status() == RequestStatus.FAILED) {
            // Khi thử lại, lượt giữ có thể đã hết hạn. Giữ nguyên nhật ký nếu yêu cầu đã kết thúc.
            record(result, new Usage(0, 0, 0, false, "RESERVATION_EXPIRED"));
        }
        return result;
    }

    /** Lưu gợi ý hợp lệ trong cùng giao dịch. Chỉ cộng chi phí dự phòng một lần. */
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

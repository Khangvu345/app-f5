package com.example.backend.ai;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import java.util.regex.Pattern;

import com.example.backend.ai.AiQuotaRepository.Account;
import com.example.backend.ai.AiQuotaRepository.StoredReservation;
import com.example.backend.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiQuotaService {

    private static final ZoneId QUOTA_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final Duration RESERVATION_TTL = Duration.ofMinutes(15);
    private static final Pattern SHA256 = Pattern.compile("[a-f0-9]{64}");

    private final AiQuotaRepository requests;
    private final PlanLimitsRepository plans;

    AiQuotaService(AiQuotaRepository requests, PlanLimitsRepository plans) {
        this.requests = requests;
        this.plans = plans;
    }

    @Transactional(readOnly = true)
    public AiQuota getQuota(long userId) {
        Account account = requireUser(userId, false);
        return currentQuota(userId, account.plan(), requests.now());
    }

    /** Chốt giao dịch giữ lượt trước khi gọi mô hình. Mã băm được tính từ nội dung yêu cầu đã chuẩn hóa. */
    @Transactional
    public Reservation reserve(long userId, UUID idempotencyKey, String requestFingerprint) {
        if (idempotencyKey == null || requestFingerprint == null || !SHA256.matcher(requestFingerprint).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Mã yêu cầu gợi ý không hợp lệ.");
        }
        // Khóa dòng tài khoản để các máy chủ lần lượt giữ lượt. Nhả khóa trước khi gọi AI.
        Account account = requireUser(userId, true);
        Instant now = requests.now();
        var existing = requests.findByKey(userId, idempotencyKey);
        if (existing.isPresent()) {
            StoredReservation reservation = existing.get();
            if (!reservation.fingerprint().equals(requestFingerprint)) {
                throw ApiException.conflict("IDEMPOTENCY_CONFLICT", "Mã yêu cầu đã được dùng với nội dung khác.");
            }
            if (reservation.status() == RequestStatus.QUEUED) {
                if (reservation.reservedUntil().isAfter(now)) {
                    throw ApiException.conflict("REQUEST_IN_PROGRESS", "Yêu cầu gợi ý đang được xử lý.");
                }
                return complete(userId, reservation, RequestStatus.FAILED, false, now);
            }
            return result(userId, reservation, reservation.status(), reservation.consumed(), now);
        }

        AiQuota quota = currentQuota(userId, account.plan(), now);
        if (quota.requestsRemainingToday() == 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AI_QUOTA_EXCEEDED", "Bạn đã hết lượt gợi ý hôm nay.");
        }
        long id = requests.reserve(userId, idempotencyKey, requestFingerprint, quota, now, now.plus(RESERVATION_TTL));
        AiQuota reserved = new AiQuota(quota.planType(), quota.requestsUsedToday(), quota.requestsPerDay(),
                quota.requestsRemainingToday() - 1, quota.suggestionsPerRequest(), quota.quotaDate());
        requests.snapshot(id, reserved);
        return new Reservation(id, RequestStatus.QUEUED, reserved, false);
    }

    /** Chốt lượt theo số sản phẩm hợp lệ trong cùng giao dịch lưu kết quả và nhật ký. */
    @Transactional
    public Reservation settle(long userId, long requestId, RequestStatus status, int validProductCount) {
        boolean successful = status == RequestStatus.GENERATED || status == RequestStatus.PARTIAL;
        if (status == null || status == RequestStatus.QUEUED || validProductCount < 0
                || (!successful && validProductCount != 0)) {
            throw new IllegalArgumentException("Invalid AI request outcome");
        }
        requireUser(userId, true);
        Instant now = requests.now();
        StoredReservation reservation = requests.findById(userId, requestId)
                .orElseThrow(() -> ApiException.notFound("NOT_FOUND", "Không tìm thấy yêu cầu gợi ý."));
        if (validProductCount > reservation.suggestionsPerRequest()) {
            throw new IllegalArgumentException("AI result exceeds the reservation's suggestion limit");
        }
        boolean consumed = successful && validProductCount > 0;
        RequestStatus outcome = successful && !consumed ? RequestStatus.EMPTY : status;
        if (reservation.status() != RequestStatus.QUEUED) {
            if (reservation.status() != outcome) {
                throw ApiException.conflict("REQUEST_ALREADY_SETTLED", "Yêu cầu gợi ý đã kết thúc.");
            }
            return result(userId, reservation, outcome, reservation.consumed(), now);
        }
        if (!reservation.reservedUntil().isAfter(now)) {
            return complete(userId, reservation, RequestStatus.FAILED, false, now);
        }
        return complete(userId, reservation, outcome, consumed, now);
    }

    private Account requireUser(long userId, boolean forUpdate) {
        Account account = requests.account(userId, forUpdate).filter(user -> "ACTIVE".equals(user.status()))
                .orElseThrow(() -> ApiException.unauthorized("ACCOUNT_INACTIVE", "Tài khoản không còn hoạt động."));
        if (!"USER".equals(account.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Tài khoản không có quyền dùng gợi ý AI.");
        }
        return account;
    }

    private AiQuota currentQuota(long userId, String plan, Instant now) {
        var configured = plans.aiLimits(plan);
        Integer requestsPerDay = configured.requestsPerDay();
        Integer suggestions = configured.suggestionsPerRequest();
        if (requestsPerDay == null || suggestions == null || requestsPerDay < 1 || suggestions < 1 || suggestions > 10
                || ("FREE".equals(plan) && (requestsPerDay != 2 || suggestions != 3))) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_QUOTA_NOT_CONFIGURED",
                    "Hạn mức gợi ý AI chưa được cấu hình.");
        }
        return quota(userId, now.atZone(QUOTA_ZONE).toLocalDate(), plan, requestsPerDay, suggestions, now);
    }

    private Reservation complete(long userId, StoredReservation reservation, RequestStatus status, boolean consumed,
                                 Instant now) {
        requests.settle(reservation.id(), status, consumed, now);
        var completed = result(userId, reservation, status, consumed, now);
        requests.snapshot(reservation.id(), completed.quota());
        return completed;
    }

    private Reservation result(long userId, StoredReservation reservation, RequestStatus status, boolean consumed,
                               Instant now) {
        AiQuota quota = quota(userId, reservation.date(), reservation.plan(), reservation.requestsPerDay(),
                reservation.suggestionsPerRequest(), now);
        return new Reservation(reservation.id(), status, quota, consumed);
    }

    private AiQuota quota(long userId, LocalDate date, String plan, int requestLimit, int productLimit, Instant now) {
        var usage = requests.usage(userId, date, now);
        int remaining = (int) Math.max(0L, (long) requestLimit - usage.used() - usage.reserved());
        return new AiQuota(plan, usage.used(), requestLimit, remaining, productLimit, date);
    }

    public enum RequestStatus { QUEUED, GENERATED, PARTIAL, EMPTY, FAILED }

    public record Reservation(long requestId, RequestStatus status, AiQuota quota, boolean quotaConsumed) {}
}

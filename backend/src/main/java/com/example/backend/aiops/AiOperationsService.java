package com.example.backend.aiops;

import static com.example.backend.aiops.AiOperationsDtos.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;

import com.example.backend.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiOperationsService {

    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");

    private final AiOperationsRepository operations;
    private final AiPricingService pricing;
    private final String buildSha;

    AiOperationsService(AiOperationsRepository operations, AiPricingService pricing,
                        @Value("${app.build-sha:${BUILD_SHA:local}}") String buildSha) {
        this.operations = operations;
        this.pricing = pricing;
        this.buildSha = buildSha.isBlank() ? "local" : buildSha;
    }

    /** Bản ghi chính tổng hợp toàn bộ yêu cầu, kể cả chi phí dự phòng. */
    @Transactional
    public void recordRequest(AiLogEvent event) {
        operations.writeAiLog(Operation.AI_REQUEST, event, buildSha);
        pricing.recordRequest(event);
    }

    @Transactional
    public void recordFallback(AiLogEvent event) {
        operations.writeAiLog(Operation.AI_FALLBACK, event, buildSha);
        pricing.copyToLogs(event.requestId());
    }

    @Transactional
    public void recordProductSuccess(Operation operation, Long productId, String catalogVersion) {
        operations.writeProductSuccess(operation, productId, catalogVersion, buildSha);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordProductFailure(Operation operation, Long productId, String errorCode) {
        operations.writeProductFailure(operation, productId, errorCode, buildSha);
    }

    @Transactional(readOnly = true)
    public List<AdminAiStats> stats(LocalDate from, LocalDate to, String model) {
        if (from != null && to != null && to.isBefore(from)) {
            throw invalid("Khoảng ngày không hợp lệ.");
        }
        if (model != null && model.isBlank()) {
            throw invalid("Tên model không hợp lệ.");
        }
        return operations.stats(from == null ? null : from.atStartOfDay(VIETNAM).toInstant(),
                to == null ? null : to.plusDays(1).atStartOfDay(VIETNAM).toInstant(), model);
    }

    @Transactional(readOnly = true)
    public List<AdminAiCost> costs(String month, String model) {
        if (model != null && model.isBlank()) {
            throw invalid("Tên model không hợp lệ.");
        }
        if (month == null || !month.matches("[0-9]{4}-[0-9]{2}") || month.startsWith("0000")) {
            throw invalid("Tháng phải có dạng năm-tháng, ví dụ 2026-12.");
        }
        try {
            LocalDate first = YearMonth.parse(month).atDay(1);
            return operations.costs(first.atStartOfDay(VIETNAM).toInstant(),
                    first.plusMonths(1).atStartOfDay(VIETNAM).toInstant(), model);
        } catch (DateTimeParseException ex) {
            throw invalid("Tháng không hợp lệ.");
        }
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminAiLogPage logs(Instant from, Instant to, String model, String errorCode, AiStatus status,
                               Long productId, Long requestId, int page, int size) {
        if (from != null && to != null && to.isBefore(from)) {
            throw invalid("Khoảng thời gian không hợp lệ.");
        }
        if ((model != null && model.isBlank()) || (errorCode != null && errorCode.isBlank())) {
            throw invalid("Bộ lọc nhật ký không hợp lệ.");
        }
        if ((productId != null && productId < 1) || (requestId != null && requestId < 1)) {
            throw invalid("Mã sản phẩm hoặc mã yêu cầu không hợp lệ.");
        }
        if (page < 0 || size < 1 || size > 100) {
            throw invalid("Trang hoặc kích thước trang không hợp lệ.");
        }
        return operations.logs(from, to, model, errorCode, status, productId, requestId, page, size);
    }

    @Transactional(readOnly = true)
    public AdminAiLog log(long id) {
        if (id < 1) {
            throw invalid("Mã nhật ký không hợp lệ.");
        }
        return operations.log(id).orElseThrow(() -> ApiException.notFound("AI_LOG_NOT_FOUND", "Không tìm thấy nhật ký."));
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }
}

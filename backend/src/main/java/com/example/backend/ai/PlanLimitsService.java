package com.example.backend.ai;

import static com.example.backend.ai.PlanLimitsRepository.REQUESTS_PER_DAY;
import static com.example.backend.ai.PlanLimitsRepository.SUGGESTIONS_PER_REQUEST;

import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;

import com.example.backend.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class PlanLimitsService {

    private final PlanLimitsRepository repository;

    PlanLimitsService(PlanLimitsRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<PlanLimit> list() {
        return repository.list();
    }

    @Transactional
    public List<PlanLimit> update(String plan, List<LimitUpdate> updates) {
        if ((!"FREE".equals(plan) && !"PREMIUM".equals(plan)) || updates.isEmpty()) {
            throw invalidUpdate();
        }
        var keys = new HashSet<String>();
        for (LimitUpdate update : updates) {
            if (!keys.add(update.key()) || !isValid(plan, update)) {
                throw invalidUpdate();
            }
        }
        // Luôn khóa các cấu hình theo cùng thứ tự để tránh khóa chéo khi sửa đồng thời.
        updates.stream().sorted(Comparator.comparing(LimitUpdate::key))
                .forEach(update -> repository.save(plan, update.key(), update.value()));
        return repository.list();
    }

    private static boolean isValid(String plan, LimitUpdate update) {
        Integer value = update.value();
        boolean free = "FREE".equals(plan);
        return switch (update.key()) {
            case REQUESTS_PER_DAY -> free ? Objects.equals(2, value) : value == null || value >= 1;
            case SUGGESTIONS_PER_REQUEST -> free ? Objects.equals(3, value) : value == null || value >= 1 && value <= 10;
            case "recipient_limit", "active_gift_ideas" -> value == null || value >= 0;
            default -> false;
        };
    }

    static ApiException invalidUpdate() {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Cấu hình hạn mức không hợp lệ.");
    }

    public record PlanLimit(String planType, String limitKey, Integer limitValue, String unit) {}

    record LimitUpdate(String key, Integer value) {}
}

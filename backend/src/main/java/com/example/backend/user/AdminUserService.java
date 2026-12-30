package com.example.backend.user;

import com.example.backend.common.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminUserService {
    private static final Set<String> PLANS = Set.of("FREE", "PREMIUM");
    private final UserRepository users;

    AdminUserService(UserRepository users) {
        this.users = users;
    }

    record AdminUser(String id, String email, String displayName, String role, String status,
                     String planType, Instant createdAt) {
        static AdminUser from(User user) {
            return new AdminUser(user.getId().toString(), user.getEmail(), user.getFullName(),
                    user.getRole(), user.getStatus(), user.getPlanType(), user.getCreatedAt());
        }
    }

    record AdminUserPage(List<AdminUser> items, int page, int size, long total) {}

    @Transactional(readOnly = true)
    AdminUserPage list(String search, String planType, String role, String status, int page, int size) {
        if (page < 0 || size < 1 || size > 100 || (long) page * size > Integer.MAX_VALUE
                || (planType != null && !PLANS.contains(planType))
                || (role != null && !Set.of("USER", "ADMIN").contains(role))
                || (status != null && !Set.of("ACTIVE", "DISABLED", "DELETED").contains(status))) {
            throw invalid("Bộ lọc hoặc phân trang không hợp lệ.");
        }
        var result = users.listForAdmin(search.strip(), role, status, planType, PageRequest.of(page, size));
        return new AdminUserPage(result.map(AdminUser::from).getContent(), page, size, result.getTotalElements());
    }

    @Transactional
    AdminUser changePlan(long id, Map<String, Object> body) {
        if (body.size() != 1 || !(body.get("planType") instanceof String plan) || !PLANS.contains(plan)) {
            throw invalid("Chỉ gửi planType bằng FREE hoặc PREMIUM.");
        }
        var user = users.findByIdForUpdate(id)
                .orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "Không tìm thấy tài khoản."));
        if (!"USER".equals(user.getRole())) {
            throw invalid("Chỉ được đổi gói cho tài khoản người dùng.");
        }
        if ("DELETED".equals(user.getStatus())) {
            throw ApiException.conflict(
                    "USER_DELETED", "Không thể đổi gói cho tài khoản đã xóa.");
        }
        user.changePlan(plan);
        return AdminUser.from(user);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }
}

package com.example.backend.auth.reset;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import com.example.backend.common.ApiException;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class ResetDelivery {
    private static final Logger log = LoggerFactory.getLogger(ResetDelivery.class);
    private final ThreadPoolExecutor queue = new ThreadPoolExecutor(
            2, 2, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(64));
    private final PasswordResetMailer mailer;
    private final PasswordResetService resets;

    public ResetDelivery(PasswordResetMailer mailer, PasswordResetService resets) {
        this.mailer = mailer;
        this.resets = resets;
    }

    public void enqueue(String email) {
        if (!mailer.isConfigured()) throw unavailable();

        // Cả tra cứu tài khoản và gửi thư đều chạy sau khi xếp hàng.
        try {
            queue.execute(() -> deliver(email));
        } catch (RejectedExecutionException full) {
            throw unavailable();
        }
    }

    private void deliver(String email) {
        try {
            // Giao dịch cấp mã đã kết thúc trước khi gọi Resend.
            resets.issue(email).ifPresent(message ->
                    mailer.send(message.email(), message.code()));
        } catch (RuntimeException failure) {
            // Lỗi từ dịch vụ gửi thư có thể chứa thông tin người nhận.
            log.warn("Không thể hoàn tất yêu cầu gửi mã đặt lại mật khẩu.");
        }
    }

    private ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PASSWORD_RESET_UNAVAILABLE",
                "Tạm thời không thể gửi mã. Vui lòng thử lại sau.");
    }

    @PreDestroy
    void stop() {
        queue.shutdownNow();
    }
}

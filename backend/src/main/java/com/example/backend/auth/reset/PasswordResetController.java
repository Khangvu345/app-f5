package com.example.backend.auth.reset;

import com.example.backend.common.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class PasswordResetController {
    private final ResetDelivery delivery;
    private final PasswordResetService resets;

    public PasswordResetController(ResetDelivery delivery, PasswordResetService resets) {
        this.delivery = delivery;
        this.resets = resets;
    }

    public record ForgotRequest(
            @NotBlank @Email(message = "Email không hợp lệ.") @Size(max = 255) String email) {}

    public record ResetRequest(
            @NotBlank @Email @Size(max = 255) String email,
            @NotBlank @Pattern(regexp = "[0-9]{8}", message = "Mã gồm 8 chữ số.") String code,
            @NotBlank(message = "Vui lòng nhập mật khẩu mới.")
            @Size(min = 8, max = 72, message = "Mật khẩu phải từ 8 đến 72 ký tự.")
            String newPassword) {}

    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void forgot(@Valid @RequestBody ForgotRequest request) {
        delivery.enqueue(request.email());
    }

    @PostMapping("/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reset(@Valid @RequestBody ResetRequest request) {
        // Trả lỗi sau khi giao dịch đã ghi số lần nhập sai.
        if (!resets.confirm(request.email(), request.code(), request.newPassword())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESET_CODE",
                    "Mã không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.");
        }
    }
}

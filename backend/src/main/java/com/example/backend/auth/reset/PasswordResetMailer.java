package com.example.backend.auth.reset;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class PasswordResetMailer {

    private final JavaMailSenderImpl sender;
    private final String from;

    public PasswordResetMailer(
            JavaMailSenderImpl sender,
            @Value("${app.password-reset-from:}") String from) {
        this.sender = sender;
        this.from = from;
    }

    public boolean isConfigured() {
        return StringUtils.hasText(sender.getHost())
                && sender.getPort() > 0 && sender.getPort() <= 65535
                && StringUtils.hasText(sender.getUsername())
                && StringUtils.hasText(sender.getPassword())
                && StringUtils.hasText(from);
    }

    public void send(String email, String code) {
        if (!isConfigured()) {
            throw new MailSendException("Chưa cấu hình gửi mã đặt lại mật khẩu.");
        }

        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject("Đặt lại mật khẩu GiftMate");
        message.setText("""
                Mã đặt lại mật khẩu của bạn là %s.

                Mã chỉ dùng một lần và có hiệu lực trong 10 phút.
                Không chia sẻ mã với bất kỳ ai.
                Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.
                """.formatted(code));
        sender.send(message);
    }
}

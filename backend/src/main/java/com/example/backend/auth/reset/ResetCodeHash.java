package com.example.backend.auth.reset;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.SecretKey;

import com.example.backend.user.User;
import org.springframework.stereotype.Component;

@Component
class ResetCodeHash {
    private final SecretKey key;

    ResetCodeHash(SecretKey key) {
        this.key = key;
    }

    String sign(User user, String code) {
        // Tiền tố riêng tách mã khỏi JWT. Đổi mật khẩu cũng làm mã cũ mất hiệu lực.
        String value = "giftmate:password-reset:" + user.getId()
                + ":" + user.getPasswordHash() + ":" + code;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            byte[] digest = mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException("Không thể ký mã đặt lại mật khẩu.", error);
        }
    }
}

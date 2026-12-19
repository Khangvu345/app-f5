package com.example.backend.auth.reset;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@Component
public class PasswordResetMailer {
    private static final Logger log = LoggerFactory.getLogger(PasswordResetMailer.class);
    private static final URI ENDPOINT = URI.create("https://api.resend.com/emails");
    private final HttpClient http;
    private final ObjectMapper json;
    private final String apiKey;
    private final String from;

    @Autowired
    public PasswordResetMailer(ObjectMapper json, @Value("${app.resend.api-key:}") String apiKey,
                               @Value("${app.resend.from:}") String from) {
        this(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build(), json, apiKey, from);
    }

    PasswordResetMailer(HttpClient http, ObjectMapper json, String apiKey, String from) {
        this.http = http;
        this.json = json;
        this.apiKey = apiKey.strip();
        this.from = from.strip();
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty() && !from.isEmpty();
    }

    public void send(String email, String code) {
        if (!isConfigured()) {
            throw new IllegalStateException("Chưa cấu hình Resend.");
        }
        String text = """
                Mã đặt lại mật khẩu của bạn là %s.

                Mã chỉ dùng một lần và có hiệu lực trong 10 phút.
                Không chia sẻ mã với bất kỳ ai.
                Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.
                """.formatted(code);
        byte[] body = json.writeValueAsBytes(Map.of(
                "from", from, "to", List.of(email),
                "subject", "Đặt lại mật khẩu GiftMate", "text", text));
        var request = HttpRequest.newBuilder(ENDPOINT)
                .timeout(Duration.ofSeconds(10))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .header("User-Agent", "GiftMate/1.0")
                .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                .build();
        try {
            // Phản hồi lỗi có thể chứa địa chỉ email. Chỉ giữ mã HTTP để chẩn đoán.
            var response = http.send(request, HttpResponse.BodyHandlers.discarding());
            if (response.statusCode() / 100 != 2) {
                log.warn("Resend từ chối thư đặt lại mật khẩu, HTTP {}", response.statusCode());
                throw new IllegalStateException("Resend không nhận thư.");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Đã ngắt gửi thư.");
        } catch (IOException e) {
            throw new IllegalStateException("Không kết nối được Resend.");
        }
    }
}

package com.example.backend.auth.reset;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PasswordResetMailerTest {
    private final HttpClient http = mock(HttpClient.class);
    private final ObjectMapper json = new ObjectMapper();
    private final PasswordResetMailer mailer = new PasswordResetMailer(
            http, json, "test-key", "GiftMate <reset@example.com>");

    @Test
    void missingKeyOrFromDisablesDelivery() {
        for (var disabled : new PasswordResetMailer[]{
                new PasswordResetMailer(http, json, " ", "reset@example.com"),
                new PasswordResetMailer(http, json, "test-key", "")}) {
            assertFalse(disabled.isConfigured());
            assertThrows(IllegalStateException.class, () -> disabled.send("user@example.com", "00123456"));
        }
        verifyNoInteractions(http);
    }

    @Test
    void sendsOneResendRequestAndPreservesLeadingZerosInBodyOnly() throws Exception {
        respondWith(200);
        assertTrue(mailer.isConfigured());
        mailer.send("user@example.com", "00123456");
        var captured = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http).send(captured.capture(), any());
        var request = captured.getValue();
        assertEquals("POST", request.method());
        assertEquals("https://api.resend.com/emails", request.uri().toString());
        assertEquals("Bearer test-key", request.headers().firstValue("Authorization").orElseThrow());
        assertEquals("application/json", request.headers().firstValue("Content-Type").orElseThrow());
        assertTrue(request.timeout().isPresent());
        var body = json.readTree(bodyOf(request));
        assertEquals("GiftMate <reset@example.com>", body.path("from").asString());
        assertEquals(1, body.path("to").size());
        assertEquals("user@example.com", body.path("to").get(0).asString());
        assertEquals("Đặt lại mật khẩu GiftMate", body.path("subject").asString());
        assertTrue(body.path("text").asString().contains("00123456"));
        assertTrue(body.path("text").asString().contains("10 phút"));
        assertFalse(body.toString().contains("test-key"));
    }

    @ParameterizedTest
    @ValueSource(ints = {302, 401, 403, 422, 429, 503})
    void rejectsProviderErrorsWithoutResending(int status) throws Exception {
        respondWith(status);
        assertThrows(IllegalStateException.class, () -> mailer.send("user@example.com", "00123456"));
        verify(http).send(any(), any());
    }

    @Test
    void doesNotExposeProviderDetailsOnNetworkFailure() throws Exception {
        when(http.<Void>send(any(), any())).thenThrow(new IOException("test-key user@example.com 00123456"));
        var error = assertThrows(IllegalStateException.class, () -> mailer.send("user@example.com", "00123456"));
        assertEquals("Không kết nối được Resend.", error.getMessage());
        assertNull(error.getCause());
    }

    @SuppressWarnings("unchecked")
    private void respondWith(int status) throws Exception {
        HttpResponse<Void> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(http.<Void>send(any(), any())).thenReturn(response);
    }

    private String bodyOf(HttpRequest request) throws Exception {
        var result = new java.util.concurrent.CompletableFuture<String>();
        var out = new java.io.ByteArrayOutputStream();
        request.bodyPublisher().orElseThrow().subscribe(new Flow.Subscriber<ByteBuffer>() {
            public void onSubscribe(Flow.Subscription subscription) { subscription.request(Long.MAX_VALUE); }
            public void onNext(ByteBuffer buffer) {
                byte[] bytes = new byte[buffer.remaining()];
                buffer.get(bytes);
                out.writeBytes(bytes);
            }
            public void onError(Throwable error) { result.completeExceptionally(error); }
            public void onComplete() { result.complete(out.toString(StandardCharsets.UTF_8)); }
        });
        return result.get(2, TimeUnit.SECONDS);
    }
}

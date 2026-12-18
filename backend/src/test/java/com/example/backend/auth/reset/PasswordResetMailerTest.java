package com.example.backend.auth.reset;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PasswordResetMailerTest {

    private final JavaMailSenderImpl sender = mock(JavaMailSenderImpl.class);
    private final PasswordResetMailer mailer = new PasswordResetMailer(sender, "giftmate@example.com");

    @Test
    void missingPasswordOrFromDisablesMailDelivery() {
        configureSmtp();
        when(sender.getPassword()).thenReturn("");
        assertFalse(mailer.isConfigured());
        assertThrows(MailSendException.class, () -> mailer.send("user@example.com", "00123456"));
        verify(sender, never()).send(any(SimpleMailMessage.class));

        configureSmtp();
        assertFalse(new PasswordResetMailer(sender, " ").isConfigured());
    }

    @Test
    void sendsCodeOnlyInBodyAndPreservesLeadingZeros() {
        configureSmtp();
        assertTrue(mailer.isConfigured());
        mailer.send("user@example.com", "00123456");

        var captured = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(captured.capture());
        var message = captured.getValue();
        assertEquals("giftmate@example.com", message.getFrom());
        assertArrayEquals(new String[]{"user@example.com"}, message.getTo());
        assertFalse(message.getSubject().contains("00123456"));
        assertTrue(message.getText().contains("00123456"));
        assertTrue(message.getText().contains("10 phút"));
    }

    private void configureSmtp() {
        when(sender.getHost()).thenReturn("smtp.example.com");
        when(sender.getPort()).thenReturn(587);
        when(sender.getUsername()).thenReturn("giftmate");
        when(sender.getPassword()).thenReturn("test-only");
    }
}

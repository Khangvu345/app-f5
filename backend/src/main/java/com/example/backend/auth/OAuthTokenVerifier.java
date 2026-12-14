package com.example.backend.auth;

import java.time.Duration;
import java.util.regex.Pattern;

import com.example.backend.common.ApiException;
import com.example.backend.config.OAuthProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

@Component
class OAuthTokenVerifier {
    private static final Pattern WEB_CLIENT_ID = Pattern.compile("[a-zA-Z0-9_-]+[.]apps[.]googleusercontent[.]com");
    private final String clientId;
    private final NimbusJwtDecoder decoder;

    @Autowired
    OAuthTokenVerifier(OAuthProperties properties) {
        this(properties, NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs").build());
    }

    OAuthTokenVerifier(OAuthProperties properties, NimbusJwtDecoder decoder) {
        clientId = properties.googleClientId() == null ? "" : properties.googleClientId().trim();
        this.decoder = decoder;
        OAuth2TokenValidator<Jwt> claims = jwt -> {
            String issuer = jwt.getClaimAsString("iss");
            String subject = jwt.getSubject();
            boolean valid = ("https://accounts.google.com".equals(issuer) || "accounts.google.com".equals(issuer))
                    && jwt.getExpiresAt() != null
                    && jwt.getAudience() != null && jwt.getAudience().contains(clientId)
                    && subject != null && !subject.isBlank() && subject.length() <= 255;
            return valid ? OAuth2TokenValidatorResult.success()
                    : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
        };
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(Duration.ZERO), claims));
    }

    String googleClientId() {
        // Never return an arbitrary environment value (e.g. a misplaced client secret).
        if (!WEB_CLIENT_ID.matcher(clientId).matches()) {
            throw unavailable();
        }
        return clientId;
    }

    Jwt verify(String provider, String token) {
        // Old clients may still call /apple. They must not acquire a new session.
        if (!"GOOGLE".equals(provider)) {
            throw unavailable();
        }
        googleClientId();
        try {
            return decoder.decode(token);
        } catch (JwtException | IllegalArgumentException ex) {
            throw ApiException.unauthorized("INVALID_ID_TOKEN", "Thông tin đăng nhập không hợp lệ hoặc đã hết hạn.");
        }
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "OAUTH_NOT_CONFIGURED", "Đăng nhập này chưa được cấu hình.");
    }
}

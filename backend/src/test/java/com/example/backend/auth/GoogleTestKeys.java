package com.example.backend.auth;

import com.example.backend.config.OAuthProperties;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

/** Test-only signing key. Use the production claims checks without calling Google. */
public class GoogleTestKeys {
    public static final String CLIENT_ID = "123456789-test.apps.googleusercontent.com";
    static final String ISSUER = "https://accounts.google.com";
    private final KeyPair keys;

    public GoogleTestKeys() throws Exception {
        keys = generateKeyPair();
    }

    @Bean
    @Primary
    OAuthTokenVerifier testVerifier(OAuthProperties properties) {
        return verifierFor(keys, properties);
    }

    static OAuthTokenVerifier verifierFor(KeyPair keys, OAuthProperties properties) {
        return new OAuthTokenVerifier(properties,
                NimbusJwtDecoder.withPublicKey((RSAPublicKey) keys.getPublic()).build());
    }

    static KeyPair generateKeyPair() throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        return generator.generateKeyPair();
    }

    public String idToken(String subject) {
        try {
            return token(keys, ISSUER, CLIENT_ID, Instant.now().plusSeconds(300), subject);
        } catch (Exception ex) {
            throw new AssertionError(ex);
        }
    }

    static String token(KeyPair key, String issuer, String audience, Instant expiration, String subject) throws Exception {
        var claims = new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(subject)
                .claim("name", "Lan").claim("email", "Lan@example.invalid").claim("email_verified", true);
        if (expiration != null) claims.expirationTime(Date.from(expiration));
        SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims.build());
        jwt.sign(new RSASSASigner(key.getPrivate()));
        return jwt.serialize();
    }
}
